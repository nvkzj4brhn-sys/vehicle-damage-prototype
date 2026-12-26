# Makes the rally car's pictures (web/src/textures/rally-*.webp) and soft shadows (cars/rally.look.json) from the hatchback's: along
# their length the two are the same car, so each place on one body has its counterpart on the other. Then the livery goes on top.
# Both halves of a car share one half of the picture, so everything here has to look right in a mirror. The number 8 does.
#    node tools/make-cars.ts rally && python3 tools/rally-textures.py
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); TEX = os.path.join(ROOT, 'web', 'src', 'textures'); W, H = 2048, 1536
HATCH = dict(half=0.87, sill=0.18, roof=1.46, belt=[(-2.07, 0.95), (-1.7, 0.97), (-1.2, 0.97), (-0.3, 0.94), (0.75, 0.91), (1.25, 0.87), (1.7, 0.8), (2.07, 0.7)])
RALLY = dict(half=0.95, sill=0.24, roof=1.51, belt=[(x, z + 0.06) for x, z in HATCH['belt']])  # as in web/src/garage/forms.ts
LONG = 2.02
def belt(car, x): p = np.array(car['belt']); return np.interp(x, p[:, 0], p[:, 1])
def meshes(name): return json.load(open(os.path.join(ROOT, 'cars', name + '.body.json')))
def layout(car, body):  # as layout() in web/src/garage/body.ts
    low, end, tall, half = car['sill'] - 0.02, -LONG - 0.01, car['roof'] + 0.05 - car['sill'] + 0.02, car['half'] + 0.01
    px = math.floor(min(2024 / (2 * LONG + 0.02), 425, 1480 / (2 * tall + half))); top = math.ceil(24 + tall * px); row = math.ceil(top + 12 + half * px)
    def close(kind, x):
        p = np.concatenate([np.array(m['pos']).reshape(-1, 3) for m in body if m['kind'] == kind and m['part'] == 'body']); y, z = np.abs(p[:, 1]), p[:, 2]; a, b = y.min() - 0.01, z.min() - 0.01
        return (math.floor(min(1500, 420 / (y.max() + 0.01 - a), 280 / (z.max() + 0.01 - b))), x, row, a, b)
    return dict(side=(px, 12, 12, end, low), top=(px, 12, top, end, 0), front=(px, 12, row, 0, low), rear=(px, 440, row, 0, low), lamp=close('lamp', 872), tail=close('tail', 1310), plate=(1000, 872, row + 294, 0, 0))
hatch, rally = meshes('hatch'), meshes('rally'); A, B = layout(RALLY, rally), layout(HATCH, hatch)
def height(x, z):  # the same share of the side, or of the way from the shoulder line to the roof
    b, a = belt(RALLY, x), belt(HATCH, x)
    return np.where(z < b, HATCH['sill'] + (z - RALLY['sill']) * (a - HATCH['sill']) / (b - RALLY['sill']), a + (z - b) * (HATCH['roof'] - a) / (RALLY['roof'] - b))
gy, gx = np.mgrid[0:H, 0:W].astype(np.float32); sx, sy = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
at = {}
for view, (px, x0, y0, a0, b0) in A.items():
    rows = {'side': (0, A['top'][2] - 6), 'top': (A['top'][2] - 6, A['front'][2] - 6)}.get(view, (y0 - 6, H)); cols = {'front': (0, 434), 'rear': (434, 866), 'lamp': (866, 1304), 'tail': (1304, W), 'plate': (866, W)}.get(view, (0, W))
    if view == 'plate': rows = (y0 - 8, H)
    s = np.s_[rows[0]:rows[1], cols[0]:cols[1]]; a, b = (gx[s] - x0) / px + a0, (gy[s] - y0) / px + b0; at[view] = (s, a, b)
    if view == 'side': u, v = a, height(a, b)
    elif view == 'top': u, v = a, b * HATCH['half'] / RALLY['half']
    elif view == 'plate': u, v = a, b
    else: u, v = a * HATCH['half'] / RALLY['half'], height(-1.95 if view in ('rear', 'tail') else 1.95, b)
    q = B[view]; sx[s], sy[s] = (u - q[3]) * q[0] + q[1], (v - q[4]) * q[0] + q[2]
