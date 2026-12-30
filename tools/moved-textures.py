# Makes the pictures of the van, the muscle car and the tow truck (web/src/textures/<id>-*.webp) and their soft shadows
# (cars/<id>.look.json) from those of the car each is closest to: every place on the new body has its counterpart on the old one,
# door on door, arch on arch, lamp on lamp. Then come the marks of its own: stripes, the edge of a sliding door, a warning pattern.
#    node tools/make-cars.ts van && node tools/make-cars.ts suv && python3 tools/moved-textures.py van
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); TEX = os.path.join(ROOT, 'web', 'src', 'textures'); W, H = 2048, 1536
FROM = {'van': 'suv', 'muscle': 'sports', 'towtruck': 'pickup'}
FORMS = json.loads(subprocess.check_output(['node', '--no-warnings', '--input-type=module', '-e', "import('./web/src/garage/forms.ts').then(({ FORMS, formOf }) => console.log(JSON.stringify(Object.fromEntries(Object.keys(FORMS).map(id => { const f = formOf(id), l = []; for (let x = -f.halfLength; x <= f.halfLength; x += 0.01) l.push([x, f.belt(x)]); return [id, { ...FORMS[id], line: l }]; })))))"], cwd=ROOT))
meshes = lambda name: json.load(open(os.path.join(ROOT, 'cars', name + '.body.json')))
def layout(f, body):  # as layout() in web/src/garage/body.ts
    half, low, end, steep = f['halfLength'], f['sill'] - 0.02, -f['halfLength'] - 0.01, f['lid']['kind'] != 'trunk'; tall, wide = f['roof']['z'] + 0.05 - low, f['halfWidth'] + 0.01
    px = math.floor(min(2024 / (2 * half + 0.02), 425, 1480 / (2 * tall + wide) if steep else 1012 / (tall + wide))); top = math.ceil(24 + tall * px); row = max(0 if steep else 1026, math.ceil(top + 12 + wide * px))
    def close(kind, x):
        p = np.concatenate([np.array(m['pos']).reshape(-1, 3) for m in body if m['kind'] == kind and m['part'] == 'body']); p = p[p[:, 2] < f['roof']['z']]; y, z = np.abs(p[:, 1]), p[:, 2]; a, b = y.min() - 0.01, z.min() - 0.01
        return (math.floor(min(1500, 420 / (y.max() + 0.01 - a), 280 / (z.max() + 0.01 - b))), x, row, a, b, y.max() + 0.01, z.max() + 0.01)
    return dict(side=(px, 12, 12, end, low), top=(px, 12, top, end, 0), front=(px, 12, row, 0, low), rear=(px, 440, row, 0, low), lamp=close('lamp', 872), tail=close('tail', 1310), plate=(1000, 872, row + 294, 0, 0))

