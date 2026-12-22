// Capítulos de la portada: estrella (destacada en su ficha) y obras acompañantes.
// Orden: Relieves → Láminas → Orfebrería → Luz (la sala oscura cierra).
import type { Serie } from '../lib/obras';

export type Revelado = 'huso' | 'planos' | 'trazo' | 'bandas';

export interface Capitulo {
  serie: Serie;
  estrella: string;
  acompanantes: [string, string, string];
  revelado: Revelado;
  /** El fondo lo deciden las fotos: negras sobre Noche, claras sobre Pared. */
  tono: 'light' | 'dark';
}

export const capitulos: Capitulo[] = [
  { serie: 'relieves', estrella: 'rl-36', acompanantes: ['rl-41', 'rl-43', 'rl-37'], revelado: 'huso', tono: 'dark' },
  // RL-28 y RL-32 no salen aquí: sus fotos llevan bandas negras a los lados
  { serie: 'laminas', estrella: 'rl-60', acompanantes: ['rl-24', 'rl-14', 'rl-30'], revelado: 'planos', tono: 'light' },
  { serie: 'orfebreria', estrella: 'rl-06', acompanantes: ['rl-62', 'rl-02', 'rl-01'], revelado: 'trazo', tono: 'light' },
  { serie: 'luz', estrella: 'rl-09', acompanantes: ['rl-63', 'rl-23', 'rl-29'], revelado: 'bandas', tono: 'dark' },
];
