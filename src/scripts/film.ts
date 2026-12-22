// Película de RL-26: fotogramas reales del vídeo pintados en un canvas con cámara.
// La usan el hero (acercarse a la pieza) y el cierre de la portada (salir de ella).
// La descarga y la caché de fotogramas son únicas: cada archivo se pide una sola vez.
//
// Límite de calidad: la cámara nunca pinta con menos de 0,6 px de origen por px
// de dispositivo (DPR real). Lo que falta para «entrar» lo pone el resplandor.
import geometry from '../data/hero-geometry.json';
import { easeInOut } from './motion';

const MIN_SOURCE_PER_DEVICE_PX = 0.6;
const MAX_DEVICE_PER_SOURCE = 1 / MIN_SOURCE_PER_DEVICE_PX;
const LED = 'rgb(43, 71, 232)';
const NOCHE = 'rgb(5, 7, 15)';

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
// Recorte cuadrado de los fotogramas de móvil: la misma cuenta que scripts/frames.mjs
const endBox = geometry.boxes[SRC_FRAMES - 1];
const CROP_LEFT = Math.round(((endBox[0] + endBox[2]) / 2) * SRC_W - SRC_H / 2);

// ——— Conjunto de fotogramas según el viewport ———
const mobile = window.matchMedia('(max-width: 767px)').matches;
const set: FrameSet = mobile
  ? { count: 60, width: 960, height: 960, dir: '/frames/hero/960/', crop: { left: CROP_LEFT, top: 0, width: SRC_H, height: SRC_H } }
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
const lastBox = boxOf(set.count - 1);
const b0 = geometry.boxes[0];
// Origen del escalado del póster en escritorio (= --fx/--fy, fracción del contenedor)
const focus0 = { x: (b0[0] + b0[2]) / 2, y: (b0[1] + b0[3]) / 2 };
// Punto al que mira la cámara al final: centro de la onda de luz
const focusEnd = { x: lastBox.cx, y: lastBox.y0 + lastBox.h * 0.62 };

/** Paso y posición de las juntas de las placas en el último fotograma, en sus px. */
export const plates = {
  pitch: toSet(geometry.lastFrame.pitch, 0)[0] - toSet(0, 0)[0],
  joints: geometry.lastFrame.joints.map((j) => toSet(j, 0)[0]),
};
export const lastFrame = set.count - 1;

// ——— Carga progresiva (única): blobs codificados en memoria, bitmaps en una LRU ———
type Viewer = { wanted: number; drawn: number; refresh: () => void };
const blobs: (Blob | undefined)[] = new Array(set.count);
const bitmaps = new Map<number, ImageBitmap>();
const decoding = new Set<number>();
const LRU = 12;
let active: Viewer | null = null; // la escena que pintó la última vez
let lastWanted = 0;

// Orden de descarga por pasadas, para que siempre haya un vecino cercano: 1 de cada
// 8 y 1 de cada 4 en todo el viaje, las primeras escenas completas y luego el resto.
const order = [
  ...new Set([
    ...Array.from({ length: Math.ceil(set.count / 8) }, (_, i) => i * 8),
    set.count - 1,
    ...Array.from({ length: Math.ceil(set.count / 4) }, (_, i) => i * 4),
    ...Array.from({ length: Math.ceil(set.count / 2) }, (_, i) => i),
    ...Array.from({ length: Math.ceil(set.count / 2) }, (_, i) => i * 2),
    ...Array.from({ length: set.count }, (_, i) => i),
  ]),
];

const closer = (k: number) => !active || active.drawn < 0 || Math.abs(k - active.wanted) < Math.abs(active.drawn - active.wanted);

