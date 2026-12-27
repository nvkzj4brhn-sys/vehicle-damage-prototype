"""Paints the car in Blender: models the small details, then bakes them onto the simple body the game draws.

Needs Blender's Python package (Python 3.13):  pip install bpy==5.3.1 pillow
Run after `npm run build:car`:                 python tools/textures.py [sedan|sports|hatch|suv|pickup|limo|truck] [quality 1-3]
Writes web/src/textures/<vehicle>-*.webp (body-*.webp for the sedan) and cars/<vehicle>.look.json: soft shadows for the inside.
For the sedan also cars/look.json, with the wheels, and the pictures that all share: cloth, plastic and tires.
"""
import json, math, os, random, subprocess, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, TMP = os.path.join(ROOT, 'web/src/textures'), os.path.join(ROOT, 'build')
ARGS = [a for a in sys.argv[1:] if not a.startswith('-')]
WHO = next((a for a in ARGS if not a.isdigit()), 'sedan')
QUALITY = int(next((a for a in ARGS if a.isdigit()), 2))
SEDAN, TRUCK, PREFIX = WHO == 'sedan', WHO == 'truck', 'body' if WHO == 'sedan' else WHO
# The numbers of its form, and the height of its shoulder line every 5 cm.
FORM = {} if TRUCK else json.loads(subprocess.check_output(['node', '-e', '''
  import(process.argv[1]).then(m => { const f = m.formOf(process.argv[2]); console.log(JSON.stringify({ ...f, line: Array.from({ length: 121 }, (_, i) => f.belt(-3 + i * 0.05)) })); })''',
  os.path.join(ROOT, 'web/src/garage/forms.ts'), WHO]))
belt = lambda x: FORM['line'][max(0, min(120, round((x + 3) / 0.05)))]
SIZE = (2048, 1536)
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
random.seed(4)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.use_denoising = False
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('sky')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)


# ---- small helpers
class Mat:
    """A material built from short node calls."""
    def __init__(self, name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, emit=0.0):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True
        self.t = self.m.node_tree; self.b = self.t.nodes['Principled BSDF']
        self.b.inputs['Base Color'].default_value = (*color, 1); self.b.inputs['Roughness'].default_value = rough
        self.b.inputs['Metallic'].default_value = metal
        if emit: self.b.inputs['Emission Color'].default_value = (*color, 1); self.b.inputs['Emission Strength'].default_value = emit
        self.where = self.node('ShaderNodeTexCoord').outputs['Object']
    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        return n
    def link(self, a, b): self.t.links.new(a, b)
    def math(self, op, *args):
        n = self.node('ShaderNodeMath', operation=op)
        for i, a in enumerate(args):
            if hasattr(a, 'default_value') or hasattr(a, 'links'): self.link(a, n.inputs[i])
            else: n.inputs[i].default_value = a
        return n.outputs[0]
    def xyz(self):
        n = self.node('ShaderNodeSeparateXYZ'); self.link(self.where, n.inputs[0]); return n.outputs
    def noise(self, scale, detail=4.0, stretch=(1, 1, 1)):
        m = self.node('ShaderNodeMapping'); m.inputs['Scale'].default_value = stretch; self.link(self.where, m.inputs[0])
        n = self.node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        self.link(m.outputs[0], n.inputs['Vector']); return n.outputs[0]
    def ramp(self, v, lo, hi, a=0.0, b=1.0):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); self.link(v, n.inputs[0])
        for i, x in enumerate((lo, hi, a, b)): n.inputs[i + 1].default_value = x
        return n.outputs[0]
    def mix(self, f, a, b):
        n = self.node('ShaderNodeMix', data_type='RGBA'); self.link(f, n.inputs[0])
        n.inputs[6].default_value = (*a, 1); n.inputs[7].default_value = (*b, 1); return n.outputs[2]
    def bump(self, height, distance):
        n = self.node('ShaderNodeBump'); n.inputs['Distance'].default_value = distance; self.link(height, n.inputs['Height'])
        self.link(n.outputs[0], self.b.inputs['Normal'])


def mesh(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(mat.m if isinstance(mat, Mat) else mat)
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o


def box(name, middle, size, mat, bevel=0.004, turn=(0, 0, 0)):
    v = [[(-0.5 + (i >> k & 1)) * size[k] for k in range(3)] for i in range(8)]  # made directly: Blender's own command gets slower with every object
    o = mesh(name, v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mat); o.location = middle; o.rotation_euler = turn
    b = o.modifiers.new('round', 'BEVEL'); b.width = min(bevel, min(size) * 0.45); b.segments = 3
    return o


def lathe(name, profile, steps, mat, axis='x', at=(0, 0, 0)):
    """Turn (distance from the axis, place along it) around an axis."""
    v, f, n = [], [], len(profile)
    for s in range(steps):
        a = 2 * math.pi * s / steps
        for r, h in profile:
            q = (h, r * math.cos(a), r * math.sin(a)) if axis == 'x' else (r * math.sin(a), h, r * math.cos(a))
            v.append(tuple(p + c for p, c in zip(q, at)))
        for k in range(n - 1): f.append((s * n + k, s * n + k + 1, (s + 1) % steps * n + k + 1, (s + 1) % steps * n + k))
    return mesh(name, v, f, mat)


def text(name, body, size, place, turn, mat, depth=0.0015):
    c = bpy.data.curves.new(name, 'FONT'); c.body = body; c.size = size; c.extrude = depth; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.space_character = 1.12
    o = bpy.data.objects.new(name, c); o.location = place; o.rotation_euler = turn; scene.collection.objects.link(o)
    c.materials.append(mat.m); c.offset = size * 0.02
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    return bpy.context.object


def bake(kind, target, size, high=None, samples=4, reach=0.02, far=0.12, space='NON_COLOR', passes=None, fill=(0, 0, 0, 0), normal_space='TANGENT'):
    """Bake onto `target` (from the `high` objects if given) and return the picture as an array, top row first."""
    img = bpy.data.images.new('bake', *size, alpha=True, float_buffer=True)
    img.generated_color = fill
    for slot in target.material_slots:
        t = slot.material.node_tree; n = t.nodes.get('bake') or t.nodes.new('ShaderNodeTexImage'); n.name = 'bake'; n.image = img; t.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT')
    for o in high or []: o.select_set(True)
    target.select_set(True); bpy.context.view_layer.objects.active = target
    scene.cycles.samples = samples
    kw = dict(type=kind, margin=12, use_clear=False)
    if high: kw.update(use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=far)
    if passes: kw.update(pass_filter=passes)
    if kind == 'NORMAL': kw.update(normal_space=normal_space)
    bpy.ops.object.bake(**kw)
    a = np.empty(size[0] * size[1] * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img)
    print('baked', kind, size, flush=True)
    return a.reshape(size[1], size[0], 4)[::-1]


def join(objects):
    """One object out of many: Blender bakes once per object, so hundreds of small ones would take forever."""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); b, mats = bmesh.new(), []
    for o in objects:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world)
        for i, m in enumerate(me.materials):
            if m not in mats: mats.append(m)
        slots = [mats.index(m) for m in me.materials]
        me.polygons.foreach_set('material_index', [slots[p.material_index] for p in me.polygons]); b.from_mesh(me)
    for o in objects: bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('joined'); b.to_mesh(me); b.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new('joined', me); scene.collection.objects.link(o); return o


