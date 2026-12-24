// Lo que asoma tras la última puerta: una pared con todas las obras en retícula, la antesala
// de la cuadrícula. Es una sola imagen (/galeria/todas.webp), generada al compilar.
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { ALTO_SALA, losa, mergeGeometries, Obras, PARED_X, pintar, tono } from './geometria';
import { suave } from './rail';
import type { CrearSala } from './sala';

const LARGO = 5;

export const crearSalaTodas: CrearSala = ({ piezas }, p, _n, { foto }) => {
  const grupo = new Group();
  const H = ALTO_SALA;
  const A = PARED_X;
  const esquina = (d: number) => 0.84 + 0.16 * suave(d / 0.8);
  const mSala = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: false });
  const lateral = (s: number) =>
    pintar(new PlaneGeometry(LARGO, H, 1, 12).rotateY((-s * Math.PI) / 2).translate(s * A, H / 2, -LARGO / 2), (_x, y) => tono(0xe8e9e5, 0.84 * esquina(y) * esquina(H - y)));
  grupo.add(
    new Mesh(
      mergeGeometries([
        losa(0, LARGO, (x) => tono(0xdadbd6, 0.92 * esquina(A - Math.abs(x)))),
        losa(H, LARGO, () => tono(0xf4f5f2)),
        lateral(1),
        lateral(-1),
        pintar(new PlaneGeometry(A * 2, H, 16, 12).translate(0, H / 2, -LARGO), (x, y) => tono(0xe8e9e5, esquina(y) * esquina(A - Math.abs(x)))),
      ]),
      mSala,
    ),
  );
  // En vertical el hueco es estrecho: la retícula se ajusta a lo que se ve por él
  const w = p.vertical ? 3.3 : 4.4;
  const obras = new Obras(grupo, foto, [[w, w * piezas[0].proporcion]], () => true);
  obras.mallas[0].position.set(0, 1.75, -LARGO + 0.02);

  return {
    grupo,
    mallas: [],
    altura: 1.7,
    luces(_u, k, ahora) {
      mSala.color.setScalar(k);
      return obras.luces(k, ahora);
    },
    poner: (_i, par) => obras.poner(0, par?.foto ?? null),
  };
};
