#!/usr/bin/env python3
"""Режет лист кнопок (5 рядов × 2 столбца; берётся левый столбец — подсветка при наведении делается в CSS)
на public/ui/btn-<стиль>-<состояние>.webp. Фон листа может быть прозрачным или белым.

Запуск:  python3 scripts/cut-buttons.py путь/к/картинке
"""
import sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

STYLES = ['leaf', 'crystal', 'vine', 'red', 'scroll']   # сверху вниз
STATES = ['normal', None]                               # правый столбец (со штрихами) не нужен
OUT = Path(__file__).resolve().parent.parent / 'public' / 'ui'
STEP = 3  # поиск областей на уменьшенной сетке


def components(mask):
    h, w = mask.shape
    seen = np.zeros_like(mask, bool)
    found = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            q = deque([(y, x)]); seen[y, x] = True
            ys, xs = [], []
            while q:
                cy, cx = q.popleft(); ys.append(cy); xs.append(cx)
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True; q.append((ny, nx))
            found.append((len(ys), min(xs), min(ys), max(xs) + 1, max(ys) + 1))
    return found


def color_to_alpha(rgb):
    """Белый фон → прозрачность, с мягкими краями (как «цвет в альфу»)."""
    rgb = rgb.astype(np.float32)
    a = np.clip((255 - rgb.min(axis=2)) * 2.2, 0, 255)
    safe = np.maximum(a, 1) / 255
    out = 255 - (255 - rgb) / safe[..., None]
    out = np.clip(out, 0, 255)
    return np.dstack([out, a]).astype(np.uint8)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Image.open(sys.argv[1])
    transparent = src.mode in ('RGBA', 'LA', 'P') and np.asarray(src.convert('RGBA'))[..., 3].min() < 10
    arr = np.asarray(src.convert('RGBA'))
    small = arr[::STEP, ::STEP]
    # кнопка — это непрозрачное (или не белое, если фон белый)
    mask = small[..., 3] > 40 if transparent else small[..., :3].min(axis=2) < 200
    comps = sorted(components(mask), reverse=True)[:10]   # 10 самых больших — кнопки (штрихи «блеска» отсекаются)
    if len(comps) != 10:
        sys.exit(f'Нашлось {len(comps)} кнопок вместо 10')
    comps.sort(key=lambda c: c[2])           # по рядам
    rows = [sorted(comps[i:i + 2], key=lambda c: c[1]) for i in range(0, 10, 2)]
    OUT.mkdir(parents=True, exist_ok=True)
    pad = 2
    for style, row in zip(STYLES, rows):
        for state, (_, x0, y0, x1, y1) in zip(STATES, row):
            if state is None:
                continue
            box = (max(0, (x0 - pad) * STEP), max(0, (y0 - pad) * STEP),
                   min(arr.shape[1], (x1 + pad) * STEP), min(arr.shape[0], (y1 + pad) * STEP))
            crop = arr[box[1]:box[3], box[0]:box[2]]
            out = Image.fromarray(crop if transparent else color_to_alpha(crop[..., :3]), 'RGBA')
            out = out.crop(out.getbbox())
            out.save(OUT / f'btn-{style}-{state}.webp', 'WEBP', quality=90)
            print(f'btn-{style}-{state}.webp  {out.size[0]}×{out.size[1]}')


if __name__ == '__main__':
    main()
