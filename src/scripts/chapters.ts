// Capítulos de la portada: revelado de la estrella ligado a la escena fija y
// revelados breves de las obras acompañantes al entrar en pantalla.
import { initMotion, motionEnabled, ScrollTrigger, span } from './motion';
import { revelados } from './reveals';
import type { Revelado } from '../data/capitulos';

export function initChapters(): void {
  if (!motionEnabled()) return;
  initMotion();

  document.querySelectorAll<HTMLElement>('[data-chapter]').forEach((chapter) => {
    const kind = chapter.dataset.chapter as Revelado;
    const reveal = revelados[kind];
    const pin = chapter.querySelector<HTMLElement>('.chapter-pin')!;
    const star = chapter.querySelector<HTMLElement>('[data-reveal="estrella"]')!;
    const halo = chapter.querySelector<HTMLElement>('[data-halo]')!;
    const caption = chapter.querySelector<HTMLElement>('[data-caption]')!;
    let t = 0;
    reveal.estrella(star, 0);
    // Las imágenes pueden cargar después: repintar con su tamaño real
    star.querySelector('img')?.addEventListener('load', () => reveal.estrella(star, t));

    ScrollTrigger.create({
      trigger: pin,
      // Desde que la obra asoma por abajo hasta que su escena cabe entera en pantalla
      start: 'top 88%',
      end: 'bottom bottom',
      onUpdate: (self) => {
        // Se pinta aquí mismo: ScrollTrigger ya avisa una vez por fotograma
        t = span(self.progress, 0, 0.95);
        reveal.estrella(star, t);
        // La luz de la obra se derrama a la vez que aparece
        halo.style.opacity = String(span(t, 0.15, 1));
        caption.style.opacity = String(span(self.progress, 0.75, 0.95));
      },
    });

    chapter.querySelectorAll<HTMLElement>('[data-reveal="acompanante"]').forEach((item) => {
      reveal.acompanante(item, 0);
      let ti = 0;
      item.querySelector('img')?.addEventListener('load', () => reveal.acompanante(item, ti));
      const paint = (self: { progress: number }) => {
        ti = self.progress;
        reveal.acompanante(item, ti);
      };
      ScrollTrigger.create({ trigger: item, start: 'top 98%', end: 'top 66%', onUpdate: paint, onRefresh: paint });
    });
  });
}
