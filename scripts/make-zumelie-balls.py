#!/usr/bin/env python3
"""Шарики «Зумелья»: ровные круги в цветах палитры — объём, блик, тёмный контур, тень на дорожке.
Картинка 200×200: шарик радиусом 0.44 с центром в (0.47, 0.47), тень смещена вниз-вправо.
Запуск: python3 scripts/make-zumelie-balls.py"""
import numpy as np
from PIL import Image

PALETTE = {  # «Цветовая палитра Зумелья»
    'coral': '#D97768', 'gold': '#E8BC5E', 'green': '#A5BB71',
    'blue': '#79ABC5', 'lilac': '#AA86C5', 'pink': '#D58CA8',
}
INK = np.array([0x30, 0x28, 0x24], float)
S, SS = 200, 4                      # размер и сглаживание (рисуем в 4 раза крупнее)
N = S * SS
yy, xx = (np.mgrid[0:N, 0:N] + 0.5) / N
R, CX, CY = 0.44, 0.47, 0.47
OUT = 0.035                         # толщина контура

def hexrgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
def mix(a, b, t): return a * (1 - t) + b * t

for name, hx in PALETTE.items():
    base = hexrgb(hx)
    img = np.zeros((N, N, 4))
    # тень на дорожке
    d_sh = np.hypot(xx - (CX + 0.05), yy - (CY + 0.07))
    sh = np.clip((R + 0.01 - d_sh) / 0.03, 0, 1) * 0.35
    img[..., 3] = sh
    # объём: свет сверху-слева, к краю темнее
    d = np.hypot(xx - CX, yy - CY)
    inside = d <= R
    lx, ly = CX - 0.14, CY - 0.16
    t = np.clip(np.hypot(xx - lx, yy - ly) / (R * 1.9), 0, 1)
    col = np.where(t[..., None] < 0.45,
                   mix(mix(base, np.full(3, 255.0), 0.28), base, (t / 0.45)[..., None]),
                   mix(base, mix(base, INK, 0.55), ((t - 0.45) / 0.55)[..., None]))
    # отражённый свет снизу-справа — шарик не плоский
    rim = np.clip(1 - np.abs(d - (R - 0.06)) / 0.04, 0, 1) * np.clip(((xx - CX) + (yy - CY)) / R, 0, 1) * 0.25
    col = mix(col, mix(base, np.full(3, 255.0), 0.2), rim[..., None])
    # блики
    hx_, hy_ = xx - (CX - 0.15), yy - (CY - 0.17)
    a, b, ang = 0.10, 0.055, -0.65
    u = hx_ * np.cos(ang) - hy_ * np.sin(ang); v = hx_ * np.sin(ang) + hy_ * np.cos(ang)
    hl = np.clip((1 - (u / a) ** 2 - (v / b) ** 2) * 3, 0, 1) * 0.85
    dot = np.clip((0.022 - np.hypot(xx - (CX + 0.02), yy - (CY - 0.27))) / 0.006, 0, 1) * 0.8
    col = mix(col, np.full(3, 255.0), np.maximum(hl, dot)[..., None])
    # контур
    edge = np.clip((d - (R - OUT)) / 0.006, 0, 1)
    col = mix(col, INK, edge[..., None])
    a_ball = np.clip((R - d) / 0.004, 0, 1)
    img[..., :3] = np.where(a_ball[..., None] > 0, col, INK)
    img[..., 3] = a_ball + img[..., 3] * (1 - a_ball)
    img[..., :3] = np.where(a_ball[..., None] > 0, col, 0)
    im = Image.fromarray(np.dstack([img[..., :3], img[..., 3:] * 255]).clip(0, 255).astype('uint8'), 'RGBA')
    im.resize((S, S), Image.LANCZOS).save(f'public/zm/ball-{name}.webp', quality=92)
print('ok')
