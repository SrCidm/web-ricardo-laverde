import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Una entrada por obra en src/content/obras/rl-NN.yaml.
// Regla: no se inventa ningún dato. Lo que no se sepa se deja vacío
// y la interfaz lo oculta (o muestra «Medidas a consultar»).
const obras = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/obras' }),
  schema: ({ image }) =>
    z.object({
      numero: z.string().regex(/^RL-\d{2}$/),
      titulo: z.string().default(''),
      title_en: z.string().default(''),
      serie: z.enum(['luz', 'relieves', 'laminas', 'orfebreria']),
      anio: z.number().int().optional(),
      tecnica: z.string().default(''),
      medidas: z.string().optional(),
      estado: z.enum(['consultar', 'disponible', 'vendida', 'coleccion-privada']).default('consultar'),
      imagenes: z.array(image()).min(1),
      video: z.string().optional(),
      destacada: z.boolean().default(false),
      // 'otro' = imagen que no es una obra (p. ej. un banner): fuera de índices y conteos
      tipo: z.enum(['obra', 'otro']).default('obra'),
      // Otra vista de la misma pieza: id de la ficha principal (cuenta como una sola obra)
      vista_de: z.string().optional(),
    }),
});

export const collections = { obras };
