// Cierre de la portada, «Salir de la pieza»: la película del hero al revés, con la
// misma cámara y los mismos fotogramas ya descargados.
//   entrada    mientras la escena sube: aparece el interior y se disipa el resplandor
//   retirada   la cámara sale de entre las placas hasta la pieza entera
//   apagado    la luz baja de arriba abajo hasta la penumbra del inicio
import { createFilm, loadFrames } from './film';
import { easeInOut, easeOut, initMotion, motionEnabled, ScrollTrigger, span } from './motion';

const RETIRADA = [0, 0.8] as const;
const APAGADO = [0.55, 1] as const;

export function initSalida(): void {
  const root = document.querySelector<HTMLElement>('[data-salida]');
  if (!root || !motionEnabled()) return;
  initMotion();
  const stage = root.querySelector<HTMLElement>('.salida-stage')!;
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;

  let entry = 0; // 0–1 mientras la escena entra en pantalla
  let q = 0; // 0–1 a lo largo del tramo fijo
  let raf = 0;
  const requestRender = () => {
    if (!raf) raf = requestAnimationFrame(render);
  };
  const film = createFilm(stage, canvas, { refresh: requestRender, floor: true });

  function render() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (entry <= 0) return;
    const shot = film.paint({
      cam: 1 - span(q, ...RETIRADA),
      on: 1 - span(q, ...APAGADO),
      glow: 0.75 * (1 - easeInOut(span(entry, 0.3, 1))),
    });
    canvas.style.opacity = shot.ready ? String(easeOut(span(entry, 0.12, 0.7))) : '0';
    if (new URLSearchParams(location.search).has('debug-hero'))
      (window as any).__salidaDebug = { entry, q, density: shot.density, frame: shot.frame };
  }

  const update = () => {
    const vh = stage.offsetHeight;
    const pin = root!.offsetHeight - vh;
    const top = parseFloat(getComputedStyle(stage).top) || 0;
    const scrolled = window.innerHeight - root!.getBoundingClientRect().top;
    const lead = window.innerHeight - top; // recorrido hasta que la escena se fija
    entry = Math.min(1, Math.max(0, scrolled / lead));
    q = Math.min(1, Math.max(0, (scrolled - lead) / pin));
  };

  film.resize();
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      film.resize();
      requestRender();
    }, 120);
  });

  ScrollTrigger.create({
    trigger: root,
    start: 'top bottom',
    // La escena se fija a `top`: su tramo acaba cuando el final llega a su borde inferior
    end: () => `bottom ${(parseFloat(getComputedStyle(stage).top) || 0) + stage.offsetHeight}px`,
    onEnter: loadFrames,
    onUpdate: () => {
      update();
      render();
    },
    onRefresh: () => {
      update();
      requestRender();
    },
  });
}