async function decode(k: number) {
  if (bitmaps.has(k) || decoding.has(k) || !blobs[k]) return;
  decoding.add(k);
  try {
    bitmaps.set(k, await createImageBitmap(blobs[k]!));
    while (bitmaps.size > LRU) {
      // Descartar el bitmap más lejano al fotograma actual
      let far = -1;
      let farD = -1;
      for (const key of bitmaps.keys()) {
        const d = Math.abs(key - (active?.wanted ?? 0));
        if (d > farD) [far, farD] = [key, d];
      }
      bitmaps.get(far)?.close();
      bitmaps.delete(far);
    }
    // Repintar si este fotograma está más cerca del pedido que el que hay en pantalla
    if (closer(k)) active?.refresh();
  } finally {
    decoding.delete(k);
  }
}

let started = false;
/** Descarga todos los fotogramas con un grupo fijo de peticiones, sin pausas (una vez). */
export function loadFrames(): void {
  if (started) return;
  started = true;
  const queue = [...order];
  const worker = async () => {
    for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
      try {
        const res = await fetch(url(k));
        if (!res.ok) continue;
        blobs[k] = await res.blob();
      } catch {
        continue; // sin este fotograma se pinta un vecino
      }
      if (closer(k)) decode(k);
    }
  };
  for (let i = 0; i < 8; i++) worker();
}

/**
 * Índice del fotograma decodificado más cercano a k (-1 si no hay). De paso pide
 * decodificar k y los siguientes según la dirección y la velocidad del scroll.
 */
function frameFor(k: number): number {
  const step = k - lastWanted || 1;
  lastWanted = k;
  for (const n of [k, k + step, k + 2 * step, k + Math.sign(step), k + 3 * step]) {
    if (n < 0 || n >= set.count) continue;
    if (blobs[n]) decode(n);
    else {
      // Aún no ha llegado: preparar el descargado más cercano
      let near = -1;
      for (let d = 1; d < 9 && near < 0; d++) near = blobs[n - d] ? n - d : blobs[n + d] ? n + d : -1;
      if (near >= 0) decode(near);
    }
  }
  let best = -1;
  for (const key of bitmaps.keys()) if (best < 0 || Math.abs(key - k) < Math.abs(best - k)) best = key;
  return best;
}

export interface Shot {
  /** Recorrido de la cámara, lineal: 0 = pieza entera, 1 = dentro de las placas. */
  cam: number;
  /** Encendido de abajo arriba: 0 = penumbra, 1 = encendida. */
  on: number;
  /** Resplandor (desenfoque + bloom): 0–1. */
  glow: number;
}

export interface FilmOptions {
  /** Llamar cuando haya un fotograma mejor que el pintado. */
  refresh: () => void;
  /** Primer fotograma (el póster) para pintar mientras no haya llegado ninguno. */
  fallback?: HTMLImageElement;
  /** Sube el negro del vídeo a Noche, para fundirse con la sala oscura. */
  floor?: boolean;
}

