// Capítulos de la portada: estrella (destacada en su ficha) y obras acompañantes.
// Orden: Relieves → Láminas → Orfebrería → Luz (la sala oscura cierra).
import type { Serie } from '../lib/obras';
import type perfiles from './perfiles.json';

export type Revelado = 'huso' | 'planos' | 'trazo' | 'bandas';
/** Siluetas del fondo de líneas (scripts/vision/profiles.py). */
export type Perfil = keyof typeof perfiles;

/** Perfil del fondo de cada serie: RL-41, RL-60, RL-05 y RL-09. */
export const perfilDe: Record<Serie, Perfil> = { relieves: 'huso', laminas: 'lamina', orfebreria: 'aro', luz: 'ola' };
/** Perfil de /obras sin filtrar: el zigzag de RL-43. */
export const perfilObras: Perfil = 'zigzag';

export const capitulos: { serie: Serie; estrella: string; acompanantes: string[]; revelado: Revelado; perfil: Perfil; tono: 'light' | 'dark' }[] = [
  { serie: 'relieves', estrella: 'rl-36', acompanantes: ['rl-41', 'rl-37', 'rl-43', 'rl-55'], revelado: 'huso', perfil: perfilDe.relieves, tono: 'light' },
  { serie: 'laminas', estrella: 'rl-60', acompanantes: ['rl-28', 'rl-32', 'rl-24', 'rl-30'], revelado: 'planos', perfil: perfilDe.laminas, tono: 'light' },
  { serie: 'orfebreria', estrella: 'rl-06', acompanantes: ['rl-62', 'rl-02', 'rl-01', 'rl-67'], revelado: 'trazo', perfil: perfilDe.orfebreria, tono: 'light' },
  { serie: 'luz', estrella: 'rl-09', acompanantes: ['rl-63', 'rl-23', 'rl-29', 'rl-21'], revelado: 'bandas', perfil: perfilDe.luz, tono: 'dark' },
];
