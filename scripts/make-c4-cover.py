#!/usr/bin/env python3
"""Обложка «Четырёх в ряд» для лобби из готовых картинок: травяной фон, рамка поля и фишки.
Запуск:  python3 scripts/make-c4-cover.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
UI = ROOT / 'public' / 'ui'
W, H = 1967, 799                      # как у остальных обложек

# фон — середина травы, растянутая по ширине
bg = Image.open(ROOT / 'assets' / 'bg-grass.webp').convert('RGBA')
s = W / bg.width
bg = bg.resize((W, round(bg.height * s)), Image.LANCZOS)
top = (bg.height - H) // 2
cover = bg.crop((0, top, W, top + H))

board = Image.open(UI / 'c4-board.webp').convert('RGBA')
bh = 740
board = board.resize((round(board.width * bh / board.height), bh), Image.LANCZOS)
k = bh / 1249                          # масштаб относительно исходной рамки 1167×1249
bx, by = (W - board.width) // 2, (H - bh) // 2 + 10

# под отверстиями — светлая бумага и фишки (диагональ из четырёх красных — победа)
under = Image.new('RGBA', cover.size, (0, 0, 0, 0))
d = ImageDraw.Draw(under)
d.rectangle((bx + 200 * k, by + 265 * k, bx + 1000 * k, by + 1025 * k), fill=(255, 246, 228, 255))
xs = [258.5, 373, 487.5, 600.5, 713.5, 827.5, 940.5]
ys = [326.5, 452, 579, 706, 834, 960]
p0 = Image.open(UI / 'c4-p0.webp').convert('RGBA')
p1 = Image.open(UI / 'c4-p1.webp').convert('RGBA')
chip = round(100 * k)
p0s, p1s = p0.resize((chip, chip), Image.LANCZOS), p1.resize((chip, chip), Image.LANCZOS)
pieces = {  # (ряд, столбец): 0 — красная, 1 — бирюзовая
    (5, 1): 0, (5, 2): 1, (5, 3): 0, (5, 4): 1, (5, 5): 1,
    (4, 2): 0, (4, 3): 1, (4, 4): 0, (4, 5): 1,
    (3, 3): 0, (3, 4): 1, (3, 5): 0,
    (2, 4): 0, (2, 5): 1,
}
for (r, c), who in pieces.items():
    under.alpha_composite(p0s if who == 0 else p1s, (round(bx + xs[c] * k - chip / 2), round(by + ys[r] * k - chip / 2)))
cover.alpha_composite(under)

# тень рамки и сама рамка
shadow = Image.new('RGBA', cover.size, (0, 0, 0, 0))
sh = Image.new('RGBA', board.size, (0, 0, 0, 0))
sh.putalpha(board.getchannel('A').point(lambda v: v * 0.35))
shadow.alpha_composite(sh, (bx + 10, by + 14))
cover.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)))
cover.alpha_composite(board, (bx, by))

# лишние фишки рядом с полем — будто их держат наготове
big = round(chip * 1.25)
for img, (x, y) in [(p0, (bx - 230, by + 470)), (p0, (bx - 150, by + 560)), (p1, (bx + board.width + 90, by + 480)), (p1, (bx + board.width + 170, by + 570))]:
    cover.alpha_composite(img.resize((big, big), Image.LANCZOS), (x, y))

out = cover.convert('RGB')
out.save(ROOT / 'assets' / 'art-connect4.webp', 'WEBP', quality=90)
out.thumbnail((900, 900))
out.save(UI / 'art-connect4.webp', 'WEBP', quality=85)
print('готово')
