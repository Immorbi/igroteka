#!/usr/bin/env python3
"""Меряет плашки из public/ui и печатает CSS-переменные для кнопок:
--iw/--ih — размер картинки, --bt/--bb — верх и низ самой плашки,
--pl/--pr — где можно писать текст (между украшениями), --st/--sr/--sb/--sl — нарезка для border-image.

Для xl-note ещё делает xl-plate.webp (плашка без записки посередине) и xl-deco.webp (сама записка),
чтобы при растягивании записка не вытягивалась.

Запуск:  python3 scripts/measure-plates.py s-leaf s-bottle m-red ...
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

UI = Path(__file__).resolve().parent.parent / 'public' / 'ui'


def measure(a):
    h, w = a.shape[:2]
    op = a[..., 3] > 128
    # плашка — самый широкий непрерывный ряд по высоте; ищем строки, где непрозрачно больше 60% ширины
    wide = op.mean(1) > 0.6
    rows = np.where(wide)[0]
    bt, bb = rows.min(), rows.max()
    # украшения — то, что торчит выше/ниже плашки
    outside = op[:max(bt - 4, 0)].any(0) | op[bb + 5:].any(0)
    cols = np.where(outside)[0]
    left_deco = cols[cols < w * 0.45].max() + 1 if (cols < w * 0.45).any() else 0
    right_deco = cols[cols > w * 0.55].min() if (cols > w * 0.55).any() else w
    # безопасная для текста полоса посередине плашки: того же цвета, что и центр
    y = (bt + bb) // 2
    rgb = a[y, :, :3].astype(int)
    x0 = (left_deco + right_deco) // 2
    ref = rgb[x0]
    ok = (np.abs(rgb - ref).sum(1) < 70) & (a[y, :, 3] > 200)
    L = x0
    while L > 0 and ok[L - 1]: L -= 1
    R = x0
    while R < w - 1 and ok[R + 1]: R += 1
    cap = (bb - bt) // 2 + 4          # скруглённый край плашки не растягиваем
    sl = max(max(L, left_deco) + 4, L + cap)
    sr = max(w - min(R, right_deco) + 4, w - R + cap)
    st = min(bt + 30, (bt + bb) // 2 - 6)
    sb = min(h - bb + 30, h - (bt + bb) // 2 - 6)
    return dict(iw=w, ih=h, bt=bt, bb=bb, pl=L, pr=R, st=st, sr=sr, sb=sb, sl=sl)


def split_note():
    """xl-note: записку посередине убираем из плашки (подставляем гладкий кусок) и сохраняем отдельно."""
    a = np.asarray(Image.open(UI / 'xl-note.webp').convert('RGBA')).copy()
    h, w = a.shape[:2]
    op = a[..., 3] > 128
    rows = np.where(op.mean(1) > 0.6)[0]
    bt = rows.min()
    cols = np.where(op[:max(bt - 4, 0)].any(0))[0]
    c0, c1 = cols.min() - 24, cols.max() + 25
    deco = Image.fromarray(a[:, c0:c1], 'RGBA')
    deco.save(UI / 'xl-deco.webp', 'WEBP', quality=92)
    plain = a[:, 200:200 + (c1 - c0)].copy()       # гладкий кусок плашки той же ширины
    a[:, c0:c1] = plain
    Image.fromarray(a, 'RGBA').save(UI / 'xl-plate.webp', 'WEBP', quality=92)
    print(f'/* xl-deco: {c1 - c0}×{h}, по центру ширины {w} */')


def main():
    names = sys.argv[1:]
    if 'xl-note' in names:
        split_note()
        names = [('xl-plate' if n == 'xl-note' else n) for n in names]
    for n in names:
        m = measure(np.asarray(Image.open(UI / f'{n}.webp').convert('RGBA')))
        print(f"{n}: --iw: {m['iw']}; --ih: {m['ih']}; --bt: {m['bt']}; --bb: {m['bb']}; --pl: {m['pl']}; --pr: {m['pr']}; "
              f"--st: {m['st']}; --sr: {m['sr']}; --sb: {m['sb']}; --sl: {m['sl']};")


if __name__ == '__main__':
    main()
