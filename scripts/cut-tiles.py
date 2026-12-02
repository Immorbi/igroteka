#!/usr/bin/env python3
"""Режет картинку с фишками (8 столбцов × 4 ряда, А…Я без Ё на белом фоне)
на отдельные файлы public/tiles/0.webp … 31.webp.

Белый фон вокруг фишки убирается заливкой от краёв, светлая кайма по контуру
срезается, а сама фишка обрезается вплотную — чтобы занимать всю клетку.

Запуск:  python3 scripts/cut-tiles.py путь/к/картинке.png
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

COLS, ROWS = 8, 4
SIZE = 160
OUT = Path(__file__).resolve().parent.parent / 'public' / 'tiles'
WHITE = 215   # пиксель светлее этого по всем каналам — кандидат в фон (жёлтая фишка темнее по синему)
SHAVE = 2     # сколько пикселей каймы срезать по контуру


def bands(profile, count, min_len):
    """Находит `count` самых длинных отрезков, где профиль «занят»."""
    runs, start = [], None
    for i, busy in enumerate(profile + [False]):
        if busy and start is None:
            start = i
        elif not busy and start is not None:
            if i - start >= min_len:
                runs.append((start, i))
            start = None
    runs.sort(key=lambda r: r[1] - r[0], reverse=True)
    runs = sorted(runs[:count])
    if len(runs) != count:
        sys.exit(f'Нашлось {len(runs)} полос вместо {count} — проверьте картинку.')
    return runs


def cut_one(tile):
    """Прозрачный фон: заливаем «белое» от краёв, остальное — фишка."""
    w, h = tile.size
    rgb = tile.convert('RGB')
    light = Image.eval(rgb.split()[0], lambda v: 0)  # пустая маска того же размера
    px, lp = rgb.load(), light.load()
    for y in range(h):
        for x in range(w):
            if min(px[x, y]) > WHITE:
                lp[x, y] = 255
    # фон — только светлое, связанное с краем (светлые пятна внутри фишки остаются)
    pad = Image.new('L', (w + 2, h + 2), 255)
    pad.paste(light, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    bg = pad.crop((1, 1, w + 1, h + 1)).point(lambda v: 255 if v == 128 else 0)
    alpha = Image.eval(bg, lambda v: 255 - v)
    # оставляем только саму фишку (то, что связано с центром) — без краешков соседних
    ImageDraw.floodfill(alpha, (w // 2, h // 2), 128)
    alpha = alpha.point(lambda v: 255 if v == 128 else 0)
    alpha = alpha.filter(ImageFilter.MinFilter(SHAVE * 2 + 1))   # срезаем светлую кайму
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.6))           # и сглаживаем край
    out = tile.convert('RGBA')
    out.putalpha(alpha)
    return out.crop(alpha.point(lambda v: 255 if v > 40 else 0).getbbox())


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    im = Image.open(sys.argv[1]).convert('RGBA')
    w, h = im.size
    gray = im.convert('L')
    px = gray.load()
    col_busy = [sum(px[x, y] < 235 for y in range(0, h, 2)) > h * 0.08 for x in range(w)]
    row_busy = [sum(px[x, y] < 235 for x in range(0, w, 2)) > w * 0.08 for y in range(h)]
    xs = bands(col_busy, COLS, w // (COLS * 3))
    ys = bands(row_busy, ROWS, h // (ROWS * 3))
    OUT.mkdir(parents=True, exist_ok=True)
    m = 12  # запас вокруг полосы, чтобы не отрезать края фишки
    n = 0
    for (y0, y1) in ys:
        for (x0, x1) in xs:
            tile = cut_one(im.crop((max(0, x0 - m), max(0, y0 - m), min(w, x1 + m), min(h, y1 + m))))
            # растягиваем на весь квадрат: фишки почти квадратные, искажение незаметно
            tile.resize((SIZE, SIZE), Image.LANCZOS).save(OUT / f'{n}.webp', 'WEBP', quality=92)
            n += 1
    print(f'Готово: {n} фишек в {OUT}')


if __name__ == '__main__':
    main()
