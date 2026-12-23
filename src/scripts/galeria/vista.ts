// Cambio entre galería y cuadrícula. La vista inicial la decide, antes de pintar, el script
// en línea de ObrasPage.astro (window.__vista); aquí se carga Three solo si hace falta.
import type { Galeria } from './index';

type Vista = 'galeria' | 'cuadricula';
interface Decidir {
  decidir(): Vista;
}

const html = document.documentElement;
const vista = (window as any).__vista as Decidir;
const seccion = document.querySelector<HTMLElement>('[data-galeria]')!;
let galeria: Promise<Galeria> | null = null;

const url = (v: Vista) => {
  const u = new URL(location.href);
  if (v === 'galeria') u.searchParams.set('serie', seccion.dataset.galeria!);
  u.searchParams.set('vista', v);
  return u;
};

/** Deja pintar y atender a quien usa la página entre dos trabajos largos. */
const respiro = () => new Promise<void>((ok) => setTimeout(ok, 0));

async function poner(v: Vista): Promise<void> {
  html.dataset.vista = v;
  window.dispatchEvent(new Event('scroll')); // la cabecera recalcula su tono
  if (v === 'cuadricula') return void galeria?.then((g) => g.cerrar());
  try {
    galeria ??= import('./index').then(async (m) => {
      await respiro();
      return m.crearGaleria(seccion, rendirse);
    });
    const g = await galeria;
    await respiro();
    if (html.dataset.vista === 'galeria') g.abrir();
  } catch (e) {
    console.warn('Galería no disponible:', e);
    galeria = null;
    rendirse();
  }
}

/** El dispositivo no puede con la sala: cuadrícula, sin guardarlo como preferencia. */
function rendirse(): void {
  history.replaceState(null, '', url('cuadricula'));
  html.removeAttribute('data-webgl'); // y sin el botón que la ofrece
  poner('cuadricula').then(() => window.scrollTo(0, 0));
}

export function initVista(): void {
  document.querySelectorAll<HTMLElement>('[data-ver]').forEach((boton) =>
    boton.addEventListener('click', () => {
      const v = boton.dataset.ver as Vista;
      try {
        localStorage.setItem('vista-obras', v);
      } catch {
        // Navegación privada: la elección vale solo para esta página
      }
      // La entrada que se deja recuerda su vista: «atrás» vuelve a ella, no a la preferencia
      history.replaceState(null, '', url(html.dataset.vista as Vista));
      history.pushState(null, '', url(v));
      window.scrollTo(0, 0);
      poner(v);
      window.dispatchEvent(new PopStateEvent('popstate'));
      // El botón pulsado desaparece con su vista: el foco pasa a su equivalente
      document.querySelector<HTMLElement>(`[data-ver]:not([data-ver="${v}"])`)?.focus({ preventScroll: true });
    }),
  );
  window.addEventListener('popstate', () => {
    const v = vista.decidir();
    if (v !== html.dataset.vista) poner(v);
  });
  // La primera vez, tras cargar la página: Three no compite con el título, que ya se lee
  const inicial = () => html.dataset.vista === 'galeria' && poner('galeria');
  if (document.readyState === 'complete') inicial();
  else window.addEventListener('load', () => setTimeout(inicial, 0), { once: true });
}
