// Viaje del hero: fotogramas reales de RL-26 pintados en un canvas con cámara.
//
// Tramos sobre el progreso p (0–1) del recorrido fijo (290 vh en escritorio):
//   0.00–0.10  Penumbra: pieza casi apagada, fotogramas 0→20 %
//   0.10–0.35  Encendido de abajo arriba (brillo y saturación), la cámara arranca
//   0.35–0.55  Entrar: fotogramas hasta el final, cámara hasta su límite de calidad
//   0.55–0.68  El nombre sube a su sitio, lámina a lámina, sobre las placas
//   0.60–0.80  Resplandor: desenfoque progresivo + bloom azul hasta que todo es luz
//   0.66–0.74  Aparece el texto
//   0.86–1.00  Luces de sala: Noche → Pared
//
// Límite de calidad: la cámara nunca pinta con menos de 0,6 px de origen por px
// de dispositivo (DPR real). Lo que falta para «entrar» lo pone el resplandor.
import geometry from '../data/hero-geometry.json';
import { easeInOut, easeOut, initMotion, motionEnabled, piecewise, ScrollTrigger, span } from './motion';

const MIN_SOURCE_PER_DEVICE_PX = 0.6;
const MAX_DEVICE_PER_SOURCE = 1 / MIN_SOURCE_PER_DEVICE_PX;
const NAME_PLATES = 6;
const PARED: [number, number, number] = [232, 233, 229];
const GRAFITO: [number, number, number] = [27, 28, 32];
const LED = 'rgb(43, 71, 232)';

type FrameSet = {
  count: number;
  width: number;
  height: number;
  dir: string;
  /** Recorte del fotograma original (móvil) para convertir la geometría. */
  crop?: { left: number; top: number; width: number; height: number };
};

const SRC_W = geometry.source.width;
const SRC_H = geometry.source.height;
const SRC_FRAMES = geometry.source.frames;

