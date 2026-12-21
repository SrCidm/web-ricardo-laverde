// Movimiento compartido: GSAP + ScrollTrigger + Lenis.
// Solo se activa cuando <html> tiene la clase `motion` (JS disponible y sin
// prefers-reduced-motion): ver el script inline de Layout.astro. Sin ella, todo
// el contenido queda visible y estático.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

export const motionEnabled = (): boolean => document.documentElement.classList.contains('motion');

let lenis: Lenis | null = null;

export function initMotion(): Lenis | null {
  if (!motionEnabled() || lenis) return lenis;
  // La barra del navegador móvil cambia el alto del viewport al hacer scroll: no
  // recalcular por eso (evita saltos).
  ScrollTrigger.config({ ignoreMobileResize: true });
  // Lenis suaviza la rueda; el táctil y el teclado siguen siendo nativos.
  lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1, syncTouch: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  // Depuración y grabación de vídeos de scroll: ?debug-hero expone Lenis
  if (new URLSearchParams(location.search).has('debug-hero')) (window as any).__lenis = lenis;
  // Los enlaces a anclas internas pasan por Lenis para que el scroll sea coherente
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || !lenis) return;
    const target = document.querySelector(a.getAttribute('href')!);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target as HTMLElement, { offset: 0 });
    history.replaceState(null, '', a.getAttribute('href'));
    (target as HTMLElement).focus({ preventScroll: true });
  });
  return lenis;
}

export { gsap, ScrollTrigger };

/** Interpolación por tramos: puntos [x, y] ordenados por x. */
export function piecewise(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/** Progreso local de un tramo [a, b] dentro de un progreso global, recortado a 0–1. */
export const span = (p: number, a: number, b: number): number => Math.min(Math.max((p - a) / (b - a), 0), 1);

export const easeInOut = (t: number): number => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
export const easeOut = (t: number): number => 1 - (1 - t) ** 4;
