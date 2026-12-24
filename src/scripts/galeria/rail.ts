// Raíl de la cámara: funciones puras de scroll → posición y mirada. No saben nada de Three
// ni de cuántas obras hay ni de cuánto scroll ocupa cada una (sala.paso), así que cada sala
// puede llevar su propio ritmo.
import { easeInOut, span } from '../motion';

export const suave = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Tramos de entrada (el título de la sala) y de salida (el cierre), en vh. */
export const ENTRADA = 60;
export const SALIDA = 80;

export interface Tramo {
  obras: number;
  paso: number;
}
export const largoVh = ({ obras, paso }: Tramo): number => ENTRADA + paso * (obras - 1) + SALIDA;

/** Lugar en el pasillo: −1 entrada, 0…n−1 delante de cada obra, n cierre. */
export function lugar(vh: number, { obras, paso }: Tramo): number {
  const u =
    vh < ENTRADA
      ? vh / ENTRADA - 1
      : vh < ENTRADA + paso * (obras - 1)
        ? (vh - ENTRADA) / paso
        : obras - 1 + (vh - ENTRADA - paso * (obras - 1)) / SALIDA;
  const x = Math.min(obras, Math.max(-1, u));
  // Más despacio delante de cada obra y más deprisa entre ellas, sin llegar a parar
  return x - (0.5 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
}
/** Scroll (vh) que deja la cámara delante de la obra i (i = obras: el cierre). */
export const vhDe = (i: number, { obras, paso }: Tramo): number => (i >= obras ? largoVh({ obras, paso }) : ENTRADA + i * paso);

export interface Plano {
  fov: number;
  /** Distancia a la obra cuando la cámara está delante de ella. */
  frente: number;
  /** Distancia entre obras. */
  entre: number;
  /** Separación de las obras y de la cámara respecto al eje del pasillo. */
  obraX: number;
  camaraX: number;
  /** Desplazamiento de la obra en pantalla (en semianchos y semialtos). */
  aparteX: number;
  aparteY: number;
  /** Hueco de la puerta del final, distancia a la que se detiene la cámara y cabeceo allí. */
  puerta: { ancho: number; alto: number; final: number; cabeceo: number };
}
export const ALTO_OJOS = 1.6;
export const FOTO = [2.2, 1.65] as const;

/** Encuadre según la proporción: en vertical, la obra centrada y la cartela debajo. */
export function plano(aspecto: number): Plano {
  if (aspecto < 0.95) {
    const fov = 56;
    // La obra cuelga a más de media foto del eje: al pasarla, la cámara no la atraviesa
    const obraX = 1.6;
    const lejos = Math.max(3.4, FOTO[0] / (0.94 * 2 * Math.tan((fov * Math.PI) / 360) * aspecto));
    const frente = Math.sqrt(lejos ** 2 - obraX ** 2);
    // Puerta más estrecha: así se ven las jambas también en vertical
    const puerta = { ancho: 1.6, alto: 2.5, final: Math.max(3.2, 1.6 / (0.9 * 2 * Math.tan((fov * Math.PI) / 360) * aspecto)), cabeceo: -0.07 };
    return { fov, frente, entre: frente * 1.12, obraX, camaraX: 0, aparteX: 0, aparteY: 0.17, puerta };
  }
  const fov = 42;
  // La foto ocupa la mitad del ancho, sin pasar del 62 % del alto
  const tan = Math.tan((fov * Math.PI) / 360);
  const frente = Math.max(FOTO[0] / (0.5 * 2 * tan * aspecto), FOTO[1] / (0.62 * 2 * tan));
  const puerta = { ancho: 2.1, alto: 2.35, final: Math.max(3.7, 2.1 / (0.52 * 2 * tan * aspecto)), cabeceo: -0.07 };
  return { fov, frente, entre: Math.max(4.8, frente * 1.22), obraX: 1.9, camaraX: -0.3, aparteX: 0.4, aparteY: 0.02, puerta };
}

export const lado = (i: number): 1 | -1 => (i % 2 ? 1 : -1);
export const zDe = (i: number, p: Plano): number => -i * p.entre;
/** Cara de la pared del fondo: a `final` metros de donde acaba el recorrido. */
export const zPuerta = (n: number, p: Plano): number => zDe(n, p) + p.frente - p.puerta.final;

export interface Mirada {
  x: number;
  z: number;
  /** Giro y cabeceo (radianes). */
  giro: number;
  cabeceo: number;
}

/** Posición y mirada de la cámara en un lugar del pasillo. */
export function camara(u: number, n: number, p: Plano, aspecto: number, altura: (i: number) => number): Mirada {
  const z = zDe(u, p) + p.frente;
  let x = 0;
  let giro = 0;
  let cabeceo = 0;
  const tanV = Math.tan((p.fov * Math.PI) / 360);
  for (let i = Math.max(0, Math.floor(u) - 1); i <= Math.min(n - 1, Math.ceil(u) + 1); i++) {
    const peso = suave(1 - Math.abs(u - i) / 0.72);
    if (!peso) continue;
    const s = lado(i);
    const cx = s * p.camaraX;
    const dx = s * p.obraX - cx;
    const dz = Math.max(1.2, z - zDe(i, p));
    x += peso * cx;
    // Giro negativo = mirar a la derecha
    giro -= peso * (Math.atan2(dx, dz) - s * Math.atan(p.aparteX * tanV * aspecto));
    cabeceo += peso * (Math.atan2(altura(i) - ALTO_OJOS, Math.hypot(dx, dz)) - Math.atan(p.aparteY * tanV));
  }
  // Al llegar a la puerta baja un poco la vista: se ven el dintel y el umbral
  cabeceo += p.puerta.cabeceo * suave((u - n + 0.8) / 0.8);
  return { x, z, giro, cabeceo };
}

/** Cuánto está encendida la obra i: empieza a encenderse de lejos y se apaga al pasarla. */
export const encendido = (u: number, i: number): number => (u < i ? easeInOut(span(u, i - 0.95, i - 0.25)) : 1 - suave((u - i - 0.45) / 0.4));
