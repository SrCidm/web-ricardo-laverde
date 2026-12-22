// Color dominante de cada foto, calculado en build para el halo de «luz que se derrama».
// Reparte los píxeles por tono y pesa cada uno por su croma, de modo que los fondos
// negros, blancos y grises no cuentan frente al color de la pieza.
import sharp from 'sharp';
import { archivoDe } from './fondo';
import type { Obra } from './obras';

const BINS = 24;
const cache = new Map<string, Promise<string>>();

async function dominante(file: string): Promise<string> {
  const { data, info } = await sharp(file).resize(120, 120, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bins = Array.from({ length: BINS }, () => ({ peso: 0, r: 0, g: 0, b: 0 }));
  let croma = 0;
  const media = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    media.r += r;
    media.g += g;
    media.b += b;
    const max = Math.max(r, g, b);
    const c = max - Math.min(r, g, b);
    croma += c;
    if (c < 24) continue;
    const h = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
    const bin = bins[Math.floor((h / 6) * BINS) % BINS];
    const peso = c * c;
    bin.peso += peso;
    bin.r += r * peso;
    bin.g += g * peso;
    bin.b += b * peso;
  }
  const n = data.length / info.channels;
  const top = bins.reduce((a, b) => (b.peso > a.peso ? b : a));
  // Foto sin color (croma media muy baja): su gris medio
  const rgb = croma / n < 8 || !top.peso ? [media.r / n, media.g / n, media.b / n] : [top.r / top.peso, top.g / top.peso, top.b / top.peso];
  return rgb.map(Math.round).join(' ');
}

/** Color dominante de la primera foto de la obra, como «r g b». */
function colorDe(obra: Obra): Promise<string> {
  const file = archivoDe(obra);
  if (!cache.has(file)) cache.set(file, dominante(file));
  return cache.get(file)!;
}

const LADO = 72;

/**
 * Halo de una obra: degradado radial de su color dominante (15 % en el centro) como
 * imagen WebP mínima en línea. En imagen y no en CSS: con radial-gradient() la GPU
 * estrenaba un sombreador a mitad del scroll y se notaba un tirón de ~100 ms.
 */
export async function haloDe(obra: Obra): Promise<string> {
  const [r, g, b] = (await colorDe(obra)).split(' ').map(Number);
  const px = Buffer.alloc(LADO * LADO * 4);
  for (let y = 0; y < LADO; y++) {
    for (let x = 0; x < LADO; x++) {
      const d = Math.min(1, Math.hypot(x + 0.5 - LADO / 2, y + 0.5 - LADO / 2) / (LADO / 2 - 1));
      const t = Math.min(1, Math.max(0, (1 - d) / 0.65)); // meseta en el centro y caída suave
      px.set([r, g, b, Math.round(255 * 0.15 * t * t * (3 - 2 * t))], (y * LADO + x) * 4);
    }
  }
  const webp = await sharp(px, { raw: { width: LADO, height: LADO, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toBuffer();
  return `url(data:image/webp;base64,${webp.toString('base64')})`;
}

/**
 * Velo: rectángulo del color del fondo con los bordes disueltos, en imagen por el mismo
 * motivo que el halo. Va detrás de párrafos y formularios, sobre la obra desenfocada.
 */
export async function velo(rgb: [number, number, number], opacidad: number): Promise<string> {
  const px = Buffer.alloc(LADO * LADO * 4);
  const borde = (i: number) => {
    const t = Math.min(1, Math.min(i + 0.5, LADO - i - 0.5) / (LADO * 0.3));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < LADO; y++)
    for (let x = 0; x < LADO; x++) px.set([...rgb, Math.round(255 * opacidad * borde(x) * borde(y))], (y * LADO + x) * 4);
  const webp = await sharp(px, { raw: { width: LADO, height: LADO, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toBuffer();
  return `url(data:image/webp;base64,${webp.toString('base64')})`;
}
