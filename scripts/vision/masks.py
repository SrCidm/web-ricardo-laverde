"""Máscaras vectoriales sacadas de las obras (coordenadas normalizadas 0–1).

Uso:  python scripts/vision/masks.py <carpeta src/assets/obras> <salida src/data/masks> [<carpeta_revisión>]

- huso.json   (RL-41): las ranuras claras entre las lamas del relieve rojo, dentro
                       del huso. Cada ranura es un polígono; la caja de referencia
                       es la del huso completo.
- zigzag.json (RL-43): el corte en zigzag del relieve amarillo (la zona que no es
                       amarillo dentro del marco), como un único polígono.
- trazo.json  (RL-05 o RL-67): contorno de un brazalete convertido en una curva
                       abierta (línea media de la media luna), lista para un stroke.

Si se pasa una carpeta de revisión, escribe cada máscara dibujada sobre su foto.
"""
import json
import os
import sys

import cv2
import numpy as np


def norm(points, box):
    x0, y0, w, h = box
    return [[round((float(x) - x0) / w, 4), round((float(y) - y0) / h, 4)] for x, y in points]


def simplify(cnt, eps_ratio):
    eps = eps_ratio * cv2.arcLength(cnt, True)
    return cv2.approxPolyDP(cnt, eps, True).reshape(-1, 2)


