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
# нарисованный шарик во рту: фиолетовые пиксели вверху. Нижнюю часть шарика закрывают губы —
# поэтому стираем только то, что выше губ, а игра рисует свой шарик ПОД лягушкой, на том же месте.
rgb = fa[..., :3].astype(int)
purple = (rgb[..., 2] - rgb[..., 1] > 25) & (rgb[..., 2] > 140) & (fa[..., 3] > 0)
purple[fa.shape[0] // 3:] = False
ys, xs = np.nonzero(purple)
br = (xs.max() - xs.min()) / 2 + 5                   # радиус с контуром (по ширине — там шарик виден целиком)
bx, by = (xs.min() + xs.max()) / 2, ys.min() - 5 + br
lips = ys.max()                                      # ниже — губы
yy, xx = np.mgrid[0:fa.shape[0], 0:fa.shape[1]]
fa[((xx - bx) ** 2 + (yy - by) ** 2 < (br + 3) ** 2) & (yy <= lips), 3] = 0
fa[: int(by - br - 2), :, 3] = 0                     # свечение над шариком
# дыру на месте шарика не закрашиваем: игра всегда рисует там свой шарик, губы прикрывают его снизу
frog = Image.fromarray(fa)
box = frog.getchannel('A').getbbox()
frog = frog.crop(box)
fw = frog.width
mouth = {'x': round((bx - box[0]) / fw, 4), 'y': round((by - box[1]) / fw, 4), 'r': round(br / fw, 4)}
print('лягушка', frog.size, 'шарик во рту (доли ширины):', mouth)
frog.thumbnail((520, 520), Image.LANCZOS); frog.save(OUT + 'frog.webp', quality=90)
import json; json.dump(mouth, open(OUT + 'frog-mouth.json', 'w'))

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
    # рисунок чуть вытянут по вертикали — делаем круг; в квадрате 200: круг 0.88 с центром в 0.47 (как в игре)
    d = 176
    circle = b.resize((d, d), Image.LANCZOS)
    sq = Image.new('RGBA', (200, 200))
    # контур потолще: тёмный круг чуть больше шарика под ним
    from PIL import ImageDraw
    ImageDraw.Draw(sq).ellipse([94 - d / 2 - 5, 94 - d / 2 - 5, 94 + d / 2 + 5, 94 + d / 2 + 5], fill=(48, 40, 36, 255))
    sq.alpha_composite(circle, (94 - d // 2, 94 - d // 2))
    sq = sq.resize((400, 400), Image.LANCZOS).resize((200, 200), Image.LANCZOS)
    sq.save(OUT + f'ball-{n}.webp', quality=92)