const mix = (a: number[], b: number[], t: number) =>
  `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;

export function initHeroJourney(): void {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (!hero || !motionEnabled()) return;
  initMotion();

  const stage = hero.querySelector<HTMLElement>('.hero-stage')!;
  const canvas = hero.querySelector<HTMLCanvasElement>('.hero-canvas')!;
  const poster = hero.querySelector<HTMLElement>('.poster-inicio')!;
  const sala = hero.querySelector<HTMLElement>('.hero-sala')!;
  const nameBox = hero.querySelector<HTMLElement>('[data-hero-name]')!;
  const nameFirst = nameBox.querySelector<HTMLElement>('.name-first')!;
  const nameLast = nameBox.querySelector<HTMLElement>('.name-last')!;
  const nameDark = nameBox.querySelector<HTMLElement>('.name-dark')!;
  const nameLight = nameBox.querySelector<HTMLElement>('.name-light')!;
  const lightSlats = Array.from(nameBox.querySelectorAll<HTMLElement>('.name-light .slat-text'));
  const darkSlats = Array.from(nameBox.querySelectorAll<HTMLElement>('.name-dark .slat-text'));
  const ghost = nameBox.querySelector<HTMLElement>('.name-light .slatname-ghost')!;
  const copy = hero.querySelector<HTMLElement>('[data-hero-copy]')!;
  const hint = hero.querySelector<HTMLElement>('[data-hero-hint]')!;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const debug = new URLSearchParams(location.search).has('debug-hero');

  // ——— Conjunto de fotogramas según el viewport ———
  const mobile = window.matchMedia('(max-width: 767px)').matches;
  const set: FrameSet = mobile
    ? { count: 60, width: 960, height: 960, dir: '/frames/hero/960/', crop: { left: 413, top: 0, width: 1080, height: 1080 } }
    : { count: 120, width: SRC_W, height: SRC_H, dir: '/frames/hero/1920/' };
  const url = (k: number) => `${set.dir}${String(k).padStart(3, '0')}.webp`;

  // Geometría convertida a px del conjunto de fotogramas
  const toSet = (x: number, y: number): [number, number] => {
    const px = x * SRC_W;
    const py = y * SRC_H;
    if (!set.crop) return [px, py];
    const s = set.width / set.crop.width;
    return [(px - set.crop.left) * s, (py - set.crop.top) * s];
  };
  const boxOf = (k: number) => {
    const b = geometry.boxes[Math.round((k * (SRC_FRAMES - 1)) / (set.count - 1))];
    const [x0, y0] = toSet(b[0], b[1]);
    const [x1, y1] = toSet(b[2], b[3]);
    return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };
  const pitchSrc = toSet(geometry.lastFrame.pitch, 0)[0] - toSet(0, 0)[0];
  const jointsSrc = geometry.lastFrame.joints.map((j) => toSet(j, 0)[0]);
  const lastBox = boxOf(set.count - 1);
  const b0 = geometry.boxes[0];
  // Origen del escalado del póster en escritorio (= --fx/--fy, fracción del contenedor)
  const focus0 = { x: (b0[0] + b0[2]) / 2, y: (b0[1] + b0[3]) / 2 };
  // Punto al que mira la cámara al final: centro de la onda de luz
  const focusEnd = { x: lastBox.cx, y: lastBox.y0 + lastBox.h * 0.62 };

  // ——— Carga progresiva: blobs codificados en memoria, bitmaps en una LRU ———
  const blobs: (Blob | undefined)[] = new Array(set.count);
  const bitmaps = new Map<number, ImageBitmap>();
  const decoding = new Set<number>();
  const LRU = mobile ? 12 : 12;
  const order: number[] = [];
  for (let k = 0; k < set.count; k += 8) order.push(k);
  if (!order.includes(set.count - 1)) order.push(set.count - 1);
  for (let k = 0; k < set.count; k++) if (!order.includes(k)) order.push(k);

  let dirty = true;
  const markDirty = () => {
    dirty = true;
    requestRender();
  };

  async function fetchFrame(k: number) {
    if (blobs[k]) return;
    const res = await fetch(url(k));
    blobs[k] = await res.blob();
  }

  async function decode(k: number) {
    if (bitmaps.has(k) || decoding.has(k) || !blobs[k]) return;
    decoding.add(k);
    try {
      const bmp = await createImageBitmap(blobs[k]!);
      bitmaps.set(k, bmp);
      while (bitmaps.size > LRU) {
        // Descartar el bitmap más lejano al fotograma actual
        let far = -1;
        let farD = -1;
        for (const key of bitmaps.keys()) {
          const d = Math.abs(key - frameIndex);
          if (d > farD) [far, farD] = [key, d];
        }
        bitmaps.get(far)?.close();
        bitmaps.delete(far);
      }
      if (Math.abs(k - frameIndex) <= 1) markDirty();
    } finally {
      decoding.delete(k);
    }
  }

  async function loadAll() {
    // Primera pasada (1 de cada 8) en paralelo limitado; el resto, en ratos libres
    const first = order.slice(0, Math.ceil(set.count / 8) + 1);
    await Promise.all(first.map((k) => fetchFrame(k).then(() => k === 0 && decode(0))));
    markDirty();
    const rest = order.slice(first.length);
    const idle = (cb: () => void) =>
      'requestIdleCallback' in window ? (window as any).requestIdleCallback(cb, { timeout: 400 }) : setTimeout(cb, 60);
    let i = 0;
    const next = () => {
      const batch = rest.slice(i, i + 6);
      i += 6;
      if (!batch.length) return;
      Promise.all(batch.map(fetchFrame)).then(() => idle(next));
    };
    idle(next);
  }

  /** Fotograma disponible más cercano (decodificado) y pide los vecinos. */
  function frameFor(k: number): ImageBitmap | undefined {
    for (const n of [k, k + 1, k - 1, k + 2]) if (n >= 0 && n < set.count) decode(n);
    if (bitmaps.has(k)) return bitmaps.get(k);
    let best: ImageBitmap | undefined;
    let bestD = Infinity;
    for (const [key, bmp] of bitmaps) {
      const d = Math.abs(key - k);
      if (d < bestD) [best, bestD] = [bmp, d];
    }
    // Si no hay nada decodificado cerca, decodificar el blob cargado más cercano
    if (bestD > 2) {
      let nearest = -1;
      let nd = Infinity;
      blobs.forEach((b, key) => {
        if (b && Math.abs(key - k) < nd) [nearest, nd] = [key, Math.abs(key - k)];
      });
      if (nearest >= 0) decode(nearest);
    }
    return best;
  }

  // ——— Tamaño del canvas ———
  const desiredZoom = mobile ? 2.0 : 2.4;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let sStart = 1;
  let sEnd = 1;
  let maxZoom = 1;
  const blurA = document.createElement('canvas');
  const blurB = document.createElement('canvas');
  const actxA = blurA.getContext('2d')!;
  const actxB = blurB.getContext('2d')!;

  function baseScale() {
    // CSS px por px de origen del encuadre del póster (cover en escritorio, contain en móvil)
    return mobile ? (0.94 * w) / set.width : Math.max(w / set.width, h / set.height);
  }

  function resize() {
    w = stage.clientWidth;
    h = stage.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w * dpr > 2560) dpr = 2560 / w;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    blurA.width = Math.max(1, Math.round(canvas.width / 8));
    blurA.height = Math.max(1, Math.round(canvas.height / 8));
    blurB.width = Math.max(1, Math.round(canvas.width / 32));
    blurB.height = Math.max(1, Math.round(canvas.height / 32));
    // El límite se calcula con el DPR real del dispositivo, no con el recortado
    const realDpr = window.devicePixelRatio || 1;
    // Escala final: la deseada, recortada al límite de calidad. La inicial se aleja lo
    // necesario para que haya acercamiento aunque el encuadre ya esté en el límite
    // (mismo cálculo que el script inline del póster, que fija --hero-r).
    const sF = baseScale();
    const sLimit = MAX_DEVICE_PER_SOURCE / realDpr;
    sEnd = Math.min(sF * desiredZoom, sLimit);
    sStart = Math.min(sF, sEnd / 1.5);
    maxZoom = sEnd / sStart;
    layoutName();
    markDirty();
  }

  // ——— Cámara ———
  let frameIndex = 0;

  function camera(p: number) {
    const sF = baseScale();
    const travel = easeInOut(span(p, 0.12, 0.55));
    const scale = sStart + (sEnd - sStart) * travel;
    const box = boxOf(frameIndex);
    // Encuadre de partida: el del póster (object-position en el centro de la pieza
    // en escritorio; imagen centrada en móvil), reducido por r = sStart/sF alrededor
    // del mismo origen que usa el póster. Después, el foco va al centro.
    const startX = mobile ? (w - set.width * sF) / 2 : (w - set.width * sF) * (box.cx / set.width);
    const startY = mobile ? (h - set.height * sF) / 2 : (h - set.height * sF) * (box.cy / set.height);
    const fx = box.cx + (focusEnd.x - box.cx) * travel;
    const fy = box.cy + (focusEnd.y - box.cy) * travel;
    const r = sStart / sF;
    const origin = mobile ? { x: w / 2, y: h / 2 } : { x: focus0.x * w, y: focus0.y * h };
    const framed = { x: startX + fx * sF, y: startY + fy * sF };
    const screenStart = { x: origin.x + (framed.x - origin.x) * r, y: origin.y + (framed.y - origin.y) * r };
    const sx = screenStart.x + (w / 2 - screenStart.x) * travel;
    const sy = screenStart.y + (h / 2 - screenStart.y) * travel;
    return { scale, ox: sx - fx * scale, oy: sy - fy * scale, travel };
  }

  // Cámara final, para colocar el nombre sobre las placas
  function finalCamera() {
    const saved = frameIndex;
    frameIndex = set.count - 1;
    const cam = camera(1);
    frameIndex = saved;
    return cam;
  }

  // ——— Nombre alineado con las placas ———
  function layoutName() {
    const cam = finalCamera();
    const pitch = pitchSrc * cam.scale;
    // Tamaño de letra para que «Laverde» mida exactamente 6 placas
    nameBox.style.fontSize = '100px';
    const ghostW = ghost.getBoundingClientRect().width || 564;
    const size = (100 * NAME_PLATES * pitch) / ghostW;
    nameBox.style.fontSize = `${size.toFixed(2)}px`;
    // Junta de partida: la más cercana a dejar el nombre centrado
    const screenJoints = jointsSrc.map((x) => cam.ox + x * cam.scale);
    const ideal = w / 2 - (NAME_PLATES * pitch) / 2;
    let left = screenJoints.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a), screenJoints[0]);
    left = Math.min(Math.max(left, 12), w - NAME_PLATES * pitch - 12);
    const top = h * 0.42 - size * 0.6;
    nameBox.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
    nameBox.setAttribute('data-ready', '');
  }

  // ——— Pintado ———
  let progress = 0;
  let raf = 0;
  let minDensity = Infinity;

  function requestRender() {
    if (!raf) raf = requestAnimationFrame(render);
  }

  function render() {
    raf = 0;
    if (!dirty) return;
    dirty = false;
    const p = progress;

    // Fotograma: 0→20 % en la penumbra, →50 % al encender, →final al entrar
    frameIndex = Math.round(piecewise([[0, 0], [0.1, 0.17], [0.35, 0.42], [0.55, 1]], p) * (set.count - 1));
    const bmp = frameFor(frameIndex);
    const cam = camera(p);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (bmp) {
      // Primer fotograma disponible: el canvas sustituye al póster
      if (canvas.style.visibility !== 'visible') {
        canvas.style.visibility = 'visible';
        poster.style.visibility = 'hidden';
      }
      ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale, dpr * cam.ox, dpr * cam.oy);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, set.width, set.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    // Encendido de abajo arriba: frente de luz que sube; por encima, penumbra
    const on = easeInOut(span(p, 0.1, 0.35));
    const band = canvas.height * 0.3;
    const front = canvas.height + band - on * (canvas.height + 2 * band);
    const g = ctx.createLinearGradient(0, front - band, 0, front);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    if (on < 1) {
      ctx.globalCompositeOperation = 'saturation';
      const gs = ctx.createLinearGradient(0, front - band, 0, front);
      gs.addColorStop(0, 'rgba(128,128,128,0.88)');
      gs.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = gs;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Resplandor: desenfoque (cadena 1/8 → 1/32) + bloom aditivo + campo azul
    const glow = easeInOut(span(p, 0.6, 0.8));
    if (glow > 0) {
      actxA.globalCompositeOperation = 'copy';
      actxA.drawImage(canvas, 0, 0, blurA.width, blurA.height);
      actxB.globalCompositeOperation = 'copy';
      actxB.drawImage(blurA, 0, 0, blurB.width, blurB.height);
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = Math.min(1, glow * 1.4);
      ctx.drawImage(blurA, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = glow;
      ctx.drawImage(blurB, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = glow * 0.55;
      ctx.drawImage(blurB, 0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = glow ** 1.6 * 0.82;
      ctx.fillStyle = LED;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }

    // Ligera perspectiva al entrar (transform del elemento: solo compositor)
    const tilt = 4 * (1 - cam.travel);
    canvas.style.transform = `perspective(1400px) rotateY(${tilt.toFixed(2)}deg) scale(${(1 + tilt * 0.012).toFixed(4)})`;

    // Nombre: cada lámina sube a su sitio con un pequeño escalonado
    const nameP = span(p, 0.55, 0.68);
    lightSlats.forEach((el, i) => {
      const local = easeOut(span(nameP, i * 0.08, i * 0.08 + 0.6));
      const y = `translate3d(0, ${((1 - local) * 105).toFixed(2)}%, 0)`;
      el.style.transform = y;
      darkSlats[i].style.transform = y;
    });
    const side = easeOut(span(p, 0.63, 0.7));
    nameFirst.style.opacity = nameLast.style.opacity = String(side);

    // Texto y pista
    copy.style.opacity = String(easeOut(span(p, 0.66, 0.74)));
    hint.style.opacity = String(1 - span(p, 0, 0.04));

    // Luces de sala
    const lights = easeInOut(span(p, 0.86, 1));
    sala.style.opacity = String(lights);
    nameDark.style.opacity = String(lights);
    nameLight.style.opacity = String(1 - lights);
    const ink = mix(PARED, GRAFITO, lights);
    nameFirst.style.color = nameLast.style.color = copy.style.color = ink;
    hero.dataset.headerTone = lights > 0.5 ? 'light' : 'over';

    if (debug) {
      const density = 1 / (cam.scale * (window.devicePixelRatio || 1));
      minDensity = Math.min(minDensity, density);
      (window as any).__heroDebug = { p, frameIndex, density, minDensity, maxZoom, scale: cam.scale };
    }
  }

  // ——— Arranque ———
  resize();
  // Los fotogramas esperan a que la página termine de cargar (el póster es el LCP),
  // salvo que el usuario empiece a hacer scroll antes.
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    loadAll();
  };
  if (document.readyState === 'complete') setTimeout(start, 200);
  else window.addEventListener('load', () => setTimeout(start, 200), { once: true });
  window.addEventListener('scroll', start, { once: true, passive: true });
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 120);
  });
  document.fonts?.ready.then(layoutName);

  ScrollTrigger.create({
    trigger: hero,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => {
      progress = self.progress;
      markDirty();
    },
    onRefresh: (self) => {
      progress = self.progress;
      markDirty();
    },
  });
}
