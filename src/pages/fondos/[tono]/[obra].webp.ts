// /fondos/<tono>/<obra>.webp: obras desenfocadas del fondo (ver lib/fondo.ts).
import type { APIRoute } from 'astro';
import { capitulos } from '../../../data/capitulos';
import { fondoContacto, fondosObras, fondoTrayectoria, type Tono } from '../../../data/fondos';
import { fondoDe } from '../../../lib/fondo';
import { getObras, type Obra } from '../../../lib/obras';

export async function getStaticPaths() {
  const obras = await getObras();
  const usados: Record<Tono, Set<string>> = {
    noche: new Set(capitulos.filter((c) => c.tono === 'dark').map((c) => c.estrella)),
    pared: new Set([
      ...capitulos.filter((c) => c.tono === 'light').map((c) => c.estrella),
      ...[fondosObras, fondoTrayectoria, fondoContacto].flatMap((g) => Object.values(g).flat()),
    ]),
  };
  // Cada ficha lleva su propia obra de fondo, en el tono de su sala
  for (const o of obras) usados[o.data.serie === 'luz' ? 'noche' : 'pared'].add(o.id);
  return (['noche', 'pared'] as const).flatMap((tono) =>
    obras.filter((o) => usados[tono].has(o.id)).map((obra) => ({ params: { tono, obra: obra.id }, props: { obra, tono } })),
  );
}

export const GET: APIRoute = async ({ props }) => {
  const webp = await fondoDe(props.obra as Obra, props.tono as Tono);
  return new Response(new Uint8Array(webp), { headers: { 'Content-Type': 'image/webp' } });
};
