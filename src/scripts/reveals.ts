// Revelados de serie. Cada uno es una función (figura, t) con t de 0 (oculta) a 1
// (imagen completa). Los usan los capítulos de la portada (ligados al scroll) y,
// más adelante, las fichas y el filtro de /obras. Solo animan clip-path,
// transform y opacity.
import huso from '../data/masks/huso.json';
import trazo from '../data/masks/trazo-05.json';
import { easeInOut, easeOut, span } from './motion';

export type Reveal = (el: HTMLElement, t: number) => void;

const fmt = (n: number) => n.toFixed(1);

// Tamaño de cada figura en caché: se actualiza con ResizeObserver, no en cada pintado
const sizes = new WeakMap<Element, [number, number]>();
const watcher = new ResizeObserver((entries) => {
  for (const e of entries) sizes.set(e.target, [e.contentRect.width, e.contentRect.height]);
});
function sizeOf(el: HTMLElement): [number, number] {
  let size = sizes.get(el);
  if (!size) {
    size = [el.offsetWidth, el.offsetHeight];
    sizes.set(el, size);
    watcher.observe(el);
  }
  return size;
}

/** Caja de una forma normalizada (con su aspecto) que cubre la figura entera. */
function coverBox(fw: number, fh: number, aspect: number, margin = 1.08) {
  let bw = fw * margin;
  let bh = bw / aspect;
  if (bh < fh * margin) {
    bh = fh * margin;
    bw = bh * aspect;
  }
  return { x: (fw - bw) / 2, y: (fh - bh) / 2, w: bw, h: bh };
}

function done(el: HTMLElement, t: number): boolean {
  if (t >= 0.999) {
    el.style.clipPath = '';
    return true;
  }
  return false;
}

// ——— Relieves: ranuras en huso de RL-41 que se ensanchan ———
const slots = huso.slots.map((poly) => {
  // Misma orientación para todos los polígonos: la unión con nonzero no deja huecos
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    area += x1 * y2 - x2 * y1;
  }
  const pts = area < 0 ? [...poly].reverse() : poly;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  return { pts, cx };
});

export const revealHuso: Reveal = (el, t) => {
  if (done(el, t)) return;
  const [fw, fh] = sizeOf(el);
  const box = coverBox(fw, fh, huso.aspect, 1.25);
  const e = easeInOut(t);
  const kx = 1 + e * 9; // cada ranura se abre en horizontal desde su eje
  const ky = 1 + e * 1.6; // y el conjunto crece en vertical para cubrir esquinas
  const cy = box.y + box.h / 2;
  const d = slots
    .map(({ pts, cx }) => {
      const sx = box.x + cx * box.w;
      return (
        'M' +
        pts
          .map(([x, y]) => {
            const px = sx + (box.x + x * box.w - sx) * kx;
            const py = cy + (box.y + y * box.h - cy) * ky;
            return `${fmt(px)} ${fmt(py)}`;
          })
          .join(' L') +
        ' Z'
      );
    })
    .join(' ');
  el.style.clipPath = t <= 0 ? 'inset(50%)' : `path(nonzero, '${d}')`;
};

// ——— Láminas: planos verticales que llegan desde profundidades distintas ———
const DEPTHS = [-520, 380, -260, 560, -140, 300];

function ensurePlanes(el: HTMLElement, n: number): HTMLElement[] {
  let wrap = el.querySelector<HTMLElement>(':scope > .planes');
  const img = el.querySelector<HTMLImageElement>('img');
  // Solo con la imagen ya elegida y cargada (currentSrc): así los planos reutilizan
  // el mismo archivo AVIF/WebP y no piden el JPG de reserva.
  if (!img || !img.complete || !img.currentSrc) return [];
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'planes';
    wrap.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < n; i++) {
      const plane = document.createElement('div');
      plane.className = 'plane';
      plane.style.clipPath = `inset(0 ${fmt(100 - ((i + 1) * 100) / n)}% 0 ${fmt((i * 100) / n)}%)`;
      const copy = document.createElement('img');
      copy.alt = '';
      copy.decoding = 'async';
      plane.appendChild(copy);
      wrap.appendChild(plane);
    }
    el.appendChild(wrap);
  }
  const src = img.currentSrc;
  wrap.querySelectorAll('img').forEach((c) => {
    if (src && c.src !== src) c.src = src;
  });
  return Array.from(wrap.children) as HTMLElement[];
}

