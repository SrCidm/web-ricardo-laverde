// Sala de la galería. Ningún material calcula luces: el resplandor es un halo aditivo detrás
// de cada pieza, otro en el suelo y un reflejo desenfocado, y todos crecen al encenderse.
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  Fog,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ALTO_SALA, PARED_X, pintar, planoFoto } from './geometria';
import { ALTO_OJOS, camara, encendido, FOTO, lado, plano, suave, zDe, zPuerta, type Plano } from './rail';
import { crearSalaClara, type Joya, type Sitio } from './sala-clara';
import type { Par } from './texturas';

export interface Pieza {
  id: string;
  modo: 'pedestal' | 'foto';
  /** x, y, ancho y alto de la pieza dentro de su foto (0–1). */
  caja: [number, number, number, number];
}

const NOCHE = 0x05070f;
const CENTRO_Y = 1.68;
const HALO = 1.4; // tamaño del halo respecto a la pieza
const APAGADA = 0.14;
const MURO = 0.35; // grosor de la pared del fondo
/** Vitrinas que se ven por el hueco sin taparse: x (para una puerta de 2,1 m) y fondo. */
const SITIOS: Sitio[] = [
  [-1.05, 2],
  [1.15, 3],
  [-0.45, 4.6],
  [0.55, 6],
];
const [FW, FH] = FOTO;

const color = (hex: number) => new Color(hex);

/**
 * Degradado radial azul con el borde a cero. Con `hueco` el centro se atenúa: el halo rodea
 * la pieza y no la quema (la fusión es aditiva y se sumaría a su propia luz).
 */
function texturaHalo(hueco: number): CanvasTexture {
  const N = 128; // de sobra para un degradado: se ve siempre ampliado y filtrado
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
      const t = Math.max(0, 1 - d);
      const k = t * t * (3 - 2 * t) * (1 - hueco * (1 - suave(d / 0.6)));
      // Ruido de un nivel: sin él, un degradado tan oscuro se ve a bandas
      const r = Math.random() - 0.5;
      img.data.set([k * 34 + k * k * 40 + r, k * 78 + k * k * 60 + r, k * 235 + r, 255], (y * N + x) * 4);
    }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Mancha del color de la sala, opaca en el centro: tapa la pared justo detrás de la pieza. */
function texturaSombra(): CanvasTexture {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  const borde = (i: number) => suave(Math.min(i + 0.5, N - i - 0.5) / (N * 0.2));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) img.data.set([255, 255, 255, 255 * borde(x) * borde(y)], (y * N + x) * 4);
  ctx.putImageData(img, 0, 0);
  return new CanvasTexture(c);
}

