#!/usr/bin/env python3
"""Убирает каменную стену с картинки поля: оставляет рамку, украшения и легенду
на прозрачном фоне → public/board.webp.

Запуск:  python3 scripts/cut-board.py assets/board-full.png [превью.png]
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter


def shift_or(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def shift_and(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


CROP_BOTTOM = 1170  # из 1672: сразу под легендой


def main():
    # Берём верх картинки до легенды включительно (ниже — пустая стена, её заменяет фон страницы).
    src = Image.open(sys.argv[1]).convert('RGB')
    src = src.crop((0, 0, src.width, CROP_BOTTOM))
    a = np.asarray(src).astype(int)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(2)
    brick = (R >= 28) & (R <= 118) & (G >= 16) & (G <= 92) & (B >= 28) & (B <= 112) & (R - G >= 7) & (B - G >= 5) & (mx <= 120)
    mortar = mx < 60
    wallish = brick | mortar
    h, w = brick.shape
    # заливка от краёв картинки по кирпичам и швам
    seen = np.zeros_like(brick)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if brick[y, x]:
                seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if brick[y, x]:
                seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and brick[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    # закрываем тёмные швы между кирпичами (но не контуры у украшений)
    closed = shift_and(shift_or(seen, 4), 4)
    wall = seen | (closed & mortar)
    alpha = np.where(wall, 0, 255).astype(np.uint8)
    am = Image.fromarray(alpha, 'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = src.convert('RGBA'); out.putalpha(am)
    out.save('public/board.webp', 'WEBP', quality=88)
    if len(sys.argv) > 2:
        prev = Image.new('RGBA', out.size, (0, 220, 0, 255)); prev.alpha_composite(out)
        prev.convert('RGB').resize((470, 585)).save(sys.argv[2])
    print('стена убрана, прозрачно: %.0f%%' % (wall.mean() * 100))


if __name__ == '__main__':
    main()