export const revealPlanos = (n = 6): Reveal => (el, t) => {
  const img = el.querySelector<HTMLElement>('picture, img');
  if (!img) return;
  // Antes de empezar, la imagen queda oculta sin crear todavía los planos
  if (t <= 0 && !el.querySelector(':scope > .planes')) {
    img.style.opacity = '0';
    return;
  }
  const planes = ensurePlanes(el, n);
  if (!planes.length) return;
  const finished = t >= 0.999;
  img.style.opacity = finished ? '' : '0';
  (planes[0].parentElement as HTMLElement).style.visibility = finished ? 'hidden' : '';
  planes.forEach((plane, i) => {
    const local = easeOut(span(t, i * (0.4 / n), 0.6 + i * (0.4 / n)));
    const z = DEPTHS[i % DEPTHS.length] * (1 - local);
    plane.style.transform = `translate3d(0, 0, ${fmt(z)}px)`;
    plane.style.opacity = String(Math.min(1, local * 2.5));
  });
};

// ——— Orfebrería: el trazo de un brazalete (RL-05) que se dibuja y se ensancha ———
const curve = trazo.path as [number, number][];

export const revealTrazo: Reveal = (el, t) => {
  if (done(el, t)) return;
  const [fw, fh] = sizeOf(el);
  const box = coverBox(fw, fh, trazo.aspect, 0.9);
  const drawn = easeInOut(span(t, 0, 0.55));
  const count = Math.max(2, Math.round(drawn * curve.length));
  const diag = Math.hypot(fw, fh);
  const r = diag * (0.025 + 0.75 * easeInOut(span(t, 0.35, 1)) ** 1.4);
  // Un pincel de círculos a lo largo del trazo: unión limpia con nonzero
  const step = Math.max(1, Math.floor(count / 70));
  let d = '';
  for (let i = 0; i < count; i += step) {
    const [nx, ny] = curve[i];
    const x = box.x + nx * box.w;
    const y = box.y + ny * box.h;
    d += `M${fmt(x - r)} ${fmt(y)} a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(2 * r)} 0 a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-2 * r)} 0 `;
  }
  el.style.clipPath = t <= 0 ? 'inset(50%)' : `path(nonzero, '${d}')`;
};

// ——— Luz: encendido por bandas horizontales de abajo arriba ———
export const revealBandas = (n = 10): Reveal => (el, t) => {
  const line = el.querySelector<HTMLElement>(':scope > .led-line');
  if (done(el, t)) {
    if (line) line.style.opacity = '0';
    return;
  }
  const [fw, fh] = sizeOf(el);
  const bh = fh / n;
  let d = '';
  let edge = fh;
  let flash = 0;
  for (let i = 0; i < n; i++) {
    const local = easeOut(span(t, (i / n) * 0.7, (i / n) * 0.7 + 0.3));
    if (local <= 0) continue;
    const bottom = fh - i * bh;
    const top = bottom - bh * local;
    d += `M0 ${fmt(bottom)} L${fmt(fw)} ${fmt(bottom)} L${fmt(fw)} ${fmt(top)} L0 ${fmt(top)} Z `;
    if (local < 1) {
      edge = top;
      flash = Math.max(flash, Math.sin(Math.PI * local));
    }
  }
  el.style.clipPath = d ? `path(nonzero, '${d}')` : 'inset(50%)';
  if (line) {
    line.style.transform = `translate3d(0, ${fmt(edge)}px, 0)`;
    line.style.opacity = String(flash);
  }
};

// ——— Revelados breves de las obras acompañantes ———
export const revealRanura: Reveal = (el, t) => {
  const e = easeOut(t);
  el.style.clipPath = t >= 0.999 ? '' : `inset(${fmt(50 * (1 - e))}% 0 ${fmt(50 * (1 - e))}% 0)`;
};

// El óvalo se dibuja con path(), como los demás revelados: con ellipse() o inset() la
// GPU estrena otro tipo de recorte a mitad del scroll y se nota un tirón.
export const revealOvalo: Reveal = (el, t) => {
  if (done(el, t)) return;
  const [fw, fh] = sizeOf(el);
  const e = easeOut(t);
  const rx = fmt(fw * 0.72 * e);
  const ry = fmt(fh * 0.72 * e);
  const w = fmt(fw * 1.44 * e);
  el.style.clipPath =
    e <= 0 ? 'inset(50%)' : `path(nonzero, 'M${fmt(fw * (0.5 - 0.72 * e))} ${fmt(fh / 2)} a${rx} ${ry} 0 1 0 ${w} 0 a${rx} ${ry} 0 1 0 -${w} 0 Z')`;
};

export const revelados = {
  huso: { estrella: revealHuso, acompanante: revealRanura },
  planos: { estrella: revealPlanos(6), acompanante: revealPlanos(3) },
  trazo: { estrella: revealTrazo, acompanante: revealOvalo },
  bandas: { estrella: revealBandas(10), acompanante: revealBandas(4) },
} as const;
