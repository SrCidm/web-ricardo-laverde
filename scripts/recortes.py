"""Recortes de las joyas para la sala Orfebrería (src/assets/recortes/<obra>.webp).

Solo añade transparencia y ajusta el encuadre: los píxeles de la pieza son los de la foto.
Se ejecuta en local y se guarda el resultado; ni el build ni Vercel necesitan Python.

  pip install "rembg[cpu]" pillow numpy
  python scripts/recortes.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from rembg import new_session, remove

RAIZ = Path(__file__).resolve().parent.parent
ISNET, BIREF = 'isnet-general-use', 'birefnet-general'
# isnet conserva la transparencia del metacrilato (RL-01); birefnet, el contorno entero. En
# RL-06 se suman: tras los calados de la placa se ve el negro del collar, no el papel.
OBRAS = {'06': (BIREF, ISNET), '02': (BIREF,), '62': (BIREF,), '01': (ISNET,)}

sesiones = {}


def alfa(foto, modelo):
    sesion = sesiones.setdefault(modelo, new_session(modelo))
    return np.asarray(remove(foto, session=sesion).getchannel('A'))


for num, modelos in OBRAS.items():
    foto = Image.open(RAIZ / f'src/assets/obras/obra-{num}.jpeg').convert('RGB')
    a = alfa(foto, modelos[0]).copy()
    for otro in modelos[1:]:
        b = alfa(foto, otro)
        a = np.where(b > 235, np.maximum(a, b), a)
    a[a < 8] = 0
    ys, xs = np.nonzero(a > 40)
    m = 6
    caja = (max(0, xs.min() - m), max(0, ys.min() - m), min(foto.width, xs.max() + m), min(foto.height, ys.max() + m))
    foto.putalpha(Image.fromarray(a))
    foto.crop(caja).save(RAIZ / f'src/assets/recortes/rl-{num}.webp', lossless=True, exact=True)
    print(num, caja)
