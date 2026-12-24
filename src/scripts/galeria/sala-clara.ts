// Sala clara: blanco cálido, luz cenital y joyas en vitrinas. En la Fase 1 solo se ve su
// arranque desde la puerta de la sala Luz; la Fase 2 la recorre con más vitrinas y más fondo.
// El origen es el umbral (x = 0 en el eje de la puerta, z = 0 en la cara interior del muro) y
// la sala crece hacia −z. Toda la luz está horneada en los vértices.
import {
  BoxGeometry,
  type CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ALTO_SALA, PARED_X, pintar } from './geometria';
import { suave } from './rail';

export interface Joya {
  id: string;
  /** Alto entre ancho del recorte. */
  proporcion: number;
}
/** Posición de cada vitrina: x y distancia al umbral. */
export type Sitio = [x: number, fondo: number];

export const VITRINA = { ancho: 0.92, alto: 0.56, fondo: 0.56, peana: 1.0 };
/** Ampliada, pero joya: nunca más de la mitad del ancho de su vitrina. */
const ANCHO_JOYA = 0.48 * VITRINA.ancho;
const ALTO_JOYA = 0.74 * VITRINA.alto;

const tono = (hex: number, k = 1) => new Color(hex).multiplyScalar(k);

/** Suelo, paredes, techo y fondo vistos desde dentro. */
function cascara(largo: number) {
  const A = PARED_X;
  const H = ALTO_SALA;
  // La claraboya corre por el eje: el centro recibe más luz y las esquinas se recogen
  const esquina = (d: number) => 0.8 + 0.2 * suave(d / 0.9);
  const suelo = pintar(new PlaneGeometry(A * 2, largo, 20, 16).rotateX(-Math.PI / 2).translate(0, 0, -largo / 2), (x) =>
    tono(0xe2d9ca, (0.74 + 0.26 * suave(1 - Math.abs(x) / A)) * esquina(A - Math.abs(x))),
  );
  const techo = pintar(new PlaneGeometry(A * 2, largo, 24, 1).rotateX(Math.PI / 2).translate(0, H, -largo / 2), (x) =>
    Math.abs(x) < 0.95 ? tono(0xfffaf0) : tono(0xe9e0d2, 0.7 + 0.2 * suave(1 - (Math.abs(x) - 0.95) / 2.4)),
  );
  const lateral = (s: number) =>
    pintar(new PlaneGeometry(largo, H, 1, 14).rotateY((-s * Math.PI) / 2).translate(s * A, H / 2, -largo / 2), (_x, y) =>
      tono(0xf0e9dd, (0.72 + 0.16 * suave(y / H)) * esquina(y) * esquina(H - y)),
    );
  const fondo = pintar(new PlaneGeometry(A * 2, H, 20, 14).translate(0, H / 2, -largo), (x, y) =>
    tono(0xf6efe2, (0.86 + 0.14 * suave(1 - Math.abs(x) / A) * suave(y / H + 0.35)) * esquina(y) * esquina(A - Math.abs(x))),
  );
  return mergeGeometries([suelo, techo, lateral(1), lateral(-1), fondo]);
}

/** Cristal: caras casi invisibles y cantos que recogen la luz, en una sola malla. */
function cristal() {
  const { ancho: w, alto: h, fondo: d } = VITRINA;
  const g = 0.008;
  const caras = pintar(new BoxGeometry(w, h, d, 1, 4, 1), (_x, y, _z, n) => tono(0xffffff, n.y > 0.5 ? 1 : 0.9 + (0.1 * y) / h), (_x, y, _z, n) =>
    n.y > 0.5 ? 0.3 : Math.abs(n.x) > 0.5 ? 0.16 : 0.05 + 0.1 * suave(y / h + 0.5),
  );
  const cantos = [
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => new BoxGeometry(g, h, g).translate((sx * w) / 2, 0, (sz * d) / 2))),
    ...[-1, 1].flatMap((sy) => [
      ...[-1, 1].map((sz) => new BoxGeometry(w, g, g).translate(0, (sy * h) / 2, (sz * d) / 2)),
      ...[-1, 1].map((sx) => new BoxGeometry(g, g, d).translate((sx * w) / 2, (sy * h) / 2, 0)),
    ]),
  ].map((c) => pintar(c, () => tono(0xaab2ab), () => 0.5));
  return mergeGeometries([caras, ...cantos]).translate(0, VITRINA.peana + h / 2, 0);
}

