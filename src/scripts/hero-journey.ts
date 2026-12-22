// Viaje del hero: fotogramas reales de RL-26 pintados en un canvas con cámara.
//
// Tramos sobre el progreso p (0–1) del recorrido fijo (180 vh en escritorio, 145 en
// móvil). Se solapan: siempre hay algo moviéndose (ver SCENES).
//   encendido   de abajo arriba, desde el primer vh
//   cámara      avanza a la vez, hasta su límite de calidad
//   nombre      sube a su sitio, lámina a lámina, sobre las placas; luego el texto
//   resplandor  desenfoque progresivo + bloom azul hasta que todo es luz
//   sala        Noche → Pared
//
// Límite de calidad: la cámara nunca pinta con menos de 0,6 px de origen por px
// de dispositivo (DPR real). Lo que falta para «entrar» lo pone el resplandor.
import geometry from '../data/hero-geometry.json';
import { easeInOut, easeOut, initMotion, motionEnabled, ScrollTrigger, span } from './motion';

const MIN_SOURCE_PER_DEVICE_PX = 0.6;
const MAX_DEVICE_PER_SOURCE = 1 / MIN_SOURCE_PER_DEVICE_PX;
const SCENES = {
  encendido: [0, 0.27],
  camara: [0, 0.54],
  nombre: [0.44, 0.6],
  lados: [0.54, 0.62],
  texto: [0.54, 0.66],
  resplandor: [0.54, 0.79],
  sala: [0.77, 0.985],
} as const satisfies Record<string, readonly [number, number]>;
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
// Recorte cuadrado de los fotogramas de móvil: la misma cuenta que scripts/frames.mjs
const endBox = geometry.boxes[SRC_FRAMES - 1];
const CROP_LEFT = Math.round(((endBox[0] + endBox[2]) / 2) * SRC_W - SRC_H / 2);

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
      // Repintar si este fotograma está más cerca del pedido que el que hay en pantalla
      if (Math.abs(k - frameIndex) < Math.abs(drawnIndex - frameIndex)) markDirty();
    } finally {
      decoding.delete(k);
    }
  }

  /** Descarga todos los fotogramas con un grupo fijo de peticiones, sin pausas. */
  async function loadAll() {
    const queue = [...order];
    const worker = async () => {
      for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
        try {
          await fetchFrame(k);
        } catch {
          continue; // sin este fotograma se pinta un vecino
        }
        if (drawnIndex < 0 || Math.abs(k - frameIndex) < Math.abs(drawnIndex - frameIndex)) decode(k);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
  }

  /**
   * Índice del fotograma decodificado más cercano a k (-1 si no hay). De paso pide
   * decodificar k y los siguientes según la dirección y la velocidad del scroll.
   */
  let lastWanted = 0;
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
  let frameIndex = 0; // fotograma que corresponde al scroll
  let drawnIndex = -1; // fotograma que hay pintado (el más cercano disponible)

  function camera(p: number) {
    const sF = baseScale();
    const travel = easeInOut(span(p, ...SCENES.camara));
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
    return { scale, ox: sx - fx * scale, oy: sy - fy * scale, travel, box };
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
  let lastDensity = Infinity;
  let minDensity = Infinity;

  function requestRender() {
    if (!raf) raf = requestAnimationFrame(render);
  }

  /**
   * Pinta la escena del progreso p y devuelve la densidad: px de origen por px de
   * dispositivo.
   */
  function paint(
    c: CanvasRenderingContext2D,
    p: number,
    cam: ReturnType<typeof camera>,
    bmp: ImageBitmap | undefined,
    drawn: number,
  ): number {
    const cw = c.canvas.width;
    const ch = c.canvas.height;
    const d = dpr;
    let density = Infinity;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, cw, ch);
    if (bmp) {
      // Si se pinta un vecino, se encuadra para que la pieza quede donde y del tamaño
      // que le toca (el vídeo es un zoom continuo): la carga no produce saltos.
      const from = boxOf(drawn);
      const scale = Math.min((cam.scale * cam.box.w) / from.w, sEnd);
      const ox = cam.ox + cam.box.cx * cam.scale - from.cx * scale;
      const oy = cam.oy + cam.box.cy * cam.scale - from.cy * scale;
      density = 1 / (scale * (window.devicePixelRatio || 1));
      c.setTransform(d * scale, 0, 0, d * scale, d * ox, d * oy);
      // Filtro normal, no 'high': la ampliación máxima es 1,67× y 'high' cuesta un tirón
      // de ~100 ms al pasar de reducir a ampliar
      c.drawImage(bmp, 0, 0, set.width, set.height);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }

    // Encendido de abajo arriba: frente de luz que sube; por encima, penumbra
    // (el frente recorre la pieza, no la pantalla: empieza a verse con el primer vh)
    const on = span(p, ...SCENES.encendido);
    const pieceTop = d * (cam.oy + cam.box.y0 * cam.scale);
    const pieceH = d * cam.box.h * cam.scale;
    const band = pieceH * 0.6;
    const front = pieceTop + pieceH + band - on * (pieceH + 2 * band);
    const g = c.createLinearGradient(0, front - band, 0, front);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    if (on < 1) {
      c.globalCompositeOperation = 'saturation';
      const gs = c.createLinearGradient(0, front - band, 0, front);
      gs.addColorStop(0, 'rgba(128,128,128,0.88)');
      gs.addColorStop(1, 'rgba(128,128,128,0)');
      c.fillStyle = gs;
      c.fillRect(0, 0, cw, ch);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = g;
      c.fillRect(0, 0, cw, ch);
    }

    // Resplandor: desenfoque (cadena 1/8 → 1/32) + bloom aditivo + campo azul
    const glow = easeInOut(span(p, ...SCENES.resplandor));
    if (glow > 0) {
      actxA.globalCompositeOperation = 'copy';
      actxA.drawImage(c.canvas, 0, 0, blurA.width, blurA.height);
      actxB.globalCompositeOperation = 'copy';
      actxB.drawImage(blurA, 0, 0, blurB.width, blurB.height);
      c.imageSmoothingEnabled = true;
      c.globalAlpha = Math.min(1, glow * 1.4);
      c.drawImage(blurA, 0, 0, cw, ch);
      c.globalAlpha = glow;
      c.drawImage(blurB, 0, 0, cw, ch);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = glow * 0.55;
      c.drawImage(blurB, 0, 0, cw, ch);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = glow ** 1.6 * 0.82;
      c.fillStyle = LED;
      c.fillRect(0, 0, cw, ch);
      c.globalAlpha = 1;
    }
    return density;
  }

  /** Pinta ya, en el mismo fotograma en el que cambia el scroll. */
  function renderNow() {
    if (raf) cancelAnimationFrame(raf);
    dirty = true;
    render();
  }

  function render() {
    raf = 0;
    if (!dirty) return;
    dirty = false;
    const p = progress;

    frameIndex = Math.round(span(p, ...SCENES.camara) * (set.count - 1));
    const drawn = frameFor(frameIndex);
    const bmp = bitmaps.get(drawn);
    const cam = camera(p);

    if (bmp) {
      // Primer fotograma disponible: el canvas sustituye al póster
      if (canvas.style.visibility !== 'visible') {
        canvas.style.visibility = 'visible';
        poster.style.visibility = 'hidden';
      }
      drawnIndex = drawn;
    }
    lastDensity = paint(ctx, p, cam, bmp, drawn);

    // Ligera perspectiva al entrar (transform del elemento: solo compositor)
    const tilt = 4 * (1 - cam.travel);
    canvas.style.transform = `perspective(1400px) rotateY(${tilt.toFixed(2)}deg) scale(${(1 + tilt * 0.012).toFixed(4)})`;

    // Nombre: cada lámina sube a su sitio con un pequeño escalonado
    const nameP = span(p, ...SCENES.nombre);
    lightSlats.forEach((el, i) => {
      const local = easeOut(span(nameP, i * 0.08, i * 0.08 + 0.6));
      const y = `translate3d(0, ${((1 - local) * 135).toFixed(2)}%, 0)`;
      el.style.transform = y;
      darkSlats[i].style.transform = y;
    });
    const side = easeOut(span(p, ...SCENES.lados));
    nameFirst.style.opacity = nameLast.style.opacity = String(side);

    // Texto y pista
    copy.style.opacity = String(easeOut(span(p, ...SCENES.texto)));
    hint.style.opacity = String(1 - span(p, 0, 0.04));

    // Luces de sala
    const lights = easeInOut(span(p, ...SCENES.sala));
    sala.style.opacity = String(lights);
    // La tinta cambia cuando el fondo cruza el punto medio de contraste, no a la vez que
    // él: así el nombre y el texto se leen durante toda la transición
    const inked = span(lights, 0.24, 0.4);
    nameDark.style.opacity = String(inked);
    nameLight.style.opacity = String(1 - inked);
    const ink = mix(PARED, GRAFITO, inked);
    nameFirst.style.color = nameLast.style.color = copy.style.color = ink;
    // 'sala': tinta oscura todavía sin fondo, mientras la sala termina de encenderse
    hero.dataset.headerTone = lights > 0.95 ? 'light' : lights > 0.32 ? 'sala' : 'over';

    if (debug) {
      const density = lastDensity;
      minDensity = Math.min(minDensity, density);
      (window as any).__heroDebug = { p, frameIndex, density, minDensity, maxZoom, scale: cam.scale };
    }
  }

  // ——— Arranque ———
  resize();
  // Los fotogramas se piden en cuanto el póster (el LCP) está pintado, sin esperar al
  // resto de la página, o antes si el usuario ya hace scroll.
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    loadAll();
  };
  const posterImg = poster.querySelector('img')!;
  posterImg.decode().catch(() => {}).then(() => requestAnimationFrame(() => setTimeout(start, 0)));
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
      renderNow();
    },
    onRefresh: (self) => {
      progress = self.progress;
      markDirty();
    },
  });
}
