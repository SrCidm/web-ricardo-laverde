// Movimiento compartido: GSAP + ScrollTrigger + Lenis.
// Solo se activa cuando <html> tiene la clase `motion` (JS disponible y sin
// prefers-reduced-motion): ver el script inline de Layout.astro. Sin ella, todo
// el contenido queda visible y estático.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { motionEnabled } from './motion-flag';

gsap.registerPlugin(ScrollTrigger);

export { motionEnabled };

let lenis: Lenis | null = null;

export function initMotion(): Lenis | null {
  if (!motionEnabled() || lenis) return lenis;
  // La barra del navegador móvil cambia el alto del viewport al hacer scroll: no
  // recalcular por eso (evita saltos).
  ScrollTrigger.config({ ignoreMobileResize: true });
  // Lenis solo quita el escalón de la rueda; el táctil y el teclado siguen siendo
  // nativos. Con lerp 0,3 el 90 % de un golpe de rueda llega en ~130 ms: con valores
  // bajos (0,12) la página parece ir a remolque del scroll.
  lenis = new Lenis({ lerp: 0.3, wheelMultiplier: 1, syncTouch: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  // Al llegar las fuentes cambian algunas alturas: recalcular los tramos
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  // Depuración y grabación de vídeos de scroll: ?debug-hero expone Lenis
  if (new URLSearchParams(location.search).has('debug-hero')) (window as any).__lenis = lenis;
  // Los enlaces a anclas internas pasan por Lenis para que el scroll sea coherente
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a || !lenis) return;
    const target = document.querySelector(a.getAttribute('href')!);
    if (!target) return;
    e.preventDefault();
    lenis.scrollTo(target as HTMLElement, { offset: 0, duration: 0.9 });
    history.replaceState(null, '', a.getAttribute('href'));
    (target as HTMLElement).focus({ preventScroll: true });
  });
  return lenis;
}

export { gsap, ScrollTrigger };

/** Progreso local de un tramo [a, b] dentro de un progreso global, recortado a 0–1. */
export const span = (p: number, a: number, b: number): number => Math.min(Math.max((p - a) / (b - a), 0), 1);

// Curvas para animación ligada al scroll: el dedo o la rueda ya ponen la aceleración.
// Son suaves a propósito; con curvas fuertes (cuárticas) cada escena casi no se mueve
// en sus extremos y el scroll parece no hacer nada.
export const easeInOut = (t: number): number => (t + t * t * (3 - 2 * t)) / 2;
export const easeOut = (t: number): number => 1 - (1 - t) ** 2;