def srgb(a): return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.clip(a, 0.0031308, None) ** (1 / 2.4) - 0.055)
def save(name, a, quality, channels=3):
    Image.fromarray((np.clip(a[..., :channels], 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name), quality=quality, method=6)
    print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB', flush=True)


# ---- materials
paint = Mat('paint', (0.9, 0.9, 0.9), 0.3)
x, y, z = paint.xyz()
SILL = 0.4 if TRUCK else FORM['sill']
low = paint.ramp(z, SILL + 0.44, SILL + 0.02)                                              # road dirt gathers along the bottom
dirt = paint.math('MULTIPLY', low, paint.ramp(paint.noise(9, 8, (0.6, 1, 1.6)), 0.38, 0.72))
paint.link(paint.mix(dirt, (0.93, 0.93, 0.93), (0.36, 0.31, 0.26)), paint.b.inputs['Base Color'])
paint.link(paint.math('ADD', paint.math('MULTIPLY', dirt, 0.45), paint.ramp(paint.noise(30, 6), 0.3, 0.7, 0.24, 0.34)), paint.b.inputs['Roughness'])
side = paint.ramp(paint.math('ABSOLUTE', y), 0.6, 0.72)
def crease(at, soft, amount):  # a pressed line in the metal: a step that fades out on one side
    return paint.math('MULTIPLY', paint.ramp(at, -soft, soft), amount)
swage = paint.math('SUBTRACT', z, paint.math('ADD', {'sports': 0.66, 'suv': 0.92, 'hatch': 0.77, 'limo': 0.8, 'pickup': 0.94, 'truck': 1.86}.get(WHO, 0.735), paint.math('MULTIPLY', x, -0.02)))
sill = paint.math('SUBTRACT', {'sports': 0.3, 'suv': 0.52, 'pickup': 0.57, 'truck': 1.3}.get(WHO, 0.335), z)
hoodline = paint.math('SUBTRACT', paint.math('ABSOLUTE', y), paint.math('SUBTRACT', 0.52, paint.math('MULTIPLY', x, 0.12)))
onhood = paint.math('MULTIPLY', paint.ramp(x, *((9, 10) if TRUCK else (FORM['base']['front'] - 0.02, FORM['base']['front'] + 0.13))), paint.ramp(z, *((9, 10) if TRUCK else (belt(FORM['halfLength']) - 0.06, belt(FORM['halfLength']) + 0.02))))
height = paint.math('ADD', paint.math('MULTIPLY', side, paint.math('ADD', crease(swage, 0.012, 1.0), crease(sill, 0.012, 0.8))),
                    paint.math('MULTIPLY', onhood, crease(hoodline, 0.02, 1.0)))
height = paint.math('ADD', height, paint.math('MULTIPLY', paint.noise(260, 2), 0.012))  # orange peel
paint.bump(height, 0.007)

rubber = Mat('trim', (0.022, 0.023, 0.025), 0.62); rubber.bump(rubber.noise(420, 3), 0.0008)
black = Mat('black', (0.008, 0.008, 0.009), 0.7)
gloss = Mat('gloss', (0.02, 0.02, 0.022), 0.18)
chrome = Mat('chrome', (0.82, 0.83, 0.85), 0.12, 1)
silver = Mat('silver', (0.5, 0.51, 0.53), 0.3)
bulb = Mat('bulb', (1, 0.96, 0.88), 0.2, 0, 1.4)
amber = Mat('amber', (0.85, 0.25, 0.01), 0.2)
red, deep = Mat('red', (0.62, 0.01, 0.008), 0.25), Mat('deep red', (0.16, 0.002, 0.002), 0.3)
white, ink = Mat('plate', (0.85, 0.86, 0.82), 0.35), Mat('ink', (0.01, 0.015, 0.05), 0.4)
hidden = Mat('hidden', (0.03, 0.03, 0.03), 0.8)

# ---- the body the game draws, and a copy of it to add details to
meshes = json.load(open(os.path.join(ROOT, f'cars/{WHO}.body.json')))
SHEET = ['paint', 'trim', 'lamp', 'tail', 'plate']


def gather(keep, name, mats, half):
    v, f, uv, slot = [], [], [], []
    for m in meshes:
        if m['kind'] not in mats: continue
        p = np.array(m['pos']).reshape(-1, 3); start = len(v); v += p.tolist()
        for t in np.array(m['idx']).reshape(-1, 3):
            mid = p[t].mean(0)
            if (half and m['kind'] != 'plate' and mid[1] < -1e-4) or not keep(m['kind'], mid): continue
            f.append([int(i) + start for i in t]); slot.append(list(mats).index(m['kind']))
            if m.get('uv'): uv += [(m['uv'][i * 2], m['uv'][i * 2 + 1]) for i in t]
            else: uv += [(0, 0)] * 3
    o = mesh(name, v, f, list(mats.values())[0])
    for q in list(mats.values())[1:]: o.data.materials.append(q.m)
    layer = o.data.uv_layers.new(name='uv')
    layer.data.foreach_set('uv', np.array(uv, np.float32).ravel()); o.data.polygons.foreach_set('material_index', slot)
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); b.to_mesh(o.data); b.free()
    # Points were doubled along texture borders; joined again, faces agree on which way is out.
    return o


