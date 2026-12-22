// Viaje del hero: acercarse a RL-26 (la película y su cámara están en film.ts).
//
// Tramos sobre el progreso p (0–1) del recorrido fijo (180 vh en escritorio, 145 en
// móvil). Se solapan: siempre hay algo moviéndose (ver SCENES).
//   encendido   de abajo arriba, desde el primer vh
//   cámara      avanza a la vez, hasta su límite de calidad
//   resplandor  desenfoque progresivo + bloom azul hasta que todo es luz
//   nombre      sube a su sitio, lámina a lámina, sobre las placas ya fundidas en luz
//               (antes no llegaría a 4,5:1 de contraste); luego el texto
//   sala        Noche → Pared: el canvas se funde y deja ver el fondo de la página
import { createFilm, loadFrames, plates } from './film';
import { easeInOut, easeOut, initMotion, motionEnabled, ScrollTrigger, span } from './motion';

const SCENES = {
  encendido: [0, 0.27],
  camara: [0, 0.54],
  nombre: [0.58, 0.71],
  lados: [0.665, 0.74],
  texto: [0.665, 0.75],
  resplandor: [0.43, 0.6],
  sala: [0.77, 0.985],
} as const satisfies Record<string, readonly [number, number]>;
// Entre estas dos luces ninguna de las dos tintas llega a 4,5:1 sobre el fondo: la sala
// las cruza de golpe, como un interruptor, y ahí mismo cambia la tinta.
const INTERRUPTOR = [0.004, 0.47] as const;
const NAME_PLATES = 6;
const PARED = 'rgb(232, 233, 229)';
const GRAFITO = 'rgb(27, 28, 32)';

