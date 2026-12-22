"""Perfiles de las «líneas de lámina» del fondo, sacados del contorno de cinco obras.

Uso:  python scripts/vision/profiles.py <src/assets/obras> <src/data/masks> <salida.json> [<revisión>]

Cada perfil son dos curvas de N muestras a lo largo de la forma: su borde superior
(a) y su borde inferior (b). Unidades: fracción de la longitud de la forma, con el
centro en 0 e y hacia abajo. El fondo corta sus líneas entre a y b, así que los
extremos de las líneas dibujan la silueta de la pieza.

- huso   (RL-41): el contorno del huso de lamas
- lamina (RL-60): la forma roja que atraviesa las placas
- aro    (RL-05): la media luna delantera del brazalete (borde del hueco / borde exterior)
- ola    (RL-09): la onda azul
- zigzag (RL-43): el corte del relieve, recorrido a lo largo de su diagonal

A cada forma se le quita la inclinación general (la recta entre sus dos puntas) para
que el perfil encadene consigo mismo sin escalón.
"""
import json
import os
import sys

import cv2
import numpy as np

N = 96


def read(src, n):
    return cv2.imread(os.path.join(src, f"obra-{n}.jpeg"))


def largest(mask):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    return lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))


def smooth(v, k):
    if k < 2:
        return v
    ker = np.hanning(2 * k + 3)[1:-1]
    ker /= ker.sum()
    return np.convolve(np.pad(v, k, mode="edge"), ker, "valid")


def envelope(u, v, lo, hi, trim=(0, 100)):
    """Borde superior e inferior de una nube de puntos (u, v) para N posiciones de u."""
    edges = np.linspace(lo, hi, N + 1)
    a, b = np.full(N, np.nan), np.full(N, np.nan)
    for i in range(N):
        sel = v[(u >= edges[i]) & (u < edges[i + 1])]
        if len(sel):
            a[i], b[i] = np.percentile(sel, trim[0]), np.percentile(sel, trim[1])
    x = np.arange(N)
    ok = ~np.isnan(a)
    return np.interp(x, x[ok], a[ok]), np.interp(x, x[ok], b[ok])


def finish(a, b, length, k):
    a, b = smooth(a, k) / length, smooth(b, k) / length
    mid = (a + b) / 2
    tilt = np.linspace(mid[0], mid[-1], N)
    a, b = a - tilt, b - tilt
    c = (a.min() + b.max()) / 2
    return a - c, b - c


