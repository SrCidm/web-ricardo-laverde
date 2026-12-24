// Texturas por proximidad: solo están en la GPU las obras cercanas; las lejanas se liberan.
import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture, type WebGLRenderer } from 'three';

const MAX = 8;
const EN_VUELO = 2; // subirlas de golpe daría tirones
const PUERTA = 4.2; // a cuántas obras de la puerta se empiezan a pedir las joyas

export interface Par {
  foto: Texture;
  reflejo: Texture | null;
}
export interface Encargo {
  id: string;
  /** Lugar del pasillo en el que hace falta. */
  lugar: number;
  /** Las joyas de la sala siguiente no llevan reflejo y solo se piden al llegar a la puerta. */
  joya?: boolean;
}

export function crearTexturas(lista: Encargo[], renderer: WebGLRenderer, listo: (i: number, par: Par | null) => void) {
  const cargadas = new Map<number, Par>();
  const pidiendo = new Map<number, AbortController>();
  const fallos = new Map<number, number>();
  let quiero: number[] = [];

  async function una(url: string, signal: AbortSignal, mip: boolean): Promise<Texture> {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    // Descodifica fuera del hilo principal. La imagen se queda sin voltear: lo hacen las UV
    const t = new Texture(await createImageBitmap(await r.blob()));
    t.flipY = false;
    t.colorSpace = SRGBColorSpace;
    t.generateMipmaps = mip;
    t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter;
    if (mip) t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  }
  const soltar = (t: Texture) => {
    t.dispose();
    (t.image as ImageBitmap | null)?.close?.();
  };

  async function pedir(i: number) {
    const ctl = new AbortController();
    pidiendo.set(i, ctl);
    try {
      const { id, joya } = lista[i];
      const [foto, reflejo] = await Promise.all([una(`/galeria/${id}.webp`, ctl.signal, true), joya ? null : una(`/galeria/${id}-reflejo.webp`, ctl.signal, false)]);
      if (ctl.signal.aborted) [foto, reflejo].forEach((t) => t && soltar(t));
      else {
        // Subida a la GPU aquí, no en mitad del fotograma en que se ve por primera vez
        renderer.initTexture(foto);
        if (reflejo) renderer.initTexture(reflejo);
        const par = { foto, reflejo };
        cargadas.set(i, par);
        listo(i, par);
      }
    } catch {
      if (!ctl.signal.aborted) fallos.set(i, (fallos.get(i) ?? 0) + 1);
    } finally {
      if (pidiendo.get(i) === ctl) pidiendo.delete(i);
      seguir();
    }
  }
  function seguir() {
    for (const i of quiero) {
      if (pidiendo.size >= EN_VUELO) return;
      if (!cargadas.has(i) && !pidiendo.has(i) && (fallos.get(i) ?? 0) < 3) pedir(i);
    }
  }
  function quitar(i: number) {
    const par = cargadas.get(i);
    if (!par) return;
    cargadas.delete(i);
    listo(i, null);
    soltar(par.foto);
    if (par.reflejo) soltar(par.reflejo);
  }

  return {
    /** Prioridad: la obra más cercana y las que vienen; luego las que quedan atrás. */
    cerca(u: number) {
      const ahora = lista
        .map(({ lugar, joya }, i) => [i, joya && lugar - u > PUERTA ? Infinity : lugar >= u - 0.6 ? Math.abs(lugar - u) : (u - lugar) * 2.5] as const)
        .filter(([, d]) => d < Infinity)
        .sort((a, b) => a[1] - b[1])
        .slice(0, MAX)
        .map(([i]) => i);
      if (ahora.join() === quiero.join()) return;
      quiero = ahora;
      for (const i of [...cargadas.keys()]) if (!ahora.includes(i)) quitar(i);
      for (const [i, ctl] of [...pidiendo]) if (!ahora.includes(i)) (ctl.abort(), pidiendo.delete(i));
      seguir();
    },
    vaciar() {
      quiero = [];
      pidiendo.forEach((c) => c.abort());
      pidiendo.clear();
      [...cargadas.keys()].forEach(quitar);
    },
    cuantas: () => cargadas.size,
  };
}
