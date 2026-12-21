import { getCollection, type CollectionEntry } from 'astro:content';
import type { Lang } from '../i18n/routes';
import { useTranslations } from '../i18n/ui';

export type Obra = CollectionEntry<'obras'>;
export type Serie = Obra['data']['serie'];

// Los nombres de serie son nombres propios: se mantienen en los dos idiomas.
export const series: Record<Serie, { nombre: string; color: string }> = {
  luz: { nombre: 'Luz', color: 'led' },
  relieves: { nombre: 'Relieves', color: 'relieve' },
  laminas: { nombre: 'Láminas', color: 'agua' },
  orfebreria: { nombre: 'Orfebrería', color: 'grafito' },
};

/** Orden de los capítulos en la portada (la sala oscura de Luz cierra). */
export const ordenSeries: Serie[] = ['relieves', 'laminas', 'orfebreria', 'luz'];

/** Obras de la colección (sin las entradas de tipo 'otro'), por número de catálogo. */
export async function getObras(): Promise<Obra[]> {
  const obras = await getCollection('obras', (o) => o.data.tipo === 'obra');
  return obras.sort((a, b) => a.data.numero.localeCompare(b.data.numero, 'es', { numeric: true }));
}

export async function getObra(id: string): Promise<Obra> {
  const obra = (await getObras()).find((o) => o.id === id);
  if (!obra) throw new Error(`No existe la obra ${id}`);
  return obra;
}

/** Piezas únicas por serie: varias vistas de una misma pieza (vista_de) cuentan como una. */
export async function contarPorSerie(): Promise<Record<Serie, number>> {
  const piezas = new Map<string, Serie>();
  for (const o of await getObras()) piezas.set(o.data.vista_de ?? o.id, o.data.serie);
  const cuenta = { luz: 0, relieves: 0, laminas: 0, orfebreria: 0 } as Record<Serie, number>;
  for (const serie of piezas.values()) cuenta[serie]++;
  return cuenta;
}

export function tituloDe(obra: Obra, lang: Lang): string {
  const { titulo, title_en } = obra.data;
  return (lang === 'en' ? title_en || titulo : titulo) || '';
}

export function medidasLabel(obra: Obra, lang: Lang): string {
  return obra.data.medidas?.trim() || useTranslations(lang)('works.medidas.consultar');
}

const SIN_TITULO = new Set(['sin título', 'untitled', '']);

/** Título real o cadena vacía si la obra no lo tiene («Sin título» no cuenta). */
export function tituloReal(obra: Obra, lang: Lang): string {
  const titulo = tituloDe(obra, lang);
  return SIN_TITULO.has(titulo.trim().toLowerCase()) ? '' : titulo;
}

// Texto alternativo construido solo con datos de la ficha: «RL-36, serie Relieves».
export function obraAlt(obra: Obra, lang: Lang): string {
  const nombre = series[obra.data.serie].nombre;
  const serie = lang === 'en' ? `${nombre} series` : `serie ${nombre}`;
  return [tituloReal(obra, lang), obra.data.numero, serie].filter(Boolean).join(', ');
}
