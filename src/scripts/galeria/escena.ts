// La escena: una cámara, la sala que se recorre, su puerta y la sala que asoma detrás. Al
// cruzar, la que asomaba pasa a ser la actual sin volver a construirse.
import { Color, Fog, type Mesh, type Object3D, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Serie } from '../../lib/obras';
import { crearComun, liberar } from './geometria';
import { crearPuerta, type Tras } from './puerta';
import { ALTO_OJOS, camara, DENTRO, MURO, paradasDe, plano, type Plano, zPuerta } from './rail';
import type { CrearSala, DatosSala, Pieza, SalaViva } from './sala';
import { crearSalaLaminas } from './sala-laminas';
import { crearSalaLuz, NOCHE } from './sala-luz';
import { crearSalaOrfebreria } from './sala-orfebreria';
import { crearSalaRelieves } from './sala-relieves';
import { crearSalaTodas } from './sala-todas';
import type { Par } from './texturas';

const CREAR: Record<Tras, CrearSala> = {
  luz: crearSalaLuz,
  orfebreria: crearSalaOrfebreria,
  relieves: crearSalaRelieves,
  laminas: crearSalaLaminas,
  todas: crearSalaTodas,
};
/** Lo que se ve si la vista se escapa de la sala. */
const FONDO: Record<Serie, number> = { luz: NOCHE, orfebreria: 0xe2d9ca, relieves: 0xdfe3e6, laminas: 0x24282d };
/** Cuánto llena el ancho una obra al acercarse: las joyas no dan para más sin pixelarse. */
const LLENA = { vitrina: 0.4, relieve: 0.56 } as Partial<Record<Pieza['modo'], number>>;
export const PUERTA = -2;

/**
 * La primera vez que una página pide WebGL, la GPU tarda en despertar (unos 100 ms en un equipo
 * de sobremesa) y quien lo pide se queda bloqueado. Se pide antes desde un worker: mientras, la
 * página sigue atendiendo, y el contexto de verdad se crea después en un momento.
 */
export const despertarGPU = (): Promise<void> =>
  new Promise((listo) => {
    if (!('OffscreenCanvas' in window)) return listo();
    setTimeout(listo, 1200);
    try {
      const codigo = "try{new OffscreenCanvas(1,1).getContext('webgl2',{powerPreference:'high-performance'})}catch{}postMessage(0)";
      const url = URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = w.onerror = () => {
        w.terminate();
        URL.revokeObjectURL(url);
        listo();
      };
    } catch {
      listo();
    }
  });

/** Aparte de la escena: crear el contexto es, por sí solo, un trabajo largo. */
export const crearRenderer = (canvas: HTMLCanvasElement): WebGLRenderer =>
  new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });

interface Montada {
  datos: DatosSala;
  p: Plano;
  n: number;
  sala: SalaViva;
  /** La del final de la sala; tras la última no hay más. */
  puerta: ReturnType<typeof crearPuerta> | null;
}

/**
 * @param salas  las cuatro, en orden
 * @param todas  la imagen con todas las obras que hay tras la última puerta
 */