def main(src, masks, out, review=None):
    prof, marks = {}, {}

    # RL-41: las ranuras vectorizadas dan el largo del huso; sus bordes salen de la
    # textura de lamas (en la foto, la parte baja de las ranuras queda en sombra)
    img = read(src, "41")
    huso = json.load(open(os.path.join(masks, "huso.json"), encoding="utf-8"))
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    panel = largest(((hsv[:, :, 0] < 12) | (hsv[:, :, 0] > 168)) & (hsv[:, :, 1] > 120))
    bx, by, bw, bh = cv2.boundingRect(panel.astype(np.uint8))
    edges = cv2.Canny(cv2.GaussianBlur(img, (3, 3), 0), 25, 70)
    pad = 14
    inner_box = np.zeros_like(edges)
    inner_box[by + 60:by + bh - 60, bx + pad:bx + bw - 60] = 1
    lens = largest(cv2.morphologyEx(edges * inner_box, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8)) > 0)
    lens = largest(cv2.morphologyEx(lens.astype(np.uint8), cv2.MORPH_OPEN, np.ones((11, 11), np.uint8)))
    ys, xs = np.nonzero(lens)
    a, b = envelope(xs.astype(float), ys.astype(float), xs.min(), xs.max())
    t = np.linspace(-1, 1, N)
    a, b = np.polyval(np.polyfit(t, a, 4), t), np.polyval(np.polyfit(t, b, 4), t)
    tip = (a + b) / 2  # las dos puntas se cierran
    close = np.clip((1 - np.abs(t)) / 0.12, 0, 1)
    a, b = tip + (a - tip) * close, tip + (b - tip) * close
    marks["huso"] = (41, [(np.linspace(xs.min(), xs.max(), N), e) for e in (a, b)], 0)
    prof["huso"] = ("rl-41", *finish(a, b, np.ptp(xs), 3))

    # RL-60: forma roja, medida sobre su eje principal
    img = read(src, 60)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    red = (((hsv[:, :, 0] < 10) | (hsv[:, :, 0] > 165)) & (hsv[:, :, 1] > 110)).astype(np.uint8)
    red = cv2.morphologyEx(red, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    joined = largest(cv2.dilate(red, np.ones((13, 13), np.uint8)))
    ys, xs = np.nonzero(red & joined)
    ang = 0.5 * np.arctan2(2 * np.cov(xs, ys)[0, 1], np.var(xs) - np.var(ys))
    u, v = xs * np.cos(ang) + ys * np.sin(ang), -xs * np.sin(ang) + ys * np.cos(ang)
    lo, hi = np.percentile(u, 0.2), np.percentile(u, 99.8)
    a, b = envelope(u, v, lo, hi, (2, 98))
    marks["lamina"] = (60, [(np.linspace(lo, hi, N), e) for e in (a, b)], ang)
    prof["lamina"] = ("rl-60", *finish(a, b, hi - lo, 2))

    # RL-05: media luna delantera
    img = read(src, "05")
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    ring = largest(cv2.morphologyEx((gray < 70).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)))
    ys, xs = np.nonzero(ring)
    x0, x1 = xs.min(), xs.max()
    mid = (x0 + x1) / 2
    cols = np.arange(x0, int(x0 + 0.45 * (x1 - x0)))  # mitad sin el adorno de plata
    outer = np.array([ys[xs == c].max() for c in cols], float)
    hole = [(c, np.nonzero(ring[:, c])[0]) for c in cols]
    hole = [(c, col[np.nonzero(np.diff(col) > 25)[0][-1] + 1] if (np.diff(col) > 25).any() else col.min())
            for c, col in hole if (np.diff(col) > 25).any() or c > x0 + 0.4 * (x1 - x0)]
    hx, hy = np.array(hole, float).T

    def arc(x, y, half):
        """Arco de elipse simétrico ajustado a la mitad limpia."""
        return np.polyfit(np.sqrt(np.clip(1 - ((x - mid) / half) ** 2, 0, 1)), y, 2)

    half_out, half_in = (x1 - x0) / 2, mid - hx.min()
    c_out, c_in = arc(cols, outer, half_out), arc(hx, hy, half_in)
    cols = np.arange(x0, x1 + 1)
    outer = np.polyval(c_out, np.sqrt(np.clip(1 - ((cols - mid) / half_out) ** 2, 0, 1)))
    r = np.abs(cols - mid)
    inner = np.polyval(c_in, np.sqrt(np.clip(1 - (r / half_in) ** 2, 0, 1)))
    # Fuera del hueco, el borde baja hasta cerrar la media luna en sus puntas
    k = np.clip((r - half_in * 0.96) / (half_out - half_in * 0.96), 0, 1)
    inner = np.minimum(inner + (outer - inner) * k**2, outer)
    s = np.linspace(x0, x1, N)
    a, b = np.interp(s, cols, inner), np.interp(s, cols, outer)
    marks["aro"] = (5, [(s, e) for e in (a, b)], 0)
    prof["aro"] = ("rl-05", *finish(a, b, x1 - x0, 5))

    # RL-09: onda azul
    img = read(src, "09")
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    glow = cv2.GaussianBlur(hsv[:, :, 2], (0, 0), 3)
    wave = largest(cv2.morphologyEx((glow > 95).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8)))
    ys, xs = np.nonzero(wave)
    a, b = envelope(xs.astype(float), ys.astype(float), xs.min(), xs.max())
    marks["ola"] = (9, [(np.linspace(xs.min(), xs.max(), N), e) for e in (a, b)], 0)
    prof["ola"] = ("rl-09", *finish(a, b, np.ptp(xs), 3))

    # RL-43: bordes del corte (gradiente fuerte dentro del marco), sobre la diagonal
    img = read(src, "43")
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    yellow = largest((hsv[:, :, 0] > 18) & (hsv[:, :, 0] < 40) & (hsv[:, :, 1] > 90) & (hsv[:, :, 2] > 120))
    fx, fy, fw, fh = cv2.boundingRect(yellow.astype(np.uint8))
    edges = cv2.Canny(cv2.GaussianBlur(img, (3, 3), 0), 60, 140)
    pad = int(fw * 0.08)
    inner_box = np.zeros_like(edges)
    inner_box[fy + pad:fy + fh - pad, fx + pad:fx + fw - pad] = 1
    near = largest(cv2.dilate(edges * inner_box, np.ones((7, 7), np.uint8)) > 0)
    ys, xs = np.nonzero((edges > 0) & near)
    ang = np.pi / 4
    u, v = xs * np.cos(ang) + ys * np.sin(ang), -xs * np.sin(ang) + ys * np.cos(ang)
    lo, hi = np.percentile(u, 0.5), np.percentile(u, 99.5)
    a, b = envelope(u, v, lo, hi)
    marks["zigzag"] = (43, [(np.linspace(lo, hi, N), e) for e in (a, b)], ang)
    prof["zigzag"] = ("rl-43", *finish(a, b, hi - lo, 1))

    data = {k: {"obra": o, "a": [round(float(x), 4) for x in a], "b": [round(float(x), 4) for x in b]}
            for k, (o, a, b) in prof.items()}
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, separators=(",", ":"))

    if review:
        tiles = []
        for k, (o, a, b) in prof.items():
            img = read(src, o[3:]).copy()
            if k in marks:
                _, curves, ang = marks[k]
                for uu, vv in curves:
                    x, y = uu * np.cos(ang) - vv * np.sin(ang), uu * np.sin(ang) + vv * np.cos(ang)
                    cv2.polylines(img, [np.c_[x, y].astype(np.int32).reshape(-1, 1, 2)], False, (0, 255, 0), 3)
            plot = np.full_like(img, 232)
            for i in range(0, N, 2):
                x = int(40 + i / N * 720)
                cv2.line(plot, (x, 20), (x, int(300 + a[i] * 720)), (60, 60, 60), 1)
                cv2.line(plot, (x, int(300 + b[i] * 720)), (x, 580), (60, 60, 60), 1)
            tiles.append(np.vstack([img, plot]))
        cv2.imwrite(os.path.join(review, "perfiles.jpg"), cv2.resize(np.hstack(tiles), None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA))
    print({k: (round(float((b - a).max()), 3), round(float(np.ptp((a + b) / 2)), 3)) for k, (o, a, b) in prof.items()})


if __name__ == "__main__":
    main(*sys.argv[1:5])
