// Capítulos de la portada: estrella (destacada en su ficha) y obras acompañantes.
// Orden: Relieves → Láminas → Orfebrería → Luz (la sala oscura cierra).
import type { Serie } from '../lib/obras';

export type Revelado = 'huso' | 'planos' | 'trazo' | 'bandas';

export const capitulos: { serie: Serie; estrella: string; acompanantes: string[]; revelado: Revelado; tono: 'light' | 'dark' }[] = [
  { serie: 'relieves', estrella: 'rl-36', acompanantes: ['rl-41', 'rl-37', 'rl-43', 'rl-55'], revelado: 'huso', tono: 'light' },
  { serie: 'laminas', estrella: 'rl-60', acompanantes: ['rl-28', 'rl-32', 'rl-24', 'rl-30'], revelado: 'planos', tono: 'light' },
  { serie: 'orfebreria', estrella: 'rl-06', acompanantes: ['rl-62', 'rl-02', 'rl-01', 'rl-67'], revelado: 'trazo', tono: 'light' },
  { serie: 'luz', estrella: 'rl-09', acompanantes: ['rl-63', 'rl-23', 'rl-29', 'rl-21'], revelado: 'bandas', tono: 'dark' },
];
