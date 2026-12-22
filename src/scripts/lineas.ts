// «Líneas de lámina»: fondo fijo de líneas verticales finas, cortadas por la silueta
// de una obra (src/data/perfiles.json). Al avanzar la fase, el perfil viaja a lo largo
// del fondo y cada línea se desplaza en vertical, como las placas de una pieza laminada.
//
// Hay un lienzo por tono: el de Pared, detrás de toda la página, y el de Noche, dentro
// de cada sala oscura (recortado por ella). Solo se pinta cuando algo cambia: scroll,
// tamaño, perfil o ratón. Con reduced-motion se pinta una vez, sin fase ni morph.
import perfiles from '../data/perfiles.json';

export type Perfil = keyof typeof perfiles;

const TINTA = { pared: 'rgba(27, 28, 32, 0.08)', noche: 'rgba(43, 71, 232, 0.12)' };
const MORPH_MS = 600;
const VH_POR_VUELTA = 8; // pantallas de scroll para que el perfil recorra su longitud
const N = perfiles.huso.a.length;

const moving = document.documentElement.classList.contains('motion');
const pointer = moving && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

type Curva = { a: number[]; b: number[] };

/** Escala común: todas las siluetas caben en la misma altura (1 = alto máximo). */
const curvas = Object.fromEntries(
  Object.entries(perfiles).map(([k, p]) => {
    const alto = Math.max(...p.b) - Math.min(...p.a);
    const s = 1 / Math.max(alto, 0.5);
    return [k, { a: p.a.map((v) => v * s), b: p.b.map((v) => v * s) }];
  }),
) as Record<Perfil, Curva>;

const clone = (c: Curva): Curva => ({ a: [...c.a], b: [...c.b] });
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

let actual: Perfil | null = null;
let forma: Curva;
let desde: Curva;
let hasta: Curva;
let morphT0 = 0;
let raf = 0;
let pinturas = 0;
const raton = { x: 0, y: 0, tx: 0, ty: 0 };

interface Lienzo {
  el: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tinta: string;
  /** Sala que lo recorta (null: el fondo general). */
  sala: HTMLElement | null;
  w: number;
  h: number;
  dpr: number;
}
let lienzos: Lienzo[] = [];
let tapas: HTMLElement[] = []; // salas opacas que pueden cubrir el fondo general
let hero: HTMLElement | null = null;

function medir(l: Lienzo) {
  l.w = l.el.clientWidth;
  l.h = l.el.clientHeight;
  l.dpr = Math.min(window.devicePixelRatio || 1, 2);
  // En vertical basta 1 px por px CSS: las líneas solo necesitan nitidez en horizontal
  l.el.width = Math.round(l.w * l.dpr);
  l.el.height = l.h;
}

function visible(l: Lienzo): boolean {
  const vh = window.innerHeight;
  if (l.sala) {
    const r = l.sala.getBoundingClientRect();
    return r.top < vh && r.bottom > 0;
  }
  // Mientras la película del hero llena la pantalla no hay nada que pintar detrás
  if (hero && moving && !hero.hasAttribute('data-fundido') && hero.getBoundingClientRect().bottom >= vh) return false;
  return !tapas.some((t) => {
    const r = t.getBoundingClientRect();
    return r.top <= 0 && r.bottom >= vh;
  });
}

function pintar(l: Lienzo) {
  const { ctx, w, h, dpr } = l;
  ctx.clearRect(0, 0, l.el.width, h);
  ctx.fillStyle = l.tinta;
  const paso = w < 768 ? 14 : 16;
  const largo = Math.min(Math.max(w * 0.62, 460), 980); // longitud de una silueta
  const alto = Math.min(h * 0.44, largo * 0.55);
  const periodo = alto * 1.55; // separación vertical entre siluetas
  const fase = moving ? window.scrollY / (h * VH_POR_VUELTA) + raton.x * 0.035 : 0;
  const dy = raton.y * 14;
  const corte = 5; // media ranura mínima: el perfil se lee también donde se estrecha
  const grosor = Math.max(1, Math.round(dpr));
  const filas = Math.ceil(h / periodo) + 2;
  for (let x = paso / 2; x < w; x += paso) {
    const px = Math.round(x * dpr);
    let y = 0;
    for (let f = -1; f < filas; f++) {
      const u = x / largo + fase + (f & 1 ? 0.5 : 0);
      const s = (u - Math.floor(u)) * N;
      const i = Math.floor(s) % N;
      const j = (i + 1) % N;
      const t = s - Math.floor(s);
      const cy = (f + 0.5) * periodo + dy;
      const a = cy + (forma.a[i] + (forma.a[j] - forma.a[i]) * t) * alto - corte;
      const b = cy + (forma.b[i] + (forma.b[j] - forma.b[i]) * t) * alto + corte;
      if (a > y) ctx.fillRect(px, y, grosor, Math.min(a, h) - y);
      if (b > y) y = b;
      if (y >= h) break;
    }
    if (y < h) ctx.fillRect(px, y, grosor, h - y);
  }
}