target = gather(lambda k, m: True, 'target', {k: Mat('t ' + k) for k in SHEET}, True)
def bounds(kind, half=True):
    p = np.concatenate([np.array(m['pos']).reshape(-1, 3) for m in meshes if m['kind'] == kind]); p = p[p[:, 1] >= 0]
    return p.min(0), p.max(0)
if TRUCK: grille = lambda m: m[0] > 2.9 and ((abs(m[1]) < 0.72 and m[2] > 1.2) or (abs(m[1]) < 0.5 and 0.52 < m[2] < 1))
elif SEDAN: grille = lambda m: m[0] > 1.95 and abs(m[1]) < 0.37 and m[2] > 0.27
else: grille = lambda m: m[0] > FORM['halfLength'] - 0.3 and abs(m[1]) < max(FORM['look']['intake']['y'], FORM['look'].get('grille', {'y': 0})['y']) and m[2] > FORM['sill'] + 0.07
body = gather(lambda k, m: k in ('paint', 'plate', 'seam') or (k == 'trim' and not grille(m)), 'body', {'paint': paint, 'trim': rubber, 'plate': white, 'seam': black}, False)
rest = gather(lambda k, m: True, 'rest', {k: hidden for k in ('interior', 'liner', 'metal', 'plastic', 'glass')}, False)
rest.hide_render = False
tree = BVHTree.FromObject(target, bpy.context.evaluated_depsgraph_get())
def skin(origin, way):
    hit = tree.ray_cast(Vector(origin), Vector(way)); assert hit[0], origin; return hit[0], hit[1]
sideY = lambda x, z: skin((x, 3, z), (0, -1, 0))[0].y
noseX = lambda y, z: skin((6, y, z), (-1, 0, 0))[0].x
tailX = lambda y, z: skin((-6, y, z), (1, 0, 0))[0].x

high = [body]
def both(o): high.append(o); return o

if SEDAN:
    # Door handles: a dished recess and a pull bar.
    for hx in (-0.0, -0.81):
        hz, hy = 0.775, sideY(hx, 0.775)
        both(box('cup', (hx, hy - 0.004, hz), (0.19, 0.012, 0.045), gloss, 0.02))
        both(box('handle', (hx, hy + 0.007, hz + 0.004), (0.17, 0.014, 0.022), silver, 0.008))
    both(lathe('lock', [(0, 0.008), (0.008, 0.008), (0.011, 0.004), (0.011, -0.01)], 24, silver, 'y', (0.075, sideY(0.075, 0.74), 0.74)))
    # Rubbing strip along the doors, turn signal on the front wing, badge-free trunk grip.
    for a, b in ((-0.9, -0.15), (-0.09, 0.88)):
        m = (a + b) / 2; both(box('strip', (m, sideY(m, 0.5), 0.5), (b - a, 0.016, 0.038), rubber, 0.007))
    both(box('signal', (1.86, sideY(1.86, 0.665), 0.665), (0.07, 0.012, 0.022), amber, 0.005, (0, 0, -0.16)))
    # Grille: dark cavity, slats and a frame. Lower intake: a honeycomb of bars, and fog lamps.
    gx = noseX(0.1, 0.6)
    high.append(box('cavity', (gx - 0.06, 0, 0.5), (0.02, 0.76, 0.5), black, 0.001))
    for k in range(5): both(box('slat', (gx - 0.016, 0, 0.535 + k * 0.022), (0.03, 0.56, 0.007), silver if k in (0, 4) else gloss, 0.003, (0, 0.35, 0)))
    for k in range(-3, 4): both(box('upright', (gx - 0.03, k * 0.085, 0.58), (0.012, 0.006, 0.12), gloss, 0.002))
    for k in range(-16, 17):
        for r in range(7):
            both(box('mesh', (gx - 0.02, k * 0.026 + (r % 2) * 0.013, 0.275 + r * 0.03), (0.012, 0.004, 0.03), gloss, 0.001, (0.55 if (k + r) % 2 else -0.55, 0, 0)))
    for r in range(3): both(box('bar', (gx - 0.012, 0, 0.3 + r * 0.062), (0.022, 0.8, 0.008), rubber, 0.003))
    spot, face = skin((4, 0.5, 0.36), (-1, 0, 0))
    if face.x < 0: face = -face
    for name, profile, mat in (('fog rim', [(0.056, -0.02), (0.054, 0.007), (0.046, 0.009), (0.041, 0.001)], gloss), ('fog', [(0.043, 0.001), (0.03, 0.005), (0, 0.007)], silver)):
        o = both(lathe(name, profile, 40, mat)); o.location = spot + face * 0.002; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((1, 0, 0)).rotation_difference(face)
    bpy.context.view_layer.update()
