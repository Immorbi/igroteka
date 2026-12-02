#!/usr/bin/env python3
"""Обложка «Словодела» для лобби: берёт картинку assets/art-words-src.webp и кладёт поверх
её фишек свои фишки со словом СЛОВОДЕЛ в том же стиле (кремовые, с тёмно-лиловыми буквами).

Запуск:  python3 scripts/make-words-cover.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
WORD = 'СЛОВОДЕЛ'
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
X0, X1, Y0, Y1 = 428, 1592, 332, 588      # где на картинке лежат старые фишки (с запасом)

src = Image.open(ROOT / 'assets' / 'art-words-src.webp').convert('RGBA')
n = len(WORD)
gap = 6
tw = (X1 - X0 - gap * (n - 1)) // n
th = Y1 - Y0
font = ImageFont.truetype(FONT, int(tw * 0.98))

for i, ch in enumerate(WORD):
    pad = 14
    t = Image.new('RGBA', (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    box = (pad, pad, pad + tw, pad + th)
    d.rounded_rectangle(box, radius=22, fill=(196, 140, 112, 255))                 # тёмный низ фишки
    d.rounded_rectangle((box[0], box[1], box[2], box[3] - 12), radius=22, fill=(255, 208, 166, 255))
    d.rounded_rectangle((box[0] + 8, box[1] + 8, box[2] - 8, box[3] - 22), radius=16, fill=(255, 220, 182, 255))
    d.rounded_rectangle(box, radius=22, outline=(92, 40, 52, 255), width=5)
    bb = d.textbbox((0, 0), ch, font=font)
    cx = pad + tw / 2 - (bb[0] + bb[2]) / 2
    cy = pad + (th - 12) / 2 - (bb[1] + bb[3]) / 2
    d.text((cx, cy), ch, font=font, fill=(74, 28, 58, 255))
    t = t.rotate([-3, 2, -2, 3, -1, 2, -3, 1][i], resample=Image.BICUBIC, expand=False)
    shadow = Image.new('RGBA', t.size, (0, 0, 0, 0))
    shadow.putalpha(t.getchannel('A').point(lambda v: v * 0.45))
    shadow = shadow.filter(ImageFilter.GaussianBlur(6))
    x = X0 + i * (tw + gap) - pad
    src.alpha_composite(shadow, (x + 4, Y0 - pad + 8))
    src.alpha_composite(t, (x, Y0 - pad))

out = src.convert('RGB')
out.save(ROOT / 'assets' / 'art-words.webp', 'WEBP', quality=90)
out.thumbnail((900, 900))
out.save(ROOT / 'public' / 'ui' / 'art-words.webp', 'WEBP', quality=85)
print('готово')