def moved(name):
    im = np.asarray(Image.open(os.path.join(TEX, f'hatch-{name}.webp'))).astype(np.float32); x, y = np.clip(sx, 0, W - 1.01), np.clip(sy, 0, H - 1.01); i, j = x.astype(int), y.astype(int); f, g = (x - i)[..., None], (y - j)[..., None]
    return (im[j, i] * (1 - f) + im[j, i + 1] * f) * (1 - g) + (im[j + 1, i] * (1 - f) + im[j + 1, i + 1] * f) * g
color, normal, surface = moved('color'), moved('normal'), moved('surface')

# ---- livery: drawn in metres on each view, four times finer than the picture
WHITE, DARK, AMBER = (240, 241, 238), (30, 32, 37), (240, 160, 24)
def font(size):
    for name in ('DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        try: return ImageFont.truetype(name, size)
        except OSError: pass
    return ImageFont.load_default(size)
def stick(view, draw):
    s, a, b = at[view]; px, x0, y0, a0, b0 = A[view]; h, w = a.shape; K = 3
    im = Image.new('RGBA', (w * K, h * K), (0, 0, 0, 0)); D = ImageDraw.Draw(im); to = lambda p, q: (((p - a0) * px + x0 - s[1].start) * K, ((q - b0) * px + y0 - s[0].start) * K)
    draw(D, to, px * K, im); im = np.asarray(im.convert('RGBa').resize((w, h), Image.BOX)).astype(np.float32)
    cover = im[..., 3:] / 255 * np.clip((color[s][..., 3:] - 150) / 90, 0, 1)            # handles, lamps and bare plastic stay as they are
    ink = im[..., :3] / np.maximum(im[..., 3:] / 255, 1e-3); grime = color[s][..., :3] / 243
    color[s] = np.concatenate([color[s][..., :3] * (1 - cover) + ink * grime * cover, color[s][..., 3:] * (1 - cover)], -1)
def band(D, to, x0, x1, c, lean=0.62, low=0.2, high=1.1):  # slanted, from the sill up to the windows
    D.polygon([to(x0 - lean * (low - 0.6), low), to(x1 - lean * (low - 0.6), low), to(x1 - lean * (high - 0.6), high), to(x0 - lean * (high - 0.6), high)], fill=c)
def number(D, to, k, x, z, size, turned=False, im=None):
    w, h = (size * 0.62, size * 0.62); p, q = to(x - w, z - h), to(x + w, z + h); D.rounded_rectangle([p, q], 0.05 * k, fill=WHITE); D.rounded_rectangle([p, q], 0.05 * k, outline=DARK, width=int(0.014 * k))
    cx, cy = to(x, z)
    for s, r in ((-1, 0.215), (1, 0.245)):  # two rings make an 8 that no mirror can turn around
        o = (s * -1) * size * 0.2; c = (cx, cy - o * k) if not turned else (cx + o * k, cy); rr = r * size * k; D.ellipse([c[0] - rr, c[1] - rr * 0.96, c[0] + rr, c[1] + rr * 0.96], fill=DARK)
        rr *= 0.45; D.ellipse([c[0] - rr, c[1] - rr, c[0] + rr, c[1] + rr], fill=WHITE)
def side(D, to, k, im):
    band(D, to, -1.32, -0.62, WHITE); band(D, to, -0.6, -0.5, AMBER); band(D, to, -0.48, -0.2, DARK); band(D, to, -1.44, -1.36, DARK)
    number(D, to, k, 0.3, 0.68, 0.44)
def top(D, to, k, im):
    D.rectangle([to(-1.6, 0), to(2.1, 0.2)], fill=WHITE); D.rectangle([to(-1.6, 0.22), to(2.1, 0.255)], fill=AMBER); D.rectangle([to(-1.6, 0.275), to(2.1, 0.36)], fill=DARK)
    x, k2 = -0.98, 0.5; D.rounded_rectangle([to(x - 0.3, -0.5), to(x + 0.3, 0.3)], 0.05 * k, fill=WHITE, outline=DARK, width=int(0.014 * k))
    for d, r in ((-0.1, 0.108), (0.1, 0.123)):
        cx, cy = to(x + d, 0); rr = r * k; D.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=DARK); rr *= 0.45; D.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=WHITE)
