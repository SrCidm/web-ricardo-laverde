// Sala Luz: a oscuras, con paredes de láminas. Ningún material calcula luces: el resplandor es
// un halo aditivo detrás de cada pieza, otro en el suelo y un reflejo desenfocado, y todos
// crecen al encenderse.
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three';
import { aditivo, ALTO_SALA, liston, mergeGeometries, PARED_X, pintar, texturaHalo, tono } from './geometria';
import { encendido, sitio, suave, zPuerta } from './rail';
import type { CrearSala } from './sala';

export const NOCHE = 0x05070f;
const CENTRO_Y = 1.68;
const HALO = 1.4; // tamaño del halo respecto a la pieza
const APAGADA = 0.14;

let halos: ReturnType<typeof texturaHalo>[] | null = null; // se pintan una vez

export const crearSalaLuz: CrearSala = ({ piezas }, p, n, { mancha, foto }) => {
  const grupo = new Group();
  const [FW, FH] = p.caja;
  const [halo, luz] = (halos ??= [texturaHalo(0.72), texturaHalo(0)]);
  // Sin ella, los filos de la pared se verían a través de la pieza y le pintarían rayas
  const matSombra = new MeshBasicMaterial({ map: mancha, color: NOCHE, transparent: true, depthWrite: false, fog: false });
  const cuadro = new PlaneGeometry(1, 1); // sin voltear = del revés: sirve de espejo del suelo

  // ——— Suelo, juntas y paredes de láminas ———
  const opaco = new MeshBasicMaterial({ vertexColors: true, dithering: true });
  // El suelo no escribe profundidad: el reflejo está «debajo» y se ve a través de él
  const matSuelo = new MeshBasicMaterial({ vertexColors: true, dithering: true, depthWrite: false });
  const inicio = 1.5; // también por detrás de la entrada
  const largo = inicio - zPuerta(n, p);
  const suelo = new Mesh(
    pintar(new PlaneGeometry(PARED_X * 2, largo, 12, 1), (x) => tono(0x10162a, 0.35 + 0.65 * (1 - (x / PARED_X) ** 2))).rotateX(-Math.PI / 2),
    matSuelo,
  );
  suelo.position.z = inicio - largo / 2;
  suelo.renderOrder = -10;

  const juntas = new InstancedMesh(pintar(new PlaneGeometry(PARED_X * 2, 0.014).rotateX(-Math.PI / 2), () => tono(0x2a3560)), opaco, Math.floor(largo / 1.6));
  for (let i = 0; i < juntas.count; i++) juntas.setMatrixAt(i, new Matrix4().makeTranslation(0, 0.002, inicio - i * 1.6));
  juntas.renderOrder = -9;

  // Placas de metacrilato de canto, con el filo encendido, como en las piezas
  const GAP = 0.62;
  const filas = Math.floor(largo / GAP);
  const placa = pintar(new BoxGeometry(0.62, ALTO_SALA, 0.03, 1, 8, 1), (x, y, _z, nn) => {
    const alto = suave(1 - Math.abs(y / ALTO_SALA + 0.12) * 1.9);
    return nn.x < -0.5 ? tono(0x3a5cff, 0.1 + 0.5 * alto) : tono(0x101a3a, 0.18 + 0.75 * alto * (x < 0 ? 1 : 0.25));
  });
  const paredes = new InstancedMesh(placa, opaco, filas * 2);
  const o3 = new Object3D();
  for (let i = 0; i < filas; i++)
    for (const s of [1, -1]) {
      o3.position.set(s * (PARED_X + 0.1), ALTO_SALA / 2, inicio - i * GAP);
      o3.rotation.y = s > 0 ? 0.32 : Math.PI - 0.32;
      o3.updateMatrix();
      paredes.setMatrixAt(i * 2 + (s > 0 ? 0 : 1), o3.matrix);
    }
  grupo.add(suelo, juntas, paredes);

  // ——— Obras ———
  const geoCaja = pintar(new BoxGeometry(1, 1, 1, 1, 12, 1), (_x, y, _z, nn) =>
    nn.y > 0.5 ? tono(0x7f9bff, 0.55) : tono(0x3f5fe0, 0.025 + 0.3 * Math.max(0, y + 0.5) ** 6 * (nn.z > 0.5 ? 1 : 0.45)),
  );
  // Marco de la foto colgada: filo de luz alrededor y dos cables, que se pierden en la
  // oscuridad antes de llegar a los textos de arriba
  const B = 0.018;
  const cables = [-1, 1].map((s) =>
    pintar(new BoxGeometry(0.006, 0.8, 0.006).translate(s * (FW / 2 - 0.2), FH / 2 + B + 0.4, -0.02), (_x, y) => tono(0x2b3c80, y > FH / 2 + 0.5 ? 0.1 : 1)),
  );
  const geoMarco = mergeGeometries([...liston(FW, FH, B, 0.07).map((g) => pintar(g, () => tono(0xb9ccff))), ...cables]);

  const obras = piezas.map((d, i) => {
    const [cx, cy, cw, ch] = d.caja;
    const enFoto = d.modo === 'foto';
    const { x, z, giro } = sitio(i, n, p);
    const obra = new Group();
    obra.position.set(x, 0, z);
    const g = new Group(); // lo que gira hacia la cámara
    g.rotation.y = giro;
    obra.add(g);
    // Centro de la pieza (no de la foto) a la altura de los ojos
    const dx = enFoto ? 0 : (0.5 - cx - cw / 2) * FW;
    const dy = enFoto ? 0 : (cy + ch / 2 - 0.5) * FH;
    const w = cw * FW;
    const h = ch * FH;
    const base = CENTRO_Y - h / 2;

    const mFoto = enFoto ? new MeshBasicMaterial({ color: 0, fog: false }) : aditivo();
    const pieza = new Mesh(foto, mFoto);
    pieza.scale.set(FW, FH, 1);
    pieza.position.set(dx, CENTRO_Y + dy, enFoto ? 0.03 : 0);
    pieza.visible = false;
    pieza.userData.i = i;
    pieza.renderOrder = 2;

    const mHalo = aditivo(halo);
    const resplandor = new Mesh(cuadro, mHalo);
    resplandor.position.set(0, CENTRO_Y, -0.12);
    resplandor.renderOrder = 1;

    const mLuz = aditivo(luz);
    const charco = new Mesh(cuadro, mLuz);
    charco.rotation.x = -Math.PI / 2;
    charco.position.y = 0.004;
    charco.renderOrder = 1;

    const mRef = aditivo();
    const reflejo = new Mesh(cuadro, mRef);
    reflejo.scale.set(FW, FH, 1);
    reflejo.position.set(dx, -(CENTRO_Y + dy), 0);
    reflejo.visible = false;
    reflejo.renderOrder = 0;
    g.add(pieza, resplandor, reflejo);
    if (!enFoto) {
      const sombra = new Mesh(cuadro, matSombra);
      sombra.position.set(0, CENTRO_Y + h * 0.04, -0.14);
      sombra.scale.set(w * 1.3, h * 1.24, 1);
      sombra.renderOrder = 0;
      g.add(sombra);
    }
    obra.add(charco);

    const mSop = new MeshBasicMaterial({ vertexColors: true, dithering: true });
    const soporte = new Mesh(enFoto ? geoMarco : geoCaja, mSop);
    if (enFoto) {
      soporte.position.y = CENTRO_Y;
      g.add(soporte);
    } else {
      soporte.scale.set(Math.min(1.35, Math.max(0.62, w * 0.92)), base, 0.62);
      soporte.position.set(0, base / 2, -0.1);
      soporte.rotation.y = giro * 0.6;
      obra.add(soporte);
    }
    grupo.add(obra);
    return { enFoto, obra, pieza, reflejo, resplandor, charco, mFoto, mHalo, mLuz, mRef, mSop, w, h };
  });

  const BLANCO = new Color(0xffffff);
  return {
    grupo,
    mallas: obras.map((o) => o.pieza),
    altura: CENTRO_Y,
    luces(u, k) {
      obras.forEach((o, i) => {
        const lejos = i - u;
        const ve = lejos > -1 && lejos < 4.2;
        o.obra.visible = ve;
        if (!ve) return;
        const e = encendido(u, i);
        const niebla = suave((4.2 - lejos) / 2.6) * k;
        o.mFoto.color.setScalar((APAGADA + (1 - APAGADA) * e) * niebla);
        o.mRef.color.setScalar(0.34 * e * niebla);
        o.mHalo.color.copy(BLANCO).multiplyScalar((0.05 + 0.95 * e) * niebla * (o.enFoto ? 1 : 0.95));
        const t = HALO * (0.72 + 0.28 * e);
        o.resplandor.scale.set(Math.max(o.w, o.h * 0.8) * t, Math.max(o.h, o.w * 0.6) * t, 1);
        o.mLuz.color.copy(BLANCO).multiplyScalar((0.04 + 0.5 * e) * niebla);
        o.charco.scale.set((1.5 + o.w * 0.9) * (0.7 + 0.3 * e), 2.6 * (0.7 + 0.3 * e), 1);
        o.mSop.color.setScalar((0.12 + 0.88 * e) * k);
      });
      // Al llegar a la puerta la sala se apaga
      const final = suave((u - n + 1) / 0.9);
      opaco.color.setScalar((1 - 0.8 * final) * k);
      matSuelo.color.setScalar((1 - 0.55 * final) * k);
      return false;
    },
    poner(i, par) {
      const o = obras[i];
      const cambia = !!o.mFoto.map !== !!par;
      o.mFoto.map = par?.foto ?? null;
      o.mRef.map = par?.reflejo ?? null;
      o.pieza.visible = !!par;
      o.reflejo.visible = !!par?.reflejo;
      if (cambia) o.mFoto.needsUpdate = o.mRef.needsUpdate = true;
    },
  };
};
