// Fotogramas del hero a partir de media/hero-video.mp4 (RL-26 encendida).
// Uso: node scripts/frames.mjs [calidadWebP=68]
//
// - Escritorio: 120 fotogramas 1920×1080 → public/frames/hero/1920/NNN.webp
// - Móvil: 60 fotogramas, recorte 1080×1080 centrado en la pieza → 960×960
//   → public/frames/hero/960/NNN.webp
// - Pósters (src/assets/hero/): primer fotograma (LCP, el canvas lo atenúa) y
//   último (pieza encendida, para reduced-motion), en versión escritorio y móvil.
// La geometría (src/data/hero-geometry.json) da el centro de la pieza.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const quality = Number(process.argv[2] ?? 68);
const video = path.join(root, 'media/hero-video.mp4');
const geometry = JSON.parse(fs.readFileSync(path.join(root, 'src/data/hero-geometry.json'), 'utf8'));
const { width: W, height: H, frames: TOTAL } = geometry.source;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-frames-'));
execFileSync('ffmpeg', ['-v', 'error', '-i', video, path.join(tmp, 'f%03d.png')]);
const src = (i) => path.join(tmp, `f${String(i + 1).padStart(3, '0')}.png`);

// Índices repartidos de forma uniforme sobre los 148 fotogramas originales
const pick = (n) => Array.from({ length: n }, (_, k) => Math.round((k * (TOTAL - 1)) / (n - 1)));

// Recorte cuadrado de móvil: centrado en la caja final de la pieza
const last = geometry.boxes.at(-1);
const cx = ((last[0] + last[2]) / 2) * W;
const crop = { left: Math.round(Math.min(Math.max(cx - H / 2, 0), W - H)), top: 0, width: H, height: H };

async function series(dir, indices, transform) {
  const out = path.join(root, 'public/frames/hero', dir);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const [k, i] of indices.entries()) {
    const file = path.join(out, `${String(k).padStart(3, '0')}.webp`);
    await transform(sharp(src(i))).webp({ quality, effort: 6, smartSubsample: true }).toFile(file);
    bytes += fs.statSync(file).size;
  }
  console.log(`${dir}: ${indices.length} fotogramas, ${(bytes / 1048576).toFixed(2)} MB`);
}

await series('1920', pick(120), (s) => s);
await series('960', pick(60), (s) => s.extract(crop).resize(960, 960));

const assets = path.join(root, 'src/assets/hero');
fs.mkdirSync(assets, { recursive: true });
for (const [name, i] of [['inicio', 0], ['encendida', TOTAL - 1]]) {
  await sharp(src(i)).jpeg({ quality: 90 }).toFile(path.join(assets, `${name}-1920.jpg`));
  await sharp(src(i)).extract(crop).resize(960, 960).jpeg({ quality: 90 }).toFile(path.join(assets, `${name}-960.jpg`));
}

fs.writeFileSync(
  path.join(root, 'public/frames/hero/manifest.json'),
  JSON.stringify({ desktop: { count: 120, width: W, height: H }, mobile: { count: 60, width: 960, height: 960, crop } }, null, 1),
);
fs.rmSync(tmp, { recursive: true, force: true });
console.log('recorte móvil', crop);
