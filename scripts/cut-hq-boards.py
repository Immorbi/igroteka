#!/usr/bin/env python3
"""Новые поля в хорошем качестве: на JPG вместо прозрачности чёрный фон — убираем его заливкой от краёв.
  assets/words-board-hq.jpg → public/board.webp     (поле «Словодела»)
  assets/bs-board-hq.jpg    → public/ui/bs-board.webp (поле морского боя)
Запуск:  python3 scripts/cut-hq-boards.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent


def cut(src, dst, width):
    im = Image.open(ROOT / 'assets' / src).convert('RGB')
    a = np.asarray(im).astype(int)
    dark = (a.max(axis=2) < 26).astype(np.uint8) * 255          # почти чёрное — кандидат в фон
    m = Image.fromarray(np.pad(dark, 1, constant_values=255)).copy()
    ImageDraw.floodfill(m, (0, 0), 128)
    bg = np.asarray(m)[1:-1, 1:-1] == 128
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert('RGBA')
    out.putalpha(alpha)
    out = out.crop(out.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())
    out = out.resize((width, round(out.height * width / out.width)), Image.LANCZOS)
    out.save(ROOT / dst, 'WEBP', quality=90)
    print(dst, out.size)


cut('words-board-hq.jpg', 'public/board.webp', 1200)
cut('bs-board-hq.jpg', 'public/ui/bs-board.webp', 1100)