if not SEDAN:
    def handle(hx, hz, wide=0.19):
        hy = sideY(hx, hz)
        both(box('cup', (hx, hy - 0.004, hz), (wide, 0.012, 0.045), gloss, 0.02)); both(box('handle', (hx, hy + 0.007, hz + 0.004), (wide - 0.02, 0.014, 0.022), silver, 0.008))
        both(lathe('lock', [(0, 0.008), (0.008, 0.008), (0.011, 0.004), (0.011, -0.01)], 24, silver, 'y', (hx + 0.075, sideY(hx + 0.075, hz - 0.035), hz - 0.035)))
    def opening(y, z0, z1, slats, bright=(), comb=False):
        """A dark opening in the front, y wide to both sides, with slats across it or a honeycomb."""
        zs = np.linspace(z0, z1, slats + 2)[1:-1]
        for k in range(-24, 25):  # follows the bend of the front, piece by piece
            py = k * y / 24
            if abs(py) > y - 0.004: continue
            for q, zz in enumerate(zs):
                w = 2 * y / 48 * 1.15; both(box('slat', (noseX(abs(py), zz) - 0.012, py, zz), (0.026, w, 0.03 if TRUCK else 0.009), silver if q in bright else gloss, 0.003, (0, 0.35, 0)))
        n = int(y / 0.024)
        if comb:
            for k in range(-n, n + 1):
                for r_ in range(int((z1 - z0) / 0.028)):
                    zz = z0 + 0.014 + r_ * 0.028
                    both(box('mesh', (noseX(min(abs(k) * 0.024, y - 0.01), zz) - 0.012, k * 0.024 + (r_ % 2) * 0.012, zz), (0.012, 0.004, 0.028), gloss, 0.001, (0.55 if (k + r_) % 2 else -0.55, 0, 0)))
    if TRUCK:
        handle(1.86, 1.52, 0.22)
        opening(0.7, 1.21, 1.47, 5, (0, 4)); opening(0.7, 1.51, 1.77, 5, (0, 4)); opening(0.48, 0.55, 0.96, 6, (), True)
        for zz in (0.54, 0.82):  # treads of the steps
            for k in range(9): both(box('tread', (2.55 + k * 0.045, HALF_STEP := sideY(2.6, zz) + 0.002, zz), (0.012, 0.01, 0.02), silver, 0.002))
        both(box('marker', (1.3, sideY(1.3, 1.36), 1.36), (0.09, 0.012, 0.03), amber, 0.005))
        for x_ in (-0.7, 0.0, 0.7): both(box('marker', (x_, sideY(x_, 0.8), 0.8), (0.08, 0.012, 0.03), amber, 0.005))
        for k in range(-2, 3): high.append(box('roof lamp', (noseX(abs(k) * 0.4, 3.0) - 0.004, k * 0.4, 3.0), (0.02, 0.1, 0.035), amber, 0.008))
    else:
        LOOKS, side_top = FORM['look'], lambda x_: belt(x_)
        span = lambda lo, hi, at: (SILL + lo * (belt(at) - SILL), SILL + hi * (belt(at) - SILL))
        if WHO == 'limo':  # handles that lie flush in the doors, a bright line along the sill
            for d in FORM['doors']:
                hx, hz = d['back'] + 0.15, belt(d['back']) - 0.13; hy = sideY(hx, hz)
                both(box('cup', (hx, hy - 0.002, hz), (0.2, 0.01, 0.034), gloss, 0.014)); both(box('handle', (hx, hy + 0.0, hz), (0.19, 0.01, 0.024), silver, 0.008))
            for k in range(20):
                a = FORM['axles'][1] + FORM['wheel']['arch'] + 0.05; b = FORM['axles'][0] - FORM['wheel']['arch'] - 0.05; m = a + (b - a) * (k + 0.5) / 20
                both(box('line', (m, sideY(m, SILL + 0.105), SILL + 0.105), ((b - a) / 20 + 0.002, 0.012, 0.012), silver, 0.002))
            r = FORM['roof']; top = lambda x_, y_: skin((x_, max(abs(y_), 0.001), 3), (0, 0, -1))[0].z  # a dark glass roof in two panes, follows the bend of the roof piece by piece
            for a, b in ((r['back'] + 0.09, (r['front'] + r['back']) / 2 - 0.02), ((r['front'] + r['back']) / 2 + 0.02, r['front'] - 0.06)):
                h_ = r['halfWidth'] - 0.08; xs, ys_ = np.linspace(a, b, 13), np.linspace(-h_, h_, 15)
                grid_ = [(x_, y_, top(x_, y_) + 0.004) for x_ in xs for y_ in ys_]; o = mesh('pane', grid_, [(i * 15 + j, i * 15 + 15 + j, i * 15 + 16 + j, i * 15 + 1 + j) for i in range(12) for j in range(14)], gloss)
                for q_ in o.data.polygons: q_.use_smooth = True
                high.append(o)
        else:
            for d in FORM['doors']: handle(d['back'] + (0.16 if len(FORM['doors']) == 1 else 0.12), belt(d['back']) - (0.13 if WHO == 'sports' else 0.16))
        if WHO == 'hatch':
            for d in FORM['doors']:
                m, l = (d['front'] + d['back']) / 2, d['front'] - d['back'] - 0.08 - (0.12 if d['id'] == 'doorR' else 0); m += 0.06 if d['id'] == 'doorR' else 0
                both(box('strip', (m, sideY(m, 0.5), 0.5), (l, 0.016, 0.038), rubber, 0.007))
        if WHO == 'sports':  # a vent behind the front wheel
            for k in range(4): both(box('vent', (0.94 - k * 0.02, sideY(0.94, 0.42 + k * 0.045), 0.42 + k * 0.045), (0.11, 0.012, 0.02), black, 0.005, (0, 0.25, 0)))
        nose = FORM['halfLength']
        wx = FORM['axles'][0] + FORM['wheel']['arch'] + 0.06; both(box('signal', (wx, sideY(wx, belt(wx) - 0.12), belt(wx) - 0.12), (0.07, 0.012, 0.022), amber, 0.005))
        if 'grille' in LOOKS:
            g = LOOKS['grille']; z0, z1 = span(g['low'], g['high'], nose - 0.02); n = {'suv': 6, 'pickup': 4}.get(WHO, 2)
            opening(g['y'] - 0.01, z0 + 0.008, z1 - 0.008, n, (0, n - 1))
        z0, z1 = span(LOOKS['intake']['low'], LOOKS['split'] - 0.06, nose - 0.02); opening(LOOKS['intake']['y'] - 0.01, z0 + 0.01, z1, 2, (), True)
    bpy.context.view_layer.update()

# Lamps: a housing seen through the lens, with bowl reflectors, bulbs and a turn signal.
lights = []
def lamp(o): lights.append(o); return o
def backing(kind, mat, deep):
    o = gather(lambda k, m: k == kind and m[1] > 0, kind + ' back', {kind: mat}, True)
    for v in o.data.vertices: v.co.x -= math.copysign(deep, v.co.x)
    return lamp(o)