def make(name):
    N, O = FORMS[name], FORMS[FROM[name]]; new, old = meshes(name), meshes(FROM[name]); A, B = layout(N, new), layout(O, old)
    belt = lambda f, x: np.interp(x, *np.array(f['line']).T)
    def knots(f):
        (a, b), r = f['axles'], f['wheel']['arch']; doors = sorted({d[k] for d in f['doors'] for k in ('front', 'back')}); h = f['halfLength']; return [-h, b - r, b + r, *doors, a - r, a + r, h]
    P, Q = knots(N), knots(O)
    if name == 'van': P = P[:3] + [-0.95, 0.16, 1.18] + P[-3:]  # the rear door of the other car becomes the one that slides
    ALONG = np.interp; lids = lambda f: [-f['halfLength'], f['lid']['range'][0], max(f['lid']['range'][1], f['base']['back'] - 0.3), f['roof']['back'], f['roof']['front'], f['hood'][0], f['hood'][1], f['halfLength']]
    T, U = sorted(lids(N)), sorted(lids(O))
    def height(x, z, u):
        b, a, r, s = belt(N, x), belt(O, u), N['roof']['z'], O['roof']['z']; return np.where(z < b, O['sill'] + (z - N['sill']) * (a - O['sill']) / (b - N['sill']), a + (z - b) * (s - a) / np.maximum(r - b, 0.05))
    gy, gx = np.mgrid[0:H, 0:W].astype(np.float32); sx, sy = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32); at = {}
    for view, (px, x0, y0, a0, b0, *_) in A.items():
        rows = {'side': (0, A['top'][2] - 6), 'top': (A['top'][2] - 6, A['front'][2] - 6)}.get(view, (y0 - 6, H)); cols = {'front': (0, 434), 'rear': (434, 866), 'lamp': (866, 1304), 'tail': (1304, W), 'plate': (866, W)}.get(view, (0, W))
        if view == 'plate': rows = (y0 - 8, H)
        s = np.s_[rows[0]:rows[1], cols[0]:cols[1]]; a, b = (gx[s] - x0) / px + a0, (gy[s] - y0) / px + b0; at[view] = (s, a, b); q = B[view]
        if view == 'side': u = ALONG(a, P, Q); v = height(a, b, u)
        elif view == 'top': u, v = ALONG(a, T, U), b * O['halfWidth'] / N['halfWidth']
        elif view == 'plate': u, v = a, b
        elif view in ('lamp', 'tail'): p = A[view]; u, v = q[3] + (a - p[3]) * (q[5] - q[3]) / (p[5] - p[3]), q[4] + (b - p[4]) * (q[6] - q[4]) / (p[6] - p[4])
        else:
            e = -1 if view == 'rear' else 1; u, v = a * O['halfWidth'] / N['halfWidth'], height(e * (N['halfLength'] - 0.07), b, e * (O['halfLength'] - 0.07))
        sx[s], sy[s] = (u - q[3]) * q[0] + q[1], (v - q[4]) * q[0] + q[2]
    def moved(kind):
        im = np.asarray(Image.open(os.path.join(TEX, f'{FROM[name]}-{kind}.webp'))).astype(np.float32); x, y = np.clip(sx, 0, W - 1.01), np.clip(sy, 0, H - 1.01); i, j = x.astype(int), y.astype(int); f, g = (x - i)[..., None], (y - j)[..., None]
        return (im[j, i] * (1 - f) + im[j, i + 1] * f) * (1 - g) + (im[j + 1, i] * (1 - f) + im[j + 1, i + 1] * f) * g
    color, normal, surface = moved('color'), moved('normal'), moved('surface')

    def stick(view, draw, over=True):  # drawn in metres on a view, three times finer than the picture
        s, a, b = at[view]; px, x0, y0, a0, b0, *_ = A[view]; h, w = a.shape; K = 3; im = Image.new('RGBA', (w * K, h * K), (0, 0, 0, 0)); to = lambda p, q: (((p - a0) * px + x0 - s[1].start) * K, ((q - b0) * px + y0 - s[0].start) * K)
        draw(ImageDraw.Draw(im), to, px * K); im = np.asarray(im.convert('RGBa').resize((w, h), Image.BOX)).astype(np.float32); cover = im[..., 3:] / 255 * (np.clip((color[s][..., 3:] - 150) / 90, 0, 1) if over else 1); ink = im[..., :3] / np.maximum(im[..., 3:] / 255, 1e-3); grime = color[s][..., :3] / 243 if over else 1
        dark = (ink.max(-1, keepdims=True) < 60).astype(np.float32) if over else 0  # what is nearly black stays paint, else a bright edge would show around it
        color[s] = np.concatenate([color[s][..., :3] * (1 - cover) + ink * grime * cover, color[s][..., 3:] * (1 - cover) + 255 * cover * dark], -1)
    DARK, AMBER, WHITE = (28, 29, 32), (246, 172, 20), (240, 241, 238)
    if name == 'muscle':
        L = N['halfLength']
        stick('top', lambda D, to, k: [D.rectangle([to(-L, y0), to(L, y1)], fill=DARK) for y0, y1 in ((0.09, 0.3), (0.325, 0.345))]); stick('front', lambda D, to, k: [D.rectangle([to(y0, 0), to(y1, 2)], fill=DARK) for y0, y1 in ((0.09, 0.3), (0.325, 0.345))]); stick('rear', lambda D, to, k: [D.rectangle([to(y0, 0), to(y1, 2)], fill=DARK) for y0, y1 in ((0.09, 0.3), (0.325, 0.345))])
        f = N['look']['grille']; low, high = [N['sill'] + g * (belt(N, L - 0.1) - N['sill']) for g in (f['low'], f['high'])]
        def grille(D, to, k):
            D.rectangle([to(0, low), to(f['y'], high)], fill=(24, 25, 28))
            for q in range(1, 5): z = low + (high - low) * q / 5; D.line([to(0, z), to(f['y'], z)], fill=(74, 76, 80), width=max(1, int(0.008 * k)))
        stick('front', grille, False)
    if name == 'van':  # plain metal where the other car has windows
        s, a, b = at['side']; bare = (b > belt(N, a) + 0.02) & (a < N['base']['front'] + 0.2); color[s][bare] = (243, 243, 243, 255); normal[s][bare] = np.median(normal[s][(b > 0.8) & (b < 0.9) & (np.abs(a) < 1)], 0); surface[s][bare] = np.median(surface[s][(b > 0.8) & (b < 0.9) & (np.abs(a) < 1)], 0)
        def door(D, to, k):
            w = max(1, int(0.006 * k)); x0, x1, z0, z1 = -1.02, 0.12, 0.42, 1.98; D.line([to(x0, z0), to(x1, z0), to(x1, z1), to(x0, z1), to(x0, z0)], fill=(20, 21, 23), width=w); D.rectangle([to(-2.3, 1.13), to(x0, 1.155)], fill=(34, 35, 38))  # its edge, and the rail it slides on
        stick('side', door)
    if name == 'towtruck':
        def warn(D, to, k):
            for q in range(-1, 60):
                x = -2.62 + q * 0.17; a, b = 0.6, 0.72; D.polygon([to(x, a), to(x + 0.085, a), to(x + 0.145, b), to(x + 0.06, b)], fill=AMBER); D.polygon([to(x + 0.085, a), to(x + 0.17, a), to(x + 0.23, b), to(x + 0.145, b)], fill=DARK)
        stick('side', warn)
        def tail(D, to, k):
            for q in range(-1, 12): y = q * 0.17; D.polygon([to(y, 0.84), to(y + 0.085, 0.84), to(y + 0.185, 1.04), to(y + 0.1, 1.04)], fill=AMBER); D.polygon([to(y + 0.085, 0.84), to(y + 0.17, 0.84), to(y + 0.27, 1.04), to(y + 0.185, 1.04)], fill=DARK)
        stick('rear', tail); stick('side', lambda D, to, k: D.rectangle([to(-2.3, 1.45), to(-1.9, 1.75)], fill=(255, 150, 12)), False)  # what the lights on the roof look like
    for kind, im, q in (('color', color, 86), ('normal', normal, 82), ('surface', surface, 80)): Image.fromarray(np.clip(im + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(TEX, f'{name}-{kind}.webp'), quality=q, method=6, exact=True)

    look = json.load(open(os.path.join(ROOT, 'cars', FROM[name] + '.look.json')))['ao']; have = {}
    for m, ao in zip(old, look):
        if ao: have.setdefault(m['kind'], []).append((np.array(m['pos']).reshape(-1, 3), np.array(ao)))
    trees = {k: (cKDTree(np.concatenate([p for p, _ in l])), np.concatenate([a for _, a in l])) for k, l in have.items()}; out = []
    for m in new:
        p = np.array(m['pos']).reshape(-1, 3)
        if m['kind'] not in trees: out.append([]); continue
        u = ALONG(p[:, 0], P, Q); q = np.stack([u, p[:, 1] * O['halfWidth'] / N['halfWidth'], height(p[:, 0], p[:, 2], u)], -1); tree, ao = trees[m['kind']]; d, i = tree.query(q); out.append([int(v) for v in np.where(d < 0.12, ao[i], 88)])
    json.dump({'ao': out}, open(os.path.join(ROOT, 'cars', name + '.look.json'), 'w'), separators=(',', ':')); print(f'{name}:', sum(map(len, out)), 'soft shadows')
for name in sys.argv[1:] or FROM: make(name)
