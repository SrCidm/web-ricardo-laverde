// Galería: une scroll, cámara, cartelas, teclado y puntero. Solo dibuja si algo cambia.
import { initMotion, motionEnabled } from '../motion';
import { navegarConObra } from '../obra-vt';
import { crearEscena, type Pieza } from './escena';
import { largoVh, lugar, suave, vhDe } from './rail';
import { crearTexturas } from './texturas';

const CABEZA = [(8 * Math.PI) / 180, (3 * Math.PI) / 180] as const;
const ACERCAR_MS = 450;
const params = new URLSearchParams(location.search);

export interface Galeria {
  abrir(): void;
  cerrar(): void;
}

/** @param aCuadricula se llama si el dispositivo no puede con la sala. */
export function crearGaleria(seccion: HTMLElement, aCuadricula: () => void): Galeria {
  const escenario = seccion.querySelector<HTMLElement>('[data-escena]')!;
  const canvas = seccion.querySelector('canvas')!;
  const piezas = JSON.parse(seccion.dataset.piezas!) as Pieza[];
  const n = piezas.length;
  const tramo = { obras: n, paso: Number(seccion.dataset.paso) };
  const cartelas = Array.from(seccion.querySelectorAll<HTMLElement>('[data-cartela]'));
  const enlaces = cartelas.map((c) => c.querySelector('a')!);
  const entrada = seccion.querySelector<HTMLElement>('[data-entrada]')!;
  const cierre = seccion.querySelector<HTMLElement>('[data-cierre]')!;
  const posicion = seccion.querySelector<HTMLElement>('[data-posicion]')!;

  const escena = crearEscena(canvas, piezas);
  const texturas = crearTexturas(piezas.map((p) => p.id), escena.renderer, (i, par) => {
    escena.poner(i, par);
    pedir();
  });
  const lenis = initMotion();
  const raton = motionEnabled() && matchMedia('(hover: hover) and (pointer: fine)').matches;

  let abierta = false;
  let raf = 0;
  let antes = 0;
  let u = -1;
  let mostrado: HTMLElement | null = entrada; // ya viene visible en el HTML
  let forzada = -1; // cartela con el foco, mientras la cámara llega
  const cabeza: [number, number] = [0, 0];
  const quiere: [number, number] = [0, 0];
  let acercando: { i: number; t0: number } | null = null;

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
    if (media > 48 && nivel === ultimoNivel) return aCuadricula();
    if (media <= 23 || nivel === ultimoNivel) return;
    nivel = Math.min(ultimoNivel, nivel + (media > 48 ? 2 : 1));
    calentando = 4;
    tamano();
  }

  function tamano() {
    escena.tamano(escenario.clientWidth, escenario.clientHeight, dpr());
    pedir();
  }

  // ——— Fotograma ———
  const vh = () => window.innerHeight / 100;
  const recorrido = () => seccion.offsetHeight - escenario.clientHeight;
  const arriba = () => seccion.getBoundingClientRect().top + window.scrollY;
  const yDe = (i: number) => arriba() + (vhDe(i, tramo) / largoVh(tramo)) * recorrido();

  function mostrar(el: HTMLElement | null) {
    if (el === mostrado) return;
    mostrado?.removeAttribute('data-activa');
    el?.setAttribute('data-activa', '');
    mostrado = el;
  }

  function cuadro(ahora: number) {
    raf = 0;
    if (!abierta) return;
    const dt = antes ? ahora - antes : 0;
    const p = Math.min(1, Math.max(0, (window.scrollY - arriba()) / recorrido()));
    u = lugar(p * largoVh(tramo), tramo);
    texturas.cerca(u);

    const cerca = Math.min(n - 1, Math.max(0, Math.round(u)));
    if (forzada >= 0 && Math.abs(u - forzada) < 0.2) forzada = -1;
    const cual = forzada >= 0 ? forzada : cerca;
    if (forzada < 0 && u < -0.45) mostrar(entrada);
    else if (forzada < 0 && u > n - 0.4) mostrar(cierre);
    // Al llegar espera un poco más que al irse: la pieza anterior, aún encendida, pasa por detrás
    else mostrar(forzada >= 0 || (u - cerca > -0.34 && u - cerca < 0.44) ? cartelas[cual] : null);
    const texto = u < -0.45 || u > n - 0.4 ? posicion.dataset.salaNombre! : `${piezas[cual].id.toUpperCase()}, ${cual + 1} ${posicion.dataset.de} ${n}`;
    if (posicion.textContent !== texto) posicion.textContent = texto;

    // La cabeza sigue al ratón con inercia
    let viva = false;
    const k = dt ? 1 - Math.exp(-dt / 140) : 0;
    for (const e of [0, 1] as const) {
      cabeza[e] += (quiere[e] - cabeza[e]) * k;
      if (Math.abs(quiere[e] - cabeza[e]) > 0.0004) viva = true;
    }
    const a = acercando ? suave((ahora - acercando.t0) / ACERCAR_MS) : 0;
    escena.dibujar(u, cabeza, a, acercando?.i ?? 0);
    pinturas++;
    if (dt) medir(dt);
    if (viva || (acercando && a < 1) || ahora < hasta) pedir();
    antes = raf ? ahora : 0; // solo cuentan los fotogramas seguidos
    if (panel) pintarPanel(dt);
  }
  let pinturas = 0;
  let hasta = 0; // durante el scroll se pinta seguido: así los tiempos entre fotogramas son fiables
  function pedir() {
    if (raf || !abierta) return;
    raf = requestAnimationFrame(cuadro);
  }

  // ——— Ir a una obra ———
  function ir(i: number, suaveIr = true) {
    const y = yDe(i);
    if (lenis) lenis.scrollTo(y, suaveIr ? { duration: 0.6, force: true } : { immediate: true, force: true });
    else window.scrollTo(0, y);
  }
  function entrar(i: number) {
    if (acercando) return;
    const enlace = enlaces[i];
    lenis?.stop();
    if (!motionEnabled()) return void (location.href = enlace.href);
    acercando = { i, t0: performance.now() };
    escenario.setAttribute('data-acercando', '');
    pedir();
    window.setTimeout(() => {
      // La foto, en HTML, justo encima de la obra: es la que viaja hasta la ficha
      const r = escena.marco(i);
      const img = new Image();
      img.src = `/galeria/${piezas[i].id}.webp`;
      img.alt = '';
      img.dataset.viaje = '';
      img.style.cssText = `position:absolute;left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%`;
      img.decode().catch(() => {}).then(() => {
        escenario.append(img);
        navegarConObra(img, enlace.href);
      });
    }, ACERCAR_MS + 20);
  }
  /** Al volver con «atrás» la página puede seguir viva, con la cámara acercada. */
  function reponer() {
    seccion.querySelectorAll('[data-viaje]').forEach((e) => e.remove());
    acercando = null;
    escenario.removeAttribute('data-acercando');
    lenis?.start();
    pedir();
  }

  const conTecla = (e: MouseEvent) => e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
  enlaces.forEach((a, i) => {
    a.addEventListener('click', (e) => {
      if (conTecla(e)) return;
      e.preventDefault();
      entrar(i);
    });
    a.addEventListener('focus', () => {
      if (Math.abs(u - i) < 0.2) return;
      forzada = i;
      ir(i);
      pedir();
    });
  });
  cierre.addEventListener('focusin', () => u < n - 0.5 && ir(n));
  // Con la rueda o el dedo manda quien se mueve, no el foco
  for (const ev of ['wheel', 'touchmove'] as const) window.addEventListener(ev, () => (forzada = -1), { passive: true });

  const enLienzo = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  };
  canvas.addEventListener('click', (e) => {
    const i = escena.apuntar(...enLienzo(e));
    if (i >= 0) entrar(i);
  });
  if (raton) {
    escenario.addEventListener('pointermove', (e) => {
      if (acercando) return;
      const [x, y] = enLienzo(e);
      quiere[0] = -(x * 2 - 1) * CABEZA[0];
      quiere[1] = -(y * 2 - 1) * CABEZA[1];
      escenario.toggleAttribute('data-apunta', e.target === canvas && escena.apuntar(x, y) >= 0);
      pedir();
    });
    escenario.addEventListener('pointerleave', () => {
      quiere[0] = quiere[1] = 0;
      pedir();
    });
  }

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (abierta) aCuadricula();
  });
  let timer = 0;
  window.addEventListener(
    'scroll',
    () => {
      hasta = performance.now() + 200;
      pedir();
    },
    { passive: true },
  );
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => abierta && tamano(), 120);
  });
  window.addEventListener('pageshow', (e) => e.persisted && reponer());

  // ——— ?fps: medidor en pantalla, para probar en cualquier teléfono ———
  const panel = params.has('fps') ? document.createElement('output') : null;
  const ultimos: number[] = [];
  function pintarPanel(dt: number) {
    if (dt && dt < 250) ultimos.push(dt);
    if (ultimos.length > 60) ultimos.shift();
    const info = escena.renderer.info;
    const media = ultimos.reduce((a, b) => a + b, 0) / (ultimos.length || 1);
    panel!.textContent = `${media ? Math.round(1000 / media) : '–'} fps · peor ${Math.round(Math.max(0, ...ultimos))} ms · ×${dpr()} · ${info.render.calls} dibujos · ${texturas.cuantas()} obras`;
  }
  if (panel) {
    panel.style.cssText = 'position:absolute;left:0;bottom:0;padding:.25rem .5rem;background:#000;color:#fff;font:14px/1.4 monospace';
    escenario.append(panel);
  }
  if (params.has('fps') || params.has('debug-hero'))
    Object.defineProperty(window, '__galeria', {
      get: () => ({ u, nivel, pinturas, abierta, obras: texturas.cuantas(), dibujos: escena.renderer.info.render.calls, memoria: { ...escena.renderer.info.memory }, y: Array.from({ length: n + 1 }, (_, i) => yDe(i)) }),
    });

  return {
    abrir() {
      if (abierta) return;
      abierta = true;
      tamano();
      // El navegador compila los sombreadores antes de enseñar la sala
      requestAnimationFrame(() => requestAnimationFrame(() => escenario.setAttribute('data-lista', '')));
    },
    cerrar() {
      abierta = false;
      cancelAnimationFrame(raf);
      raf = 0;
      texturas.vaciar();
      escenario.removeAttribute('data-lista');
    },
  };
}