/** Una pantalla de la película: tamaño, cámara y pintado sobre un canvas. */
export function createFilm(stage: HTMLElement, canvas: HTMLCanvasElement, { refresh, fallback, floor = false }: FilmOptions) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const blurA = document.createElement('canvas');
  const blurB = document.createElement('canvas');
  const ctxA = blurA.getContext('2d')!;
  const ctxB = blurB.getContext('2d')!;
  const viewer: Viewer = { wanted: 0, drawn: -1, refresh };
  const desiredZoom = mobile ? 2.0 : 2.4;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let sStart = 1;
  let sEnd = 1;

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
    sEnd = Math.min(sF * desiredZoom, MAX_DEVICE_PER_SOURCE / realDpr);
    sStart = Math.min(sF, sEnd / 1.5);
  }

  function camera(cam: number, frame: number) {
    const sF = baseScale();
    const travel = easeInOut(cam);
    const scale = sStart + (sEnd - sStart) * travel;
    const box = boxOf(frame);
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
    return { scale, ox: sx - fx * scale, oy: sy - fy * scale, travel, box };
  }

  /** Pinta un plano. Devuelve la densidad (px de origen por px de dispositivo). */
  function paint({ cam: camP, on, glow }: Shot) {
    active = viewer;
    viewer.wanted = Math.round(camP * (set.count - 1));
    let drawn = frameFor(viewer.wanted);
    let bmp: CanvasImageSource | undefined = bitmaps.get(drawn);
    if (!bmp && fallback?.complete && fallback.naturalWidth) {
      drawn = 0;
      bmp = fallback;
    }
    const cam = camera(camP, viewer.wanted);
    const c = ctx;
    const cw = canvas.width;
    const ch = canvas.height;
    let density = Infinity;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, cw, ch);
    if (bmp) {
      viewer.drawn = drawn;
      // Si se pinta un vecino, se encuadra para que la pieza quede donde y del tamaño
      // que le toca (el vídeo es un zoom continuo): la carga no produce saltos.
      const from = boxOf(drawn);
      const scale = Math.min((cam.scale * cam.box.w) / from.w, sEnd);
      const ox = cam.ox + cam.box.cx * cam.scale - from.cx * scale;
      const oy = cam.oy + cam.box.cy * cam.scale - from.cy * scale;
      density = 1 / (scale * (window.devicePixelRatio || 1));
      c.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
      // Filtro normal, no 'high': la ampliación máxima es 1,67× y 'high' cuesta un tirón
      // de ~100 ms al pasar de reducir a ampliar
      c.drawImage(bmp, 0, 0, set.width, set.height);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }

    // Encendido de abajo arriba: frente de luz que sube; por encima, penumbra
    // (el frente recorre la pieza, no la pantalla: empieza a verse con el primer vh)
    if (on < 1) {
      const pieceTop = dpr * (cam.oy + cam.box.y0 * cam.scale);
      const pieceH = dpr * cam.box.h * cam.scale;
      const band = pieceH * 0.6;
      const front = pieceTop + pieceH + band - on * (pieceH + 2 * band);
      c.globalCompositeOperation = 'saturation';
      const gs = c.createLinearGradient(0, front - band, 0, front);
      gs.addColorStop(0, 'rgba(128,128,128,0.88)');
      gs.addColorStop(1, 'rgba(128,128,128,0)');
      c.fillStyle = gs;
      c.fillRect(0, 0, cw, ch);
      c.globalCompositeOperation = 'source-over';
      const g = c.createLinearGradient(0, front - band, 0, front);
      g.addColorStop(0, 'rgba(0,0,0,0.72)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, cw, ch);
    }

    // Resplandor: desenfoque (cadena 1/8 → 1/32) + bloom aditivo + campo azul
    if (glow > 0) {
      ctxA.globalCompositeOperation = 'copy';
      ctxA.drawImage(canvas, 0, 0, blurA.width, blurA.height);
      ctxB.globalCompositeOperation = 'copy';
      ctxB.drawImage(blurA, 0, 0, blurB.width, blurB.height);
      c.imageSmoothingEnabled = true;
      c.globalAlpha = Math.min(1, glow * 1.4);
      c.drawImage(blurA, 0, 0, cw, ch);
      c.globalAlpha = glow;
      c.drawImage(blurB, 0, 0, cw, ch);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = glow * 0.55;
      c.drawImage(blurB, 0, 0, cw, ch);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = glow ** 1.6 * 0.93;
      c.fillStyle = LED;
      c.fillRect(0, 0, cw, ch);
      c.globalAlpha = 1;
    }
    if (floor) {
      c.globalCompositeOperation = 'lighten';
      c.fillStyle = NOCHE;
      c.fillRect(0, 0, cw, ch);
      c.globalCompositeOperation = 'source-over';
    }

    // Ligera perspectiva al alejarse (transform del elemento: solo compositor)
    const tilt = 4 * (1 - cam.travel);
    canvas.style.transform = `perspective(1400px) rotateY(${tilt.toFixed(2)}deg) scale(${(1 + tilt * 0.012).toFixed(4)})`;
    return { ready: !!bmp, density, frame: viewer.wanted, scale: cam.scale };
  }

  return {
    resize,
    paint,
    size: () => ({ w, h }),
    /** Cámara al final del viaje, para colocar el nombre sobre las placas. */
    finalCamera: () => camera(1, set.count - 1),
    maxZoom: () => sEnd / sStart,
  };
}
