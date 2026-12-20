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

export async function getObras(): Promise<Obra[]> {
  const obras = await getCollection('obras');
  return obras.sort((a, b) => a.data.numero.localeCompare(b.data.numero, 'es', { numeric: true }));
}

export function tituloDe(obra: Obra, lang: Lang): string {
  const { titulo, title_en } = obra.data;
  return (lang === 'en' ? title_en || titulo : titulo) || '';
}

export function medidasLabel(obra: Obra, lang: Lang): string {
  return obra.data.medidas?.trim() || useTranslations(lang)('works.medidas.consultar');
}

// Texto alternativo construido solo con datos de la ficha: no describe lo que no sabemos.
export function obraAlt(obra: Obra, lang: Lang): string {
  const t = useTranslations(lang);
  const titulo = tituloDe(obra, lang);
  const serie = `${t('works.serie')} ${series[obra.data.serie].nombre}`;
  const base = lang === 'en' ? `${series[obra.data.serie].nombre} ${t('works.serie')}` : serie;
  return [titulo, obra.data.numero, base].filter(Boolean).join(', ');
}