def end(D, to, k, im):
    D.rectangle([to(0, 0.2), to(0.2, 1.6)], fill=WHITE); D.rectangle([to(0.22, 0.2), to(0.255, 1.6)], fill=AMBER); D.rectangle([to(0.275, 0.2), to(0.36, 1.6)], fill=DARK)
stick('side', side); stick('top', top); stick('front', end); stick('rear', end)

# ---- mud thrown up by the wheels, and the reflector of the lamps on the hood
dice = np.random.default_rng(8); s, x, z = at['side']; mud = np.zeros(x.shape, np.float32); PX = A['side'][0]
for axle in (1.22, -1.36):
    n = 2600; d = dice.exponential(0.2, n); ang = dice.uniform(0.05, 1.15, n); r = 0.4 + d; X, Z = axle - r * np.cos(ang * 0.9), 0.325 + (r * np.sin(ang * 0.9) - 0.1) * 0.8; size = dice.gamma(1.4, 0.0026, n) + 0.0012
    im = Image.new('L', (x.shape[1], x.shape[0])); D = ImageDraw.Draw(im)
    for a, b, q, far in zip(X, Z, size, d):
        cx, cy, rr = (a + LONG + 0.01) * PX + 12, (b - 0.23) * PX + 12, q * PX; D.ellipse([cx - rr * 1.5, cy - rr, cx + rr * 1.5, cy + rr], fill=int(230 * math.exp(-far)))
    mud = np.maximum(mud, np.asarray(im, np.float32) / 255)
haze = np.asarray(Image.fromarray((dice.random((24, 90)) * 255).astype(np.uint8)).resize((x.shape[1], x.shape[0]), Image.BICUBIC), np.float32) / 255
mud = np.maximum(mud, np.clip((0.52 - z) / 0.3, 0, 1) * np.clip(haze * 1.6 - 0.35, 0, 1) * 0.75)[..., None] * (color[s][..., 3:] * 0 + 0.85)
color[s] = np.concatenate([color[s][..., :3] * (1 - mud) + np.array([128, 104, 78], np.float32) * mud, color[s][..., 3:] * (1 - mud)], -1); surface[s][..., 1:2] = surface[s][..., 1:2] * (1 - mud) + 235 * mud
cx, cy, R = 1860, 200, 120; r = np.hypot(gx - cx, gy - cy) / R; a = np.arctan2(gy - cy, gx - cx); near = r < 1.15
glow = np.where(r < 0.16, 255, np.where(r < 0.22, 120, 205 + 26 * np.sin(a * 24) * np.clip(r - 0.2, 0, 1) - 60 * np.clip(r - 0.75, 0, 1) * 4))
color[near] = np.stack([glow, glow * 0.99, glow * 0.93, glow * 0], -1)[near]; normal[near] = (128, 128, 255) + (() if normal.shape[2] == 3 else (255,)); surface[near] = (255, 40, 40) + (() if surface.shape[2] == 3 else (255,))
for name, im, q in (('color', color, 88), ('normal', normal, 85), ('surface', surface, 85)): Image.fromarray(np.clip(im + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(TEX, f'rally-{name}.webp'), quality=q, method=6, exact=True)

# ---- soft shadows of the parts inside
look = json.load(open(os.path.join(ROOT, 'cars', 'hatch.look.json')))['ao']; have = {}
for m, ao in zip(hatch, look):
    if ao: have[m['kind'], m['part'], m.get('pane', '')] = np.array(m['pos']).reshape(-1, 3), np.array(ao)
out = []
for m in rally:
    k = (m['kind'], m['part'], m.get('pane', '')); p = np.array(m['pos']).reshape(-1, 3)
    if k not in have: out.append([95] * len(p) if m['kind'] in ('plastic', 'metal') else []); continue
    q, ao = have[k]; p = np.stack([p[:, 0], p[:, 1] * HATCH['half'] / RALLY['half'], height(p[:, 0], p[:, 2])], -1); got = []
    for v in p: d = ((q - v) ** 2).sum(1); i = int(d.argmin()); got.append(int(ao[i]) if d[i] < 0.004 else 90)
    out.append(got)
json.dump({'ao': out}, open(os.path.join(ROOT, 'cars', 'rally.look.json'), 'w'), separators=(',', ':'))
print('rally:', sum(map(len, out)), 'soft shadows')
