// Fondo «la obra vista a través de las láminas». La obra (desenfocada en build) se corta
// en franjas verticales, como las placas de una pieza: cada una la comprime un poco,
// igual que un canto de metacrilato, y se desplaza en vertical siguiendo una onda que
// cambia de fase con el scroll. Solo transform, y solo cuando hay scroll.
//
// Con reduced-motion no hay franjas: la imagen fija del HTML, elegida al azar.
const FUNDIDO_MS = 700;
const VH_POR_VUELTA = 4.5; // pantallas de scroll para que la onda complete un ciclo
const LENTE = 2.6; // cuánto comprime la imagen cada placa

const moving = document.documentElement.classList.contains('motion');

interface Fondo {
  el: HTMLElement;
  /** Sala que lo recorta (null: el fondo general de la página). */
  sala: HTMLElement | null;
  /** Una obra por clave, elegida al azar para toda la visita. */
  urls: Record<string, string>;
  clave: string;
  capa: HTMLElement | null;
  franjas: HTMLElement[];
  turno: number;
  visible: boolean;
}

let fondos: Fondo[] = [];
let salas: HTMLElement[] = [];
let hero: HTMLElement | null = null;
let raf = 0;
let pinturas = 0;
let W = 0;
let H = 0;

const amplitud = () => (W < 768 ? 36 : 56);

/** Solo trabaja el fondo que se ve; el general se prepara antes de que el hero lo destape. */
function seVe(f: Fondo): boolean {
  const vh = window.innerHeight;
  if (f.sala) {
    const r = f.sala.getBoundingClientRect();
    return r.top < vh * 1.4 && r.bottom > -vh * 0.4;
  }
  if (hero && hero.getBoundingClientRect().bottom >= vh * 1.7) return false;
  return !salas.some((s) => {
    const r = s.getBoundingClientRect();
    return r.top <= 0 && r.bottom >= vh;
  });
}

function ondular(f: Fondo) {
  const fase = (window.scrollY / (window.innerHeight * VH_POR_VUELTA)) * Math.PI * 2;
  const a = amplitud();
  f.franjas.forEach((el, i) => {
    const y = a * (0.72 * Math.sin(i * 0.85 + fase) + 0.28 * Math.sin(i * 1.9 - fase * 0.6));
    el.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
  });
}

function cuadro() {
  raf = 0;
  for (const f of fondos) {
    const ve = seVe(f);
    if (ve !== f.visible) {
      f.visible = ve;
      f.el.style.visibility = ve ? '' : 'hidden';
    }
    if (!ve || !f.franjas.length) continue;
    ondular(f);
    pinturas++;
  }
}
const pedir = () => {
  if (!raf) raf = requestAnimationFrame(cuadro);
};

/** Corta la obra en franjas de ~32 px (26 en móvil) que cubren la pantalla. */
function cortar(url: string) {
  const capa = document.createElement('div');
  capa.className = 'fondo-capa';
  const ancho = W < 768 ? 26 : 32;
  const m = amplitud();
  const alto = H + 2 * m;
  // Con margen: las franjas de los bordes también miran más allá de su ancho
  const bw = Math.max(W + ancho * LENTE, (alto * 4) / 3);
  const bh = (bw * 3) / 4;
  const franjas: HTMLElement[] = [];
  for (let x = 0; x < W; x += ancho) {
    const el = document.createElement('div');
    el.className = 'franja';
    // El centro de la franja muestra el punto de la imagen que tiene detrás
    const centro = (x + ancho / 2 + (bw - W) / 2) / LENTE;
    el.style.cssText =
      `left:${x}px;top:${-m}px;width:${ancho}px;height:${alto}px;background-image:url(${url});` +
      `background-size:${(bw / LENTE).toFixed(1)}px ${bh.toFixed(1)}px;background-position:${(ancho / 2 - centro).toFixed(1)}px ${((alto - bh) / 2).toFixed(1)}px`;
    capa.append(el);
    franjas.push(el);
  }
  return { capa, franjas };
}

async function mostrar(f: Fondo, clave: string, fundir = true) {
  const url = f.urls[clave];
  if (!url) return;
  f.clave = clave;
  const mio = ++f.turno;
  if (!moving) {
    const img = f.el.querySelector('img')!;
    if (img.getAttribute('src') !== url) img.src = url;
    return;
  }
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {});
  if (mio !== f.turno) return; // ya se ha pedido otra
  const vieja = f.capa;
  const { capa, franjas } = cortar(url);
  f.capa = capa;
  f.franjas = franjas;
  ondular(f);
  f.el.append(capa);
  if (!fundir) {
    vieja?.remove();
    return;
  }
  capa.animate({ opacity: [0, 1] }, { duration: FUNDIDO_MS, easing: 'ease-out' });
  // La anterior se queda debajo hasta que la nueva la tapa: el fondo no parpadea
  if (vieja) window.setTimeout(() => vieja.remove(), FUNDIDO_MS);
}

/** Cambia la obra del fondo general (capítulo de la portada o filtro de /obras). */
export function setFondo(clave: string): void {
  const f = fondos.find((x) => !x.sala);
  if (f && f.clave !== clave && f.urls[clave]) mostrar(f, clave);
}

export function initFondo(): void {
  hero = moving ? document.querySelector<HTMLElement>('[data-hero]') : null;
  salas = Array.from(document.querySelectorAll<HTMLElement>('[data-sala]'));
  W = document.documentElement.clientWidth;
  fondos = Array.from(document.querySelectorAll<HTMLElement>('[data-fondo]')).map((el) => {
    const grupos = JSON.parse(el.dataset.grupos!) as Record<string, string[]>;
    const urls = Object.fromEntries(Object.entries(grupos).map(([k, g]) => [k, g[Math.floor(Math.random() * g.length)]]));
    return { el, sala: el.closest<HTMLElement>('[data-sala]'), urls, clave: '', capa: null, franjas: [], turno: 0, visible: true };
  });
  H = fondos[0]?.el.clientHeight ?? 0;
  const inicial = document.body.dataset.fondoClave;
  for (const f of fondos) mostrar(f, !f.sala && inicial && f.urls[inicial] ? inicial : Object.keys(f.urls)[0]);

  if (new URLSearchParams(location.search).has('debug-hero'))
    Object.defineProperty(window, '__fondo', { get: () => ({ pinturas, activo: !!raf, fondos: fondos.map((f) => ({ clave: f.clave, url: f.urls[f.clave], visible: f.visible, franjas: f.franjas.length })) }) });
  if (!moving) return;

  pedir();
  window.addEventListener('scroll', pedir, { passive: true });
  let timer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const w = document.documentElement.clientWidth;
      const h = fondos[0]?.el.clientHeight ?? 0;
      // La barra del navegador móvil no cambia el tamaño del fondo (lvh)
      if (w === W && h === H) return;
      W = w;
      H = h;
      fondos.forEach((f) => mostrar(f, f.clave, false));
    }, 150);
  });

  // Portada: la obra del fondo es la del capítulo que cruza el centro de la pantalla
  const tramos = document.querySelectorAll<HTMLElement>('main [data-fondo-clave]');
  if (tramos.length) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setFondo((e.target as HTMLElement).dataset.fondoClave!)),
      { rootMargin: '-50% 0px -50% 0px' },
    );
    tramos.forEach((t) => io.observe(t));
  }
}
