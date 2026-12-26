# Paints the one small sheet that the dune buggy and the racing prototype share: web/src/textures/special-{color,normal,surface}.webp.
# Where things lie on it is written down in `finish` of web/src/garage/special.ts. Needs numpy and Pillow.
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
N, TEX = 1024, os.path.join(os.path.dirname(__file__), '..', 'web', 'src', 'textures'); rng = np.random.default_rng(5)
def noise(size, seed_amp=1.0):
    small = Image.fromarray((rng.random((max(2, N // size), max(2, N // size))) * 255).astype(np.uint8)); return np.asarray(small.resize((N, N), Image.BICUBIC), float) / 255
def layers(*sizes): return sum(noise(s) / 2 ** i for i, s in enumerate(sizes)) / sum(1 / 2 ** i for i in range(len(sizes)))
color = np.full((N, N, 3), 243.0); y = np.arange(N)[:, None] * np.ones(N)
low = np.where((y > 8) & (y < 360), np.clip((y - 240) / 100, 0, 1), np.where(y > 574, np.clip((y - 680) / 90, 0, 1), 0)) # dust along the bottom
dust = low * np.clip(layers(64, 24, 8) * 2.2 - 0.75, 0, 1) * 0.5
color = color * (1 - dust[..., None]) + np.array([150, 134, 112]) * dust[..., None]
big = Image.fromarray(np.uint8(np.clip(color, 0, 255))).resize((N * 2, N * 2), Image.BICUBIC); d = ImageDraw.Draw(big)
def box(x, y, w, h, fill, r=0): d.rounded_rectangle([x * 2, y * 2, (x + w) * 2, (y + h) * 2], r * 2, fill=fill)
def disc(x, y, r, fill): d.ellipse([(x - r) * 2, (y - r) * 2, (x + r) * 2, (y + r) * 2], fill=fill)
box(4, 776, 248, 128, '#17191c') # the prototype's head lamp: four eyes and a line of light
for k in range(4): disc(42 + k * 54, 846, 21, '#3a3f45'); disc(42 + k * 54, 846, 16, '#cfd9df'); disc(42 + k * 54, 846, 8, '#ffffff')
box(16, 792, 224, 12, '#f4fbff', 6)
box(256, 776, 248, 128, '#2a0708') # its tail lamp
for k in range(3): box(270, 790 + k * 36, 220, 14, '#ff3b30', 6)
disc(578, 810, 27, '#80878d'); disc(578, 810, 24, '#d5dde2') # the buggy's round lamps
for k in range(-20, 21, 8): d.line([((578 + k) * 2, 788 * 2), ((578 + k) * 2, 832 * 2)], fill='#b3bdc4', width=3)
disc(578, 810, 7, '#ffffff'); disc(638, 810, 27, '#5a0d0c'); disc(638, 810, 23, '#c22019'); disc(638, 810, 8, '#ff8a7a')
box(258, 918, 258, 60, '#1c2a55'); box(262, 922, 250, 52, '#eeeeea', 3); d.rounded_rectangle([265 * 2, 925 * 2, 509 * 2, 971 * 2], 5, outline='#27305a', width=4)
font = ImageFont.load_default(76); d.text((387 * 2, 948 * 2), 'CRUMPL 24', fill='#27305a', font=font, anchor='mm')
color = np.asarray(big.resize((N, N), Image.LANCZOS), float)
alpha = np.full((N, N), 255.0)
surface = np.stack([np.full((N, N), 250.0), 74 + 26 * (layers(16, 6) - 0.5) + dust * 150, 60 + 190 * layers(12, 5, 3)], -1); lamps = y > 772; surface[lamps] = [250, 60, 60]
height = layers(5, 3) * 0.10; gx, gy = np.gradient(height, axis=1), np.gradient(height, axis=0); normal = np.stack([128 - gx * 127, 128 + gy * 127, np.full((N, N), 254.0)], -1)
for name, im, q in (('color', np.dstack([color, alpha]), 88), ('normal', normal, 80), ('surface', surface, 82)): Image.fromarray(np.uint8(np.clip(im, 0, 255))).save(os.path.join(TEX, f'special-{name}.webp'), quality=q, method=6)
