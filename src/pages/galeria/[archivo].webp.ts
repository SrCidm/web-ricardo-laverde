// Texturas de la galería (ver lib/galeria.ts): /galeria/<obra>.webp, /galeria/<obra>-reflejo.webp
// en la sala Luz y /galeria/todas.webp, la retícula de la última puerta.
import type { APIRoute } from 'astro';
import { salas } from '../../data/galeria';
import { reflejo, reticula, textura } from '../../lib/galeria';
import { getObra, getObras } from '../../lib/obras';

export async function getStaticPaths() {
  const rutas = await Promise.all(
    salas.flatMap(({ serie, obras }) =>
      obras.map(async (montaje) => {
        const obra = await getObra(montaje.id);
        const foto = { params: { archivo: montaje.id }, props: { hacer: () => textura(obra, montaje) } };
        // Solo el suelo oscuro refleja
        return serie === 'luz' ? [foto, { params: { archivo: `${montaje.id}-reflejo` }, props: { hacer: () => reflejo(obra, montaje) } }] : [foto];
      }),
    ),
  );
  const obras = await getObras();
  return [...rutas.flat(), { params: { archivo: 'todas' }, props: { hacer: () => reticula(obras) } }];
}

export const GET: APIRoute = async ({ props }) =>
  new Response(new Uint8Array(await (props.hacer as () => Promise<Buffer>)()), { headers: { 'Content-Type': 'image/webp' } });
