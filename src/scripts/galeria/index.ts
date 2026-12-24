// Galería: une scroll, cámara, cartelas, teclado y puntero. Solo dibuja si algo cambia.
// Del historial y de las direcciones se ocupa vista.ts.
import { easeInOut, initMotion, motionEnabled } from '../motion';
import { navegarConObra } from '../obra-vt';
import type { Serie } from '../../lib/obras';
import { crearEscena, crearRenderer, despertarGPU, PUERTA } from './escena';
import { largoVh, lugar, paradasDe, suave, vhDe } from './rail';
import type { DatosSala, Pieza } from './sala';
import { crearTexturas, type Encargo } from './texturas';

const CABEZA = [(8 * Math.PI) / 180, (3 * Math.PI) / 180] as const;
const ACERCAR_MS = 450;
const CRUCE_MS = 700;
const APAGA_MS = 170; // salto con el plano (ver data-saltando en Galeria.astro)
const ASOMA = 4.4; // a cuántas paradas de la puerta se monta la sala siguiente
const params = new URLSearchParams(location.search);

/** Deja pintar y atender a quien usa la página entre dos trabajos largos. */
export const respiro = () => new Promise<void>((ok) => setTimeout(ok, 0));

export interface Galeria {
  /** Abre una sala en un lugar de su recorrido (−1, la entrada). */
  abrir(serie: Serie, u: number): void;
  cerrar(): void;
  lugar(): number;
}
export interface Salidas {
  /** El dispositivo no puede con la sala. */
  rendirse(): void;
  /** La cámara está cruzando la última puerta: tardará `ms`. */
  aTodas(ms: number): void;
  /** Se ha cruzado la puerta de una sala a otra; se llama antes de cambiar nada. */
  cruzada(a: Serie): void;
  /** Quien recorre la sala se ha parado en este lugar. */
  guardar(u: number): void;
}

/** Textos, largo y tono de cada sala: lo define el script en línea de Galeria.astro. */
const textosDe = (window as any).__salas as { deUrl(): Serie; poner(serie: Serie): void };