shell = Mat('shell', (0.07, 0.07, 0.075), 0.25, 0.4)
backing('lamp', shell, 0.05); backing('tail', deep, 0.05)
def bowl(x, y, z, r, mat, core, way=1):
    lamp(lathe('bowl', [(r * math.sin(a), way * (0.012 - 0.6 * r * math.cos(a))) for a in np.linspace(0.12, math.pi / 2, 14)] + [(r * 1.1, way * 0.014), (r * 1.13, way * -0.01)], 56, mat, 'x', (x, y, z)))
    lamp(lathe('core', [(0, way * -0.1 * r), (r * 0.16, way * -0.2 * r), (r * 0.2, way * -0.6 * r)], 24, core, 'x', (x, y, z)))
if SEDAN:
    bowl(noseX(0.5, 0.63) - 0.014, 0.505, 0.632, 0.047, chrome, bulb); bowl(noseX(0.6, 0.62) - 0.014, 0.602, 0.626, 0.041, chrome, bulb)
    lamp(box('signal', (noseX(0.675, 0.62) - 0.02, 0.678, 0.615), (0.02, 0.032, 0.085), amber, 0.006))
    for k in range(7): lamp(box('rib', (noseX(0.675, 0.62) - 0.012, 0.678, 0.58 + k * 0.012), (0.012, 0.03, 0.003), amber, 0.001))
    lamp(box('brow', (noseX(0.56, 0.63) - 0.03, 0.56, 0.574), (0.01, 0.24, 0.006), bulb, 0.002))
    for i in range(2): bowl(tailX(0.52, 0.8) + 0.012, 0.515 + i * 0.088, 0.812, 0.036, red, Mat('stop %d' % i, (1, 0.12, 0.06), 0.3, 0, 0.8), -1)
    for k in range(12): lamp(box('rib', (tailX(0.58, 0.8) + 0.012, 0.462 + k * 0.021, 0.728), (0.012, 0.016, 0.05), white if 4 <= k < 8 else red, 0.004))
    lamp(box('band', (tailX(0.58, 0.77) + 0.006, 0.575, 0.765), (0.012, 0.26, 0.007), chrome, 0.002))
    lamp(box('turn', (tailX(0.68, 0.81) + 0.02, 0.685, 0.812), (0.02, 0.045, 0.07), amber, 0.008))
else:
    # Each lamp fills its own window: two bowls and a turn signal at the outer end.
    (x0, y0, z0), (x1, y1, z1) = bounds('lamp'); zc, tall, wide = (z0 + z1) / 2, z1 - z0, y1 - y0
    rr = min(tall * 0.42, wide * 0.19)
    def front(y_, zz):
        try: return noseX(y_, zz)
        except AssertionError: return x1
    if WHO == 'limo':  # three small lenses under a line of light
        for f_ in (0.2, 0.42, 0.64): bowl(front(y0 + wide * f_, z0 + tall * 0.4) - 0.014, y0 + wide * f_, z0 + tall * 0.4, tall * 0.25, chrome, bulb)
        for k in range(24): f_ = 0.06 + k * 0.038; lamp(box('line', (front(y0 + wide * f_, z1 - 0.016) - 0.012, y0 + wide * f_, z1 - 0.018), (0.012, wide * 0.04, 0.012), bulb, 0.001))
    else:
      for f_, q_ in ((0.24, 1), (0.6, 0.92)): bowl(front(y0 + wide * f_, zc) - 0.014, y0 + wide * f_, zc, rr * q_, chrome, bulb)
    ys = y0 + wide * 0.88
    lamp(box('signal', (front(ys, zc) - 0.02, ys, zc), (0.03, wide * 0.14, tall * 0.8), amber, 0.006))
    if WHO != 'limo': lamp(box('brow', (front(y0 + wide * 0.4, z0 + 0.012) - 0.02, y0 + wide * 0.42, z0 + 0.012), (0.012, wide * 0.72, 0.007), bulb, 0.002))
    (x0, y0, z0), (x1, y1, z1) = bounds('tail'); wide, tall = y1 - y0, z1 - z0
    def back(y_, zz):
        try: return tailX(y_, zz)
        except AssertionError: return x0
    stop = Mat('stop', (1, 0.12, 0.06), 0.3, 0, 0.8)
    if WHO == 'limo':  # one band of light from side to side, the turn signal at its end
        for k in range(48):
            f_ = 0.01 + k * 0.02
            lamp(box('band', (back(y0 + wide * f_, z0 + tall * 0.62) + 0.012, y0 + wide * f_, z0 + tall * 0.62), (0.014, wide * 0.021, tall * 0.2), stop, 0.001))
            lamp(box('low', (back(y0 + wide * f_, z0 + tall * 0.28) + 0.012, y0 + wide * f_, z0 + tall * 0.28), (0.014, wide * 0.012, tall * 0.24), amber if k > 40 else white if 30 < k < 36 else red, 0.001))
        for k in range(-8, 9):  # and on across the middle, where the lamp itself ends
            y_ = k * 0.0094
            for f_, m_ in ((0.62, stop), (0.28, red)): high.append(box('band', (tailX(max(abs(y_), 0.001), z0 + tall * f_), y_, z0 + tall * f_), (0.008, 0.0096, tall * 0.2), m_, 0.0005))
    elif tall > wide * 0.9:  # upright: one above the other
        rr = min(wide * 0.36, tall * 0.13)
        for f_, mats_ in ((0.8, red), (0.55, red)): bowl(back(y0 + wide * 0.45, z0 + tall * f_) + 0.012, y0 + wide * 0.45, z0 + tall * f_, rr, mats_, stop, -1)
        lamp(box('turn', (back(y0 + wide * 0.45, z0 + tall * 0.32) + 0.012, y0 + wide * 0.45, z0 + tall * 0.32), (0.02, wide * 0.7, tall * 0.12), amber, 0.008))
        for k in range(8): lamp(box('rib', (back(y0 + wide * 0.45, z0 + tall * 0.14) + 0.012, y0 + wide * (0.14 + k * 0.09), z0 + tall * 0.14), (0.012, 0.012, tall * 0.13), white, 0.003))
    else:
        rr = min(tall * 0.4, wide * 0.16)
        for f_ in (0.2, 0.5): bowl(back(y0 + wide * f_, (z0 + z1) / 2) + 0.012, y0 + wide * f_, (z0 + z1) / 2, rr, red, stop, -1)
        lamp(box('turn', (back(y0 + wide * 0.86, (z0 + z1) / 2) + 0.016, y0 + wide * 0.86, (z0 + z1) / 2), (0.02, wide * 0.16, tall * 0.7), amber, 0.008))
        for k in range(5): lamp(box('rib', (back(y0 + wide * 0.7, (z0 + z1) / 2) + 0.012, y0 + wide * (0.66 + k * 0.025), (z0 + z1) / 2), (0.012, wide * 0.014, tall * 0.6), white, 0.003))

