// Capítulos de la portada: revelado de la estrella ligado a la escena fija y
// revelados breves de las obras acompañantes al entrar en pantalla.
import { initMotion, motionEnabled, ScrollTrigger, span } from './motion';
import { revelados } from './reveals';
import type { Revelado } from '../data/capitulos';

export function initChapters(): void {
  // Vídeo «Ver encendida»: funciona también sin movimiento
  document.querySelectorAll<HTMLElement>('[data-encendida]').forEach((box) => {
    const button = box.querySelector<HTMLButtonElement>('[data-play]');
    const frame = box.querySelector<HTMLElement>('.encendida-frame');
    const video = box.querySelector<HTMLVideoElement>('video');
    button?.addEventListener('click', () => {
      if (!frame || !video) return;
      if (!video.src) video.src = video.dataset.src ?? '';
      frame.hidden = false;
      button.hidden = true;
      video.play().catch(() => {});
      video.focus();
    });
  });

  if (!motionEnabled()) return;
  initMotion();

  document.querySelectorAll<HTMLElement>('[data-chapter]').forEach((chapter) => {
    const kind = chapter.dataset.chapter as Revelado;
    const reveal = revelados[kind];
    const pin = chapter.querySelector<HTMLElement>('.chapter-pin')!;
    const star = chapter.querySelector<HTMLElement>('[data-reveal="estrella"]')!;
    const caption = chapter.querySelector<HTMLElement>('[data-caption]')!;
    let t = 0;
    let raf = 0;
    const paint = () => {
      raf = 0;
      reveal.estrella(star, t);
    };
    reveal.estrella(star, 0);
    // Las imágenes pueden cargar después: repintar con su tamaño real
    star.querySelector('img')?.addEventListener('load', () => reveal.estrella(star, t));

    ScrollTrigger.create({
      trigger: pin,
      // Desde que el capítulo asoma a media pantalla hasta el final de la escena fija
      start: 'top 55%',
      end: 'bottom bottom',
      onUpdate: (self) => {
        t = span(self.progress, 0.05, 0.85);
        caption.style.opacity = String(span(self.progress, 0.8, 0.95));
        if (!raf) raf = requestAnimationFrame(paint);
      },
    });

    chapter.querySelectorAll<HTMLElement>('[data-reveal="acompanante"]').forEach((item) => {
      reveal.acompanante(item, 0);
      let ti = 0;
      let rafi = 0;
      item.querySelector('img')?.addEventListener('load', () => reveal.acompanante(item, ti));
      ScrollTrigger.create({
        trigger: item,
        start: 'top 92%',
        end: 'top 52%',
        onUpdate: (self) => {
          ti = self.progress;
          if (!rafi)
            rafi = requestAnimationFrame(() => {
              rafi = 0;
              reveal.acompanante(item, ti);
            });
        },
        onRefresh: (self) => reveal.acompanante(item, self.progress),
      });
    });
  });
}
