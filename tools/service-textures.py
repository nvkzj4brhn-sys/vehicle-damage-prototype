# Paints the one sheet that the city bus and the fire truck share: web/src/textures/service-{color,normal,surface}.webp.
# Where things lie on it is written down in web/src/garage/livery.ts; the numbers here are the same. Needs numpy and Pillow.
# In the color picture, opacity 255 means the paint of the vehicle, less means a color of its own that no paint changes.
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
N, K, TEX = 2048, 2, os.path.join(os.path.dirname(__file__), '..', 'web', 'src', 'textures'); rng = np.random.default_rng(8)
def noise(size):
    n = max(2, N // size); return np.asarray(Image.fromarray((rng.random((n, n)) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC), float) / 255
def layers(*sizes): return sum(noise(s) / 2 ** i for i, s in enumerate(sizes)) / sum(1 / 2 ** i for i in range(len(sizes)))
VIEWS = { # upper left corner, pixels per metre, place there, which way the two axes count
    'bus left': (8, 8, 150, 5.2, 3.24, -1, -1), 'bus right': (8, 464, 150, -5.6, 3.24, 1, -1), 'bus front': (1640, 8, 140, -1.28, 3.24, 1, -1), 'bus rear': (1640, 440, 140, 1.28, 3.24, -1, -1), 'bus top': (8, 1820, 88, -5.6, -1.28, 1, 1),
    'bus lamp': (1210, 1380, 400, 0.6, 1.09, 1, -1), 'bus tail': (1480, 1380, 400, 0.84, 1.46, 1, -1), 'bus plate': (1700, 1380, 480, 0.27, 0.69, -1, -1),
    'fire left': (8, 920, 150, 3.5, 3.16, -1, -1), 'fire right': (8, 1370, 150, -4.4, 3.16, 1, -1), 'fire front': (1210, 920, 140, -1.28, 3.16, 1, -1), 'fire rear': (1580, 920, 140, 1.28, 3.16, -1, -1), 'fire top': (970, 1820, 88, -4.4, -1.28, 1, 1),
    'fire lamp': (1210, 1610, 400, 0.6, 0.9, 1, -1), 'fire tail': (1480, 1610, 400, 0.84, 1.3, 1, -1), 'fire plate': (1700, 1380, 480, 0.27, 0.82, -1, -1),
}
color, alpha, height, rough = Image.new('RGB', (N * K, N * K), (243, 243, 243)), Image.new('L', (N * K, N * K), 255), Image.new('L', (N * K, N * K), 128), Image.new('L', (N * K, N * K), 74)
C, A, H, R = (ImageDraw.Draw(i) for i in (color, alpha, height, rough))
def at(view, a, b): x, y, px, a0, b0, sx, sy = VIEWS[view]; return ((x + (a - a0) * sx * px) * K, (y + (b - b0) * sy * px) * K)
def quad(view, a0, a1, b0, b1): p, q = at(view, a0, b0), at(view, a1, b1); return [min(p[0], q[0]), min(p[1], q[1]), max(p[0], q[0]), max(p[1], q[1])]
def fill(view, a0, a1, b0, b1, c, own=True, r=0, rough=None):
    q = quad(view, a0, a1, b0, b1); C.rounded_rectangle(q, r * K, fill=c); A.rounded_rectangle(q, r * K, fill=150 if own else 255)
    if rough is not None: R.rounded_rectangle(q, r * K, fill=rough)
def shape(view, points, c): p = [at(view, *q) for q in points]; C.polygon(p, fill=c); A.polygon(p, fill=150)
def groove(view, a0, a1, b0, b1, w=1.2): # a joint between two panels: dark, and a dent in the relief
    line = [at(view, a0, b0), at(view, a1, b1)]; C.line(line, fill=(60, 62, 64), width=round(w * K)); H.line(line, fill=70, width=round((w + 1) * K))
def frame(view, a0, a1, b0, b1, w=1.2): groove(view, a0, a1, b0, b0, w); groove(view, a0, a1, b1, b1, w); groove(view, a0, a0, b0, b1, w); groove(view, a1, a1, b0, b1, w)
def slats(view, a0, a1, b0, b1, step, dark, light, own=True, deep=40): # a grille, or a roller shutter
    fill(view, a0, a1, b0, b1, dark, own); n = max(1, round(abs(b1 - b0) / step))
    for k in range(n):
        lo, hi = b0 + (b1 - b0) * (k + 0.12) / n, b0 + (b1 - b0) * (k + 0.9) / n; C.rectangle(quad(view, a0, a1, lo, hi), fill=light)
        q = quad(view, a0, a1, lo, hi); m = (q[1] + q[3]) / 2; H.rectangle(q, fill=128 + deep); H.rectangle([q[0], m, q[2], q[3]], fill=128 + deep // 3)
def font(size): return ImageFont.load_default(size * K)
def text(view, a, b, s, size, c, own=True, anchor='mm', squeeze=1.0, heavy=0):
    f = font(round(size * VIEWS[view][2])); x, y = at(view, a, b); w, h = [int(v) + 8 * K for v in (f.getlength(s), f.size * 1.4)]
    stamp = Image.new('L', (w, h), 0); ImageDraw.Draw(stamp).text((w / 2, h / 2), s, fill=255, font=f, anchor='mm', stroke_width=round(heavy * K)); stamp = stamp.resize((round(w * squeeze), h), Image.LANCZOS)
    left = x - (stamp.width / 2 if anchor == 'mm' else 0 if anchor == 'lm' else stamp.width); box = (round(left), round(y - h / 2)); color.paste(Image.new('RGB', stamp.size, c), box, stamp); alpha.paste(Image.new('L', stamp.size, 150 if own else 255), box, stamp)
WHITE, BLACK, DARK, AMBER, YELLOW, STEEL = (238, 239, 238), (22, 24, 26), (44, 46, 49), (255, 168, 28), (242, 205, 30), (176, 181, 185)

# ---- the bus: its paint below and at the ends, a white band above the black strip of windows
DOORS = [(3.34, 4.52), (-0.22, 1.12)]
for side in ('left', 'right'):
    v, s = 'bus ' + side, 1 if side == 'left' else -1
    fill(v, -5.6, 5.2, 2.38, 3.24, WHITE); fill(v, -5.36, 4.66 if s > 0 else 4.56, 1.18, 2.4, BLACK, rough=40); fill(v, -5.6, 5.2, 0.2, 0.46, DARK)
    shape(v, [(-5.6, 0.46), (-5.6, 1.18), (-2.2, 1.18), (-3.2, 0.46)], WHITE); shape(v, [(-1.95, 1.18), (-1.7, 1.18), (-2.7, 0.46), (-2.95, 0.46)], WHITE); shape(v, [(-1.5, 1.18), (-1.38, 1.18), (-2.38, 0.46), (-2.5, 0.46)], WHITE)
    for x in ((-4.4, -3.42, -1.9, -0.2, 2.02, 3.36, 4.2) if s > 0 else (-4.4, -3.42, -1.9, 1.3, 3.3)): groove(v, x, x, 0.46, 1.17)
    groove(v, -5.5, 5.0, 0.46, 0.46); groove(v, -5.5, 5.0, 2.62, 2.62); groove(v, -5.4, 5.0, 1.17, 1.17)
    for x in np.arange(-4.6, 4.7, 1.55): groove(v, x, x, 2.4, 2.8, 0.8)
    text(v, 1.15 if s > 0 else -0.84, 0.82, 'CITY BUS', 0.36 if s > 0 else 0.215, WHITE, heavy=1); text(v, -3.9, 2.52, 'crash lab transit', 0.13, (70, 74, 78)); text(v, 2.6 if s > 0 else -1.4, 2.52, 'every 8 minutes', 0.13, (70, 74, 78))
    if s > 0: slats(v, -5.24, -4.5, 0.56, 1.06, 0.055, (18, 19, 20), (58, 61, 64)); frame(v, 2.3 - 0.06, 2.3 + 0.24 - 0.5, 0.9, 1.1); frame(v, -3.36, -2.0 - 1.3, 0.56, 1.06)
    else:
        slats(v, -5.24, -4.7, 0.62, 1.06, 0.055, (18, 19, 20), (58, 61, 64)); fill(v, 2.3, 3.2, 2.42, 2.6, BLACK, r=2); text(v, 2.75, 2.51, '8 CENTRAL PARK', 0.1, AMBER)
        for a, b in DOORS: fill(v, a, b, 0.3, 2.44, (30, 32, 34), r=2, rough=60); fill(v, a, b, 0.36, 0.5, (62, 65, 68)); fill(v, (a + b) / 2 - 0.028, (a + b) / 2 + 0.028, 0.4, 2.36, (12, 13, 14)); [fill(v, x - 0.012, x + 0.012, 0.75, 1.9, YELLOW) for x in ((a + b) / 2 - 0.1, (a + b) / 2 + 0.1)]
v = 'bus front'
fill(v, -1.28, 1.28, 2.4, 3.24, WHITE); fill(v, -1.28, 1.28, 1.1, 2.5, BLACK, rough=40); fill(v, -1.02, 1.02, 2.44, 2.84, (14, 15, 16), r=6, rough=40); text(v, -0.78, 2.64, '8', 0.3, AMBER, heavy=1); text(v, 0.16, 2.64, 'CENTRAL PARK', 0.215, AMBER)
fill(v, -1.28, 1.28, 0.2, 0.52, DARK); groove(v, -1.2, 1.2, 0.84, 0.84); groove(v, -0.56, -0.56, 0.84, 1.1); groove(v, 0.56, 0.56, 0.84, 1.1); fill(v, -0.44, 0.44, 0.58, 0.74, (20, 21, 22), r=4); C.ellipse(quad(v, -0.08, 0.08, 0.9, 1.06), fill=(196, 200, 204)); A.ellipse(quad(v, -0.08, 0.08, 0.9, 1.06), fill=150); C.ellipse(quad(v, -0.06, 0.06, 0.92, 1.04), fill=(40, 42, 45))
v = 'bus rear'
fill(v, -1.28, 1.28, 2.38, 3.24, WHITE); fill(v, -1.02, 1.02, 1.5, 2.42, BLACK, r=6, rough=40); fill(v, -1.28, 1.28, 0.2, 0.52, DARK); fill(v, -0.24, 0.24, 2.46, 2.78, (14, 15, 16), r=4); text(v, 0, 2.62, '8', 0.26, AMBER, heavy=1)
slats(v, -0.76, 0.76, 0.98, 1.42, 0.06, (18, 19, 20), (52, 55, 58)); frame(v, -0.82, 0.82, 0.86, 1.46); groove(v, -1.2, 1.2, 0.84, 0.84); text(v, 0.52, 0.915, 'CITY BUS', 0.09, WHITE)
v = 'bus top'; fill(v, -5.6, 5.3, -1.28, 1.28, (228, 229, 228))
for x in (-4.0, -2.0, 1.6, 3.2): frame(v, x, x + 0.7, -0.35, 0.35, 1)
for x in np.arange(-5.0, 5.2, 1.0): groove(v, x, x, -1.2, 1.2, 0.6)
for x0, x1 in ((-1.4, 1.1), (-4.5, -3.3)): slats(v, x0, x1, -0.52, -0.12, 0.07, (120, 123, 126), (205, 207, 208)); slats(v, x0, x1, 0.12, 0.52, 0.07, (120, 123, 126), (205, 207, 208))

# ---- the fire truck: its paint, white below the cab, yellow stripes that light up at night, lockers with roller shutters
SHUT = [(0.5, -0.42), (-0.5, -1.42), (-2.8, -4.2)]
for side in ('left', 'right'):
    v, s = 'fire ' + side, 1 if side == 'left' else -1
    fill(v, 0.7, 3.5, 0.3, 1.12, WHITE); fill(v, 0.7, 3.5, 0.3, 0.55, DARK); fill(v, 0.7, 3.5, 1.06, 1.12, (40, 42, 44))
    shape(v, [(0.74, 1.2), (0.74, 1.34), (3.5, 1.34), (3.5, 1.2)], YELLOW); shape(v, [(0.74, 1.36), (0.74, 1.4), (3.5, 1.4), (3.5, 1.36)], WHITE)
    text(v, 2.36, 1.62, 'FIRE', 0.3, WHITE, heavy=1.4); text(v, 1.27, 1.6, '112', 0.2, WHITE, heavy=0.8)
    for x in (1.92, 0.98): fill(v, x - 0.08, x + 0.08, 1.735, 1.775, (30, 32, 34), r=2)
    frame(v, 0.8, 1.42, 0.58, 1.02); fill(v, 0.7, 3.5, 2.56, 2.6, (200, 60, 50), own=False)
    for a, b in SHUT: frame(v, a + 0.03, b - 0.03, 0.6, 2.5); slats(v, a, b, 0.63, 2.47, 0.062, (104, 109, 113), (186, 191, 195), deep=30); fill(v, a, b, 0.63, 0.72, (92, 97, 101)); fill(v, (a + b) / 2 - 0.12, (a + b) / 2 + 0.12, 0.655, 0.695, (34, 36, 38), r=2)
    frame(v, -1.49, -2.73, 1.24, 2.5); slats(v, -1.52, -2.7, 1.27, 2.47, 0.062, (104, 109, 113), (186, 191, 195), deep=30); fill(v, -1.52, -2.7, 1.27, 1.36, (92, 97, 101))
    fill(v, -4.4, 0.62, 2.53, 2.57, YELLOW); text(v, -1.85, 2.735, 'FIRE & RESCUE', 0.25, WHITE, heavy=1.2); fill(v, -4.4, 0.62, 0.52, 0.575, YELLOW); groove(v, -4.3, 0.6, 2.9, 2.9, 1)
v = 'fire front'
fill(v, -1.28, 1.28, 0.3, 1.09, WHITE); fill(v, -1.28, 1.28, 0.3, 0.55, DARK); slats(v, -0.8, 0.8, 1.2, 1.6, 0.066, (16, 17, 18), (70, 74, 77)); fill(v, -1.28, -0.84, 1.24, 1.36, YELLOW); fill(v, 0.84, 1.28, 1.24, 1.36, YELLOW)
C.ellipse(quad(v, -0.1, 0.1, 1.31, 1.51), fill=(205, 209, 212)); C.ellipse(quad(v, -0.075, 0.075, 1.335, 1.485), fill=(150, 24, 18)); fill(v, -0.42, 0.42, 0.64, 0.92, (22, 24, 26), r=5); groove(v, -1.2, 1.2, 1.0, 1.0)
v = 'fire rear'
before = [i.copy() for i in (color, alpha)]
for k in range(-6, 26): # slanting stripes, as on everything that stops where others drive
    b = k * 0.24
    for sgn in (1, -1): shape(v, [(sgn * 1.28, b), (sgn * 1.28, b + 0.12), (sgn * 0.0, b + 1.4), (sgn * 0.0, b + 1.28)], YELLOW)
keep = [round(q) for q in quad(v, -1.28, 1.28, 0.62, 2.6)] # nothing of them outside this view
for i, old in zip((color, alpha), before): part = i.crop(keep); i.paste(old); i.paste(part, keep[:2])
fill(v, -1.28, 1.28, 2.56, 3.2, (243, 243, 243), own=False); fill(v, -1.28, 1.28, 0.2, 0.66, DARK); frame(v, -0.8, 0.8, 0.86, 2.5); slats(v, -0.78, 0.78, 0.88, 2.48, 0.062, (104, 109, 113), (186, 191, 195), deep=30); fill(v, -0.78, 0.78, 0.88, 0.98, (92, 97, 101)); fill(v, -0.86, 0.86, 0.64, 0.86, (243, 243, 243), own=False); text(v, 0, 2.7, 'KEEP BACK', 0.2, WHITE, heavy=1)
v = 'fire top'; fill(v, -4.25, 0.55, -1.04, 1.04, (126, 130, 133))
for x in np.arange(-4.2, 0.5, 0.11):
    for i, y in enumerate(np.arange(-1.0, 1.0, 0.11)): p = at(v, x, y); d = 2.4 * K; q = [(p[0] - d, p[1] - d * (1 if (i + round(x / 0.11)) % 2 else -1)), (p[0] + d, p[1] + d * (1 if (i + round(x / 0.11)) % 2 else -1))]; C.line(q, fill=(168, 172, 175), width=K); H.line(q, fill=190, width=2 * K)

# ---- lamps and plates
def lamp(view, a0, a1, b0, b1):
    fill(view, a0 - 0.05, a1 + 0.05, b0 - 0.05, b1 + 0.05, (18, 20, 23)); mid, r = (b0 + b1) / 2, (b1 - b0) * 0.36
    for k in range(3): x = a0 + (a1 - a0) * (0.17 + 0.33 * k); [C.ellipse(quad(view, x - q, x + q, mid - q, mid + q), fill=c) for q, c in ((r, (92, 99, 105)), (r * 0.86, (214, 222, 228)), (r * 0.4, (255, 255, 255)))]
    C.rounded_rectangle(quad(view, a0 + 0.01, a1 - 0.01, b1 - 0.022, b1 - 0.008), 3, fill=(245, 251, 255)); C.rounded_rectangle(quad(view, a1 - 0.03, a1 - 0.006, b0 + 0.01, b1 - 0.03), 3, fill=AMBER)
lamp('bus lamp', 0.62, 1.1, 0.86, 1.07); lamp('fire lamp', 0.62, 1.1, 0.66, 0.88)
for view, a0, a1, b0, b1 in (('bus tail', 0.86, 1.07, 0.92, 1.44), ('fire tail', 0.9, 1.16, 0.84, 1.28)):
    fill(view, a0 - 0.05, a1 + 0.05, b0 - 0.05, b1 + 0.05, (40, 8, 8)); n = 4
    for k in range(n): lo = b0 + (b1 - b0) * k / n; C.rounded_rectangle(quad(view, a0 + 0.012, a1 - 0.012, lo + 0.01, lo + (b1 - b0) / n - 0.008), 6, fill=[(235, 235, 235), (240, 48, 38), (255, 150, 20), (225, 36, 28)][k])
for view, lo in (('bus plate', 0.56), ('fire plate', 0.68)):
    if view == 'fire plate': continue # shares the bus's place: the same plate would be odd, but nobody sees both from so near
    fill(view, -0.27, 0.27, lo - 0.02, lo + 0.14, (28, 42, 85)); fill(view, -0.26, 0.26, lo, lo + 0.12, (238, 238, 234), r=3); q = quad(view, -0.25, 0.25, lo + 0.008, lo + 0.112); C.rounded_rectangle(q, 4, outline=(39, 48, 90), width=3); text(view, 0, lo + 0.06, 'CITY 112', 0.1, (39, 48, 90), heavy=0.6)

# ---- wear: dust that settles along the bottom, a little dirt in every joint, rain streaks
im = np.asarray(color.resize((N, N), Image.LANCZOS), float); y, x = np.mgrid[0:N, 0:N].astype(float); low = np.zeros((N, N))
for view in ('bus left', 'bus right', 'bus front', 'bus rear', 'fire left', 'fire right', 'fire front', 'fire rear'):
    X, Y, px, a0, b0, *_ = VIEWS[view]; w = {150: 1620 if 'bus' in view else 1190, 140: 360}[px]; inside = (x >= X) & (x < X + w) & (y >= Y) & (y < Y + (b0 - 0.2) * px); z = b0 - (y - Y) / px; low = np.where(inside, np.clip((1.15 - z) / 0.85, 0, 1), low)
dust = low ** 1.5 * np.clip(layers(96, 32, 8) * 2.0 - 0.6, 0, 1) * 0.42; im = im * (1 - dust[..., None]) + np.array([142, 128, 108]) * dust[..., None]
relief = np.asarray(height.resize((N, N), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6)), float) / 255; around = np.asarray(Image.fromarray(np.uint8(relief * 255)).filter(ImageFilter.GaussianBlur(4)), float) / 255
ao = np.clip(250 - 260 * np.clip(around - relief, 0, 1), 120, 250); im *= (0.75 + 0.25 * ao / 250)[..., None]
h = relief * 1.5 + layers(6, 3) * 0.05; gx, gy = np.gradient(h, axis=1), np.gradient(h, axis=0); normal = np.stack([128 - gx * 127, 128 + gy * 127, np.full((N, N), 254.0)], -1)
surface = np.stack([ao, np.asarray(rough.resize((N, N)), float) + 24 * (layers(16, 6) - 0.5) + dust * 170, 60 + 190 * layers(12, 5, 3)], -1)
for name, a, q in (('color', np.dstack([im, np.asarray(alpha.resize((N, N), Image.LANCZOS), float)]), 84), ('normal', normal, 74), ('surface', surface, 74)): Image.fromarray(np.uint8(np.clip(a, 0, 255))).save(os.path.join(TEX, f'service-{name}.webp'), quality=q, method=6)
print({n: os.path.getsize(os.path.join(TEX, f'service-{n}.webp')) // 1024 for n in ('color', 'normal', 'surface')}, 'kB')
