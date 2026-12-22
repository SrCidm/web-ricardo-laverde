// Obras del fondo «a través de las láminas». Cada grupo tiene hasta 3 obras y en cada
// visita sale una al azar (la elige scripts/fondo.ts; el HTML trae la primera).
import type { Serie } from '../lib/obras';

export type Tono = 'noche' | 'pared';
/** Grupos de un fondo por clave: el capítulo, el filtro activo o una sola («pagina»). */
export type Grupos = Record<string, string[]>;

export const fondosObras: Record<Serie | 'todas', string[]> = {
  todas: ['rl-41', 'rl-09', 'rl-14'],
  relieves: ['rl-36', 'rl-41', 'rl-43'],
  laminas: ['rl-60', 'rl-14', 'rl-42'],
  orfebreria: ['rl-06', 'rl-16', 'rl-02'],
  luz: ['rl-09', 'rl-63', 'rl-23'],
};
export const fondoTrayectoria: Grupos = { pagina: ['rl-36', 'rl-41', 'rl-09'] };
export const fondoContacto: Grupos = { pagina: ['rl-09', 'rl-63', 'rl-23'] };

export const fondoUrl = (id: string, tono: Tono) => `/fondos/${tono}/${id}.webp`;
