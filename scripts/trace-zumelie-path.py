#!/usr/bin/env python3
"""Дорожка «Зумелья»: по опорным точкам (на глаз) находит середину коричневой дорожки на картинке поля,
сглаживает и пишет public/zm/path.json — точки в пикселях картинки 1536×2752.
Запуск: python3 scripts/trace-zumelie-path.py <карта: 1|2> <поле.png> [превью.png]
Карта 1 — «восьмёрка» (path.json), 2 — «змейка» (path2.json), 3 — «мятная» (path3.json, заодно field3.webp)."""
import sys, json, math
import numpy as np
from PIL import Image, ImageDraw

MAP = sys.argv[1]
src = sys.argv[2]
im = Image.open(src).convert('RGB')
CROP = 0
if MAP == '3':
    # поле уже остальных (1:2) — обрезаем сверху и снизу поровну до 1536×2752, рисунок не растягиваем
    h = round(im.width * 2752 / 1536)
    CROP = (im.height - h) // 2
    im = im.crop((0, CROP, im.width, CROP + h))
    im.resize((1080, round(1080 * 2752 / 1536)), Image.LANCZOS).save('public/zm/field3.webp', quality=86)
im = im.resize((1536, round(1536 * im.height / im.width)), Image.LANCZOS)  # мир — 1536 px шириной
a = np.asarray(im).astype(int)
if MAP == '3':  # серо-бежевая дорожка на мятном фоне
    mask = (np.abs(a[..., 0] - a[..., 1]) < 18) & (a[..., 0] - a[..., 2] > 22) & (a[..., 0] > 130)
else:          # коричневая дорожка, трава — зеленее
    mask = (a[..., 0] - a[..., 1] > 12) & (a[..., 0] - a[..., 2] > 18)
H, W = mask.shape

if MAP == '1':
    K = 1.07  # опорные точки сняты с картинки 1438 px шириной
    way = [(300, 590), (380, 660), (480, 700), (580, 690), (680, 610), (770, 505), (870, 440), (980, 430), (1090, 470),
           (1170, 560), (1205, 680), (1180, 785)]
    cx, cy, R = 715, 1290, 470
    for deg in range(-60, -224, -14):  # верх круга влево, левая сторона вниз
        t = math.radians(deg)
        way.append((cx + R * math.cos(t), cy + R * math.sin(t)))
    way += [(270, 1760), (245, 1880), (265, 1990), (330, 2090), (440, 2150), (570, 2140), (680, 2075), (780, 1985),
            (890, 1920), (1000, 1905), (1095, 1975), (1132, 2045)]
    OUTFILE = 'public/zm/path.json'
elif MAP == '2':
    K = 2.0  # опорные точки сняты с картинки 768 px шириной
    way = [(165, 300), (210, 335), (270, 365), (340, 365), (410, 320), (470, 265), (540, 235), (610, 255), (650, 320),
           (645, 395), (600, 445), (530, 470),
           (430, 478), (320, 480), (220, 485), (150, 510), (120, 570), (140, 630), (200, 660),
           (300, 672), (420, 675), (540, 680), (620, 700), (655, 760), (640, 830), (580, 868),
           (480, 880), (360, 880), (240, 885), (150, 905), (110, 965), (120, 1050), (170, 1110), (250, 1150),
           (340, 1150), (420, 1100), (480, 1050), (545, 1035), (600, 1090)]
    OUTFILE = 'public/zm/path2.json'
if MAP == '3':
    K = 2.0  # точки сняты с исходной картинки 768×1536; сдвиг на обрезку сверху
    way = [(178, 215), (180, 300), (185, 380), (190, 450), (215, 510), (270, 545), (350, 555), (450, 555), (540, 570),
           (600, 610), (620, 680), (600, 740), (540, 780), (440, 800), (330, 810), (240, 835), (195, 890), (190, 960),
           (215, 1020), (280, 1060), (380, 1075), (490, 1090), (580, 1120), (620, 1180), (615, 1250), (570, 1300),
           (480, 1330), (360, 1340), (240, 1340), (130, 1335), (55, 1325)]
    way = [(x, y - CROP) for x, y in way]
    OUTFILE = 'public/zm/path3.json'
pts = [(x * K, y * K) for x, y in way]

yy, xx = np.mgrid[0:H, 0:W]
def snap(p, r=75):
    x, y = p
    for _ in range(3):
        x0, x1, y0, y1 = int(max(0, x - r)), int(min(W, x + r)), int(max(0, y - r)), int(min(H, y + r))
        m = mask[y0:y1, x0:x1] & ((xx[y0:y1, x0:x1] - x) ** 2 + (yy[y0:y1, x0:x1] - y) ** 2 < r * r)
        if m.sum() < 50: break
        x, y = xx[y0:y1, x0:x1][m].mean(), yy[y0:y1, x0:x1][m].mean()
    return (x, y)
# первую и последнюю точки (арка, круг) не двигаем
snapped = [pts[0]] + [snap(p) for p in pts[1:-1]] + [pts[-1]]

def catmull(P, n=24):
    out = []
    P = [P[0]] + P + [P[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = map(np.array, P[i - 1:i + 3])
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(np.array(P[-2]))
    return out
curve = catmull(snapped)
# равномерно через 6 px
res = [curve[0]]; acc = 0
for p, q in zip(curve, curve[1:]):
    d = np.linalg.norm(q - p)
    while acc + d >= 6:
        t = (6 - acc) / d
        p = p + (q - p) * t; d = np.linalg.norm(q - p); res.append(p); acc = 0
    acc += d
out = [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in res]
json.dump({'w': W, 'h': H, 'step': 6, 'points': out}, open(OUTFILE, 'w'))
print('точек', len(out), 'длина', len(out) * 6)
if len(sys.argv) > 3:
    d = ImageDraw.Draw(im)
    d.line([tuple(p) for p in out], fill=(255, 220, 0), width=8)
    for p in snapped: d.ellipse([p[0] - 10, p[1] - 10, p[0] + 10, p[1] + 10], outline=(255, 0, 0), width=4)
    im.resize((W // 3, H // 3)).save(sys.argv[3])
