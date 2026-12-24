// Salas de la galería 3D de /obras, en el orden del recorrido. Cada una es una entrada propia
// (?serie=…) y termina en una puerta tras la que asoma la siguiente; la última lleva a la
// cuadrícula. Las medidas y la luz de cada sala están en scripts/galeria/.
import type { Serie } from '../lib/obras';

export interface Montaje {
  id: string;
  /**
   * pedestal  la pieza flota encendida sobre un pedestal (fusión aditiva: el negro de la
   *           foto desaparece). Solo sirve con fotos de fondo oscuro y liso.
   * foto      la foto entera, colgada con un marco de luz: el entorno forma parte de ella.
   * vitrina   la joya recortada (src/assets/recortes) dentro de una vitrina.
   * relieve   el relieve recortado por su marco, colgado en la pared.
   * marco     la foto entera enmarcada: relieves tomados en escorzo, que recortados se
   *           verían torcidos.
   * caja      la foto en una caja de luz.
   */
  modo: 'pedestal' | 'foto' | 'vitrina' | 'relieve' | 'marco' | 'caja';
  /** Nivel (0–255) que pasa a negro: el gris del fondo de la foto. */
  negro?: number;
  /**
   * Zona de la foto que se conserva (x0, y0, x1, y1 en 0–1). En un pedestal quita la mesa de
   * la foto; en una caja, las bandas negras de los lados.
   */
  zona?: [number, number, number, number];
  /** Cuánto se disuelve cada borde hacia dentro (izq, arriba, der, abajo). Solo en pedestal. */
  disuelve?: [number, number, number, number];
}

export interface Sala {
  serie: Serie;
  /** Pantallas de scroll (vh) entre una parada y la siguiente. */
  paso: number;
  /** Obras por parada: con dos, una en cada lado. */
  porParada: 1 | 2;
  /** Textos y cabecera: claros sobre una sala oscura, u oscuros sobre una clara. */
  tono: 'oscuro' | 'claro';
  obras: Montaje[];
}

const relieve = (...ids: string[]): Montaje[] => ids.map((id) => ({ id, modo: 'relieve' }));
const marco = (...ids: string[]): Montaje[] => ids.map((id) => ({ id, modo: 'marco' }));

export const salas: Sala[] = [
  {
    serie: 'luz',
    paso: 27,
    porParada: 1,
    tono: 'oscuro',
    // RL-26 abre (es la pieza de la portada) y RL-09 cierra
    obras: [
      { id: 'rl-26', modo: 'pedestal', negro: 62 },
      { id: 'rl-63', modo: 'pedestal', negro: 18, disuelve: [0.17, 0.05, 0.05, 0.05] },
      { id: 'rl-22', modo: 'foto' },
      { id: 'rl-08', modo: 'pedestal', negro: 16, zona: [0.18, 0, 0.655, 0.87], disuelve: [0.02, 0.05, 0.02, 0.03] },
      { id: 'rl-31', modo: 'foto' },
      { id: 'rl-25', modo: 'pedestal', negro: 34, disuelve: [0.06, 0.04, 0.05, 0.12] },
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
  {
    serie: 'orfebreria',
    paso: 30,
    porParada: 2,
    tono: 'claro',
    // Se alternan las opacas y las transparentes: así ninguna pareja se confunde
    obras: ['06', '02', '62', '01', '05', '07', '67', '16', '11', '49', '52', '61', '04', '03', '51'].map((n) => ({ id: `rl-${n}`, modo: 'vitrina' })),
  },
  {
    serie: 'relieves',
    paso: 27,
    porParada: 2,
    tono: 'claro',
    obras: [
      ...relieve('rl-43', 'rl-47'),
      ...marco('rl-36'),
      ...relieve('rl-55', 'rl-44'),
      ...marco('rl-38', 'rl-10'),
      ...relieve('rl-50', 'rl-56'),
      ...marco('rl-41', 'rl-37'),
      ...relieve('rl-40', 'rl-66'),
      ...marco('rl-35', 'rl-46'),
      ...relieve('rl-58', 'rl-48'),
      ...marco('rl-54', 'rl-18', 'rl-19', 'rl-20', 'rl-53', 'rl-57', 'rl-45', 'rl-59', 'rl-15', 'rl-39', 'rl-34'),
    ],
  },
  {
    serie: 'laminas',
    paso: 30,
    porParada: 1,
    tono: 'oscuro',
    // RL-12 y RL-13 cierran la sala
    obras: [
      { id: 'rl-14', modo: 'caja' },
      { id: 'rl-42', modo: 'caja' },
      { id: 'rl-60', modo: 'caja' },
      { id: 'rl-24', modo: 'caja' },
      { id: 'rl-30', modo: 'caja' },
      { id: 'rl-28', modo: 'caja', zona: [0.2225, 0, 0.7775, 1] },
      { id: 'rl-32', modo: 'caja', zona: [0.22, 0, 0.78, 1] },
      { id: 'rl-12', modo: 'caja', zona: [0.18, 0, 0.82, 1] },
      { id: 'rl-13', modo: 'caja' },
    ],
  },
];
