"""Geometría de la pieza del vídeo del hero (RL-26).

Uso:  python scripts/vision/geometry.py <carpeta_con_fNNN.png> src/data/hero-geometry.json

- Caja de la pieza en cada fotograma: píxeles con luz (canal azul) tras una
  apertura morfológica para quitar ruido. Coordenadas normalizadas 0–1.
- Placas en el último fotograma: perfil por columnas de la fila de remates
  iluminados de las placas (la franja superior de la caja). Cada pico es una
  placa; las juntas son los puntos medios entre picos.
"""
import glob
import json
import sys

import cv2
import numpy as np


def piece_mask(img):
    blue = img[:, :, 0].astype(np.float32)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    mask = ((blue > 38) | (lum > 30)).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    return mask


def bbox(mask):
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    # Unión de los componentes grandes (la pieza puede quedar partida en varias manchas)
    keep = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 1500]
    xs, ys, xe, ye = [], [], [], []
    for i in keep:
        x, y, w, h = stats[i, :4]
        xs.append(x); ys.append(y); xe.append(x + w); ye.append(y + h)
    return min(xs), min(ys), max(xe), max(ye)


def plates(img, box):
    """Juntas = huecos oscuros entre placas dentro de la franja de luz."""
    x0, y0, x1, y1 = box
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    hh = y1 - y0
    # Franja iluminada: entre el 55 % y el 85 % del alto de la caja
    band = gray[y0 + int(hh * 0.55):y0 + int(hh * 0.85), x0:x1]
    profile = cv2.GaussianBlur(band.mean(axis=0).reshape(1, -1), (0, 0), 2).ravel()
    lit = profile > profile.mean() * 0.6
    joints = []
    for i in range(12, len(profile) - 12):
        win = profile[i - 12:i + 13]
        if profile[i] == win.min() and win.max() - profile[i] > 25 and lit[max(0, i - 25):i + 25].any():
            if not joints or i - joints[-1] > 30:
                joints.append(i)
    joints = [j + x0 for j in joints]
    diffs = np.diff(joints)
    pitch = float(np.median(diffs)) if len(diffs) else 0.0
    centers = [(a + b) / 2 for a, b in zip(joints[:-1], joints[1:])]
    return centers, joints, pitch


def main(folder, out):
    files = sorted(glob.glob(f"{folder}/f*.png"))
    first = cv2.imread(files[0])
    h, w = first.shape[:2]
    boxes = []
    for f in files:
        x0, y0, x1, y1 = bbox(piece_mask(cv2.imread(f)))
        boxes.append([round(x0 / w, 4), round(y0 / h, 4), round(x1 / w, 4), round(y1 / h, 4)])
    # El zoom del vídeo es continuo: un ajuste cúbico quita el ruido de ±1 px de la
    # medida, para poder encuadrar cualquier fotograma sin que la pieza tiemble
    t = np.linspace(0, 1, len(boxes))
    cols = np.array(boxes, dtype=float).T
    boxes = np.round(np.array([np.polyval(np.polyfit(t, c, 3), t) for c in cols]).T, 5).tolist()
    last = cv2.imread(files[-1])
    lb = bbox(piece_mask(last))
    peaks, joints, pitch = plates(last, lb)
    data = {
        "source": {"width": w, "height": h, "frames": len(files)},
        "boxes": boxes,
        "lastFrame": {
            "plateCenters": [round(p / w, 5) for p in peaks],
            "joints": [round(j / w, 5) for j in joints],
            "pitch": round(pitch / w, 5),
            "plates": len(peaks),
        },
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1)
    print(f"{len(files)} fotogramas; caja 0 {boxes[0]}; caja final {boxes[-1]}; "
          f"{len(peaks)} placas, paso {pitch:.1f}px")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
