// Texturas de la galería 3D, generadas en build a partir de las fotos. La pieza no se toca:
// solo niveles (el gris del fondo baja a negro) y el borde de la foto disuelto.
import path from 'node:path';
import sharp from 'sharp';
import type { Montaje } from '../data/galeria';
import { archivoDe } from './fondo';
import type { Obra } from './obras';

const W = 800;
const H = 600;
const suave = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Foto lista para sumarse a la sala: fondo a negro y bordes disueltos. */
async function encendida(obra: Obra, m: Montaje): Promise<Buffer> {
  const px = await sharp(archivoDe(obra)).resize(W, H, { fit: 'cover' }).removeAlpha().raw().toBuffer();
  const negro = m.negro ?? 0;
  const [x0, y0, x1, y1] = m.zona ?? [0, 0, 1, 1];
  const [izq, arr, der, aba] = m.disuelve ?? [0.06, 0.06, 0.06, 0.06];
  for (let y = 0; y < H; y++) {
    const fy = suave((y / H - y0) / arr) * suave((y1 - (y + 1) / H) / aba);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const max = Math.max(px[i], px[i + 1], px[i + 2], 1);
      // Se restan los niveles por luminosidad, no por canal: el tono de la pieza no cambia
      const nivel = max <= negro ? 0 : (((max - negro) * 255) / (255 - negro) / max) * suave((max - negro) / 40);
      const k = nivel * fy * suave((x / W - x0) / izq) * suave((x1 - (x + 1) / W) / der);
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] * k);
    }
  }
  return px;
}

const cache = new Map<string, Promise<Buffer>>();
function pixeles(obra: Obra, m: Montaje): Promise<Buffer> {
  if (!cache.has(obra.id))
    cache.set(obra.id, m.modo === 'pedestal' ? encendida(obra, m) : sharp(archivoDe(obra)).resize(W, H, { fit: 'cover' }).removeAlpha().raw().toBuffer());
  return cache.get(obra.id)!;
}
const imagen = (px: Buffer) => sharp(px, { raw: { width: W, height: H, channels: 3 } });

/** Recorte de una joya: la foto con transparencia (rembg), sin tocar el color de la pieza. */
const recorteDe = (obra: Obra) => path.resolve('src/assets/recortes', `${obra.id}.webp`);
export async function proporcionDe(obra: Obra): Promise<number> {
  const { width, height } = await sharp(recorteDe(obra)).metadata();
  return Math.round((height! / width!) * 1000) / 1000;
}

export const textura = async (obra: Obra, m: Montaje) =>
  m.modo === 'vitrina' ? sharp(recorteDe(obra)).resize({ width: 512 }).webp({ quality: 88, alphaQuality: 95, effort: 5 }).toBuffer() : imagen(await pixeles(obra, m)).webp({ quality: 86, effort: 5 }).toBuffer();

/** Reflejo en el suelo: la misma imagen, desenfocada y apagándose hacia arriba. */
export async function reflejo(obra: Obra, m: Montaje): Promise<Buffer> {
  const w = 160;
  const h = 120;
  const px = await imagen(await pixeles(obra, m)).resize(w, h).blur(2.4).raw().toBuffer();
  for (let y = 0; y < h; y++) {
    const fy = suave(y / h) * suave((h - y) / 8);
    for (let x = 0; x < w; x++) {
      const k = fy * suave(x / 14) * suave((w - x) / 14);
      for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] *= k;
    }
  }
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 80 }).toBuffer();
}

/** Caja de la pieza dentro de la foto (0–1): para apoyarla en el pedestal y medir su halo. */
export async function cajaDe(obra: Obra, m: Montaje): Promise<[number, number, number, number]> {
  if (m.modo === 'foto') return [0, 0, 1, 1];
  const px = await pixeles(obra, m);
  const cols = new Array(W).fill(0);
  const filas = new Array(H).fill(0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      if (Math.max(px[i], px[i + 1], px[i + 2]) < 70) continue;
      cols[x]++;
      filas[y]++;
    }
  const lim = (a: number[], n: number) => [a.findIndex((v) => v > n), a.length - 1 - [...a].reverse().findIndex((v) => v > n)];
  const [x0, x1] = lim(cols, H * 0.02);
  const [y0, y1] = lim(filas, W * 0.02);
  return [x0 / W, y0 / H, (x1 - x0) / W, (y1 - y0) / H].map((v) => Math.round(v * 1000) / 1000) as [number, number, number, number];
}
