#!/usr/bin/env python3
"""Делит плашки кнопок на три куска: левый край, середину и правый край —
public/ui/<имя>-l.webp, -m.webp, -r.webp. Кнопка собирается из них в CSS внахлёст, без швов.
Края — это --sl и --sr из style.css (там, где кончаются украшения и скругление).

Запуск:  python3 scripts/split-plates.py
"""
from pathlib import Path
from PIL import Image

UI = Path(__file__).resolve().parent.parent / 'public' / 'ui'
# имя: (sl, sr) — ширина левого и правого края в пикселях картинки
PLATES = {
    's-leaf': (109, 108), 's-crystal': (155, 73), 's-vine': (138, 75), 's-bottle': (185, 82), 's-mushroom': (174, 79),
    'm-vine': (184, 173), 'm-red': (129, 129), 'l-bottle': (233, 81), 'scroll': (110, 110),
}

for name, (sl, sr) in PLATES.items():
    im = Image.open(UI / f'{name}.webp').convert('RGBA')
    w, h = im.size
    im.crop((0, 0, sl, h)).save(UI / f'{name}-l.webp', 'WEBP', quality=92)
    im.crop((sl, 0, w - sr, h)).save(UI / f'{name}-m.webp', 'WEBP', quality=92)
    im.crop((w - sr, 0, w, h)).save(UI / f'{name}-r.webp', 'WEBP', quality=92)
    print(name, 'ок')
