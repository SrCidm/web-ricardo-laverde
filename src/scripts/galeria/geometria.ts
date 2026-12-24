// Lo que comparten las salas: medidas, luz horneada en los vértices, texturas pintadas al
// vuelo y las obras como planos.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  DataTexture,
  Color,
  type Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { suave } from './rail';

/** Medio ancho y alto de las salas (m). */
export const PARED_X = 3.7;
export const ALTO_SALA = 4;

export const tono = (hex: number, k = 1) => new Color(hex).multiplyScalar(k);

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

/**
 * Textura calculada, píxel a píxel (la fila 0 es la de arriba). Sin canvas 2D: pedirlo bloquea la
 * página hasta que la GPU despierta.
 */
function calculada(w: number, h: number, f: (x: number, y: number) => [number, number, number, number], srgb = true): DataTexture {
  const datos = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) f(x, y).forEach((v, c) => (datos[((h - 1 - y) * w + x) * 4 + c] = Math.min(255, Math.max(0, Math.round(v)))));
  const t = new DataTexture(datos, w, h);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Degradado radial azul con el borde a cero. Con `hueco` el centro se atenúa: el halo rodea
 * la pieza y no la quema (la fusión es aditiva y se sumaría a su propia luz).
 */
export function texturaHalo(hueco: number): DataTexture {
  const N = 128; // de sobra para un degradado: se ve siempre ampliado y filtrado
  return calculada(N, N, (x, y) => {
    const t = Math.max(0, 1 - Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2));
    const k = t * t * (3 - 2 * t) * (1 - hueco * (1 - suave((1 - t) / 0.6)));
    // Ruido de un nivel: sin él, un degradado tan oscuro se ve a bandas
    const r = Math.random() - 0.5;
    return [k * 34 + k * k * 40 + r, k * 78 + k * k * 60 + r, k * 235 + r, 255];
  });
}

/** Mancha blanca de bordes suaves: se tiñe para hacer sombras. */
export function texturaMancha(): DataTexture {
  const N = 64;
  const borde = (i: number) => suave(Math.min(i + 0.5, N - i - 0.5) / (N * 0.2));
  return calculada(N, N, (x, y) => [255, 255, 255, 255 * borde(x) * borde(y)], false);
}

/** Luz que sale por una puerta: con la forma del hueco, más ancha y difusa cuanto más lejos. */
export function texturaDerrame(): DataTexture {
  const W = 96;
  const H = 128;
  return calculada(W, H, (x, y) => {
    const t = (y + 0.5) / H; // 0 en el umbral
    const medio = 0.25 * (1 + 0.55 * t); // el hueco ocupa la mitad del plano
    const borde = 0.012 + 0.17 * t;
    const k = (1 - t) ** 1.7 * suave((1 - t) / 0.35);
    const d = Math.abs((x + 0.5) / W - 0.5);
    const v = k * suave((medio + borde - d) / (2 * borde)) + (Math.random() - 0.5) / 255;
    return [255 * v, 255 * v, 255 * v, 255];
  });
}

export const aditivo = (map: Texture | null = null) =>
  new MeshBasicMaterial({ map, color: 0, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, dithering: true });

/** Recursos que usan todas las salas y que nunca se liberan. */
export interface Comun {
  mancha: DataTexture;
  /** Plano de 1 × 1 con la imagen del derecho. */
  foto: PlaneGeometry;
}
export const crearComun = (): Comun => ({ mancha: texturaMancha(), foto: planoFoto(1, 1) });

/** Tamaño de una obra dentro de una caja máxima, dada su proporción (alto entre ancho). */
export function encajar(proporcion: number, [ancho, alto]: readonly [number, number]): [number, number] {
  const w = Math.min(ancho, alto / proporcion);
  return [w, w * proporcion];
}

/** Listón rectangular alrededor de una obra, centrado en el origen. */
export function liston(w: number, h: number, grueso: number, fondo: number) {
  return [
    new BoxGeometry(w + grueso * 2, grueso, fondo).translate(0, h / 2 + grueso / 2, 0),
    new BoxGeometry(w + grueso * 2, grueso, fondo).translate(0, -h / 2 - grueso / 2, 0),
    new BoxGeometry(grueso, h, fondo).translate(-w / 2 - grueso / 2, 0, 0),
    new BoxGeometry(grueso, h, fondo).translate(w / 2 + grueso / 2, 0, 0),
  ];
}

