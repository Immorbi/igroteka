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
# внутри круга шарика оставляем только голову лягушки (жёлто-зелёная заливка и её тёмный контур) —
# она и прикрывает шарик снизу по своей дуге; всё остальное (шарик, его контур, кусочки рта) стираем
yy, xx = np.mgrid[0:fa.shape[0], 0:fa.shape[1]]
inside = (xx - bx) ** 2 + (yy - by) ** 2 < (br + 4) ** 2
head = (rgb[..., 0] > 110) & (rgb[..., 1] > 100) & (rgb[..., 0] - rgb[..., 2] > 45) & (fa[..., 3] > 0)
dark = rgb.max(2) < 90
below = np.zeros_like(head)
for k in range(1, 8): below[:-k] |= head[k:]                 # жёлтое прямо под тёмным — это контур головы
keep = head | (dark & below)
# задний слой — рот: та же лягушка, но на месте нарисованного шарика розовое нёбо.
# Игра рисует: рот → шарик → голову (передний слой), поэтому у челюстей не остаётся щелей.
back = fa.copy()
back[inside & ~keep & (fa[..., 3] > 0), :3] = (176, 98, 104)
back[: int(by - br - 2), :, 3] = 0
fa[inside & ~keep, 3] = 0
fa[: int(by - br - 2), :, 3] = 0                     # свечение над шариком
frog, back = Image.fromarray(fa), Image.fromarray(back)
box = back.getchannel('A').getbbox()                 # общий кадр для обоих слоёв
frog, back = frog.crop(box), back.crop(box)
back.thumbnail((520, 520), Image.LANCZOS); back.save(OUT + 'frog-back.webp', quality=90)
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

def pencil_outline(im, cx, cy, r, seed=0, k=4):
    """Карандашный контур поверх шарика: неровная толщина, зерно и лёгкий второй штрих (рисуем в k раз крупнее)."""
    rng = np.random.default_rng(seed)
    N = im.width * k
    yy, xx = (np.mgrid[0:N, 0:N] + 0.5) / k
    d = np.hypot(xx - cx, yy - cy)
    th = np.arctan2(yy - cy, xx - cx)
    wob = lambda amp: sum(amp / (i + 1) * np.sin((i + 2) * th + rng.uniform(0, 6.3)) for i in range(4))
    inner = r - 3 + wob(0.8)                         # заходит на край шарика
    outer = r + 4.5 + wob(1.6)                       # снаружи — толщина гуляет
    main = np.clip(np.minimum(d - inner, outer - d) / 0.9, 0, 1)
    # второй штрих: тонкий, смещённый, только на части окружности — как будто обвели ещё раз
    off = r + 5.5 + wob(1.2)
    seg = np.clip(np.sin(th * 2 + rng.uniform(0, 6.3)) * 2 - 0.6, 0, 1)
    second = np.clip(1 - np.abs(d - off) / 1.1, 0, 1) * seg * 0.55
    grain = rng.uniform(0.72, 1.0, (N, N))           # зерно карандаша
    alpha = np.clip(np.maximum(main, second) * grain, 0, 1)
    ink = np.zeros((N, N, 4)); ink[..., 0], ink[..., 1], ink[..., 2] = 48, 38, 34; ink[..., 3] = alpha * 255
    layer = Image.fromarray(ink.astype('uint8'), 'RGBA').resize((im.width, im.height), Image.LANCZOS)
    out = im.copy(); out.alpha_composite(layer)
    return out

for (s, e), n in zip(runs, names):
    b = balls.crop((s, 0, e, balls.height)); b = b.crop(b.getchannel('A').getbbox())
    # рисунок чуть вытянут по вертикали — делаем круг; в квадрате 200: круг 0.88 с центром в 0.47 (как в игре)
    d = 176
    circle = b.resize((d, d), Image.LANCZOS)
    sq = Image.new('RGBA', (200, 200))
    sq.alpha_composite(circle, (94 - d // 2, 94 - d // 2))
    sq = pencil_outline(sq, 94, 94, d / 2, seed=len(n) * 7 + s)
    sq.save(OUT + f'ball-{n}.webp', quality=92)