# Number plate.
pz = (bounds('plate')[0][2] + bounds('plate')[1][2]) / 2 - (0 if not SEDAN else (bounds('plate')[0][2] + bounds('plate')[1][2]) / 2 - 0.527); px = tailX(0, pz)
high.append(text('number', 'CRUMPL 56', 0.08, (px - 0.0006, 0, pz - 0.001), (math.pi / 2, 0, -math.pi / 2), ink))
for s in (-1, 1):
    for zz in (pz - 0.068, pz + 0.068): high.append(box('edge', (px - 0.0004, 0, zz), (0.003, 0.516, 0.003), ink, 0.001))
    high.append(box('edge', (px - 0.0004, s * 0.257, pz), (0.003, 0.003, 0.138), ink, 0.001))
    high.append(lathe('bolt', [(0, -0.004), (0.006, -0.003), (0.007, 0.001)], 16, silver, 'x', (px, s * 0.235, pz)))

# ---- bake the outside
q = {1: 0.25, 2: 1, 3: 3}[QUALITY]
everything = [join(high + lights)]
if '--wheels' not in sys.argv:
    color = bake('DIFFUSE', target, SIZE, everything, 4, passes={'COLOR'})
    rough = bake('ROUGHNESS', target, SIZE, everything, 4)
    normal = bake('NORMAL', target, SIZE, everything, 8, fill=(0.5, 0.5, 1, 1))
    ao = bake('AO', target, SIZE, everything, int(96 * q))
    glow = bake('COMBINED', target, SIZE, everything, int(96 * q), passes={'DIRECT', 'INDIRECT', 'DIFFUSE', 'GLOSSY', 'EMIT'})

    # Which pixels belong to the lamps and to metal parts, whose plain colour bakes black.
    owner = Image.new('L', SIZE); from_draw = __import__('PIL.ImageDraw', fromlist=['x']).Draw(owner)
    for m in meshes:
        if m['kind'] in ('lamp', 'tail'):
            pts = [(m['uv'][i] * SIZE[0], (1 - m['uv'][i + 1]) * SIZE[1]) for i in range(0, len(m['uv']), 2)]
            for t in range(0, len(m['idx']), 3): from_draw.polygon([pts[i] for i in m['idx'][t:t + 3]], fill=255)
    lampmask = np.array(owner.filter(__import__('PIL.ImageFilter', fromlist=['x']).MaxFilter(9)))[..., None] / 255
    color = np.where(lampmask > 0.5, np.clip(glow, 0, 1), color)
    # The car's colour goes on the paint only. That is marked in the picture's transparency: 1 = paint, 0.6 = keeps its own colour.
    def plain(name, v):
        m = Mat(name); e = m.node('ShaderNodeEmission'); e.inputs[0].default_value = (v, v, v, 1); m.link(e.outputs[0], m.t.nodes['Material Output'].inputs[0]); return m.m
    yes, no, mats = plain('yes', 1), plain('no', 0), everything[0].data.materials
    for i in range(len(mats)): mats[i] = yes if mats[i].name in ('paint', 'black') else no
    painted = bake('EMIT', target, SIZE, everything, 4, fill=(1, 1, 1, 1))
    save(f'{PREFIX}-color.webp', np.concatenate([srgb(np.clip(color[..., :3], 0, 1)), 0.6 + 0.4 * np.clip(painted[..., :1], 0, 1)], -1), 84, 4)

    # Scratches: where the metal is crumpled, paint comes off along these first.
    scratch = Mat('scratch')
    lines = scratch.noise(26, 9, (1, 1, 1)); fine = scratch.noise(70, 5, (0.25, 1, 1.6))
    ridge = scratch.math('SUBTRACT', 1, scratch.math('MULTIPLY', scratch.math('ABSOLUTE', scratch.math('SUBTRACT', lines, 0.5)), 5))
    mix = scratch.math('ADD', scratch.math('MULTIPLY', ridge, 0.65), scratch.math('MULTIPLY', scratch.ramp(fine, 0.35, 0.7), 0.35))
    e = scratch.node('ShaderNodeEmission'); scratch.link(mix, e.inputs[0]); scratch.link(e.outputs[0], scratch.t.nodes['Material Output'].inputs[0])
    for i in range(len(target.data.materials)): target.data.materials[i] = scratch.m
    for o in everything: o.hide_render = True
    worn = bake('EMIT', target, SIZE, None, 4)
    ao[..., :3] = np.where(ao[..., 3:] > 0, ao[..., :3], 1); rough[..., :3] = np.where(rough[..., 3:] > 0, rough[..., :3], 0.5)
    save(f'{PREFIX}-surface.webp', np.stack([ao[..., 0], rough[..., 1], np.clip(worn[..., 0], 0, 1)], -1), 80)
    save(f'{PREFIX}-normal.webp', normal, 86)

