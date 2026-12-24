// /galeria/<obra>.webp y /galeria/<obra>-reflejo.webp (ver lib/galeria.ts).
import type { APIRoute } from 'astro';
import { salas, type Montaje } from '../../data/galeria';
import { reflejo, textura } from '../../lib/galeria';
import { getObra, type Obra } from '../../lib/obras';

export async function getStaticPaths() {
  const montajes = salas.flatMap((s) => s.obras);
  const rutas = await Promise.all(
    montajes.map(async (montaje) => {
      const props = { obra: await getObra(montaje.id), montaje };
      const foto = { params: { archivo: montaje.id }, props: { ...props, es: 'textura' } };
      if (montaje.modo === 'vitrina') return [foto]; // sobre un suelo claro no hay reflejo
      return [
        foto,
        { params: { archivo: `${montaje.id}-reflejo` }, props: { ...props, es: 'reflejo' } },
      ];
    }),
  );
  return rutas.flat();
}

export const GET: APIRoute = async ({ props }) => {
  const webp = await (props.es === 'reflejo' ? reflejo : textura)(props.obra as Obra, props.montaje as Montaje);
  return new Response(new Uint8Array(webp), { headers: { 'Content-Type': 'image/webp' } });
};