export async function crearGaleria(seccion: HTMLElement, salidas: Salidas): Promise<Galeria> {
  const escenario = seccion.querySelector<HTMLElement>('[data-escena]')!;
  const canvas = seccion.querySelector('canvas')!;
  const salas = JSON.parse(seccion.dataset.salas!) as DatosSala[];
  const todas = JSON.parse(seccion.dataset.todas!) as Pieza;
  const posicion = seccion.querySelector<HTMLElement>('[data-posicion]')!;
  const plano = seccion.querySelector<HTMLElement>('.plano')!;

  /** Lo que hay en el HTML de cada sala. */
  const juegos = salas.map((datos, k) => {
    const textos = seccion.querySelector<HTMLElement>(`[data-textos="${datos.serie}"]`)!;
    const cartelas = Array.from(textos.querySelectorAll<HTMLElement>('[data-cartela]'));
    const n = paradasDe(datos.piezas.length, datos.porParada);
    return {
      datos,
      n,
      tramo: { paradas: n, paso: datos.paso },
      siguiente: salas[k + 1] as DatosSala | undefined,
      nombre: textos.dataset.nombre!,
      titulo: textos.querySelector('h2')!,
      entrada: textos.querySelector<HTMLElement>('[data-entrada]')!,
      cierre: textos.querySelector<HTMLElement>('[data-cierre]')!,
      cartelas,
      enlaces: cartelas.map((c) => c.querySelector('a')!),
    };
  });
  let sala = juegos.find((j) => j.datos.serie === seccion.dataset.galeria) ?? juegos[0];
  const parada = (i: number) => Math.floor(i / sala.datos.porParada);

  // Por partes: entre una y otra, el navegador atiende a quien usa la página
  const despierta = despertarGPU();
  const escena = crearEscena(salas, todas, escenario.clientWidth, escenario.clientHeight);
  await respiro();
  escena.abrir(sala.datos.serie);
  await despierta;
  await respiro();
  const renderer = crearRenderer(canvas);
  escena.usar(renderer);
  await respiro();
  const texturas = crearTexturas(renderer, (id, par) => {
    escena.poner(id, par);
    pedir();
  });
  /** Las fotos de la sala y, al acercarse a la puerta, las primeras de la siguiente. */
  function encargar() {
    const { datos, n, siguiente } = sala;
    const de = (d: DatosSala, base: number, tope = Infinity, desde?: number): Encargo[] =>
      d.piezas.slice(0, tope).map(({ id }, i) => ({ id, lugar: base + Math.floor(i / d.porParada) * (desde ? 0.3 : 1), desde, reflejo: d.serie === 'luz' }));
    const tras: Encargo[] = siguiente ? de(siguiente, n, siguiente.porParada === 2 ? 6 : 5, 3.4 / datos.porParada + 1) : [{ id: todas.id, lugar: n, desde: 3.4 }];
    texturas.encargar([...de(datos, 0), ...tras]);
    texturas.repartir();
  }
  const lenis = initMotion();
  const raton = motionEnabled() && matchMedia('(hover: hover) and (pointer: fine)').matches;

  let abierta = false;
  let compilada = false;
  let raf = 0;
  let antes = 0;
  let u = -1;
  let montada = true; // la sala de la escena es la de `sala`
  let mostrado: HTMLElement[] = juegos.map((j) => j.entrada); // ya vienen visibles en el HTML
  let forzada = -1; // cartela con el foco, mientras la cámara llega
  const cabeza: [number, number] = [0, 0];
  const quiere: [number, number] = [0, 0];
  let acercando: { i: number; t0: number } | null = null;
  let cruzando = 0; // cuándo empezó a cruzar la puerta
  let saltando = 0; // temporizador del salto a otra sala
  let quieto = 0; // temporizador para guardar el lugar
  let fijo = -1; // ?debug-hero: detiene el cruce en un punto
  const enPared = matchMedia('(min-aspect-ratio: 5/4)');

  // ——— Calidad: si no llega a los fotogramas, baja la resolución ———
  const niveles = matchMedia('(pointer: coarse)').matches ? [1.25, 1, 0.75] : [1.5, 1.25, 1, 0.75];
  let nivel = 0;
  const dpr = () => Math.min(devicePixelRatio, niveles[nivel]);
  const tiempos: number[] = [];
  let calentando = 12; // los primeros fotogramas suben texturas y compilan
  function medir(ms: number) {
    if (ms > 1000) return void (tiempos.length = 0); // pestaña en segundo plano
    if (calentando-- > 0) return;
    tiempos.push(ms);
    // Se decide cada segundo y pico; en un equipo lento, con menos fotogramas
    const total = tiempos.reduce((a, b) => a + b, 0);
    if (tiempos.length < 8 || total < 1200) return;
    const media = total / tiempos.length;
    tiempos.length = 0;
    const ultimoNivel = niveles.length - 1;
    if (media > 48 && nivel === ultimoNivel) return salidas.rendirse();
    if (media <= 23 || nivel === ultimoNivel) return;
    nivel = Math.min(ultimoNivel, nivel + (media > 48 ? 2 : 1));
    calentando = 4;
    tamano();
  }

  function tamano() {
    if (escena.tamano(escenario.clientWidth, escenario.clientHeight, dpr())) texturas.repartir();
    if (montada) colgar();
    pedir();
  }

  /** De dos en dos: cada cartela, bajo su obra y siempre por encima del plano. */
  function colgar() {
    const pies = escena.pies;
    if (!pies) return;
    const [w, h] = [escenario.clientWidth, escenario.clientHeight];
    const alto = Math.max(...sala.cartelas.map((c) => c.offsetHeight));
    const tope = h - plano.offsetHeight - alto - 12;
    sala.cartelas.forEach((c, i) => {
      const [x, y] = pies[i % pies.length];
      c.style.setProperty('--x', `${(x * w).toFixed(1)}px`);
      c.style.setProperty('--y', `${Math.min(tope, y * h).toFixed(1)}px`);
    });
  }

  // ——— Fotograma ———
  const vh = () => window.innerHeight / 100;
  const recorrido = () => seccion.offsetHeight - escenario.clientHeight;
  const arriba = () => seccion.getBoundingClientRect().top + window.scrollY;
  const yDe = (v: number) => arriba() + (vhDe(v, sala.tramo) / largoVh(sala.tramo)) * recorrido();

  function mostrar(els: HTMLElement[]) {
    if (els.length === mostrado.length && els.every((e, i) => e === mostrado[i])) return;
    for (const e of mostrado) if (!els.includes(e)) e.removeAttribute('data-activa');
    for (const e of els) e.setAttribute('data-activa', '');
    mostrado = els;
  }
  function textos() {
    const { n, datos, cartelas, entrada, cierre, nombre } = sala;
    const { porParada, piezas } = datos;
    const cerca = Math.min(n - 1, Math.max(0, Math.round(u)));
    if (forzada >= 0 && Math.abs(u - forzada) < 0.2) forzada = -1;
    const cual = forzada >= 0 ? forzada : cerca;
    const primera = cual * porParada;
    const [desde, hastaU] = porParada === 2 ? [-0.2, 0.14] : datos.serie === 'luz' ? [-0.34, 0.44] : [-0.24, 0.3];
    if (forzada < 0 && u < -0.45) mostrar([entrada]);
    else if (forzada < 0 && u > n - 0.4) mostrar([cierre]);
    // Solo mientras ninguna obra pasa por detrás de las letras. En las salas claras, además, la
    // cartela cuelga bajo la obra y tiene que irse antes de que esta se le eche encima
    else mostrar(forzada >= 0 || (u - cerca > desde && u - cerca < hastaU) ? cartelas.slice(primera, primera + porParada) : []);
    const ultima = Math.min(piezas.length, primera + porParada);
    const texto =
      u < -0.45 || u > n - 0.4
        ? nombre
        : `${porParada === 1 ? `${piezas[primera].id.toUpperCase()}, ` : ''}${primera + 1}${ultima > primera + 1 ? `–${ultima}` : ''} ${posicion.dataset.de} ${piezas.length}`;
    if (posicion.textContent !== texto) posicion.textContent = texto;
  }

  function cuadro(ahora: number) {
    raf = 0;
    if (!abierta || !montada) return;
    const dt = antes ? ahora - antes : 0;
    const p = Math.min(1, Math.max(0, (window.scrollY - arriba()) / recorrido()));
    if (!cruzando) u = lugar(p * largoVh(sala.tramo), sala.tramo);
    texturas.cerca(u);
    if (u > sala.n - ASOMA) asomar();
    if (!sala.siguiente && u > sala.n - 1) adelantar();
    textos();

    // La cabeza sigue al ratón con inercia
    let viva = false;
    const k = dt ? 1 - Math.exp(-dt / 140) : 0;
    for (const e of [0, 1] as const) {
      cabeza[e] += (quiere[e] - cabeza[e]) * k;
      if (Math.abs(quiere[e] - cabeza[e]) > 0.0004) viva = true;
    }
    const a = acercando ? suave((ahora - acercando.t0) / ACERCAR_MS) : 0;
    const c = fijo >= 0 ? fijo : cruzando ? easeInOut(Math.min(1, Math.max(0, (ahora - cruzando) / CRUCE_MS))) : 0;
    viva = escena.dibujar(u, ahora, cabeza, a, acercando?.i ?? 0, c) || viva;
    const { cierre } = sala;
    if (mostrado[0] === cierre && enPared.matches) {
      const [x, y] = escena.pared();
      cierre.style.setProperty('--x', `${(x * escenario.clientWidth).toFixed(1)}px`);
      cierre.style.setProperty('--y', `${(y * escenario.clientHeight).toFixed(1)}px`);
    }
    pinturas++;
    if (dt) medir(dt);
    // Ya está dentro de la otra sala: el siguiente fotograma es idéntico, pero es ella la que se recorre
    if (cruzando && c >= 1 && sala.siguiente) pasar();
    if (viva || (acercando && a < 1) || cruzando || ahora < hasta) pedir();
    antes = raf ? ahora : 0; // solo cuentan los fotogramas seguidos
    if (panel) pintarPanel(dt);
  }
  let pinturas = 0;
  let hasta = 0; // durante el scroll se pinta seguido: así los tiempos entre fotogramas son fiables
  function pedir() {
    if (raf || !abierta || !compilada) return;
    raf = requestAnimationFrame(cuadro);
  }

  // ——— Salas ———
  /** Monta la sala de detrás de la puerta en un hueco libre, antes de que se vea. */
  let asomada = false;
  function asomar() {
    if (asomada) return;
    asomada = true;
    const de = sala;
    const hacer = () => {
      if (sala !== de || !abierta || !montada) return;
      escena.asomar();
      calentando = 6;
      escena.compilar().then(() => {
        texturas.repartir();
        pedir();
      });
    };
    // Safari no tiene requestIdleCallback
    if ('requestIdleCallback' in window) requestIdleCallback(hacer, { timeout: 250 });
    else setTimeout(hacer, 30);
  }
  /** Pone en la página los textos y el largo de una sala, y el scroll en un lugar de ella. */
  function vestir(serie: Serie, u0: number) {
    sala = juegos.find((j) => j.datos.serie === serie)!;
    const perdido = seccion.contains(document.activeElement) && document.activeElement?.closest('[data-textos]');
    textosDe.poner(serie);
    if (perdido && (perdido as HTMLElement).hidden) sala.titulo.focus({ preventScroll: true });
    clearTimeout(quieto);
    asomada = false;
    forzada = -1;
    lenis?.resize();
    lenis?.start();
    ir(u0, false);
    u = u0;
    window.dispatchEvent(new Event('scroll')); // la cabecera recalcula su tono
  }
  /** Fin del cruce: la sala que asomaba es ahora la actual. */
  function pasar() {
    const { serie } = sala.siguiente!;
    salidas.cruzada(serie);
    cruzando = 0;
    escena.pasar();
    calentando = 6;
    vestir(serie, -1);
    encargar();
    colgar();
    escenario.removeAttribute('data-cruzando');
    sala.titulo.focus({ preventScroll: true });
    textos();
    pedir();
  }
  /** Cambia de sala sin pasar por la puerta. */
  function montar(serie: Serie, u0: number) {
    vestir(serie, u0);
    escena.abrir(serie);
    montada = true;
    encargar();
    colgar();
  }

  /** Primera apertura, por partes: construir, compilar y dibujar de una vez bloquearía un móvil. */
  let turno = 0;
  async function encender(serie: Serie, u0: number) {
    const mio = ++turno;
    const seguir = async () => (await respiro(), mio === turno);
    vestir(serie, u0);
    tamano();
    if (!(await seguir())) return;
    if (!montada || escena.serie !== serie) escena.abrir(serie);
    montada = true;
    if (!(await seguir())) return;
    colgar();
    await escena.compilar();
    if (!(await seguir())) return;
    compilada = true;
    encargar();
    pedir();
    requestAnimationFrame(() => requestAnimationFrame(() => escenario.setAttribute('data-lista', '')));
  }

  // ——— Ir a una obra ———
  function ir(v: number, suaveIr = true) {
    const y = yDe(v);
    if (lenis) lenis.scrollTo(y, suaveIr ? { duration: 0.6, force: true } : { immediate: true, force: true });
    else window.scrollTo(0, y);
  }
  function entrar(i: number) {
    if (acercando) return;
    const enlace = sala.enlaces[i];
    clearTimeout(quieto);
    salidas.guardar(u); // al volver de la ficha, aquí
    lenis?.stop();
    if (!motionEnabled()) return void (location.href = enlace.href);
    acercando = { i, t0: performance.now() };
    escenario.setAttribute('data-acercando', '');
    pedir();
    window.setTimeout(() => {
      // La foto, en HTML, justo encima de la obra: es la que viaja hasta la ficha
      const r = escena.marco(i);
      const img = new Image();
      img.src = `/galeria/${sala.datos.piezas[i].id}.webp`;
      img.alt = '';
      img.dataset.viaje = '';
      img.style.cssText = `position:absolute;left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%`;
      img.decode().catch(() => {}).then(() => {
        escenario.append(img);
        navegarConObra(img, enlace.href);
      });
    }, ACERCAR_MS + 20);
  }
  /** Cerca de la puerta se piden ya las primeras fotos de la cuadrícula que hay al otro lado. */
  let adelantadas = false;
  function adelantar() {
    if (adelantadas) return;
    adelantadas = true;
    for (const img of Array.from(document.querySelectorAll<HTMLImageElement>('[data-grid] img')).slice(0, 6)) img.loading = 'eager';
  }

  /** Por la puerta: la cámara cruza a la sala siguiente o, en la última, a todas las obras. */
  function cruzar() {
    if (cruzando || acercando || !montada) return;
    clearTimeout(quieto);
    if (!motionEnabled()) return sala.siguiente ? pasar() : salidas.aTodas(0);
    lenis?.stop();
    quiere[0] = quiere[1] = 0;
    escena.asomar();
    texturas.repartir();
    cruzando = performance.now();
    escenario.setAttribute('data-cruzando', '');
    pedir();
    if (!sala.siguiente) salidas.aTodas(CRUCE_MS);
  }
  /** Al volver con «atrás» la página puede seguir viva, con la cámara acercada. */
  function reponer() {
    seccion.querySelectorAll('[data-viaje]').forEach((e) => e.remove());
    acercando = null;
    cruzando = 0;
    escenario.removeAttribute('data-acercando');
    escenario.removeAttribute('data-cruzando');
    lenis?.start();
    pedir();
  }

  const conTecla = (e: MouseEvent) => e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
  for (const j of juegos) {
    j.enlaces.forEach((a, i) => {
      a.addEventListener('click', (e) => {
        if (conTecla(e)) return;
        e.preventDefault();
        entrar(i);
      });
      a.addEventListener('focus', () => {
        if (Math.abs(u - parada(i)) < 0.2) return;
        forzada = parada(i);
        ir(forzada);
        pedir();
      });
    });
    j.cierre.addEventListener('focus', () => u < j.n - 0.5 && ir(j.n));
    j.cierre.addEventListener('click', (e) => {
      if (conTecla(e)) return;
      e.preventDefault();
      cruzar();
    });
  }
  // Con la rueda o el dedo manda quien se mueve, no el foco
  for (const ev of ['wheel', 'touchmove'] as const) window.addEventListener(ev, () => (forzada = -1), { passive: true });

  const enLienzo = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  };
  canvas.addEventListener('click', (e) => {
    const i = escena.apuntar(...enLienzo(e));
    if (i === PUERTA) cruzar();
    else if (i >= 0) entrar(i);
  });
  if (raton) {
    escenario.addEventListener('pointermove', (e) => {
      if (acercando || cruzando) return;
      const [x, y] = enLienzo(e);
      quiere[0] = -(x * 2 - 1) * CABEZA[0];
      quiere[1] = -(y * 2 - 1) * CABEZA[1];
      escenario.toggleAttribute('data-apunta', e.target === canvas && escena.apuntar(x, y) !== -1);
      pedir();
    });
    escenario.addEventListener('pointerleave', () => {
      quiere[0] = quiere[1] = 0;
      pedir();
    });
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (abierta) salidas.rendirse();
  });
  let timer = 0;
  let girando = false;
  window.addEventListener(
    'scroll',
    () => {
      hasta = performance.now() + 200;
      pedir();
      clearTimeout(quieto);
      if (abierta && !cruzando && !acercando) quieto = window.setTimeout(() => abierta && !cruzando && !acercando && salidas.guardar(u), 220);
    },
    { passive: true },
  );
  // Al girar el móvil cambia el largo de la página: se vuelve a la misma obra. Con la barra del
  // navegador solo cambia el alto, y ahí no hay que tocar el scroll de quien está deslizando
  let ancho = window.innerWidth;
  let estaba = -1;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== ancho && !girando) (girando = true), (estaba = u);
    ancho = window.innerWidth;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (abierta) {
        tamano();
        if (girando) lenis?.resize(), ir(estaba, false);
      }
      girando = false;
    }, 120);
  });
  window.addEventListener('pageshow', (e) => e.persisted && reponer());

  // ——— ?fps: medidor en pantalla, para probar en cualquier teléfono ———
  const panel = params.has('fps') ? document.createElement('output') : null;
  const ultimos: number[] = [];
  function pintarPanel(dt: number) {
    if (dt && dt < 250) ultimos.push(dt);
    if (ultimos.length > 60) ultimos.shift();
    const info = renderer.info;
    const media = ultimos.reduce((a, b) => a + b, 0) / (ultimos.length || 1);
    panel!.textContent = `${media ? Math.round(1000 / media) : '–'} fps · peor ${Math.round(Math.max(0, ...ultimos))} ms · ×${dpr()} · ${info.render.calls} dibujos · ${texturas.cuantas()} texturas`;
  }
  if (panel) {
    panel.style.cssText = 'position:absolute;left:0;bottom:0;padding:.25rem .5rem;background:#000;color:#fff;font:14px/1.4 monospace';
    escenario.append(panel);
  }
  if (params.has('fps') || params.has('debug-hero'))
    Object.defineProperty(window, '__galeria', {
      get: () => ({ serie: sala.datos.serie, n: sala.n, montada, cruzando, u, nivel, pinturas, abierta, obras: texturas.cuantas(), dibujos: renderer.info.render.calls, memoria: { ...renderer.info.memory }, y: Array.from({ length: sala.n + 1 }, (_, i) => yDe(i)), cruce: (v: number) => (escenario.toggleAttribute('data-cruzando', v > 0), (fijo = v), pedir()) }),
    });

  return {
    abrir(serie, u0) {
      clearTimeout(saltando);
      escenario.removeAttribute('data-saltando');
      if (abierta) {
        if (montada && serie === sala.datos.serie && !cruzando) return ir(u0, false);
        // Se apaga la sala, se cambia y se enciende la otra
        const cambiar = () => {
          reponer();
          montar(serie, u0);
          pedir();
          requestAnimationFrame(() => requestAnimationFrame(() => escenario.removeAttribute('data-saltando')));
        };
        if (!compilada) return void encender(serie, u0);
        if (!motionEnabled()) return cambiar();
        escenario.setAttribute('data-saltando', '');
        saltando = window.setTimeout(cambiar, APAGA_MS);
        return;
      }
      abierta = true;
      void encender(serie, u0);
    },
    cerrar() {
      abierta = false;
      turno++;
      clearTimeout(quieto);
      clearTimeout(saltando);
      cancelAnimationFrame(raf);
      raf = 0;
      texturas.vaciar();
      escenario.removeAttribute('data-lista');
      escenario.removeAttribute('data-saltando');
      reponer();
    },
    lugar: () => u,
  };
}
