// Lo que comparten las salas: medidas del pasillo y luz horneada en los vértices.
import { BufferAttribute, type BufferGeometry, type Color, PlaneGeometry, Vector3 } from 'three';

export const PARED_X = 3.7;
export const ALTO_SALA = 4;

type PorVertice<T> = (x: number, y: number, z: number, n: Vector3) => T;

/** Vuelca un color (y, si hace falta, una opacidad) por vértice: la luz «horneada». */
export function pintar<G extends BufferGeometry>(geo: G, f: PorVertice<Color>, alfa?: PorVertice<number>): G {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const c = alfa ? 4 : 3;
  const out = new Float32Array(p.count * c);
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    f(x, y, z, v.fromBufferAttribute(n, i)).toArray(out, i * c);
    if (alfa) out[i * c + 3] = alfa(x, y, z, v);
  }
  geo.setAttribute('color', new BufferAttribute(out, c));
  return geo;
}

/** Plano con la imagen del derecho (las texturas llegan sin voltear). */
export function planoFoto(w: number, h: number) {
  const g = new PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  return g;
}