function cuadro(now: number) {
  raf = 0;
  let seguir = false;
  if (morphT0) {
    const t = Math.min((now - morphT0) / MORPH_MS, 1);
    const e = ease(Math.max(t, 0));
    for (let i = 0; i < N; i++) {
      forma.a[i] = desde.a[i] + (hasta.a[i] - desde.a[i]) * e;
      forma.b[i] = desde.b[i] + (hasta.b[i] - desde.b[i]) * e;
    }
    if (t < 1) seguir = true;
    else morphT0 = 0;
  }
  const ex = raton.tx - raton.x;
  const ey = raton.ty - raton.y;
  if (Math.abs(ex) + Math.abs(ey) > 0.004) {
    raton.x += ex * 0.08;
    raton.y += ey * 0.08;
    seguir = true;
  }
  for (const l of lienzos) {
    if (!visible(l)) continue;
    pintar(l);
    pinturas++;
  }
  if (seguir) pedir();
}

function pedir() {
  if (!raf) raf = requestAnimationFrame(cuadro);
}

/** Cambia la silueta del fondo; con movimiento, la transforma en ~600 ms. */
export function setPerfil(p: Perfil): void {
  if (p === actual || !curvas[p]) return;
  const primera = actual === null;
  actual = p;
  if (primera || !moving) {
    forma = clone(curvas[p]);
    morphT0 = 0;
  } else {
    desde = clone(forma);
    hasta = curvas[p];
    morphT0 = performance.now();
  }
  pedir();
}

export function initLineas(): void {
  const els = Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-lineas]'));
  if (!els.length) return;
  hero = document.querySelector<HTMLElement>('[data-hero]');
  lienzos = els.map((el) => ({
    el,
    ctx: el.getContext('2d')!,
    tinta: TINTA[el.dataset.lineas as keyof typeof TINTA],
    sala: el.closest<HTMLElement>('[data-sala]'),
    w: 0,
    h: 0,
    dpr: 1,
  }));
  tapas = Array.from(document.querySelectorAll<HTMLElement>('[data-sala]'));
  lienzos.forEach(medir);
  if (!actual) setPerfil((document.body.dataset.perfil as Perfil) ?? 'huso');

  let timer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      // La barra del navegador móvil no cambia el tamaño del lienzo (lvh)
      if (lienzos.some((l) => l.w !== l.el.clientWidth || l.h !== l.el.clientHeight)) lienzos.forEach(medir);
      pedir();
    }, 120);
  });

  if (moving) {
    window.addEventListener('scroll', pedir, { passive: true });
    // Portada: el perfil es el del capítulo que cruza el centro de la pantalla
    const tramos = document.querySelectorAll<HTMLElement>('main [data-perfil]');
    if (tramos.length) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) if (e.isIntersecting) setPerfil((e.target as HTMLElement).dataset.perfil as Perfil);
        },
        { rootMargin: '-50% 0px -50% 0px' },
      );
      tramos.forEach((t) => io.observe(t));
    }
  }
  if (pointer) {
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        raton.tx = (e.clientX / window.innerWidth) * 2 - 1;
        raton.ty = (e.clientY / window.innerHeight) * 2 - 1;
        pedir();
      },
      { passive: true },
    );
  }
  // Las salas oscuras aparecen con el scroll: con reduced-motion se pintan todas ya
  if (!moving) {
    cancelAnimationFrame(raf);
    raf = 0;
    lienzos.forEach(pintar);
  }
  if (new URLSearchParams(location.search).has('debug-hero'))
    Object.defineProperty(window, '__lineas', { get: () => ({ pinturas, perfil: actual, activo: !!raf }) });
}