def huso(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    red = (((hsv[:, :, 0] < 12) | (hsv[:, :, 0] > 168)) & (hsv[:, :, 1] > 120)).astype(np.uint8)
    # Caja del relieve = mayor zona roja; el huso es la región no roja dentro de ella
    n, lab, st, _ = cv2.connectedComponentsWithStats(red)
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    bx, by, bw, bh = st[big, :4]
    clear = ((hsv[:, :, 1] < 110) & (hsv[:, :, 2] > 150)).astype(np.uint8) * 255
    roi = np.zeros_like(clear)
    roi[by:by + bh, bx:bx + bw] = clear[by:by + bh, bx:bx + bw]
    roi = cv2.morphologyEx(roi, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    cnts, _ = cv2.findContours(roi, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cnts = [c for c in cnts if cv2.contourArea(c) > 120]
    allpts = np.vstack(cnts)
    lens = cv2.boundingRect(allpts)
    slots = [simplify(c, 0.004) for c in sorted(cnts, key=lambda c: cv2.boundingRect(c)[0])]
    return slots, lens


def zigzag(img):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    yellow = ((hsv[:, :, 0] > 18) & (hsv[:, :, 0] < 40) & (hsv[:, :, 1] > 90) & (hsv[:, :, 2] > 120)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(yellow)
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    fx, fy, fw, fh = st[big, :4]
    panel = (lab == big).astype(np.uint8) * 255
    # El corte = paredes de la ranura dentro del marco: rojo, naranja o amarillo en
    # sombra (más oscuro que la cara del panel).
    inner = np.zeros(panel.shape, np.uint8)
    pad = int(min(fw, fh) * 0.04)
    inner[fy + pad:fy + fh - pad, fx + pad:fx + fw - pad] = 1
    face_v = np.median(hsv[:, :, 2][panel > 0])
    wall = (((hsv[:, :, 0] < 19) & (hsv[:, :, 1] > 90)) | (hsv[:, :, 2] < face_v * 0.86)) & (inner > 0)
    cut = wall.astype(np.uint8) * 255
    cut = cv2.morphologyEx(cut, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cut = cv2.morphologyEx(cut, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    cnts, _ = cv2.findContours(cut, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cnts, key=cv2.contourArea)
    return simplify(c, 0.002), (fx, fy, fw, fh)


def trazo(img, dark_object):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if dark_object:
        _, m = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    else:
        edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 30, 90)
        m = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    shape = (lab == big).astype(np.uint8)
    # Línea media de la media luna: para cada ángulo desde el centro, punto medio
    # entre el borde interior y el exterior.
    ys, xs = np.nonzero(shape)
    cx, cy = xs.mean(), ys.mean()
    ang = np.arctan2(ys - cy, xs - cx)
    rad = np.hypot(xs - cx, ys - cy)
    mid = []
    for a in np.linspace(-np.pi, np.pi, 180, endpoint=False):
        sel = np.abs(np.angle(np.exp(1j * (ang - a)))) < np.pi / 180
        if sel.sum() < 4:
            mid.append(None)
            continue
        r = (rad[sel].min() + rad[sel].max()) / 2
        mid.append((cx + r * np.cos(a), cy + r * np.sin(a)))
    # Suavizado del radio a lo largo del ángulo (quita los saltos de los reflejos)
    vals = np.array([np.nan if p is None else np.hypot(p[0] - cx, p[1] - cy) for p in mid])
    ok = ~np.isnan(vals)
    k = 15
    padded = np.concatenate([vals[-k:], vals, vals[:k]])
    okp = np.concatenate([ok[-k:], ok, ok[:k]]).astype(float)
    sm = np.convolve(np.nan_to_num(padded), np.ones(2 * k + 1), 'same') / np.maximum(np.convolve(okp, np.ones(2 * k + 1), 'same'), 1)
    sm = sm[k:-k]
    angles = np.linspace(-np.pi, np.pi, 180, endpoint=False)
    mid = [None if not ok[i] else (cx + sm[i] * np.cos(angles[i]), cy + sm[i] * np.sin(angles[i])) for i in range(180)]
    # Curva abierta: el tramo continuo más largo (la abertura de la media luna corta el círculo)
    runs, cur = [], []
    for p in mid + mid:
        if p is None:
            if cur:
                runs.append(cur)
            cur = []
        else:
            cur.append(p)
    runs.append(cur)
    best = max(runs, key=len)[:180]
    pts = np.array(best, dtype=np.float32)
    box = cv2.boundingRect(shape)
    return pts, box


def main(src, out, review=None):
    os.makedirs(out, exist_ok=True)
    data = {}

    img = cv2.imread(os.path.join(src, "obra-41.jpeg"))
    slots, lens = huso(img)
    data["huso"] = {"obra": "rl-41", "aspect": round(lens[2] / lens[3], 4),
                    "slots": [norm(s, lens) for s in slots]}
    if review:
        r = img.copy()
        cv2.polylines(r, [s.reshape(-1, 1, 2) for s in slots], True, (255, 255, 0), 2)
        cv2.imwrite(os.path.join(review, "mask-huso.jpg"), r)

    img = cv2.imread(os.path.join(src, "obra-43.jpeg"))
    poly, frame = zigzag(img)
    data["zigzag"] = {"obra": "rl-43", "aspect": round(frame[2] / frame[3], 4), "polygon": norm(poly, frame)}
    if review:
        r = img.copy()
        cv2.polylines(r, [poly.reshape(-1, 1, 2)], True, (255, 0, 255), 2)
        cv2.imwrite(os.path.join(review, "mask-zigzag.jpg"), r)

    for name, dark in (("obra-05.jpeg", True), ("obra-67.jpeg", False)):
        img = cv2.imread(os.path.join(src, name))
        pts, box = trazo(img, dark)
        key = "trazo-" + name[5:7]
        data[key] = {"obra": "rl-" + name[5:7], "aspect": round(box[2] / box[3], 4), "path": norm(pts, box)}
        if review:
            r = img.copy()
            cv2.polylines(r, [pts.astype(np.int32).reshape(-1, 1, 2)], False, (0, 200, 0), 3)
            cv2.imwrite(os.path.join(review, f"mask-{key}.jpg"), r)

    for key, value in data.items():
        with open(os.path.join(out, f"{key}.json"), "w", encoding="utf-8") as fh:
            json.dump(value, fh, separators=(",", ":"))
    print({k: (len(v.get("slots", [])) or len(v.get("polygon", [])) or len(v.get("path", []))) for k, v in data.items()})


if __name__ == "__main__":
    main(*sys.argv[1:4])