const APARECE_MS = 260;
/** Las obras de una sala clara: planos con su foto, que aparecen en un fundido al cargar. */
export class Obras {
  readonly mallas: Mesh<PlaneGeometry, MeshBasicMaterial>[];
  private desde: number[];
  constructor(grupo: Group, foto: PlaneGeometry, medidas: [number, number][], transparente: (i: number) => boolean) {
    this.desde = medidas.map(() => 0);
    this.mallas = medidas.map(([w, h], i) => {
      const m = new Mesh(foto, new MeshBasicMaterial({ transparent: true, depthWrite: !transparente(i), fog: false }));
      m.scale.set(w, h, 1);
      m.visible = false;
      m.renderOrder = 4;
      m.userData.i = i;
      grupo.add(m);
      return m;
    });
  }
  poner(i: number, t: Texture | null) {
    const m = this.mallas[i];
    const cambia = !!m.material.map !== !!t;
    m.material.map = t;
    m.visible = !!t;
    if (!cambia) return;
    m.material.needsUpdate = true;
    this.desde[i] = -1;
  }
  /** Avanza los fundidos; true si queda alguno a medias. */
  luces(k: number, ahora: number): boolean {
    let viva = false;
    this.mallas.forEach((m, i) => {
      if (!m.visible) return;
      if (this.desde[i] < 0) this.desde[i] = ahora;
      const t = Math.min(1, (ahora - this.desde[i]) / APARECE_MS);
      m.material.opacity = t;
      m.material.color.setScalar(k);
      if (t < 1) viva = true;
    });
    return viva;
  }
}

/** Muchas sombras en un solo dibujo. */
export function crearSombras(mancha: Texture, cuantas: number, hex: number, opacidad: number) {
  const m = new InstancedMesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: mancha, color: hex, opacity: opacidad, transparent: true, depthWrite: false, fog: false }),
    cuantas,
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  const o = new Object3D();
  return {
    malla: m,
    /** Sombra i, tumbada en el suelo o pegada a una pared con el giro dado. */
    poner(i: number, [x, y, z]: [number, number, number], [w, h]: [number, number], giro: number | 'suelo') {
      o.position.set(x, y, z);
      if (giro === 'suelo') o.rotation.set(-Math.PI / 2, 0, 0);
      else o.rotation.set(0, giro, 0);
      o.scale.set(w, h, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Un paño de pared, visto desde dentro de la sala. */
export interface Pano {
  /** En la pared: la obra que cuelga de él, o −1 si es un retorno liso. */
  obra: number;
  largo: number;
}
/**
 * Pared en diente de sierra: paños girados hacia quien entra, unidos por retornos. Las obras
 * cuelgan de un muro de verdad y aun así se ven casi de frente.
 */
export function sierra(
  s: 1 | -1,
  panos: { obra: number; x: number; z: number; giro: number; ancho: number }[],
  fin: number,
  luz: (pano: Pano, x: number, y: number) => Color,
): BufferGeometry[] {
  const puntos: { x: number; z: number; obra: number }[] = [{ x: s * PARED_X, z: 0, obra: -1 }];
  for (const { obra, x, z, giro, ancho } of panos) {
    // Extremos del paño: el de fuera, más cerca de la entrada; el de dentro, más lejos
    const dx = (Math.cos(giro) * ancho) / 2;
    const dz = (-Math.sin(giro) * ancho) / 2;
    puntos.push({ x: x + s * dx, z: z + s * dz, obra }, { x: x - s * dx, z: z - s * dz, obra: -1 });
  }
  const ultimo = puntos[puntos.length - 1];
  puntos.push({ x: s * PARED_X, z: Math.max(fin + 0.4, ultimo.z - 1.4), obra: -1 }, { x: s * PARED_X, z: fin, obra: -1 });
  const out: BufferGeometry[] = [];
  for (let i = 0; i + 1 < puntos.length; i++) {
    // De izquierda a derecha según se mira desde dentro
    const [a, b] = s > 0 ? [puntos[i + 1], puntos[i]] : [puntos[i], puntos[i + 1]];
    const largo = Math.hypot(b.x - a.x, b.z - a.z);
    if (largo < 0.02) continue;
    const pano = { obra: puntos[i].obra, largo };
    const g = new PlaneGeometry(largo, ALTO_SALA, pano.obra < 0 ? 2 : 18, 18).translate(0, ALTO_SALA / 2, 0);
    pintar(g, (x, y) => luz(pano, x, y));
    out.push(g.rotateY(Math.atan2(a.z - b.z, b.x - a.x)).translate((a.x + b.x) / 2, 0, (a.z + b.z) / 2));
  }
  return out;
}

/** Suelo o techo de lado a lado, con el color según la distancia al eje. */
export const losa = (y: number, largo: number, f: (x: number) => Color) =>
  pintar(new PlaneGeometry(PARED_X * 2, largo, 24, 1).rotateX(y > 1 ? Math.PI / 2 : -Math.PI / 2).translate(0, y, -largo / 2), (x) => f(x));

/** Libera geometrías y materiales de una sala. Las texturas y lo común siguen vivos. */
export function liberar(grupo: Group, comun: Comun) {
  grupo.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    if (m.geometry !== comun.foto) m.geometry.dispose();
    (m.material as MeshBasicMaterial).dispose();
    (m as unknown as InstancedMesh).dispose?.();
  });
  grupo.removeFromParent();
}

export { mergeGeometries, Matrix4 };