/** Luz que sale por la puerta: con la forma del hueco, más ancha y difusa cuanto más lejos. */
function texturaDerrame(): CanvasTexture {
  const W = 96;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const t = (y + 0.5) / H; // 0 en el umbral
    const medio = 0.25 * (1 + 0.55 * t); // el hueco ocupa la mitad del plano
    const borde = 0.012 + 0.17 * t;
    const k = (1 - t) ** 1.7 * suave((1 - t) / 0.35);
    for (let x = 0; x < W; x++) {
      const d = Math.abs((x + 0.5) / W - 0.5);
      const v = k * suave((medio + borde - d) / (2 * borde)) + (Math.random() - 0.5) / 255;
      img.data.set([255 * v, 224 * v, 180 * v, 255], (y * W + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Aparte de la escena: crear el contexto ya es, por sí solo, un trabajo largo en un móvil. */
export const crearRenderer = (canvas: HTMLCanvasElement): WebGLRenderer =>
  new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });

/** @param aspecto proporción del lienzo: la sala se construye ya a su medida. */
export function crearEscena(renderer: WebGLRenderer, aspecto: number, piezas: Pieza[], joyas: Joya[]) {
  const n = piezas.length;
  const scene = new Scene();
  scene.background = color(NOCHE);
  scene.fog = new Fog(NOCHE, 5, 24);
  const cam = new PerspectiveCamera(42, 1, 0.1, 60);
  cam.rotation.order = 'YXZ';
  cam.position.y = ALTO_OJOS;
  let p: Plano = plano(aspecto);

  const halo = texturaHalo(0.72);
  const luz = texturaHalo(0);
  // Sin ella, los filos de la pared se verían a través de la pieza y le pintarían rayas
  const mancha = texturaSombra();
  const matSombra = new MeshBasicMaterial({ map: mancha, color: NOCHE, transparent: true, depthWrite: false, fog: false });
  const aditivo = (map: CanvasTexture | null = null) =>
    new MeshBasicMaterial({ map, color: 0, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, dithering: true });

  // ——— Sala: suelo, juntas y paredes de láminas ———
  const sala = new Group();
  scene.add(sala);
  const opaco = new MeshBasicMaterial({ vertexColors: true, dithering: true });
  // El suelo no escribe profundidad: el reflejo está «debajo» y se ve a través de él
  const matSuelo = new MeshBasicMaterial({ vertexColors: true, dithering: true, depthWrite: false });

  function montarSala() {
    sala.children.slice().forEach((c) => {
      sala.remove(c);
      (c as Mesh).geometry.dispose();
      (c as InstancedMesh).dispose?.();
    });
    const inicio = p.frente + p.entre + 3;
    const fin = zPuerta(n, p);
    const largo = inicio - fin;
    const centro = (inicio + fin) / 2;
    const suelo = new Mesh(
      pintar(new PlaneGeometry(PARED_X * 2, largo, 12, 1), (x) => color(0x10162a).multiplyScalar(0.35 + 0.65 * (1 - (x / PARED_X) ** 2))).rotateX(-Math.PI / 2),
      matSuelo,
    );
    suelo.position.z = centro;
    suelo.renderOrder = -10;
    sala.add(suelo);

    const o = new Object3D();
    const juntas = new InstancedMesh(
      pintar(new PlaneGeometry(PARED_X * 2, 0.014).rotateX(-Math.PI / 2), () => color(0x2a3560)),
      opaco,
      Math.floor(largo / 1.6),
    );
    for (let i = 0; i < juntas.count; i++) juntas.setMatrixAt(i, new Matrix4().makeTranslation(0, 0.002, inicio - i * 1.6));
    juntas.renderOrder = -9;
    sala.add(juntas);

    // Paredes: placas de metacrilato de canto, con el filo encendido, como en las piezas
    const GAP = 0.62;
    const filas = Math.floor(largo / GAP);
    const placa = pintar(new BoxGeometry(0.62, ALTO_SALA, 0.03, 1, 8, 1), (x, y, _z, nn) => {
      const alto = suave(1 - Math.abs(y / ALTO_SALA + 0.12) * 1.9);
      const filo = nn.x < -0.5;
      return filo ? color(0x3a5cff).multiplyScalar(0.1 + 0.5 * alto) : color(0x101a3a).multiplyScalar(0.18 + 0.75 * alto * (x < 0 ? 1 : 0.25));
    });
    const paredes = new InstancedMesh(placa, opaco, filas * 2);
    for (let i = 0; i < filas; i++)
      for (const s of [1, -1]) {
        o.position.set(s * (PARED_X + 0.1), ALTO_SALA / 2, inicio - i * GAP);
        o.rotation.y = s > 0 ? 0.32 : Math.PI - 0.32;
        o.updateMatrix();
        paredes.setMatrixAt(i * 2 + (s > 0 ? 0 : 1), o.matrix);
      }
    sala.add(paredes);

    // Pared del fondo, con grosor: dos paños, el dintel y el umbral
    const { ancho, alto } = p.puerta;
    const W = PARED_X + 0.8;
    const lateral = W - ancho / 2;
    const muro = mergeGeometries([
      new BoxGeometry(lateral, ALTO_SALA, MURO, 14, 12, 6).translate(-ancho / 2 - lateral / 2, ALTO_SALA / 2, 0),
      new BoxGeometry(lateral, ALTO_SALA, MURO, 14, 12, 6).translate(ancho / 2 + lateral / 2, ALTO_SALA / 2, 0),
      new BoxGeometry(ancho, ALTO_SALA - alto, MURO, 10, 4, 6).translate(0, (ALTO_SALA + alto) / 2, 0),
      new BoxGeometry(ancho, 0.02, MURO, 10, 1, 6).translate(0, 0.01, 0),
    ]).translate(0, 0, -MURO / 2);
    pintar(muro, (x, y, z, nn) => {
      if (nn.z > 0.5) {
        // Cara de la sala Luz: gris, con el rebote de la puerta alrededor del hueco
        const fuera = Math.hypot(Math.max(0, Math.abs(x) - ancho / 2), Math.max(0, y - alto));
        const cerca = suave(1 - fuera / 1.9);
        const arriba = 1 - 0.75 * suave((y - alto) / (ALTO_SALA - alto));
        return color(0x3a3c42).multiplyScalar(0.16 + 0.5 * cerca * arriba).add(color(0xffd9a8).multiplyScalar(0.03 * cerca ** 3));
      }
      // Jambas, dintel y umbral: la luz de la otra sala los baña desde dentro
      const dentro = suave(-z / MURO);
      const k = nn.y < -0.5 ? 0.3 + 0.42 * dentro : nn.y > 0.5 ? 0.42 + 0.45 * dentro : 0.24 + 0.52 * dentro * (0.75 + 0.25 * suave(y / alto));
      return color(0xe9dcc8).multiplyScalar(k);
    });
    pared.geometry.dispose();
    pared.geometry = muro;
    puerta.position.z = fin;
    clara.colocar(SITIOS.map(([x, d]) => [(x * ancho) / 2.1, d]));
    hueco.scale.set(ancho, alto, 1);
    hueco.position.set(0, alto / 2, 0);
    const largoLuz = 4.6;
    derrame.scale.set(ancho * 2, largoLuz, 1);
    derrame.position.set(0, 0.005, largoLuz / 2);
  }

  const cuadro = new PlaneGeometry(1, 1);

  // ——— Puerta y arranque de la sala siguiente ———
  const puerta = new Group();
  const matMuro = new MeshBasicMaterial({ vertexColors: true, dithering: true });
  const pared = new Mesh<BufferGeometry, MeshBasicMaterial>(cuadro, matMuro);
  const clara = crearSalaClara(joyas, mancha, planoFoto(1, 1));
  clara.grupo.position.z = -MURO;
  const derrame = new Mesh(cuadro, aditivo(texturaDerrame()));
  derrame.rotation.x = -Math.PI / 2;
  const hueco = new Mesh(cuadro, opaco); // no se pinta: recoge los clics en el hueco
  hueco.visible = false;
  puerta.add(pared, clara.grupo, derrame, hueco);
  scene.add(puerta);

  // ——— Obras ———
  const geoFoto = planoFoto(FW, FH);
  const geoReflejo = new PlaneGeometry(FW, FH); // sin voltear = del revés: el espejo del suelo
  const geoCaja = pintar(new BoxGeometry(1, 1, 1, 1, 12, 1), (_x, y, _z, nn) =>
    nn.y > 0.5 ? color(0x7f9bff).multiplyScalar(0.55) : color(0x3f5fe0).multiplyScalar(0.025 + 0.3 * Math.max(0, y + 0.5) ** 6 * (nn.z > 0.5 ? 1 : 0.45)),
  );
  // Marco de la foto colgada: caja oscura, filo de luz alrededor y dos cables
  const B = 0.018;
  const filo = [
    new BoxGeometry(FW + B * 2, B, 0.07).translate(0, FH / 2 + B / 2, 0),
    new BoxGeometry(FW + B * 2, B, 0.07).translate(0, -FH / 2 - B / 2, 0),
    new BoxGeometry(B, FH, 0.07).translate(-FW / 2 - B / 2, 0, 0),
    new BoxGeometry(B, FH, 0.07).translate(FW / 2 + B / 2, 0, 0),
  ].map((g) => pintar(g, () => color(0xb9ccff)));
  // Los cables se pierden en la oscuridad antes de llegar a los textos de arriba
  const cables = [-1, 1].map((lado) =>
    pintar(new BoxGeometry(0.006, 0.8, 0.006).translate(lado * (FW / 2 - 0.2), FH / 2 + B + 0.4, -0.02), (_x, y) => color(0x2b3c80).multiplyScalar(y > FH / 2 + 0.5 ? 0.1 : 1)),
  );
  const geoMarco = mergeGeometries([...filo, ...cables]);

  const obras = piezas.map((d, i) => {
    const [cx, cy, cw, ch] = d.caja;
    const foto = d.modo === 'foto';
    const grupo = new Group();
    const g = new Group(); // lo que gira hacia la cámara
    grupo.add(g);
    // Centro de la pieza (no de la foto) a la altura de los ojos
    const dx = foto ? 0 : (0.5 - cx - cw / 2) * FW;
    const dy = foto ? 0 : (cy + ch / 2 - 0.5) * FH;
    const w = cw * FW;
    const h = ch * FH;
    const base = CENTRO_Y - h / 2;

    const mFoto = foto ? new MeshBasicMaterial({ color: 0, fog: false }) : aditivo();
    const pieza = new Mesh(geoFoto, mFoto);
    pieza.position.set(dx, CENTRO_Y + dy, foto ? 0.03 : 0);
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
    const reflejo = new Mesh(geoReflejo, mRef);
    reflejo.position.set(dx, -(CENTRO_Y + dy), 0);
    reflejo.visible = false;
    reflejo.renderOrder = 0;
    g.add(pieza, resplandor, reflejo);
    if (!foto) {
      const sombra = new Mesh(cuadro, matSombra);
      sombra.position.set(0, CENTRO_Y + h * 0.04, -0.14);
      sombra.scale.set(w * 1.3, h * 1.24, 1);
      sombra.renderOrder = 0;
      g.add(sombra);
    }
    grupo.add(charco);

    let soporte: Mesh;
    const mSop = new MeshBasicMaterial({ vertexColors: true, dithering: true });
    if (foto) {
      soporte = new Mesh(geoMarco, mSop);
      soporte.position.y = CENTRO_Y;
      g.add(soporte);
    } else {
      soporte = new Mesh(geoCaja, mSop);
      const pw = Math.min(1.35, Math.max(0.62, w * 0.92));
      soporte.scale.set(pw, base, 0.62);
      soporte.position.set(0, base / 2, -0.1);
      grupo.add(soporte);
    }
    scene.add(grupo);
    return { d, foto, grupo, g, pieza, reflejo, resplandor, charco, mFoto, mHalo, mLuz, mRef, mSop, soporte, w, h, luz: -1 };
  });

  function colocar() {
    obras.forEach((o, i) => {
      const s = lado(i);
      o.grupo.position.set(s * p.obraX, 0, zDe(i, p));
      // De frente al punto desde el que se mira
      const giro = Math.atan2(s * p.camaraX - s * p.obraX, p.frente);
      o.g.rotation.y = giro;
      if (!o.foto) o.soporte.rotation.y = giro * 0.6;
    });
    montarSala();
  }

  const AZUL = color(0xffffff);
  function luces(u: number) {
    obras.forEach((o, i) => {
      const lejos = i - u;
      const ve = lejos > -1 && lejos < 4.2;
      o.grupo.visible = ve;
      if (!ve) return;
      const e = encendido(u, i);
      const niebla = suave((4.2 - lejos) / 2.6);
      const luz = (APAGADA + (1 - APAGADA) * e) * niebla;
      o.mFoto.color.setScalar(luz);
      o.mRef.color.setScalar(0.34 * e * niebla);
      o.mHalo.color.copy(AZUL).multiplyScalar((0.05 + 0.95 * e) * niebla * (o.foto ? 1 : 0.95));
      const t = HALO * (0.72 + 0.28 * e);
      o.resplandor.scale.set(Math.max(o.w, o.h * 0.8) * t, Math.max(o.h, o.w * 0.6) * t, 1);
      o.mLuz.color.copy(AZUL).multiplyScalar((0.04 + 0.5 * e) * niebla);
      o.charco.scale.set((1.5 + o.w * 0.9) * (0.7 + 0.3 * e), 2.6 * (0.7 + 0.3 * e), 1);
      o.mSop.color.setScalar(0.12 + 0.88 * e);
    });
    // La puerta sale de la oscuridad en las últimas obras; al llegar, la sala Luz se apaga
    const cerca = suave((u - n + 4.2) / 3);
    const final = suave((u - n + 1) / 0.9);
    puerta.visible = cerca > 0;
    // En penumbra mientras se leen las últimas cartelas, que caen sobre el hueco: luego se enciende
    const abre = suave((u - n + 0.62) / 0.5);
    clara.luz(cerca * (0.075 + 0.925 * abre));
    matMuro.color.setScalar(cerca * (0.3 + 0.7 * abre));
    derrame.material.color.setScalar(cerca * (0.07 + 0.58 * abre));
    opaco.color.setScalar(1 - 0.8 * final);
    matSuelo.color.setScalar(1 - 0.55 * final);
  }

  // ——— Cámara ———
  const altura = () => CENTRO_Y;
  const destino = new Vector3();
  const normal = new Vector3();

  /** u: lugar · cabeza: giro del ratón (rad) · acercar: 0–1 hacia la obra i · cruce: 0–1 por la puerta. */
  function dibujar(u: number, cabeza: [number, number], acercar = 0, i = 0, cruce = 0) {
    const m = camara(u, n, p, aspecto, altura);
    cam.position.set(m.x, ALTO_OJOS, m.z);
    cam.rotation.set(m.cabeceo + cabeza[1], m.giro + cabeza[0], 0);
    if (acercar > 0) {
      const o = obras[i];
      o.pieza.getWorldPosition(destino);
      normal.set(0, 0, 1).applyQuaternion(o.g.quaternion);
      const tan = Math.tan((p.fov * Math.PI) / 360);
      // En vertical la obra ya casi llena el ancho: hasta el borde, para no retroceder
      const d = Math.max(FW / ((aspecto < 0.95 ? 1 : 0.72) * 2 * tan * aspecto), FH / (0.74 * 2 * tan));
      cam.position.lerp(new Vector3().copy(destino).addScaledVector(normal, d), acercar);
      cam.rotation.y += (o.g.rotation.y - cam.rotation.y) * acercar;
      cam.rotation.x *= 1 - acercar;
    }
    if (cruce > 0) {
      // Hasta un paso más allá del umbral, con la vista al frente
      cam.position.z += (puerta.position.z - MURO - 0.9 - cam.position.z) * cruce;
      cam.rotation.x *= 1 - cruce;
      cam.rotation.y *= 1 - cruce;
    }
    luces(u);
    renderer.render(scene, cam);
  }

  const rayo = new Raycaster();
  const punto = new Vector2();
  const v = new Vector3();
  colocar();

  return {
    renderer,
    dibujar,
    /** Compila los sombreadores sin bloquear el hilo principal, antes del primer fotograma. */
    compilar: () => renderer.compileAsync(scene, cam),
    tamano(w: number, h: number, dpr: number) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      const antes = JSON.stringify(p);
      aspecto = w / h;
      p = plano(aspecto);
      cam.fov = p.fov;
      cam.aspect = aspecto;
      cam.updateProjectionMatrix();
      if (JSON.stringify(p) !== antes) colocar();
    },
    poner(i: number, par: Par | null) {
      if (i >= n) return clara.poner(i - n, par?.foto ?? null);
      const o = obras[i];
      const cambia = !!o.mFoto.map !== !!par;
      o.mFoto.map = par?.foto ?? null;
      o.mRef.map = par?.reflejo ?? null;
      o.pieza.visible = o.reflejo.visible = !!par;
      if (cambia) o.mFoto.needsUpdate = o.mRef.needsUpdate = true;
    },
    /** Obra bajo el puntero (coordenadas en el lienzo, 0–1), n si es el hueco de la puerta, o −1. */
    apuntar(x: number, y: number): number {
      punto.set(x * 2 - 1, 1 - y * 2);
      rayo.setFromCamera(punto, cam);
      const hit = rayo.intersectObjects(obras.filter((o) => o.grupo.visible && o.pieza.visible).map((o) => o.pieza), false)[0];
      if (hit) return hit.object.userData.i as number;
      return puerta.visible && rayo.intersectObject(hueco, false).length ? n : -1;
    },
    /** Dónde va la cartela: en la pared, a la derecha de la puerta (0–1 del lienzo). */
    pared(): [number, number] {
      v.set(p.puerta.ancho / 2 + 0.2, 1.5, 0);
      puerta.localToWorld(v).project(cam);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    },
    /** Rectángulo de la foto i en el lienzo (0–1). */
    marco(i: number): { x: number; y: number; w: number; h: number } {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        v.set((a * FW) / 2, (b * FH) / 2, 0);
        obras[i].pieza.localToWorld(v).project(cam);
        xs.push((v.x + 1) / 2);
        ys.push((1 - v.y) / 2);
      }
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    },
  };
}
