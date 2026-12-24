// Sala Orfebrería: blanco cálido, claraboya corrida y joyas en vitrinas a ambos lados del paso.
// Toda la luz está horneada en los vértices.
import { BoxGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three';
import { ALTO_SALA, crearSombras, encajar, losa, mergeGeometries, Obras, PARED_X, pintar, tono } from './geometria';
import { paradaDe, pies, sitio, suave, zPuerta } from './rail';
import type { CrearSala } from './sala';

/** La joya, ampliada, pero joya: p.caja no pasa de la mitad del ancho de la vitrina. */
export const VITRINA = { ancho: 1.1, alto: 0.6, fondo: 0.62 };
/** Peanas de dos alturas: así las vitrinas de detrás asoman por encima de las de delante. */
const PEANA = [0.94, 1.22];

function cascara(largo: number) {
  const A = PARED_X;
  const H = ALTO_SALA;
  // La claraboya corre por el eje: el centro recibe más luz y las esquinas se recogen
  const esquina = (d: number) => 0.8 + 0.2 * suave(d / 0.9);
  const lateral = (s: number) =>
    pintar(new PlaneGeometry(largo, H, 1, 14).rotateY((-s * Math.PI) / 2).translate(s * A, H / 2, -largo / 2), (_x, y) =>
      tono(0xf0e9dd, (0.72 + 0.16 * suave(y / H)) * esquina(y) * esquina(H - y)),
    );
  return mergeGeometries([
    losa(0, largo, (x) => tono(0xe2d9ca, (0.74 + 0.26 * suave(1 - Math.abs(x) / A)) * esquina(A - Math.abs(x)))),
    losa(H, largo, (x) => (Math.abs(x) < 0.95 ? tono(0xfffaf0) : tono(0xe9e0d2, 0.7 + 0.2 * suave(1 - (Math.abs(x) - 0.95) / 2.4)))),
    lateral(1),
    lateral(-1),
  ]);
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
  return mergeGeometries([caras, ...cantos]).translate(0, h / 2, 0);
}

export const crearSalaOrfebreria: CrearSala = ({ piezas }, p, n, { mancha, foto }) => {
  const grupo = new Group();
  const { ancho, fondo } = VITRINA;
  const cuantas = piezas.length;
  // En vertical, la de la izquierda baja y la de la derecha alta: caben una sobre otra
  const peana = (i: number) => PEANA[p.vertical ? i % 2 : paradaDe(i, p) % 2];
  const mSala = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: false });
  const mCristal = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: DoubleSide, forceSinglePass: true });

  const paredes = new Mesh(cascara(-zPuerta(n, p)), mSala);
  // De un metro de alto: cada una se estira hasta la suya
  const peanas = new InstancedMesh(
    pintar(new BoxGeometry(ancho, 1, fondo, 1, 6, 1).translate(0, 0.5, 0), (_x, y, _z, m) =>
      tono(0xfbf6ec, m.y > 0.5 ? 0.98 : (Math.abs(m.x) > 0.5 ? 0.62 : 0.74) + 0.12 * suave(y)),
    ),
    mSala,
    cuantas,
  );
  const cristales = new InstancedMesh(cristal(), mCristal, cuantas);
  cristales.renderOrder = 5;
  for (const m of [peanas, cristales]) m.frustumCulled = false;
  // Dos por vitrina: la de la peana en el suelo y la de la joya sobre la peana
  const sombras = crearSombras(mancha, cuantas * 2, 0x3a2c1c, 0.34);
  grupo.add(paredes, peanas, sombras.malla, cristales);

  const medidas = piezas.map((j) => encajar(j.proporcion, p.caja));
  const obras = new Obras(grupo, foto, medidas, () => true);
  const o = new Object3D();
  obras.mallas.forEach((malla, i) => {
    const { x, z, giro } = sitio(i, n, p);
    const alto = peana(i);
    const [w, h] = medidas[i];
    o.position.set(x, 0, z);
    o.rotation.set(0, giro, 0);
    o.scale.set(1, alto, 1);
    o.updateMatrix();
    peanas.setMatrixAt(i, o.matrix);
    o.position.y = alto;
    o.scale.setScalar(1);
    o.updateMatrix();
    cristales.setMatrixAt(i, o.matrix);
    sombras.poner(i * 2, [x, 0.006, z + 0.05], [ancho * 1.5, fondo * 1.9], 'suelo');
    sombras.poner(i * 2 + 1, [x, alto + 0.004, z - 0.02], [w * 1.1, h * 0.5], 'suelo');
    // Recostada, como en un expositor
    malla.rotation.set(-0.3, giro, 0, 'YXZ');
    malla.position.set(x, alto + 0.012 + (h / 2) * Math.cos(0.3), z);
  });

  return {
    grupo,
    mallas: obras.mallas,
    altura: 1.3,
    pies: pies(p, 1.3, (i) => peana(i) - 0.1),
    luces(_u, k, ahora) {
      mSala.color.setScalar(k);
      mCristal.color.setScalar(k);
      return obras.luces(k, ahora);
    },
    poner: (i, par) => obras.poner(i, par?.foto ?? null),
  };
};
