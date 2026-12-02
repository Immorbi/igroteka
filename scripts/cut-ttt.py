#!/usr/bin/env python3
"""Режет лист для крестиков-ноликов (белый фон) на public/ui/ttt-*.webp:
два больших крестика, два больших нолика, два маленьких крестика и два маленьких нолика.

Запуск:  python3 scripts/cut-ttt.py assets/ttt-sheet.webp
"""
import sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'public' / 'ui'
STEP = 3


def label(mask):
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
            found.append((len(ys), n, min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    return lab, found


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rgb = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)
    H, W = rgb.shape[:2]
    white = rgb.min(axis=2) > 238
    # фон — белое, связанное с краем листа; плюс чисто-белые дырки внутри ноликов
    bgimg = Image.fromarray(np.pad(white, 1, constant_values=True).astype(np.uint8) * 255)
    ImageDraw.floodfill(bgimg, (0, 0), 128)
    bg = np.asarray(bgimg)[1:-1, 1:-1] == 128
    bg |= rgb.min(axis=2) > 248
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))  # без белой каймы
    a = np.asarray(alpha)
    lab, comps = label(a[::STEP, ::STEP] > 128)
    comps = [c for c in comps if c[0] > 300]
    comps.sort(reverse=True)
    board, marks = comps[0], comps[1:9]
    if len(marks) != 8:
        sys.exit(f'Нашлось {len(marks)} значков вместо 8')
    # значки: по рядам, слева направо → x1 x2 / o1 o2 / xs1 xs2 / os1 os2
    marks.sort(key=lambda c: (c[3] // 30, c[2]))
    names = ['ttt-board', 'ttt-x1', 'ttt-x2', 'ttt-o1', 'ttt-o2', 'ttt-xs1', 'ttt-xs2', 'ttt-os1', 'ttt-os2']
    full = np.dstack([rgb.astype(np.uint8), a])
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (_, n, x0, y0, x1, y1) in zip(names, [board] + marks):
        if name == 'ttt-board':
            continue  # поле теперь отдельной картинкой: assets/ttt-board-2.webp → public/ui/ttt-board.webp
        own = lab == n
        for _ in range(2):
            own = own | np.roll(own, 1, 0) | np.roll(own, -1, 0) | np.roll(own, 1, 1) | np.roll(own, -1, 1)
        m = np.repeat(np.repeat(own, STEP, 0), STEP, 1)[:H, :W]
        img = full.copy(); img[..., 3] = np.where(m, img[..., 3], 0)
        out = Image.fromarray(img, 'RGBA')
        out = out.crop(out.getbbox())
        if name != 'ttt-board':
            out.thumbnail((240, 240), Image.LANCZOS)
        out.save(OUT / f'{name}.webp', 'WEBP', quality=92)
        print(f'{name}.webp  {out.size[0]}×{out.size[1]}')


if __name__ == '__main__':
    main()
