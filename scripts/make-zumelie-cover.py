#!/usr/bin/env python3
"""Обложка «Зумелья» для лобби (900×366): кусок поля с лягушкой в центре и цепочкой шариков на дорожке.
Запуск: python3 scripts/make-zumelie-cover.py <поле.png>"""
import sys, json, math
from PIL import Image

field = Image.open(sys.argv[1]).convert('RGBA')  # 1536×2752
path = json.load(open('public/zm/path.json'))
cy = 1380; h = round(1536 * 366 / 900)
y0 = cy - h // 2
crop = field.crop((0, y0, 1536, y0 + h))
cols = ['coral', 'gold', 'green', 'blue', 'lilac', 'pink']
balls = {c: Image.open(f'public/zm/ball-{c}.webp').convert('RGBA').resize((105, 105), Image.LANCZOS) for c in cols}
pts = path['points']
seq = 'coral coral gold gold gold blue lilac lilac pink green green coral blue blue gold pink pink lilac green green'.split()
s = 1700  # середина левой стороны круга
for i, c in enumerate(seq * 2):
    k = int((s + i * 92) / path['step'])
    if k >= len(pts): break
    x, y = pts[k]
    if y0 - 50 < y < y0 + h + 50: crop.alpha_composite(balls[c], (int(x - 49), int(y - y0 - 49)))
frog = Image.open('public/zm/frog.webp').convert('RGBA')
fw = 520; fr = frog.resize((fw, round(frog.height * fw / frog.width)), Image.LANCZOS).rotate(-28, expand=True, resample=Image.BICUBIC)
crop.alpha_composite(fr, (765 - fr.width // 2, cy - y0 - fr.height // 2))
crop.convert('RGB').resize((900, 366), Image.LANCZOS).save('public/ui/art-zumelie.webp', quality=88)
print('ok')
