#!/usr/bin/env python3
"""Картинки «Зумелья»: убирает нарисованный «шахматный» фон у лягушки и шариков, режет шарики по одному,
кладёт поле. Запуск: python3 scripts/cut-zumelie.py <поле.png> <лягушка.jpeg> <шарики.jpeg>"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = 'public/zm/'

def cutout(path):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(int)
    light = (a.min(2) > 185) & (a.max(2) - a.min(2) < 28)  # серо-белые клетки фона
    m = Image.fromarray((light * 255).astype('uint8')).copy()  # без copy floodfill молча не работает
    W, H = m.size
    for x in range(0, W, 4):
        for y in (0, H - 1):
            if m.getpixel((x, y)) == 255: ImageDraw.floodfill(m, (x, y), 128)
    for y in range(0, H, 4):
        for x in (0, W - 1):
            if m.getpixel((x, y)) == 255: ImageDraw.floodfill(m, (x, y), 128)
    bg = np.asarray(m) == 128
    alpha = Image.fromarray(np.where(bg, 0, 255).astype('uint8')).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert('RGBA'); out.putalpha(alpha)
    return out

import os; os.makedirs(OUT, exist_ok=True)
field = Image.open(sys.argv[1]).convert('RGB')
field.resize((1080, round(1080 * field.height / field.width)), Image.LANCZOS).save(OUT + 'field.webp', quality=86)

frog = cutout(sys.argv[2])
fa = np.asarray(frog).copy()
# шарик во рту нарисует игра (цвет следующего выстрела) — убираем нарисованный
ys = np.nonzero(fa[..., 3].max(1) > 0)[0]
top = ys.min()
fa[: top + 80, :, 3] = 0
frog = Image.fromarray(fa); frog = frog.crop(frog.getchannel('A').getbbox())
print('лягушка', frog.size, 'срез сверху до', top + 80)
frog.thumbnail((520, 520), Image.LANCZOS); frog.save(OUT + 'frog.webp', quality=90)

balls = cutout(sys.argv[3])
ba = np.asarray(balls)
cols = ba[..., 3].max(0) > 40
runs, x = [], 0
while x < len(cols):
    if cols[x]:
        s = x
        while x < len(cols) and cols[x]: x += 1
        if x - s > 40: runs.append((s, x))
    x += 1
print('шариков', len(runs))
names = ['coral', 'gold', 'green', 'blue', 'lilac', 'pink']
for (s, e), n in zip(runs, names):
    b = balls.crop((s, 0, e, balls.height)); b = b.crop(b.getchannel('A').getbbox())
    side = max(b.size); sq = Image.new('RGBA', (side, side)); sq.paste(b, ((side - b.width) // 2, (side - b.height) // 2))
    pass  # шарики рисует scripts/make-zumelie-balls.py (ровные круги в цветах палитры)
