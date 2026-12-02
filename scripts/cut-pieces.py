#!/usr/bin/env python3
"""Режет фишки на белом фоне на отдельные картинки в public/ui/:
  assets/c4-chips.png   → c4-p0.webp (красная), c4-p1.webp (бирюзовая)
  assets/bs-pieces.webp → bs-ship4/3/2/1.webp (корабли), bs-hit.webp (крестик), bs-miss.webp (волна)

Белый фон убирается заливкой от краёв каждой фишки, светлая кайма по контуру срезается.

Запуск:  python3 scripts/cut-pieces.py
"""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
UI = ROOT / 'public' / 'ui'
STEP = 3


def components(mask):
    h, w = mask.shape
    lab = np.zeros((h, w), int)
    found = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or lab[y, x]:
                continue
            n = len(found) + 1
            q = deque([(y, x)]); lab[y, x] = n
            ys, xs = [], []
            while q:
                cy, cx = q.popleft(); ys.append(cy); xs.append(cx)
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = n; q.append((ny, nx))
            found.append(dict(area=len(ys), x0=min(xs) * STEP, y0=min(ys) * STEP, x1=(max(xs) + 1) * STEP, y1=(max(ys) + 1) * STEP))
    return found


def cut(im, c, pad=6):
    """Вырезает фишку: всё белое, связанное с краем рамки, становится прозрачным."""
    w, h = im.size
    box = (max(0, c['x0'] - pad), max(0, c['y0'] - pad), min(w, c['x1'] + pad), min(h, c['y1'] + pad))
    part = im.crop(box).convert('RGBA')
    rgb = np.asarray(part.convert('RGB')).astype(int)
    white = (rgb.min(axis=2) > 225).astype(np.uint8) * 255
    m = Image.fromarray(np.pad(white, 1, constant_values=255)).copy()  # копия: картинка прямо из массива только для чтения
    ImageDraw.floodfill(m, (0, 0), 128)
    bg = np.asarray(m)[1:-1, 1:-1] == 128
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    part.putalpha(alpha)
    return part.crop(part.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())


def sheet(name):
    im = Image.open(ROOT / 'assets' / name).convert('RGB')
    a = np.asarray(im)
    comps = components((a.min(axis=2) < 200)[::STEP, ::STEP])
    return im, [c for c in comps if c['area'] > 150]


def save(img, name, size):
    img = img.copy()
    img.thumbnail((size, size), Image.LANCZOS)
    img.save(UI / name, 'WEBP', quality=92)
    print(name, img.size)


# фишки для «Четырёх в ряд»: две самые большие — красная (левая) и бирюзовая
im, comps = sheet('c4-chips.png')
chips = sorted(sorted(comps, key=lambda c: -c['area'])[:2], key=lambda c: c['x0'])
save(cut(im, chips[0]), 'c4-p0.webp', 200)
save(cut(im, chips[1]), 'c4-p1.webp', 200)

# морской бой: корабли слева (по рядам сверху вниз), справа крестики и волны
im, comps = sheet('bs-pieces.webp')
left = [c for c in comps if c['x0'] < im.width * 0.5]
right = [c for c in comps if c['x0'] >= im.width * 0.5]
by_row = sorted(left, key=lambda c: c['y0'])
ships = {4: by_row[0], 3: by_row[1]}
rest = sorted(by_row[2:], key=lambda c: (c['y0'] // 120, c['x0']))
ships[2] = rest[0]
ships[1] = [c for c in rest if c['x1'] - c['x0'] < im.width * 0.12][0]
for n, c in ships.items():
    save(cut(im, c), f'bs-ship{n}.webp', 600)
right.sort(key=lambda c: (c['y0'] // 120, c['x0']))
save(cut(im, right[0]), 'bs-hit.webp', 160)    # красный крестик — попадание
save(cut(im, right[-1]), 'bs-miss.webp', 160)  # волна в кружке — мимо
