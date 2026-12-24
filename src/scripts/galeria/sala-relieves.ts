// Sala Relieves: paredes claras en diente de sierra, lucernario con luz de día y un foco sobre
// cada obra. La luz y las sombras están horneadas.
import { BoxGeometry, type BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { ALTO_SALA, crearSombras, encajar, liston, losa, mergeGeometries, Obras, pintar, sierra, tono } from './geometria';
import { pies, sitio, suave, zPuerta } from './rail';
import type { CrearSala } from './sala';

const CENTRO_Y = 1.62;
const LUCERNARIO = 1.15; // medio ancho

export const crearSalaRelieves: CrearSala = ({ piezas }, p, n, { mancha, foto }) => {
  const grupo = new Group();
  const fin = zPuerta(n, p);
  const largo = -fin;
  const medidas = piezas.map((d) => encajar(d.proporcion, p.caja));
  const sitios = piezas.map((_, i) => sitio(i, n, p));
  const pared = (s: 1 | -1) =>
    sierra(
      s,
      sitios.map((q, obra) => ({ obra, ...q, ancho: p.caja[0] + (p.vertical ? 0.14 : 0.6) })).filter((q) => Math.sign(q.x) === s),
      fin,
      ({ obra, largo: l }, x, y) => {
        const pie = 0.88 + 0.12 * suave(y / 0.5); // el zócalo recoge algo de sombra
        if (obra < 0) return tono(0xdfe3e6, (0.8 + 0.1 * suave(y / ALTO_SALA)) * pie);
        // Foco cenital: un cono que baja desde el techo y se abre
        const cae = (ALTO_SALA - y) / ALTO_SALA;
        const cono = suave(1 - Math.abs(x) / (0.35 + 1.5 * cae)) * suave(1.15 - Math.abs(y - 1.9) / 2.3);
        const esquina = 0.94 + 0.06 * suave((l / 2 - Math.abs(x)) / 0.3);
        return tono(0xf1f4f6, (0.82 + 0.18 * cono) * esquina * pie);
      },
    );

  const vigas: BufferGeometry[] = [];
  for (let z = 1; z < largo; z += 1.8) vigas.push(new BoxGeometry(LUCERNARIO * 2, 0.22, 0.09).translate(0, ALTO_SALA - 0.1, -z));
  const mSala = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: false });
  const sala = new Mesh(
    mergeGeometries([
      // Suelo de cemento pulido: refleja la claridad del lucernario en el centro
      losa(0, largo, (x) => tono(0xb9bec2, 0.74 + 0.3 * suave(1 - Math.abs(x) / 2.2))),
      losa(ALTO_SALA, largo, (x) => (Math.abs(x) < LUCERNARIO ? tono(0xffffff) : tono(0xe9edf0, 0.86))),
      ...vigas.map((g) => pintar(g, (_x, _y, _z, m) => tono(0xe3e8ec, m.y < -0.5 ? 0.8 : 0.93))),
      ...pared(1),
      ...pared(-1),
    ]),
    mSala,
  );

  // Marcos de las que van en foto: listón fino y oscuro, todos en una malla
  const marcos = piezas.flatMap((d, i) => {
    if (d.modo !== 'marco') return [];
    const { x, z, giro } = sitios[i];
    const [w, h] = medidas[i];
    return liston(w, h, 0.022, 0.06).map((g) =>
      pintar(g, (_x, _y, _z, m) => tono(0x24262b, m.y > 0.5 ? 2.2 : 1))
        .translate(0, CENTRO_Y, 0.03)
        .rotateY(giro)
        .translate(x, 0, z),
    );
  });
  const mMarco = new MeshBasicMaterial({ vertexColors: true, fog: false });
  const sombras = crearSombras(mancha, piezas.length * 2, 0x23282e, 0.3);
  grupo.add(sala, new Mesh(mergeGeometries(marcos), mMarco), sombras.malla);

  const obras = new Obras(grupo, foto, medidas, (i) => piezas[i].modo === 'relieve');
  const delante = (i: number, d: number, dy = 0): [number, number, number] => {
    const { x, z, giro } = sitios[i];
    return [x + Math.sin(giro) * d, CENTRO_Y + dy, z + Math.cos(giro) * d];
  };
  obras.mallas.forEach((m, i) => {
    m.position.set(...delante(i, piezas[i].modo === 'relieve' ? 0.08 : 0.045));
    m.rotation.y = sitios[i].giro;
  });
  /** La luz viene de arriba: la sombra cae por debajo de la obra, y otra más ceñida la separa del muro. */
  const sombrear = (i: number, hay: boolean) => {
    const [w, h] = medidas[i];
    const { giro } = sitios[i];
    const k = hay || piezas[i].modo === 'marco' ? 1 : 0;
    sombras.poner(i * 2, delante(i, 0.012, -0.11), [w * 1.22 * k, h * 1.16 * k], giro);
    sombras.poner(i * 2 + 1, delante(i, 0.016, -0.035), [w * 1.07 * k, h * 1.07 * k], giro);
  };
  piezas.forEach((_, i) => sombrear(i, false));

  return {
    grupo,
    mallas: obras.mallas,
    altura: CENTRO_Y,
    pies: pies(p, CENTRO_Y, () => CENTRO_Y - p.caja[1] / 2 - 0.12),
    luces(_u, k, ahora) {
      mSala.color.setScalar(k);
      mMarco.color.setScalar(k);
      return obras.luces(k, ahora);
    },
    poner(i, par) {
      obras.poner(i, par?.foto ?? null);
      sombrear(i, !!par);
    },
  };
};
