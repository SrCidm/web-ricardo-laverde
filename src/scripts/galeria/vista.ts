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
const cuadricula = document.querySelector<HTMLElement>('[data-cuadricula]')!;
const FUNDIDO_MS = 260;
let galeria: Promise<Galeria> | null = null;

const url = (v: Vista) => {
  const u = new URL(location.href);
  // Sin serie, /obras es la primera sala; con la de otra, hay que decir cuál se recorre
  if (v === 'galeria' && u.searchParams.has('serie')) u.searchParams.set('serie', seccion.dataset.galeria!);
  u.searchParams.set('vista', v);
  return u;
};

async function poner(v: Vista): Promise<void> {
  html.dataset.vista = v;
  // Detrás de la galería, la cuadrícula ni se ve, ni se anuncia, ni se enfoca
  cuadricula.inert = v === 'galeria';
  window.dispatchEvent(new Event('scroll')); // la cabecera recalcula su tono
  if (v === 'cuadricula') return void galeria?.then((g) => g.cerrar());
  try {
    galeria ??= import('./index').then(async (m) => {
      await m.respiro();
      return m.crearGaleria(seccion, rendirse, aTodas);
    });
    const g = await galeria;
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

/**
 * Por la puerta del final: todas las obras, en la misma página (sin recarga ni franjas). No se
 * guarda como preferencia: la próxima visita vuelve a abrir la galería.
 */
async function aTodas(ms: number): Promise<void> {
  const telon = document.createElement('div');
  telon.className = 'telon';
  const fundir = (opacity: number[], opciones: KeyframeAnimationOptions) => telon.animate({ opacity }, { fill: 'both', easing: 'ease-out', ...opciones }).finished;
  if (ms) {
    document.body.append(telon);
    await fundir([0, 1], { delay: ms - FUNDIDO_MS, duration: FUNDIDO_MS });
  }
  history.replaceState(null, '', url('galeria'));
  const u = new URL(location.pathname, location.href);
  u.searchParams.set('vista', 'cuadricula');
  history.pushState(null, '', u);
  poner('cuadricula');
  window.scrollTo(0, 0);
  window.dispatchEvent(new PopStateEvent('popstate')); // quita el filtro
  cuadricula.querySelector<HTMLElement>('h1')!.focus({ preventScroll: true });
  if (ms) await fundir([1, 0], { duration: 220 });
  telon.remove();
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
