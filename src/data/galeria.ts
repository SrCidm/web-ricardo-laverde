// Salas de la galería 3D de /obras. Cada sala es una entrada propia (?serie=…): añadir una
// serie aquí basta para que tenga recorrido. Fase 1: solo Luz.
import type { Serie } from '../lib/obras';

export interface Montaje {
  id: string;
  /**
   * pedestal  la pieza flota encendida sobre un pedestal (fusión aditiva: el negro de la
   *           foto desaparece). Solo sirve con fotos de fondo oscuro y liso.
   * foto      la foto entera, colgada con un marco de luz: el entorno forma parte de ella.
   */
  modo: 'pedestal' | 'foto';
  /** Nivel (0–255) que pasa a negro: el gris del fondo de la foto. */
  negro?: number;
  /**
   * Zona de la foto que se conserva (x0, y0, x1, y1 en 0–1) y cuánto se disuelve cada borde
   * hacia dentro (izq, arriba, der, abajo). Quita la mesa de la foto y suaviza los lados en
   * los que el encuadre corta la pieza.
   */
  zona?: [number, number, number, number];
  disuelve?: [number, number, number, number];
}

export interface Sala {
  serie: Serie;
  /** Pantallas de scroll (vh) entre una obra y la siguiente. */
  paso: number;
  obras: Montaje[];
  /** Sala que sigue al final del pasillo (Fase 2). */
  siguiente?: Serie;
}

export const salas: Sala[] = [
  {
    serie: 'luz',
    paso: 45,
    // RL-26 abre (es la pieza de la portada) y RL-09 cierra. RL-25 es otra vista de RL-26:
    // está en la cuadrícula, no en el recorrido.
    obras: [
      { id: 'rl-26', modo: 'pedestal', negro: 62 },
      { id: 'rl-63', modo: 'pedestal', negro: 18, disuelve: [0.17, 0.05, 0.05, 0.05] },
      { id: 'rl-22', modo: 'foto' },
      { id: 'rl-08', modo: 'pedestal', negro: 16, zona: [0.18, 0, 0.655, 0.87], disuelve: [0.02, 0.05, 0.02, 0.03] },
      { id: 'rl-31', modo: 'foto' },
      { id: 'rl-27', modo: 'foto' },
      { id: 'rl-21', modo: 'pedestal', negro: 42 },
      { id: 'rl-65', modo: 'pedestal', negro: 30, zona: [0.06, 0, 0.84, 0.95], disuelve: [0.06, 0.03, 0.12, 0.12] },
      { id: 'rl-64', modo: 'foto' },
      { id: 'rl-29', modo: 'foto' }, // sobre negro perdería su marco, que es parte de la pieza
      { id: 'rl-23', modo: 'pedestal', negro: 60, zona: [0.2, 0, 1, 1], disuelve: [0.14, 0.05, 0.03, 0.05] },
      { id: 'rl-33', modo: 'foto' },
      { id: 'rl-09', modo: 'pedestal', negro: 22, disuelve: [0.05, 0.03, 0.17, 0.08] },
    ],
  },
];