export function crearEscena(salas: DatosSala[], todas: Pieza, w: number, h: number) {
  let renderer!: WebGLRenderer;
  const scene = new Scene();
  scene.background = new Color(NOCHE);
  const niebla = new Fog(NOCHE, 5, 24);
  const cam = new PerspectiveCamera(42, 1, 0.1, 120);
  cam.rotation.order = 'YXZ';
  const comun = crearComun();
  const ultima: DatosSala = { serie: 'laminas', paso: 0, porParada: 1, tono: 'claro', piezas: [todas] };

  let aspecto = w / h || 1;
  let actual!: Montada;
  let detras: Montada | null = null;

  const siguienteDe = (serie: Serie): DatosSala | undefined => salas[salas.findIndex((s) => s.serie === serie) + 1];
  const trasDe = (serie: Serie): Tras => siguienteDe(serie)?.serie ?? 'todas';

  function montar(datos: DatosSala, cual: Tras): Montada {
    const p = plano(datos.serie, aspecto);
    const n = paradasDe(datos.piezas.length, datos.porParada);
    const sala = CREAR[cual](datos, p, n, comun);
    scene.add(sala.grupo);
    const puerta = cual === 'todas' ? null : crearPuerta(cual, trasDe(cual), p);
    if (puerta) {
      puerta.grupo.position.z = zPuerta(n, p);
      sala.grupo.add(puerta.grupo);
    }
    return { datos, p, n, sala, puerta };
  }
  function quitar(m: Montada | null) {
    if (m) liberar(m.sala.grupo, comun);
  }
  /** Niebla y fondo de la sala que se recorre. */
  function ambientar() {
    const { serie } = actual.datos;
    scene.fog = serie === 'luz' ? niebla : null;
    (scene.background as Color).set(FONDO[serie]);
  }
  /** Monta la sala que hay tras la puerta. */
  function asomar() {
    if (detras) return;
    const { serie } = actual.datos;
    detras = montar(siguienteDe(serie) ?? ultima, trasDe(serie));
    detras.sala.grupo.position.z = zPuerta(actual.n, actual.p) - MURO;
  }

  const destino = new Vector3();
  const normal = new Vector3();
  const rayo = new Raycaster();
  const punto = new Vector2();
  const v = new Vector3();
  const seVe = (o: Object3D | null): boolean => !o || (o.visible && seVe(o.parent));

  return {
    /** El lienzo en el que se dibuja; hasta entonces la escena solo se construye. */
    usar: (r: WebGLRenderer) => void (renderer = r),
    get serie(): Serie | undefined {
      return actual?.datos.serie;
    },
    get pies() {
      return actual.sala.pies;
    },
    /** Compila los sombreadores sin bloquear el hilo principal, antes del primer fotograma. */
    compilar: () => renderer.compileAsync(scene, cam),
    /** Cambia de sala sin cruzar la puerta: al abrir, con el mapa o con «atrás». */
    abrir(serie: Serie) {
      quitar(actual ?? null);
      quitar(detras);
      detras = null;
      actual = montar(salas.find((s) => s.serie === serie)!, serie);
      ambientar();
    },
    asomar,
    /** Tras el cruce: la sala que asomaba es ahora la actual, en el mismo sitio en que se ve. */
    pasar() {
      asomar();
      quitar(actual);
      actual = detras!;
      detras = null;
      actual.sala.grupo.position.z = 0;
      ambientar();
    },
    /** @returns true si se ha reconstruido la sala (ha cambiado el encuadre). */
    tamano(w: number, h: number, dpr: number): boolean {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      aspecto = w / h;
      const p = plano(actual?.datos.serie ?? 'luz', aspecto);
      cam.fov = p.fov;
      cam.aspect = aspecto;
      cam.updateProjectionMatrix();
      if (!actual || JSON.stringify(p) === JSON.stringify(actual.p)) return false;
      const conDetras = !!detras;
      this.abrir(actual.datos.serie);
      if (conDetras) asomar();
      return true;
    },

    /**
     * u: lugar · cabeza: giro del ratón (rad) · acercar: 0–1 hacia la obra i · cruce: 0–1 por
     * la puerta. Devuelve si algo sigue animándose.
     */
    dibujar(u: number, ahora: number, cabeza: [number, number], acercar = 0, i = 0, cruce = 0): boolean {
      const { p, n, sala } = actual;
      const m = camara(u, n, p, sala.altura);
      cam.position.set(m.x, ALTO_OJOS, m.z);
      cam.rotation.set(m.cabeceo + cabeza[1], m.giro + cabeza[0], 0);
      if (acercar > 0) {
        const o = sala.mallas[i];
        const [w, h] = [o.scale.x, o.scale.y];
        o.getWorldPosition(destino);
        o.getWorldDirection(normal);
        // En vertical la foto entera ya casi llena el ancho: hasta el borde, para no retroceder
        const llena = LLENA[actual.datos.piezas[i].modo] ?? 0.72;
        const d = Math.max(w / ((p.vertical ? Math.min(1, llena * 1.5) : llena) * 2 * p.tanH), h / (0.74 * 2 * p.tanV));
        cam.position.lerp(v.copy(destino).addScaledVector(normal, d), acercar);
        cam.rotation.y += (Math.atan2(normal.x, normal.z) - cam.rotation.y) * acercar;
        cam.rotation.x += (-Math.asin(normal.y) - cam.rotation.x) * acercar;
      }
      if (cruce > 0) {
        // Hasta donde empieza el recorrido de la otra sala, con la vista al frente
        cam.position.z += (zPuerta(n, p) - MURO - DENTRO - cam.position.z) * cruce;
        cam.position.x *= 1 - cruce;
        cam.rotation.x *= 1 - cruce;
        cam.rotation.y *= 1 - cruce;
      }
      let viva = sala.luces(u, 1, ahora);
      const k = actual.puerta!.luces(u, n, !!detras);
      if (detras) {
        detras.sala.grupo.visible = k > 0;
        // Al cruzar llega a la luz que tiene cuando se recorre
        if (k > 0) {
          const luz = k + (1 - k) * cruce;
          viva = detras.sala.luces(-1, luz, ahora) || viva;
          detras.puerta?.luces(-1, detras.n, false, luz);
        }
      }
      renderer.render(scene, cam);
      return viva;
    },
    /** La textura de una obra ha llegado (o se va): puede ser de esta sala o de la que asoma. */
    poner(id: string, par: Par | null) {
      for (const m of [actual, detras]) {
        const i = m ? m.datos.piezas.findIndex((d) => d.id === id) : -1;
        if (i >= 0) return m!.sala.poner(i, par);
      }
    },
    /** Obra bajo el puntero (coordenadas en el lienzo, 0–1), PUERTA si es el hueco, o −1. */
    apuntar(x: number, y: number): number {
      punto.set(x * 2 - 1, 1 - y * 2);
      rayo.setFromCamera(punto, cam);
      rayo.far = actual.p.frente + actual.p.entre + 1.5;
      const hit = rayo.intersectObjects<Mesh>(actual.sala.mallas.filter(seVe), false)[0];
      if (hit) return hit.object.userData.i as number;
      rayo.far = Infinity;
      const { grupo, hueco } = actual.puerta!;
      return grupo.visible && rayo.intersectObject(hueco, false).length ? PUERTA : -1;
    },
    /** Dónde va la placa: en la pared, a la derecha de la puerta (0–1 del lienzo). */
    pared(): [number, number] {
      v.set(actual.p.puerta.ancho / 2 + 0.2, 1.5, 0);
      actual.puerta!.grupo.localToWorld(v).project(cam);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    },
    /** Rectángulo de la foto i en el lienzo (0–1). */
    marco(i: number): { x: number; y: number; w: number; h: number } {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        actual.sala.mallas[i].localToWorld(v.set(a / 2, b / 2, 0)).project(cam);
        xs.push((v.x + 1) / 2);
        ys.push((1 - v.y) / 2);
      }
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    },
  };
}
