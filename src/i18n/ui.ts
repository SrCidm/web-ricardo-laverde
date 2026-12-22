// Textos compartidos de la interfaz. Los textos largos de cada página
// viven junto a su componente en src/views/.
import type { Lang } from './routes';

export const ui = {
  es: {
    'site.name': 'Ricardo Laverde Laguna',
    'site.description':
      'Escultor de Xàbia. Escultura cinética en metacrilato y luz: series Luz, Relieves, Láminas y Orfebrería.',
    'skip': 'Saltar al contenido',

    'nav.home': 'Inicio',
    'nav.obras': 'Obras',
    'nav.trayectoria': 'Trayectoria',
    'nav.contacto': 'Contacto',
    'nav.menu': 'Menú',
    'nav.close': 'Cerrar menú',
    'nav.main': 'Principal',
    'lang.switch': 'English',
    'lang.switch.short': 'EN',

    'hero.tagline': 'Escultura cinética en metacrilato y luz, hecha en un taller de Xàbia.',
    'hero.quote': 'Sueño puntos en el espacio y los conecto con líneas virtuales.',

    'works.title': 'Obras',
    'works.subtitle': 'Una exploración del espacio, la luz y la forma',
    'works.filter': 'Filtrar por serie',
    'works.filter.all': 'Todas',
    'works.count': 'obras',
    'works.otherView': 'Otra vista de',
    'works.medidas.consultar': 'Medidas a consultar',

    'work.ask': 'Consultar esta obra',
    'work.prev': 'Anterior',
    'work.next': 'Siguiente',
    'work.video': 'Vídeo de la pieza',
    'work.video.play': 'Reproducir',
    'work.video.pause': 'Pausar',

    'contact.location': 'Jávea (Xàbia), Alicante, España',
    'contact.title': 'Contacto',
    'footer.social': 'Redes',
    'footer.rights': 'Todos los derechos reservados',
  },
  en: {
    'site.name': 'Ricardo Laverde Laguna',
    'site.description':
      'Sculptor based in Xàbia. Kinetic sculpture in acrylic and light: the Luz, Relieves, Láminas and Orfebrería series.',
    'skip': 'Skip to content',

    'nav.home': 'Home',
    'nav.obras': 'Works',
    'nav.trayectoria': 'About',
    'nav.contacto': 'Contact',
    'nav.menu': 'Menu',
    'nav.close': 'Close menu',
    'nav.main': 'Main',
    'lang.switch': 'Español',
    'lang.switch.short': 'ES',

    'hero.tagline': 'Kinetic sculpture in acrylic and light, made in a workshop in Xàbia.',
    'hero.quote': 'I dream of points in space and connect them with virtual lines.',

    'works.title': 'Works',
    'works.subtitle': 'An exploration of space, light and form',
    'works.filter': 'Filter by series',
    'works.filter.all': 'All',
    'works.count': 'works',
    'works.otherView': 'Another view of',
    'works.medidas.consultar': 'Dimensions on request',

    'work.ask': 'Ask about this work',
    'work.prev': 'Previous',
    'work.next': 'Next',
    'work.video': 'Video of the piece',
    'work.video.play': 'Play',
    'work.video.pause': 'Pause',

    'contact.location': 'Jávea (Xàbia), Alicante, Spain',
    'contact.title': 'Contact',
    'footer.social': 'Social',
    'footer.rights': 'All rights reserved',
  },
} as const;

export type UiKey = keyof (typeof ui)['es'];

export function useTranslations(lang: Lang) {
  return (key: UiKey): string => ui[lang][key] ?? ui.es[key];
}
