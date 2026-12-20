// @ts-check
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';

// URL pública del sitio (canonical, OG, hreflang, sitemap, robots.txt).
// Orden: PUBLIC_SITE_URL → dominio de producción de Vercel → URL del deployment → local.
// No se fija ningún dominio propio hasta que esté decidido: bastará con definir PUBLIC_SITE_URL.
const mode = process.argv.includes('dev') ? 'development' : 'production';
const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };

function resolveSite() {
  if (env.PUBLIC_SITE_URL) return env.PUBLIC_SITE_URL;
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return 'http://localhost:4321';
}

export default defineConfig({
  site: resolveSite(),

  integrations: [
    // global.css ya incluye las directivas de Tailwind
    tailwind({ applyBaseStyles: false }),
    // Las alternativas de idioma van en el <head> de cada página (slugs localizados)
    sitemap({ filter: (page) => !page.includes('/404') }),
  ],

  i18n: {
    locales: ['es', 'en'],
    defaultLocale: 'es',
    routing: { prefixDefaultLocale: false },
  },

  output: 'static',

  build: {
    assets: '_assets',
    // Una sola hoja (~6 kB comprimida): inline para no bloquear el primer render en móvil
    inlineStylesheets: 'always',
  },

  server: {
    port: 4321,
    host: true,
  },

  prefetch: {
    prefetchAll: true,
  },
});