# ---- soft shadows for everything inside, one value per point
for o in everything + [target]: o.hide_render = False
target.hide_render = True
look = {'ao': []}
for m in meshes:
    if m['kind'] in SHEET or m['kind'] in ('glass', 'seam'): look['ao'].append([]); continue
    p = np.array(m['pos']).reshape(-1, 3)
    o = mesh('inside', p.tolist(), np.array(m['idx']).reshape(-1, 3).tolist(), Mat('inside'))
    o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color_index = 0
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    o.location = (0, 0, 0); scene.cycles.samples = int(64 * q)
    scene.world.light_settings.distance = 0.6
    rest.hide_render = True
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    a = np.empty(len(p) * 4, np.float32); o.data.color_attributes['ao'].data.foreach_get('color', a)
    look['ao'].append([int(v) for v in np.clip(a[::4] * 100, 0, 100)])
    # Leave it standing: the next piece should be shaded by it too.
print('inside shaded', flush=True)
if not SEDAN:
    json.dump(look, open(os.path.join(ROOT, f'cars/{WHO}.look.json'), 'w'), separators=(',', ':'))
    sys.exit()
for o in list(scene.objects): o.hide_render = True


# ---- repeating pictures: seat cloth, and the grain of plastic and cast metal
def sheet(name, size, mat, metres=0.32):
    o = mesh(name, [(0, 0, 0), (metres, 0, 0), (metres, metres, 0), (0, metres, 0)], [(0, 1, 2, 3)], mat)
    o.data.uv_layers.new(name='uv').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); return o
T = 0.32
cloth = Mat('cloth', (0.05, 0.05, 0.055), 0.95)
x, y, z = cloth.xyz()
n = 40; tau = 2 * math.pi
warp = cloth.math('SINE', cloth.math('MULTIPLY', x, tau * n / T)); weft = cloth.math('SINE', cloth.math('MULTIPLY', y, tau * n / T))
over = cloth.math('MULTIPLY', warp, weft)
rib = cloth.math('ABSOLUTE', cloth.math('SINE', cloth.math('MULTIPLY', x, math.pi * 4 / T)))           # stitched channels, four per picture
seam = cloth.ramp(rib, 0.0, 0.35)
cloth.link(cloth.mix(cloth.math('MULTIPLY', seam, cloth.ramp(over, -1, 1)), (0.045, 0.045, 0.05), (0.15, 0.145, 0.14)), cloth.b.inputs['Base Color'])
cloth.bump(cloth.math('ADD', seam, cloth.math('MULTIPLY', over, 0.12)), 0.012)
c = sheet('cloth', None, cloth)
save('cloth-color.webp', srgb(bake('DIFFUSE', c, (512, 512), None, 8, passes={'COLOR'})), 80); save('cloth-normal.webp', bake('NORMAL', c, (512, 512), None, 8), 84)
c.hide_render = True
grain = Mat('grain')  # noise on a torus in four dimensions repeats without a seam
x, y, z = grain.xyz(); R = 1.1
ring = grain.node('ShaderNodeCombineXYZ')
ang = [grain.math('MULTIPLY', c_, tau / T) for c_ in (x, y)]
for i, v in enumerate((grain.math('COSINE', ang[0]), grain.math('SINE', ang[0]), grain.math('COSINE', ang[1]))): grain.link(grain.math('MULTIPLY', v, R), ring.inputs[i])
tex = grain.node('ShaderNodeTexNoise', noise_dimensions='4D'); tex.inputs['Scale'].default_value = 14; tex.inputs['Detail'].default_value = 5
grain.link(ring.outputs[0], tex.inputs['Vector']); grain.link(grain.math('MULTIPLY', grain.math('SINE', ang[1]), R), tex.inputs['W'])
grain.bump(tex.outputs[0], 0.006)
g = sheet('grain', None, grain); save('grain-normal.webp', bake('NORMAL', g, (512, 512), None, 8), 80); g.hide_render = True

# ---- tire: tread blocks and side wall modelled flat, a quarter of the way round, then wrapped around the wheel
RADIUS, WIDTH, RIM = 0.31, 0.2, 0.212
LENGTH, WALL = RADIUS * math.pi / 2, RADIUS - RIM
SPAN = WIDTH + 2 * WALL
tire = Mat('tire', (0.018, 0.018, 0.019), 0.82)
dust = tire.ramp(tire.noise(24, 6), 0.45, 0.75); tire.link(tire.mix(dust, (0.016, 0.016, 0.017), (0.036, 0.034, 0.031)), tire.b.inputs['Base Color'])
flat = mesh('tire flat', [(0, 0, 0), (LENGTH, 0, 0), (LENGTH, SPAN, 0), (0, SPAN, 0)], [(0, 1, 2, 3)], Mat('t tire'))
flat.data.uv_layers.new(name='uv').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
rubbers = [mesh('ground', [(-0.1, -0.1, -0.007), (LENGTH + 0.1, -0.1, -0.007), (LENGTH + 0.1, SPAN + 0.1, -0.007), (-0.1, SPAN + 0.1, -0.007)], [(0, 1, 2, 3)], tire)]
blocks, mid = 18, SPAN / 2
for i in range(-1, blocks + 1):
    u = (i + 0.5) * LENGTH / blocks
    for lane, wide, lean in ((0, 0.034, 0), (0.043, 0.036, 0.4), (-0.043, 0.036, -0.4), (0.086, 0.034, 0.12), (-0.086, 0.034, -0.12)):
        shift = LENGTH / blocks / 2 if lane in (0.043, -0.043) else 0
        rubbers.append(box('block', (u + shift, mid + lane, -0.005), (LENGTH / blocks * 0.8, wide, 0.01), tire, 0.0015, (0, 0, lean)))
for s in (0, 1):
    edge = lambda d: d if s == 0 else SPAN - d
    rubbers.append(box('wall', (LENGTH / 2, edge(WALL / 2), -0.0065), (LENGTH + 0.2, WALL - 0.004, 0.007), tire, 0.002))
    for d in (0.012, 0.018, 0.08): rubbers.append(box('ring', (LENGTH / 2, edge(d), -0.002), (LENGTH + 0.2, 0.002, 0.004), tire, 0.0008))
    for i in range(-1, 61): rubbers.append(box('tick', ((i + 0.5) * LENGTH / 60, edge(0.088), -0.003), (0.0025, 0.012, 0.004), tire, 0.0008))
    w = text('word', 'NODE & BEAM', 0.026, (LENGTH * 0.3, edge(0.046), -0.003), (0, 0, 0 if s else math.pi), tire, 0.002); rubbers.append(w)
    rubbers.append(text('size', '205/60 R16', 0.017, (LENGTH * 0.78, edge(0.046), -0.003), (0, 0, 0 if s else math.pi), tire, 0.002))
