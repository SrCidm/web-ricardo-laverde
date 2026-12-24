// Interfaz común de las salas. Una sala no sabe si se está recorriendo o si solo asoma por la
// puerta de la anterior: es la misma, y por eso al cruzar no se nota ningún corte.
import type { Group, Mesh } from 'three';
import type { Serie } from '../../lib/obras';
import type { Comun } from './geometria';
import type { Plano } from './rail';
import type { Par } from './texturas';

export interface Pieza {
  id: string;
  modo: 'pedestal' | 'foto' | 'vitrina' | 'relieve' | 'marco' | 'caja';
  /** Alto entre ancho de la imagen. */
  proporcion: number;
  /** x, y, ancho y alto de la pieza dentro de su foto (0–1). */
  caja: [number, number, number, number];
}
export interface DatosSala {
  serie: Serie;
  paso: number;
  porParada: 1 | 2;
  tono: 'oscuro' | 'claro';
  piezas: Pieza[];
}
export interface SalaViva {
  grupo: Group;
  /** Planos de las obras (userData.i): lo que se puede señalar y a lo que se acerca la cámara. */
  mallas: Mesh[];
  /** Altura del centro de las obras. */
  altura: number;
  /** Con dos obras por parada: punto del lienzo (0–1) del que cuelga la cartela i (se repite cada cuatro). */
  pies?: [x: number, y: number][];
  /** Luz de la sala en un lugar u. `k`: 0 a oscuras, 1 encendida. Devuelve si sigue animándose. */
  luces(u: number, k: number, ahora: number): boolean;
  poner(i: number, par: Par | null): void;
}
export type CrearSala = (datos: DatosSala, p: Plano, n: number, comun: Comun) => SalaViva;