export function initHeroJourney(): void {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (!hero || !motionEnabled()) return;
  initMotion();

  const stage = hero.querySelector<HTMLElement>('.hero-stage')!;
  const canvas = hero.querySelector<HTMLCanvasElement>('.hero-canvas')!;
  const poster = hero.querySelector<HTMLElement>('.poster-inicio')!;
  const nameBox = hero.querySelector<HTMLElement>('[data-hero-name]')!;
  const nameFirst = nameBox.querySelector<HTMLElement>('.name-first')!;
  const nameLast = nameBox.querySelector<HTMLElement>('.name-last')!;
  const nameSides = [nameFirst, nameLast].map((el) => el.firstElementChild as HTMLElement);
  const nameDark = nameBox.querySelector<HTMLElement>('.name-dark')!;
  const nameLight = nameBox.querySelector<HTMLElement>('.name-light')!;
  const lightSlats = Array.from(nameBox.querySelectorAll<HTMLElement>('.name-light .slat-text'));
  const darkSlats = Array.from(nameBox.querySelectorAll<HTMLElement>('.name-dark .slat-text'));
  const ghost = nameBox.querySelector<HTMLElement>('.name-light .slatname-ghost')!;
  const copy = hero.querySelector<HTMLElement>('[data-hero-copy]')!;
  const hint = hero.querySelector<HTMLElement>('[data-hero-hint]')!;
  const debug = new URLSearchParams(location.search).has('debug-hero');

  let progress = 0;
  let raf = 0;
  let minDensity = Infinity;
  const requestRender = () => {
    if (!raf) raf = requestAnimationFrame(render);
  };
  const film = createFilm(stage, canvas, { refresh: requestRender, fallback: poster.querySelector('img')! });

  // ——— Nombre alineado con las placas ———
  function layoutName() {
    const { w, h } = film.size();
    const cam = film.finalCamera();
    const pitch = plates.pitch * cam.scale;
    // Tamaño de letra para que «Laverde» mida exactamente 6 placas
    nameBox.style.fontSize = '100px';
    const ghostW = ghost.getBoundingClientRect().width || 564;
    const size = (100 * NAME_PLATES * pitch) / ghostW;
    nameBox.style.fontSize = `${size.toFixed(2)}px`;
    // Junta de partida: la más cercana a dejar el nombre centrado
    const joints = plates.joints.map((x) => cam.ox + x * cam.scale);
    const ideal = w / 2 - (NAME_PLATES * pitch) / 2;
    let left = joints.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a), joints[0]);
    left = Math.min(Math.max(left, 12), w - NAME_PLATES * pitch - 12);
    const top = h * 0.42 - size * 0.6;
    nameBox.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
    nameBox.setAttribute('data-ready', '');
  }

  function resize() {
    film.resize();
    layoutName();
    requestRender();
  }

  // ——— Pintado ———
  /** Pinta ya, en el mismo fotograma en el que cambia el scroll. */
  function renderNow() {
    if (raf) cancelAnimationFrame(raf);
    render();
  }

  function render() {
    raf = 0;
    const p = progress;
    const glow = easeInOut(span(p, ...SCENES.resplandor));
    const shot = film.paint({ cam: span(p, ...SCENES.camara), on: span(p, ...SCENES.encendido), glow });
    // El canvas sustituye al póster en cuanto tiene un fotograma y, en todo caso, desde el
    // resplandor: el póster es negro y no puede quedarse detrás del nombre ni de la sala.
    const lista = shot.ready || glow > 0;
    canvas.style.visibility = lista ? 'visible' : 'hidden';
    poster.style.visibility = lista ? 'hidden' : 'visible';

    // Nombre: cada lámina sube a su sitio con un pequeño escalonado
    const nameP = span(p, ...SCENES.nombre);
    lightSlats.forEach((el, i) => {
      const local = easeOut(span(nameP, i * 0.08, i * 0.08 + 0.6));
      const y = `translate3d(0, ${((1 - local) * 135).toFixed(2)}%, 0)`;
      el.style.transform = y;
      darkSlats[i].style.transform = y;
    });
    // «Ricardo» y «Laguna» suben tras su línea: sin fundidos, que pasarían por poco contraste
    const side = easeOut(span(p, ...SCENES.lados));
    for (const el of nameSides) el.style.transform = `translate3d(0, ${((1 - side) * 150).toFixed(1)}%, 0)`;

    // Texto y pista
    const leer = span(p, ...SCENES.texto);
    copy.style.clipPath = leer < 1 ? `inset(0 0 ${((1 - leer) * 100).toFixed(1)}% 0)` : 'none';
    hint.style.opacity = String(1 - span(p, 0, 0.04));

    // Luces de sala: el canvas se funde y aparece el fondo de la página
    const raw = easeInOut(span(p, ...SCENES.sala));
    const encendida = raw >= INTERRUPTOR[0];
    const lights = encendida ? INTERRUPTOR[1] + ((raw - INTERRUPTOR[0]) * (1 - INTERRUPTOR[1])) / (1 - INTERRUPTOR[0]) : raw;
    canvas.style.opacity = String(1 - lights);
    stage.style.backgroundColor = lights > 0 ? 'transparent' : '';
    hero!.toggleAttribute('data-fundido', lights > 0);
    nameDark.style.opacity = encendida ? '1' : '0';
    nameLight.style.opacity = encendida ? '0' : '1';
    const ink = encendida ? GRAFITO : PARED;
    nameFirst.style.color = nameLast.style.color = copy.style.color = ink;
    // 'sala': tinta oscura todavía sin fondo, mientras la sala termina de encenderse
    hero!.dataset.headerTone = lights > 0.95 ? 'light' : encendida ? 'sala' : 'over';

    if (debug) {
      minDensity = Math.min(minDensity, shot.density);
      (window as any).__heroDebug = { p, frameIndex: shot.frame, density: shot.density, minDensity, maxZoom: film.maxZoom(), scale: shot.scale };
    }
  }

  // ——— Arranque ———
  resize();
  // Los fotogramas se piden en cuanto el póster (el LCP) está pintado, sin esperar al
  // resto de la página, o antes si el usuario ya hace scroll.
  const posterImg = poster.querySelector('img')!;
  posterImg.decode().catch(() => {}).then(() => requestAnimationFrame(() => setTimeout(loadFrames, 0)));
  window.addEventListener('scroll', loadFrames, { once: true, passive: true });
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 120);
  });
  document.fonts?.ready.then(layoutName);

  ScrollTrigger.create({
    trigger: hero,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => {
      progress = self.progress;
      renderNow();
    },
    onRefresh: (self) => {
      progress = self.progress;
      requestRender();
    },
  });
}
