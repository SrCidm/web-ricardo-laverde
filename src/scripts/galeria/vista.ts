// Vistas e historial de /obras: galería (cuatro salas, ?serie=…) o cuadrícula. La vista y la
// sala iniciales las deciden, antes de pintar, los scripts en línea de ObrasPage.astro
// (window.__vista) y Galeria.astro (window.__salas); aquí se carga Three solo si hace falta.
// Cada entrada del historial recuerda en su estado la vista (v) y el lugar de la sala (u).
import type { Serie } from '../../lib/obras';
import type { Galeria } from './index';

type Vista = 'galeria' | 'cuadricula';

const html = document.documentElement;
const vista = (window as any).__vista as { decidir(): Vista };
const salas = (window as any).__salas as { deUrl(): Serie; poner(serie: Serie): void };
const seccion = document.querySelector<HTMLElement>('[data-galeria]')!;
const cuadricula = document.querySelector<HTMLElement>('[data-cuadricula]')!;
const FUNDIDO_MS = 260;
let galeria: Promise<Galeria> | null = null;
let viva: Galeria | null = null;

const lugarGuardado = (): number => (typeof history.state?.u === 'number' ? history.state.u : -1);
const guardar = (u: number) => history.replaceState({ v: 'galeria', u }, '');
/** Dirección de una sala, o de la cuadrícula con el filtro que hubiera. */
function url(v: Vista, serie?: Serie): URL {
  const u = new URL(location.href);
  if (serie) u.searchParams.set('serie', serie);
  if (v === 'cuadricula') u.searchParams.set('vista', v);
  else u.searchParams.delete('vista');
  return u;
}

async function poner(v: Vista, u = -1): Promise<void> {
  html.dataset.vista = v;
  // Detrás de la galería, la cuadrícula ni se ve, ni se anuncia, ni se enfoca
  cuadricula.inert = v === 'galeria';
  // En la galería el sitio lo pone el recorrido, no los píxeles de scroll
  history.scrollRestoration = v === 'galeria' ? 'manual' : 'auto';
  window.dispatchEvent(new Event('scroll')); // la cabecera recalcula su tono
  if (v === 'cuadricula') return void galeria?.then((g) => html.dataset.vista === 'cuadricula' && g.cerrar());
  try {
    if (!viva) {
      // Los textos de la sala, ya; la escena, cuando llegue
      salas.poner(salas.deUrl());
      galeria ??= import('./index').then(async (m) => {
        await m.respiro();
        return m.crearGaleria(seccion, { rendirse, aTodas, cruzada, guardar });
      });
      viva = await galeria;
      u = lugarInicial ?? lugarGuardado();
      lugarInicial = null;
    }
    if (html.dataset.vista === 'galeria') viva.abrir(salas.deUrl(), u);
  } catch (e) {
    console.warn('Galería no disponible:', e);
    galeria = null;
    rendirse();
  }
}
/** Al recargar se abre la sala por su entrada; al volver de una ficha, donde se estaba. */
let lugarInicial: number | null = null;

/** El dispositivo no puede con la sala: cuadrícula, sin guardarlo como preferencia. */
function rendirse(): void {
  history.replaceState({ v: 'cuadricula' }, '', url('cuadricula'));
  html.removeAttribute('data-webgl'); // y sin el botón que la ofrece
  poner('cuadricula').then(() => window.scrollTo(0, 0));
}

/** De una sala a otra: la que se deja se recuerda en su puerta. */
function cruzada(a: Serie): void {
  guardar(999);
  history.pushState({ v: 'galeria', u: -1 }, '', url('galeria', a));
}

/** Con el plano: directo a la entrada de otra sala (o de la misma). */
function saltar(a: Serie): void {
  if (a !== seccion.dataset.galeria) {
    if (viva) guardar(viva.lugar());
    history.pushState({ v: 'galeria', u: -1 }, '', url('galeria', a));
  }
  poner('galeria');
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
  guardar(999);
  const u = new URL(location.pathname, location.href);
  u.searchParams.set('vista', 'cuadricula');
  history.pushState({ v: 'cuadricula' }, '', u);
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
      history.replaceState(html.dataset.vista === 'galeria' ? { v: 'galeria', u: viva?.lugar() ?? -1 } : { v: 'cuadricula' }, '');
      history.pushState({ v, u: -1 }, '', url(v));
      window.scrollTo(0, 0);
      poner(v);
      window.dispatchEvent(new PopStateEvent('popstate'));
      // El botón pulsado desaparece con su vista: el foco pasa a su equivalente
      document.querySelector<HTMLElement>(`[data-ver]:not([data-ver="${v}"])`)?.focus({ preventScroll: true });
    }),
  );
  seccion.querySelectorAll<HTMLElement>('[data-ir]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      saltar(a.dataset.ir as Serie);
    }),
  );
  window.addEventListener('popstate', (e) => {
    if (!e.isTrusted) return; // los que se lanzan aquí son para el filtro de la cuadrícula
    const v = vista.decidir();
    if (v === 'galeria') poner(v, lugarGuardado());
    else if (v !== html.dataset.vista) poner(v);
  });
  const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if (nav?.type !== 'back_forward') lugarInicial = -1;
  // La primera vez, tras cargar la página: Three no compite con el título, que ya se lee
  const inicial = () => html.dataset.vista === 'galeria' && poner('galeria');
  if (document.readyState === 'complete') inicial();
  else window.addEventListener('load', () => setTimeout(inicial, 0), { once: true });
}
