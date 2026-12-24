// Texturas por proximidad: solo están en la GPU las obras cercanas; las lejanas se liberan.
import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture, type WebGLRenderer } from 'three';

const MAX = 8;
const EN_VUELO = 2; // subirlas de golpe daría tirones

export interface Par {
  foto: Texture;
  reflejo: Texture | null;
}
export interface Encargo {
  id: string;
  /** Parada en la que hace falta. */
  lugar: number;
  /** Lo que asoma por la puerta: solo se pide a esta distancia (en paradas). */
  desde?: number;
  /** En la sala oscura, el suelo refleja la obra. */
  reflejo?: boolean;
}

export function crearTexturas(renderer: WebGLRenderer, listo: (id: string, par: Par | null) => void) {
  const cargadas = new Map<string, Par>();
  const pidiendo = new Map<string, AbortController>();
  const fallos = new Map<string, number>();
  let lista: Encargo[] = [];
  let quiero: Encargo[] = [];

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

  async function pedir({ id, reflejo: conReflejo }: Encargo) {
    const ctl = new AbortController();
    pidiendo.set(id, ctl);
    try {
      const [foto, reflejo] = await Promise.all([una(`/galeria/${id}.webp`, ctl.signal, true), conReflejo ? una(`/galeria/${id}-reflejo.webp`, ctl.signal, false) : null]);
      if (ctl.signal.aborted) [foto, reflejo].forEach((t) => t && soltar(t));
      else {
        // Subida a la GPU aquí, no en mitad del fotograma en que se ve por primera vez
        renderer.initTexture(foto);
        if (reflejo) renderer.initTexture(reflejo);
        const par = { foto, reflejo };
        cargadas.set(id, par);
        listo(id, par);
      }
    } catch {
      if (!ctl.signal.aborted) fallos.set(id, (fallos.get(id) ?? 0) + 1);
    } finally {
      if (pidiendo.get(id) === ctl) pidiendo.delete(id);
      seguir();
    }
  }
  function seguir() {
    for (const e of quiero) {
      if (pidiendo.size >= EN_VUELO) return;
      if (!cargadas.has(e.id) && !pidiendo.has(e.id) && (fallos.get(e.id) ?? 0) < 3) pedir(e);
    }
  }
  function quitar(id: string) {
    const par = cargadas.get(id);
    if (!par) return;
    cargadas.delete(id);
    listo(id, null);
    soltar(par.foto);
    if (par.reflejo) soltar(par.reflejo);
  }

  return {
    /** Al cambiar de sala: lo que ya está cargado y sigue haciendo falta no se vuelve a pedir. */
    encargar(nueva: Encargo[]) {
      lista = nueva;
      quiero = [];
    },
    /** Entrega otra vez lo cargado: la escena se ha reconstruido (giro del móvil, otra sala). */
    repartir: () => cargadas.forEach((par, id) => listo(id, par)),
    /** Prioridad: la parada más cercana y las que vienen; luego las que quedan atrás. */
    cerca(u: number) {
      const ahora = lista
        .map((e) => [e, e.desde !== undefined && e.lugar - u > e.desde ? Infinity : e.lugar >= u - 0.6 ? Math.abs(e.lugar - u) : (u - e.lugar) * 2.5] as const)
        .filter(([, d]) => d < Infinity)
        .sort((a, b) => a[1] - b[1])
        .slice(0, MAX)
        .map(([e]) => e);
      if (ahora.length === quiero.length && ahora.every((e, i) => e === quiero[i])) return;
      quiero = ahora;
      const ids = new Set(ahora.map((e) => e.id));
      for (const id of [...cargadas.keys()]) if (!ids.has(id)) quitar(id);
      for (const [id, ctl] of [...pidiendo]) if (!ids.has(id)) (ctl.abort(), pidiendo.delete(id));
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
