// Obra desenfocada para el fondo, generada en build (nunca filter: blur en el navegador).
//   noche  la foto tal cual: el resplandor de la pieza sobre negro
//   pared  solo el color de la pieza, atenuado hacia Pared: luz reflejada, no una foto
// El desenfoque equivale a 40 px a 1600 px de ancho; se calcula a 400 px (10 px) y se
// amplía, que da el mismo resultado y tarda dieciséis veces menos.
import path from 'node:path';
import sharp from 'sharp';
import type { Tono } from '../data/fondos';
import type { Obra } from './obras';

const W = 400;
const H = 300;
const BLUR = 10;
const PARED = [232, 233, 229];

export const archivoDe = (obra: Obra) => path.resolve('src/assets/obras', `obra-${obra.data.numero.slice(3)}.jpeg`);

/** Deja solo el color de la pieza (y su silueta, si el fondo de la foto es claro). */
function sobrePared(px: Buffer): Buffer {
  const n = W * H;
  const borde: number[] = [];
  for (let x = 0; x < W; x += 4) borde.push(px[x * 3] + px[x * 3 + 1] + px[x * 3 + 2]);
  const fotoOscura = borde.sort((a, b) => a - b)[borde.length >> 1] < 210;
  const cromas = Array.from({ length: n }, (_, i) => Math.max(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]) - Math.min(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]));
  const tope = Math.max(60, [...cromas].sort((a, b) => a - b)[Math.floor(n * 0.96)]);
  const out = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const max = Math.max(px[i * 3], px[i * 3 + 1], px[i * 3 + 2], 1);
    const color = Math.min(1, cromas[i] / tope);
    const sombra = fotoOscura ? 0 : Math.max(0, (190 - max) / 190) * 0.7;
    const m = Math.max(color, sombra);
    // El color oscuro se aclara conservando el tono: la luz reflejada no ensucia la pared
    const k = color > sombra ? Math.max(1, 225 / max) : 1;
    for (let c = 0; c < 3; c++) {
      const v = Math.min(255, px[i * 3 + c] * k);
      out[i * 3 + c] = Math.round(PARED[c] + (v - PARED[c]) * m);
    }
  }
  return out;
}

export async function fondoDe(obra: Obra, tono: Tono): Promise<Buffer> {
  const px = await sharp(archivoDe(obra)).resize(W, H, { fit: 'cover' }).removeAlpha().blur(BLUR).raw().toBuffer();
  return sharp(tono === 'pared' ? sobrePared(px) : px, { raw: { width: W, height: H, channels: 3 } })
    .resize(1600, 1200, { kernel: 'cubic' })
    .webp({ quality: 72, effort: 4 })
    .toBuffer();
}