/**
 * @param sombra mancha blanca de bordes suaves, compartida con la sala Luz
 * @param foto   geometría de 1 × 1 con la imagen del derecho
 */
export function crearSalaClara(joyas: Joya[], sombra: CanvasTexture, foto: PlaneGeometry, largo = 9.5) {
  const grupo = new Group();
  const { ancho, fondo, peana } = VITRINA;
  const n = joyas.length;
  const mSala = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: false });
  const mCristal = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: DoubleSide, forceSinglePass: true });
  const mSombra = new MeshBasicMaterial({ map: sombra, color: 0x3a2c1c, opacity: 0.34, transparent: true, depthWrite: false, fog: false });

  const paredes = new Mesh(cascara(largo), mSala);
  const peanas = new InstancedMesh(
    pintar(new BoxGeometry(ancho, peana, fondo, 1, 6, 1).translate(0, peana / 2, 0), (_x, y, _z, m) =>
      tono(0xfbf6ec, m.y > 0.5 ? 0.98 : (Math.abs(m.x) > 0.5 ? 0.62 : 0.74) + 0.12 * suave(y / peana)),
    ),
    mSala,
    n,
  );
  const cristales = new InstancedMesh(cristal(), mCristal, n);
  // Dos por vitrina: la de la peana en el suelo y la de la joya sobre la peana
  const sombras = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mSombra, n * 2);
  sombras.renderOrder = 3;
  cristales.renderOrder = 5;
  for (const m of [peanas, cristales, sombras]) m.frustumCulled = false;
  grupo.add(paredes, peanas, sombras, cristales);

  const piezas = joyas.map((j) => {
    const w = Math.min(ANCHO_JOYA, ALTO_JOYA / j.proporcion);
    const h = w * j.proporcion;
    const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
    const pieza = new Mesh(foto, mat);
    pieza.scale.set(w, h, 1);
    // Recostada, como en un expositor
    pieza.rotation.x = -0.3;
    pieza.renderOrder = 4;
    pieza.visible = false;
    grupo.add(pieza);
    return { pieza, mat, w, h };
  });

  return {
    grupo,
    colocar(sitios: Sitio[]) {
      const m = new Matrix4();
      piezas.forEach(({ pieza, w, h }, i) => {
        const [x, d] = sitios[i];
        peanas.setMatrixAt(i, m.makeTranslation(x, 0, -d));
        cristales.setMatrixAt(i, m);
        sombras.setMatrixAt(i * 2, m.makeScale(ancho * 1.5, 1, fondo * 1.9).setPosition(x, 0.006, -d + 0.05));
        sombras.setMatrixAt(i * 2 + 1, m.makeScale(w * 1.1, 1, h * 0.5).setPosition(x, peana + 0.004, -d - 0.02));
        pieza.position.set(x, peana + 0.012 + (h / 2) * Math.cos(0.3), -d);
      });
      for (const c of [peanas, cristales, sombras]) c.instanceMatrix.needsUpdate = true;
    },
    /** 0: a oscuras. 1: con la luz encendida. */
    luz(k: number) {
      mSala.color.setScalar(k);
      mCristal.color.setScalar(k);
      piezas.forEach((p) => p.mat.color.setScalar(k));
    },
    poner(i: number, t: Texture | null) {
      const { pieza, mat } = piezas[i];
      const cambia = !!mat.map !== !!t;
      mat.map = t;
      pieza.visible = !!t;
      if (cambia) mat.needsUpdate = true;
    },
  };
}
