// Raíl de la cámara: funciones puras de scroll → posición y mirada. No saben nada de Three.
// Cada sala tiene su origen en el umbral por el que se entra (z = 0) y crece hacia −z. Un
// «lugar» u cuenta paradas: −1 la entrada, 0…n−1 delante de cada parada, n ante la puerta.
import { easeInOut, span } from '../motion';
import type { Serie } from '../../lib/obras';

export const suave = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

// ——— Scroll ———
/** Tramos de entrada (el título de la sala) y de salida (la puerta), en vh. */
export const ENTRADA = 40;
export const SALIDA = 55;

export interface Tramo {
  paradas: number;
  paso: number;
}
export const largoVh = ({ paradas, paso }: Tramo): number => ENTRADA + paso * (paradas - 1) + SALIDA;

/** Lugar en la sala para un scroll dado (vh). */
export function lugar(vh: number, { paradas, paso }: Tramo): number {
  const fin = ENTRADA + paso * (paradas - 1);
  const u = vh < ENTRADA ? vh / ENTRADA - 1 : vh < fin ? (vh - ENTRADA) / paso : paradas - 1 + (vh - fin) / SALIDA;
  const x = Math.min(paradas, Math.max(-1, u));
  // Más despacio delante de cada parada y más deprisa entre ellas, sin llegar a detenerse
  return x - (0.5 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
}
/** Scroll (vh) de un lugar: la inversa de lugar(), que es creciente. */
export function vhDe(u: number, tramo: Tramo): number {
  let a = 0;
  let b = largoVh(tramo);
  if (u >= tramo.paradas) return b;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (lugar(m, tramo) < u) a = m;
    else b = m;
  }
  return b;
}

// ——— Planta de cada sala ———
export const ALTO_OJOS = 1.6;
/** Grosor de la pared de la puerta y lo que la cámara avanza dentro de la sala al cruzarla. */
export const MURO = 0.35;
export const DENTRO = 0.25;

export interface Plano {
  fov: number;
  /** Tangentes de medio campo de visión, en vertical y en horizontal. */
  tanV: number;
  tanH: number;
  vertical: boolean;
  porParada: 1 | 2;
  /** Tamaño máximo de una obra (m). */
  caja: readonly [number, number];
  /** Distancia a la obra desde su parada, y entre paradas. */
  frente: number;
  entre: number;
  /** De la entrada a la primera parada, y de la última a la puerta. */
  entrada: number;
  salida: number;
  /** Separación de las obras y de la cámara respecto al eje. */
  obraX: number;
  camaraX: number;
  /** Desplazamiento de la obra en pantalla (en semianchos y semialtos). */
  aparteX: number;
  aparteY: number;
  /** De dos en dos: giro hacia quien mira, cuánto más lejos queda la derecha y vaivén al pasar. */
  giro: number;
  desfase: number;
  vaiven: number;
  /** Hueco de la puerta, distancia a la que se detiene la cámara y cabeceo allí. */
  puerta: { ancho: number; alto: number; final: number; cabeceo: number };
}

/** Encuadre de una sala según la proporción del lienzo. */
export function plano(serie: Serie, aspecto: number): Plano {
  const vertical = aspecto < 0.95;
  const fov = vertical ? 56 : 42;
  const tanV = Math.tan((fov * Math.PI) / 360);
  const tanH = tanV * aspecto;
  const base = { fov, tanV, tanH, vertical, camaraX: 0, aparteX: 0, aparteY: 0, giro: 0, desfase: 0, vaiven: 0 };
  // Puerta más estrecha en vertical: así se ven también las jambas
  const puerta = vertical
    ? { ancho: 1.6, alto: 2.5, final: Math.max(3.2, 1.6 / (0.9 * 2 * tanH)), cabeceo: -0.07 }
    : { ancho: 2.1, alto: 2.35, final: Math.max(3.7, 2.1 / (0.52 * 2 * tanH)), cabeceo: -0.07 };

  if (serie === 'orfebreria') {
    // Vitrinas a los lados del paso, algo escalonadas en vertical para que quepan las dos
    const p = vertical
      ? { frente: Math.max(3.3, 0.885 / tanH), entre: Math.max(3.9, 0.885 / tanH + 0.6), obraX: 0.56, desfase: 0.7, vaiven: 0.14, giro: 0.1, aparteY: 0.02 }
      : { frente: Math.max(2.6, 1.02 / (0.62 * tanH)), entre: 3, obraX: 1.02, giro: 0.24, aparteY: 0.06 };
    return { ...base, puerta, ...p, porParada: 2, caja: [0.53, 0.42], entrada: vertical ? 0.6 : 1.7, salida: p.frente + (vertical ? 0.7 : 0) + 0.6 };
  }
  if (serie === 'relieves') {
    const p = vertical
      ? { frente: Math.max(5, 1.42 / (0.97 * tanH)), entre: Math.max(5, 1.42 / (0.97 * tanH)) + 0.3, obraX: 0.8, giro: 0.42, aparteY: 0.12, caja: [1.3, 1.3] as const }
      : { frente: Math.max(4.8, 1.65 / (0.55 * tanH)), entre: 4.6, obraX: 1.65, giro: 0.66, aparteY: 0.1, caja: [1.9, 1.5] as const };
    return { ...base, puerta, ...p, porParada: 2, entrada: 1.2, salida: p.frente + 0.6 };
  }

  // De una en una (Luz y Láminas): la cámara se vuelve hacia cada obra
  const caja = [2.2, 1.65] as const;
  const entrada = serie === 'luz' ? 4.8 : 3.2;
  if (vertical) {
    // La obra cuelga a más de media foto del eje: al pasarla, la cámara no la atraviesa
    const obraX = 1.6;
    const lejos = Math.max(3.4, caja[0] / (0.94 * 2 * tanH));
    const frente = Math.sqrt(lejos ** 2 - obraX ** 2);
    const entre = frente * 1.12;
    return { ...base, puerta, porParada: 1, caja, frente, entre, entrada, salida: entre, obraX, aparteY: 0.17 };
  }
  // La foto ocupa la mitad del ancho, sin pasar del 62 % del alto
  const frente = Math.max(caja[0] / (0.5 * 2 * tanH), caja[1] / (0.62 * 2 * tanV));
  const entre = Math.max(4.8, frente * 1.22);
  return { ...base, puerta, porParada: 1, caja, frente, entre, entrada, salida: entre, obraX: 1.9, camaraX: -0.3, aparteX: 0.4, aparteY: 0.02 };
}