TS = (768, 640)
rubbers = [join(rubbers)]
tn = bake('NORMAL', flat, TS, rubbers, 8, 0.01, 0.04); tc = bake('DIFFUSE', flat, TS, rubbers, 4, 0.01, 0.04, passes={'COLOR'}); ta = bake('AO', flat, TS, rubbers, int(64 * q), 0.01, 0.04)
save('tire-color.webp', srgb(np.clip(tc[..., :3] * (0.25 + 0.75 * ta[..., :3]), 0, 1)), 82); save('tire-normal.webp', tn, 84)
for o in rubbers + [flat]: o.hide_render = True

# ---- alloy wheel, modelled in full. The outside of the wheel looks along +y.
alloy, disc, cap, inner = Mat('alloy'), Mat('disc'), Mat('cap'), Mat('inner')
barrel = lathe('barrel', [(0.216, 0.088), (0.219, 0.094), (0.214, 0.099), (0.206, 0.096), (0.2, 0.086), (0.196, 0.06), (0.186, 0.02), (0.18, -0.07), (0.205, -0.092), (0.216, -0.094)], 60, alloy, 'y')
pieces = [(barrel, 'alloy')]
spokes = bmesh.new()
for k in range(5):
    for s in (-1, 1):
        ring = []
        for r, half, off, face, deep in ((0.034, 0.013, 0.012, 0.062, 0.03), (0.09, 0.0115, 0.017, 0.074, 0.03), (0.15, 0.011, 0.027, 0.084, 0.028), (0.204, 0.015, 0.04, 0.09, 0.026)):
            a = 2 * math.pi * k / 5; pts = []
            for w, h in ((-half, face - deep), (-half, face - 0.004), (-half + 0.004, face), (half - 0.004, face), (half, face - 0.004), (half, face - deep)):
                u, v = s * off + w, r
                pts.append(spokes.verts.new((v * math.sin(a) + u * math.cos(a), h, v * math.cos(a) - u * math.sin(a))))
            ring.append(pts)
        for p, n_ in zip(ring, ring[1:]):
            for i in range(6): spokes.faces.new((p[i], p[(i + 1) % 6], n_[(i + 1) % 6], n_[i]))
bmesh.ops.recalc_face_normals(spokes, faces=spokes.faces)
me = bpy.data.meshes.new('spokes'); spokes.to_mesh(me); me.materials.append(alloy.m)
so = bpy.data.objects.new('spokes', me); scene.collection.objects.link(so); pieces.append((so, 'alloy'))
pieces.append((lathe('hub', [(0.0, 0.07), (0.024, 0.07), (0.027, 0.067), (0.03, 0.064), (0.058, 0.066), (0.063, 0.06), (0.064, 0.03)], 40, cap, 'y'), 'alloy'))
for k in range(5):
    a = 2 * math.pi * (k + 0.5) / 5
    pieces.append((lathe('nut', [(0, 0.074), (0.005, 0.074), (0.0075, 0.071), (0.0075, 0.06)], 6, cap, 'y', (0.044 * math.sin(a), 0, 0.044 * math.cos(a))), 'dark'))
pieces.append((lathe('disc', [(0.05, 0.022), (0.075, 0.022), (0.077, 0.012), (0.142, 0.012), (0.145, 0.008), (0.145, -0.008), (0.05, -0.008)], 48, disc, 'y'), 'steel'))
pieces.append((box('caliper', (0.125, 0.0, 0.03), (0.05, 0.05, 0.12), disc, 0.01), 'dark'))
pieces.append((lathe('back', [(0.0, -0.03), (0.182, -0.03)], 40, inner, 'y'), 'dark'))
for o in [p[0] for p in pieces]: o.hide_render = False
scene.world.light_settings.distance = 0.12
wheel = {}
for o, kind in pieces:
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world)
    s = bpy.data.objects.new('final', me); scene.collection.objects.link(s); o.hide_render = True
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.triangulate(b, faces=b.faces); b.to_mesh(me); b.free()
    me.set_sharp_from_angle(angle=math.radians(38))
    for p in me.polygons: p.use_smooth = True
    s['kind'] = kind; pieces[pieces.index((o, kind))] = (s, kind)
for s, kind in pieces:
    me = s.data; me.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color_index = 0
    bpy.ops.object.select_all(action='DESELECT'); s.select_set(True); bpy.context.view_layer.objects.active = s
    scene.cycles.samples = int(96 * q); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    g = wheel.setdefault(kind, {'pos': [], 'normal': [], 'ao': [], 'idx': [], 'seen': {}})
    shade = {}
    for loop in me.loops: shade.setdefault(loop.vertex_index, []).append(me.color_attributes['ao'].data[loop.index].color[0])
    for loop in me.loops:
        co, no = me.vertices[loop.vertex_index].co, me.corner_normals[loop.index].vector
        a = round(sum(shade[loop.vertex_index]) / len(shade[loop.vertex_index]) * 100)
        key = (*[round(c * 1e4) for c in co], *[round(c * 100) for c in no])
        if key not in g['seen']: g['seen'][key] = len(g['ao']); g['pos'] += key[:3]; g['normal'] += key[3:]; g['ao'].append(a)
        g['idx'].append(g['seen'][key])
look['wheel'] = {k: {n: v[n] for n in ('pos', 'normal', 'ao', 'idx')} for k, v in wheel.items()}
print('wheel', {k: len(v['idx']) // 3 for k, v in wheel.items()}, 'triangles', flush=True)
json.dump(look, open(os.path.join(ROOT, 'cars/look.json'), 'w'), separators=(',', ':'))
print('look.json', os.path.getsize(os.path.join(ROOT, 'cars/look.json')) // 1024, 'KB')
