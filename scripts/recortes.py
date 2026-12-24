"""Recortes para la galería (src/assets/recortes/<obra>.webp): joyas y relieves.

Solo añade transparencia y ajusta el encuadre: los píxeles de la pieza son los de la foto.
Se ejecuta en local y se guarda el resultado; ni el build ni Vercel necesitan Python.

  pip install "rembg[cpu]" pillow numpy scipy
  python scripts/recortes.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from rembg import new_session, remove
from scipy import ndimage
from scipy.spatial import ConvexHull

RAIZ = Path(__file__).resolve().parent.parent
ISNET, BIREF = 'isnet-general-use', 'birefnet-general'
# isnet conserva la transparencia del metacrilato; birefnet, el contorno entero de las piezas
# opacas. Donde uno se deja algo se suma el otro, en toda la foto o solo en una zona (x0, y0,
# x1, y1): los calados de RL-06 y la cuchara de RL-51. En RL-52 se quita además el papel que se
# ve por el hueco del aro, indicado con un punto de dentro (x, y).
JOYAS = {
    '01': (ISNET,), '02': (BIREF,), '03': (BIREF,), '04': (ISNET,), '05': (BIREF,), '06': (BIREF, ISNET),
    '07': (ISNET,), '11': (BIREF,), '16': (BIREF,), '49': (ISNET,), '51': (ISNET, BIREF, (350, 210, 710, 600)),
    '52': (ISNET, BIREF, (410, 280)), '61': (BIREF,), '62': (BIREF,), '67': (ISNET,),
}
# Fotografiados de frente sobre negro: se sigue el contorno de su marco. Los tomados en
# escorzo no están aquí: van en la galería como foto entera, enmarcada.
RELIEVES = ('40', '43', '44', '47', '48', '50', '55', '56', '58', '66')

sesiones = {}


def foto_de(num):
    return Image.open(RAIZ / f'src/assets/obras/obra-{num}.jpeg').convert('RGB')


def alfa(foto, modelo):
    if modelo not in sesiones:
        sesiones[modelo] = new_session(modelo)
    return np.asarray(remove(foto, session=sesiones[modelo]).getchannel('A'))


def guardar(num, foto, a, margen, **opciones):
    ys, xs = np.nonzero(a > 40)
    caja = (max(0, xs.min() - margen), max(0, ys.min() - margen), min(foto.width, xs.max() + margen), min(foto.height, ys.max() + margen))
    foto.putalpha(Image.fromarray(a))
    foto.crop(caja).save(RAIZ / f'src/assets/recortes/rl-{num}.webp', exact=True, **opciones)
    print(num, caja)


def joya(num, base, otro=None, zona=None):
    foto = foto_de(num)
    a = alfa(foto, base).copy()
    if zona and len(zona) == 2:
        b = alfa(foto, otro)
        huecos, _ = ndimage.label(b < 128)
        hueco = ndimage.binary_dilation(huecos == huecos[zona[1], zona[0]], iterations=2)
        a = np.where(hueco, np.minimum(a, b), a)
    elif otro:
        b = alfa(foto, otro)
        mas = np.where(b > 235, np.maximum(a, b), a)
        x0, y0, x1, y1 = zona or (0, 0, foto.width, foto.height)
        a[y0:y1, x0:x1] = mas[y0:y1, x0:x1]
    a[a < 8] = 0
    # Fuera motas sueltas: descuadrarían el encuadre
    manchas, _ = ndimage.label(a > 0)
    a[np.bincount(manchas.ravel())[manchas] < 400] = 0
    guardar(num, foto, a, 6, lossless=True)


def relieve(num):
    foto = foto_de(num)
    claro = ndimage.gaussian_filter(np.asarray(foto).max(2).astype(float), 1) > 16
    zonas, _ = ndimage.label(ndimage.binary_opening(claro, iterations=2))
    cuenta = np.bincount(zonas.ravel())
    cuenta[0] = 0
    ys, xs = np.nonzero(zonas == cuenta.argmax())
    puntos = np.c_[xs, ys]
    casco = puntos[ConvexHull(puntos).vertices].astype(float)
    # Dos píxeles hacia dentro (el halo de la compresión) y borde suavizado
    centro = casco.mean(0)
    casco -= 2.2 * (casco - centro) / np.abs(casco - centro).max(1, keepdims=True)
    k = 4
    m = Image.new('L', (foto.width * k, foto.height * k), 0)
    ImageDraw.Draw(m).polygon([tuple((p + 0.5) * k) for p in casco], fill=255)
    guardar(num, foto, np.asarray(m.resize(foto.size, Image.LANCZOS)).copy(), 1, quality=95, method=6)


if __name__ == '__main__':
    for num, receta in JOYAS.items():
        joya(num, *receta)
    for num in RELIEVES:
        relieve(num)