export const paradasDe = (obras: number, porParada: number): number => Math.ceil(obras / porParada);
export const paradaDe = (i: number, p: Plano): number => Math.floor(i / p.porParada);
/** Lado de la obra i: −1 izquierda, 1 derecha. */
export const lado = (i: number): 1 | -1 => (i % 2 ? 1 : -1);

/** z de la cámara en un lugar de una sala de n paradas. */
export function zCamara(u: number, n: number, p: Plano): number {
  const primera = -DENTRO - p.entrada;
  if (u <= 0) return primera + Math.min(1, -u) * p.entrada;
  return primera - Math.min(u, n - 1) * p.entre - Math.max(0, u - n + 1) * p.salida;
}
/** Cara de la pared de la puerta, a `final` metros de donde acaba el recorrido. */
export const zPuerta = (n: number, p: Plano): number => zCamara(n, n, p) - p.puerta.final;

export interface Sitio {
  x: number;
  z: number;
  /** Giro alrededor de la vertical: la obra mira a quien se para delante. */
  giro: number;
}
export function sitio(i: number, n: number, p: Plano): Sitio {
  const s = lado(i);
  const z = zCamara(paradaDe(i, p), n, p) - p.frente;
  if (p.porParada === 2) return { x: s * p.obraX, z: z - (s > 0 ? p.desfase : 0), giro: -s * p.giro };
  return { x: s * p.obraX, z, giro: Math.atan2(s * p.camaraX - s * p.obraX, p.frente) };
}

export interface Mirada {
  x: number;
  z: number;
  /** Giro y cabeceo (radianes). */
  giro: number;
  cabeceo: number;
}

/** Posición y mirada de la cámara en un lugar de la sala. `altura`: la del centro de las obras. */
export function camara(u: number, n: number, p: Plano, altura: number): Mirada {
  const z = zCamara(u, n, p);
  let x = 0;
  let giro = 0;
  let cabeceo = 0;
  const alzar = (dist: number) => Math.atan2(altura - ALTO_OJOS, dist) - Math.atan(p.aparteY * p.tanV);
  if (p.porParada === 2) {
    // Al entrar y al salir mira de frente; en medio, a la altura de las obras
    const dentro = suave(u + 1) * suave(n - u);
    cabeceo = alzar(p.frente) * dentro;
    // Pasa la de la izquierda por la derecha, y al revés: entre las dos casi no queda paso
    if (p.vaiven)
      for (const i of [0, 1]) {
        const k = Math.min(n - 1, Math.max(0, Math.round((sitio(i, n, p).z - z) / p.entre)));
        x -= lado(i) * p.vaiven * suave(1 - Math.abs(sitio(i, n, p).z - k * p.entre - z) / 0.6);
      }
  } else
    for (let i = Math.max(0, Math.floor(u) - 1); i <= Math.min(n - 1, Math.ceil(u) + 1); i++) {
      const peso = suave(1 - Math.abs(u - i) / 0.72);
      if (!peso) continue;
      const s = lado(i);
      const cx = s * p.camaraX;
      const dx = s * p.obraX - cx;
      const dz = Math.max(1.2, z - sitio(i, n, p).z);
      x += peso * cx;
      // Giro negativo = mirar a la derecha
      giro -= peso * (Math.atan2(dx, dz) - s * Math.atan(p.aparteX * p.tanH));
      cabeceo += peso * alzar(Math.hypot(dx, dz));
    }
  // Al llegar a la puerta baja un poco la vista: se ven el dintel y el umbral
  cabeceo += p.puerta.cabeceo * suave((u - n + 0.8) / 0.8);
  return { x, z, giro, cabeceo };
}

/** Cuánto está encendida la obra de la parada i: se enciende de lejos y se apaga al pasarla. */
export const encendido = (u: number, i: number): number => (u < i ? easeInOut(span(u, i - 0.95, i - 0.25)) : 1 - suave((u - i - 0.45) / 0.4));

/**
 * De dos en dos: punto del lienzo (0–1) bajo las obras de dos paradas seguidas, para colgar sus
 * cartelas. `bajo`: altura (m) a la que queda el borde de arriba de la cartela de la obra i.
 */
export function pies(p: Plano, altura: number, bajo: (i: number) => number): [x: number, y: number][] {
  const n = 9;
  return [8, 9, 10, 11].map((i) => {
    const m = camara(paradaDe(i, p), n, p, altura);
    const q = sitio(i, n, p);
    const d = m.z - q.z;
    return [0.5 + (0.5 * (q.x - m.x)) / d / p.tanH, 0.5 - (0.5 * Math.tan(Math.atan2(bajo(i) - ALTO_OJOS, d) - m.cabeceo)) / p.tanV];
  });
}
