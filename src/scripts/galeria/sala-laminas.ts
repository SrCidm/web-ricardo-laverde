// Sala Láminas: gris neutro y frío, a media luz. Las fotos van en cajas de luz, y es su
// resplandor, horneado en el muro y en el suelo, el que alumbra la sala.
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { ALTO_SALA, encajar, liston, losa, mergeGeometries, Obras, PARED_X, pintar, sierra, tono } from './geometria';
import { encendido, sitio, suave, zPuerta } from './rail';
import type { CrearSala } from './sala';

const CENTRO_Y = 1.68;
const MURO = 0x4b5158;
const LUZ = 0xdfe9f0;
const FONDO = 0.1; // canto de la caja de luz

export const crearSalaLaminas: CrearSala = ({ piezas }, p, n, { foto }) => {
  const grupo = new Group();
  const fin = zPuerta(n, p);
  const largo = -fin;
  const medidas = piezas.map((d) => encajar(d.proporcion, p.caja));
  const sitios = piezas.map((_, i) => sitio(i, n, p));
  const pared = (s: 1 | -1) =>
    sierra(
      s,
      sitios.map((q, obra) => ({ obra, ...q, ancho: 3.1 })).filter((q) => Math.sign(q.x) === s),
      fin,
      ({ obra }, x, y) => {
        const base = tono(MURO, 0.62 + 0.2 * suave(y / 1.6) - 0.2 * suave((y - 2.4) / 1.6));
        if (obra < 0) return base;
        const [w, h] = medidas[obra];
        const lejos = Math.hypot(Math.max(0, Math.abs(x) - w / 2), Math.max(0, Math.abs(y - CENTRO_Y) - h / 2));
        return base.add(tono(LUZ, 0.34 * Math.exp(-lejos * 4.2) + 0.05 * suave(1 - lejos / 1.4)));
      },
    );
  const mSala = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: false });
  const sala = new Mesh(
    mergeGeometries([
      losa(0, largo, (x) => tono(0x3d4248, 0.55 + 0.35 * suave(1 - Math.abs(x) / PARED_X))),
      losa(ALTO_SALA, largo, (x) => tono(0x3a3f45, 0.42 + 0.18 * suave(1 - Math.abs(x) / PARED_X))),
      ...pared(1),
      ...pared(-1),
    ]),
    mSala,
  );

  // Cantos de metacrilato encendidos y, detrás de la foto, el difusor: todo en una malla
  const cajas = piezas.flatMap((_, i) => {
    const { x, z, giro } = sitios[i];
    const [w, h] = medidas[i];
    return [...liston(w, h, 0.02, FONDO), new PlaneGeometry(w, h)].map((g) =>
      pintar(g, (_x, _y, _z, m) => tono(LUZ, m.z > 0.5 ? 1 : 0.78))
        .translate(0, CENTRO_Y, FONDO / 2)
        .rotateY(giro)
        .translate(x, 0, z),
    );
  });
  const mCaja = new MeshBasicMaterial({ vertexColors: true, fog: false });
  // Charco de luz al pie de cada caja
  const charcos = piezas.map((_, i) => {
    const { x, z, giro } = sitios[i];
    return pintar(
      new PlaneGeometry(3.4, 2.4, 14, 12).rotateX(-Math.PI / 2),
      () => tono(LUZ),
      (cx, _y, cz) => 0.17 * suave(1 - Math.hypot(cx / 1.7, (cz + 0.5) / 1.6)),
    )
      .translate(0, 0.006, 0.95)
      .rotateY(giro)
      .translate(x, 0, z);
  });
  const mCharco = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
  grupo.add(sala, new Mesh(mergeGeometries(cajas), mCaja), new Mesh(mergeGeometries(charcos), mCharco));

  const obras = new Obras(grupo, foto, medidas, () => false);
  obras.mallas.forEach((m, i) => {
    const { x, z, giro } = sitios[i];
    const d = FONDO + 0.004;
    m.position.set(x + Math.sin(giro) * d, CENTRO_Y, z + Math.cos(giro) * d);
    m.rotation.y = giro;
  });

  return {
    grupo,
    mallas: obras.mallas,
    altura: CENTRO_Y,
    luces(u, k, ahora) {
      // Al llegar a la puerta, la sala baja un poco
      const final = 1 - 0.45 * suave((u - n + 1) / 0.9);
      mSala.color.setScalar(k * final);
      mCaja.color.setScalar(k);
      mCharco.color.setScalar(k);
      const viva = obras.luces(k, ahora);
      // Las que aún quedan lejos, algo más tenues: cada una llega a plena luz en su parada
      obras.mallas.forEach((m, i) => m.material.color.setScalar(k * (0.72 + 0.28 * (u < i ? encendido(u, i) : 1))));
      return viva;
    },
    poner: (i, par) => obras.poner(i, par?.foto ?? null),
  };
};
