// Rutas localizadas: una sola tabla para navegación, selector de idioma y hreflang.
export type Lang = 'es' | 'en';
export const langs: Lang[] = ['es', 'en'];
export const defaultLang: Lang = 'es';

export const routes = {
  home: { es: '/', en: '/en/' },
  obras: { es: '/obras/', en: '/en/works/' },
  trayectoria: { es: '/trayectoria/', en: '/en/about/' },
  contacto: { es: '/contacto/', en: '/en/contact/' },
} as const satisfies Record<string, Record<Lang, string>>;

export type RouteKey = keyof typeof routes;

export function routePath(key: RouteKey, lang: Lang): string {
  return routes[key][lang];
}

// Fichas de obra (las rutas se crean en la sesión 2)
export function obraPath(id: string, lang: Lang): string {
  return lang === 'es' ? `/obras/${id}/` : `/en/works/${id}/`;
}

export function langFromPath(pathname: string): Lang {
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'es';
}

export const navOrder: RouteKey[] = ['obras', 'trayectoria', 'contacto'];
