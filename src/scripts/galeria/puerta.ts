// Puerta del final de una sala: muro con grosor, jambas, dintel, umbral y la luz que se derrama
// desde la sala siguiente. El origen es la cara del muro que da a la sala que se recorre.
import { BoxGeometry, type Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Texture } from 'three';
import type { Serie } from '../../lib/obras';
import { aditivo, ALTO_SALA, mergeGeometries, PARED_X, pintar, texturaDerrame, tono } from './geometria';
import { MURO, suave, type Plano } from './rail';

export type Tras = Serie | 'todas';
/** Color de la luz de cada sala, vista desde la puerta de la anterior. */
const LUZ: Record<Tras, number> = { luz: 0x10162a, orfebreria: 0xe9dcc8, relieves: 0xe9eef2, laminas: 0x8b959e, todas: 0xe8e9e5 };
const DERRAME: Record<Tras, number> = { luz: 0, orfebreria: 0xffe0b4, relieves: 0xeef4ff, laminas: 0xcfdbe6, todas: 0xf4f5f0 };
/** Cara del muro que da a la sala que se recorre. */
const CARA: Record<Serie, { hex: number; k: number; rebote: number }> = {
  luz: { hex: 0x3a3c42, k: 0.16, rebote: 0.5 },
  orfebreria: { hex: 0xf0e9dd, k: 0.84, rebote: 0.06 },
  relieves: { hex: 0xeef1f3, k: 0.86, rebote: 0.06 },
  laminas: { hex: 0x4b5158, k: 0.62, rebote: 0.4 },
};

let derrame: Texture | null = null;

export function crearPuerta(serie: Serie, tras: Tras, p: Plano) {
  const { ancho, alto } = p.puerta;
  const grupo = new Group();
  const W = PARED_X + 0.8;
  const lateral = W - ancho / 2;
  const muro = mergeGeometries([
    new BoxGeometry(lateral, ALTO_SALA, MURO, 14, 12, 6).translate(-ancho / 2 - lateral / 2, ALTO_SALA / 2, 0),
    new BoxGeometry(lateral, ALTO_SALA, MURO, 14, 12, 6).translate(ancho / 2 + lateral / 2, ALTO_SALA / 2, 0),
    new BoxGeometry(ancho, ALTO_SALA - alto, MURO, 10, 4, 6).translate(0, (ALTO_SALA + alto) / 2, 0),
    new BoxGeometry(ancho, 0.02, MURO, 10, 1, 6).translate(0, 0.01, 0),
  ]).translate(0, 0, -MURO / 2);
  const cara = CARA[serie];
  const luz = (k: number): Color => tono(LUZ[tras], k);
  pintar(muro, (x, y, z, nn) => {
    if (nn.z > 0.5) {
      // La luz de la otra sala rebota alrededor del hueco
      const fuera = Math.hypot(Math.max(0, Math.abs(x) - ancho / 2), Math.max(0, y - alto));
      const cerca = suave(1 - fuera / 1.9);
      const arriba = 1 - 0.75 * suave((y - alto) / (ALTO_SALA - alto));
      return tono(cara.hex, cara.k + cara.rebote * cerca * arriba).add(luz(0.03 * cerca ** 3));
    }
    // Jambas, dintel y umbral: los baña desde dentro
    const dentro = suave(-z / MURO);
    return luz(nn.y < -0.5 ? 0.3 + 0.42 * dentro : nn.y > 0.5 ? 0.42 + 0.45 * dentro : 0.24 + 0.52 * dentro * (0.75 + 0.25 * suave(y / alto)));
  });
  const mMuro = new MeshBasicMaterial({ vertexColors: true, dithering: true, fog: serie === 'luz' });
  grupo.add(new Mesh(muro, mMuro));

  // Mientras la sala siguiente no está montada, el hueco se ve lleno de su luz
  const mTapon = new MeshBasicMaterial({ color: LUZ[tras], transparent: true, fog: false });
  const tapon = new Mesh(new PlaneGeometry(ancho, alto), mTapon);
  tapon.position.set(0, alto / 2, -MURO - 0.01);
  tapon.renderOrder = 2; // detrás de las vitrinas, que son transparentes
  const hueco = new Mesh(new PlaneGeometry(ancho, alto), mTapon); // no se pinta: recoge los clics
  hueco.position.set(0, alto / 2, 0);
  hueco.visible = false;
  grupo.add(tapon, hueco);

  const oscura = serie === 'luz' || serie === 'laminas';
  const mDerrame = aditivo((derrame ??= texturaDerrame()));
  if (oscura) {
    const largo = 4.6;
    const suelo = new Mesh(new PlaneGeometry(ancho * 2, largo), mDerrame);
    suelo.rotation.x = -Math.PI / 2;
    suelo.position.set(0, 0.008, largo / 2);
    grupo.add(suelo);
  }

  return {
    grupo,
    hueco,
    /**
     * Luz de la puerta en un lugar u de una sala de n paradas; devuelve la de la sala que asoma.
     * Desde una sala oscura está en penumbra mientras se lee la última cartela, que cae sobre
     * el hueco, y se enciende después. `sala`: luz general, cuando ella misma asoma tras otra.
     */
    luces(u: number, n: number, montada: boolean, sala = 1): number {
      const cerca = serie === 'luz' ? suave((u - n + 4.2) / 3) : 1;
      const abre = oscura ? suave((u - n + 0.62) / 0.5) : 1;
      const k = sala * cerca * (oscura ? 0.075 + 0.925 * abre : 1);
      grupo.visible = cerca > 0;
      mMuro.color.setScalar(sala * (serie === 'luz' ? cerca * (0.3 + 0.7 * abre) : oscura ? 0.6 + 0.4 * abre : 1));
      mDerrame.color.set(DERRAME[tras]).multiplyScalar(sala * cerca * (0.07 + 0.58 * abre));
      const tapa = montada ? 1 - suave((u - n + 3.6) / 0.9) : 1;
      mTapon.color.set(LUZ[tras]).multiplyScalar(k * 0.94);
      mTapon.opacity = tapa;
      mTapon.depthWrite = tapa === 1;
      tapon.visible = tapa > 0;
      return tapa < 1 ? k : 0;
    },
  };
}
