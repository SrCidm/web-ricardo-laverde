// Texturas por proximidad: solo están en la GPU las obras cercanas; las lejanas se liberan.
import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture, type WebGLRenderer } from 'three';

const MAX = 8;
const EN_VUELO = 3;

export interface Par {
  foto: Texture;
  reflejo: Texture;
}

export function crearTexturas(ids: string[], renderer: WebGLRenderer, listo: (i: number, par: Par | null) => void) {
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
      const [foto, reflejo] = await Promise.all([una(`/galeria/${ids[i]}.webp`, ctl.signal, true), una(`/galeria/${ids[i]}-reflejo.webp`, ctl.signal, false)]);
      if (ctl.signal.aborted) [foto, reflejo].forEach(soltar);
      else {
        // Subida a la GPU aquí, no en mitad del fotograma en que se ve por primera vez
        renderer.initTexture(foto);
        renderer.initTexture(reflejo);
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
    soltar(par.reflejo);
  }

  return {
    /** Prioridad: la obra más cercana y las que vienen; luego las que quedan atrás. */
    cerca(u: number) {
      const lista = ids
        .map((_, i) => [i, i >= u - 0.6 ? Math.abs(i - u) : (u - i) * 2.5] as const)
        .sort((a, b) => a[1] - b[1])
        .slice(0, MAX)
        .map(([i]) => i);
      if (lista.join() === quiero.join()) return;
      quiero = lista;
      for (const i of [...cargadas.keys()]) if (!lista.includes(i)) quitar(i);
      for (const [i, ctl] of [...pidiendo]) if (!lista.includes(i)) (ctl.abort(), pidiendo.delete(i));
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
