#!/usr/bin/env python3
"""Режет второй лист плашек (прозрачный фон, 8 штук) на public/ui/<имя>.webp.

Порядок на листе — сверху вниз, слева направо:
  маленькая с листьями, фиолетовая с кристаллами, зелёная с лозой, красная с грибами,
  свиток, жёлтая с бутылочкой, длинная с листьями, деревянная рамка (для уведомлений).

Запуск:  python3 scripts/cut-ui.py assets/buttons-sheet-2.webp
         python3 scripts/cut-ui.py assets/buttons-sheet-3.webp sizes
"""
import sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

SETS = {
    # второй лист: 8 плашек
    'base': ['leaf-small', 'crystal', 'vine', 'mushroom', 'scroll', 'bottle', 'leaf-long', 'frame'],
    # третий лист «кнопки разных размеров»: s — маленькие, m — средние, l — длинные, xl — во всю ширину
    'sizes': ['s-leaf', 's-crystal', 's-vine', 's-bottle', 's-mushroom',
              'm-leaf', 'm-mushroom', 'm-vine',
              'm-crystal', 'm-red', 'm-bottle',
              'l-purple', 'l-note',
              'l-vine', 'l-bottle',
              'xl-note'],
}
NAMES = SETS['base']
ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / 'public' / 'ui'
STEP = 4



def label(mask):
    """Связные области: карта номеров и список (площадь, номер, x0, y0, x1, y1)."""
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
    global NAMES
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    if len(sys.argv) == 3:
        NAMES = SETS[sys.argv[2]]
    arr = np.asarray(Image.open(sys.argv[1]).convert('RGBA'))
    lab, comps = label(arr[::STEP, ::STEP, 3] > 40)
    comps = sorted(comps, reverse=True)[:len(NAMES)]
    if len(comps) != len(NAMES):
        sys.exit(f'Нашлось {len(comps)} плашек вместо {len(NAMES)}')
    # по рядам (верх с допуском), внутри ряда — слева направо
    comps.sort(key=lambda c: (round(c[3] * STEP / 60), c[2]))
    OUT.mkdir(parents=True, exist_ok=True)
    H, W = arr.shape[:2]
    for name, (_, n, *_) in zip(NAMES, comps):
        # только пиксели своей плашки (листья соседней в рамку не попадают), с запасом в клетку
        own = lab == n
        own = own | np.roll(own, 1, 0) | np.roll(own, -1, 0)
        own = own | np.roll(own, 1, 1) | np.roll(own, -1, 1)
        full = np.repeat(np.repeat(own, STEP, 0), STEP, 1)[:H, :W]
        img = arr.copy()
        img[..., 3] = np.where(full, img[..., 3], 0)
        out = Image.fromarray(img, 'RGBA')
        out = out.crop(out.getbbox())
        out.save(OUT / f'{name}.webp', 'WEBP', quality=92)
        print(f'{name}.webp  {out.size[0]}×{out.size[1]}')


if __name__ == '__main__':
    main()
