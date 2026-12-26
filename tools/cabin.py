"""Paints the picture sheet of the interiors: seats, doors, dashboard, dials, steering wheel, sun visor, bunk. One sheet for all vehicles.

    python3 tools/cabin.py        (needs numpy and Pillow, no Blender)

Every region is painted twice: its colors, and how high the surface stands there, from which the relief is worked out.
Writes web/src/textures/cabin-color.webp and cabin-normal.webp. web/src/garage/sheet.ts says where each region lies.
"""
import json, math, os, re
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SHEET = json.loads(re.search(r'SHEET: .*?= (\{.*?\n\})', open(os.path.join(ROOT, 'web/src/garage/sheet.ts')).read(), re.S).group(1))
W, H, K = 2048, 1024, 2                                    # painted at twice the size, then made smaller: smooth edges
rng = np.random.default_rng(5)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
color, height = np.zeros((H * K, W * K, 3), np.float32), np.zeros((H * K, W * K), np.float32)

def soft(n, blur):
    """Smooth random relief, -1 to 1."""
    a = Image.fromarray((rng.random(n) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(a, np.float32); return (a - a.mean()) / (np.abs(a - a.mean()).max() + 1e-6)

class Region:
    """Drawn in units of the finished picture. `h` is the height, in pixels."""
    def __init__(self, name, base, grain=0.25, blur=1.2, tone=0.05):
        self.x, self.y, self.w, self.h_ = SHEET[name]
        self.size = (self.w * K, self.h_ * K); n = self.size[::-1]
        self.c = Image.new('RGB', self.size, base); self.h = np.zeros(n, np.float32)
        self.grain, self.blur, self.tone = grain, blur, tone
    def area(self, pts):
        m = Image.new('L', self.size); ImageDraw.Draw(m).polygon([(x * K, y * K) for x, y in pts], fill=255); return m
    def rect(self, x0, y0, x1, y1, r=0):
        m = Image.new('L', self.size); ImageDraw.Draw(m).rounded_rectangle([x0 * K, y0 * K, x1 * K, y1 * K], r * K, fill=255); return m
    def fill(self, mask, col, up=0, edge=1.5):
        if col: self.c.paste(rgb(col), mask=mask)
        if up: self.h += np.asarray(mask.filter(ImageFilter.GaussianBlur(edge * K)), np.float32) / 255 * up
        return self
    def line(self, pts, col, wide=1.5, up=0, dash=0, edge=0.7):
        m = Image.new('L', self.size); d = ImageDraw.Draw(m)
        if dash:                                           # stitches
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                l = math.hypot(x1 - x0, y1 - y0); n = max(1, round(l / dash))
                for i in range(n):
                    a, b = i / n, (i + 0.6) / n
                    d.line([(x0 + (x1 - x0) * a) * K, (y0 + (y1 - y0) * a) * K, (x0 + (x1 - x0) * b) * K, (y0 + (y1 - y0) * b) * K], fill=255, width=max(1, round(wide * K)))
        else: d.line([(x * K, y * K) for x, y in pts], fill=255, width=max(1, round(wide * K)), joint='curve')
        return self.fill(m, col, up, edge)
    def seam(self, pts, thread=None, off=4, deep=2.4):
        """A groove between two panels, with a row of stitches beside it."""
        self.line(pts, None, 2.2, -deep, edge=1.4); self.c.paste((12, 12, 13), mask=self.stroke(pts, 1.1))
        if thread: self.line([(x + off, y) if abs(pts[0][0] - pts[-1][0]) < abs(pts[0][1] - pts[-1][1]) else (x, y + off) for x, y in pts], thread, 1.3, 0.8, dash=5)
        return self
    def stroke(self, pts, wide):
        m = Image.new('L', self.size); ImageDraw.Draw(m).line([(x * K, y * K) for x, y in pts], fill=170, width=round(wide * K), joint='curve'); return m
    def text(self, x, y, s, size, col, up=0, anchor='mm'):
        m = Image.new('L', self.size); ImageDraw.Draw(m).text((x * K, y * K), s, font=ImageFont.truetype(FONT, round(size * K)), fill=255, anchor=anchor)
        return self.fill(m, col, up, 0.4)
    def weave(self, mask, step=4, up=0.5, tone=0.09):
        yy, xx = np.mgrid[:self.size[1], :self.size[0]] / K
        w = np.where((np.floor(xx / step) + np.floor(yy / step)) % 2 > 0, np.sin(xx * 2 * math.pi / step), np.sin(yy * 2 * math.pi / step)); f = np.asarray(mask, np.float32) / 255
        self.h += w * f * up; self.shade(1 + tone * w * f)
    def shade(self, f): self.c = Image.fromarray(np.clip(np.asarray(self.c, np.float32) * f[..., None], 0, 255).astype(np.uint8))
    def done(self):
        n = self.size[::-1]; fine, broad = soft(n, self.blur * K), soft(n, 14 * K)
        self.shade(1 + self.tone * (fine + broad))
        s = (slice(self.y * K, (self.y + self.h_) * K), slice(self.x * K, (self.x + self.w) * K))
        color[s] = np.asarray(self.c, np.float32); height[s] = self.h + fine * self.grain
        # relief also shows as soft shadow in the grooves, for simple graphics that have no relief
        level = Image.fromarray(np.clip(self.h * 8 + 128, 0, 255).astype(np.uint8)); low = self.h - (np.asarray(level.filter(ImageFilter.GaussianBlur(3 * K)), np.float32) - 127.5) / 8
        color[s] *= np.clip(1 + low * 0.10, 0.6, 1.12)[..., None]

# ---- seats: the upper 288 rows are the backrest, the lower 224 the cushion. The outer quarter on each side is the bolster.
SEATS = {'sedan': ('#474b52', '#7d838c', '#a9afb8'), 'sports': ('#2b2b2e', '#8c2226', '#d8393c'), 'hatch': ('#33363a', '#59616a', '#37a6a0'), 'suv': ('#7d5b3e', '#a07a55', '#d9bd96'), 'truck': ('#2c3440', '#46566e', '#d9a441')}
for who, (side, mid, thread) in SEATS.items():
    s = Region('seat ' + who, rgb(side), 0.28 if who in ('sports', 'suv') else 0.12, 1.5 if who in ('sports', 'suv') else 0.6)
    for top, tall in ((0, 288), (288, 224)):
        a, b = 58, 198
        insert = s.area([(a + 6, top + 20), (b - 6, top + 20), (b, top + tall * 0.5), (b - 4, top + tall - 16), (a + 4, top + tall - 16), (a, top + tall * 0.5)])
        s.fill(insert, mid, 1.5, 3)
        y0, y1 = top + 20, top + tall - 16
        if who == 'sedan':
            s.weave(insert, 4)
            for y in np.arange(y0 + 34, y1 - 14, 34): s.line([(a + 4, y), (b - 4, y)], None, 3, -2.6, edge=2.4)
        if who == 'sports':                                # diamond quilting
            for k in range(-12, 13):
                for way in (1, -1):
                    m = s.stroke([(128 + k * 28 - 300 * way, top + tall / 2 - 300), (128 + k * 28 + 300 * way, top + tall / 2 + 300)], 2.4)
                    m = Image.fromarray(np.minimum(np.asarray(m), np.asarray(insert))); s.fill(m, None, -4, 2)
                    t = Image.fromarray(np.minimum(np.asarray(s.stroke([(128 + k * 28 - 300 * way, top + tall / 2 - 300), (128 + k * 28 + 300 * way, top + tall / 2 + 300)], 0.9)), np.asarray(insert))); s.fill(t, '#5a1417')
        if who == 'hatch':
            s.weave(insert, 5, 0.6, 0.12)
            for i, x in enumerate((78, 92, 102, 154, 164, 178)): s.fill(Image.fromarray(np.minimum(np.asarray(s.rect(x - (3 if i in (0, 5) else 1.2), top, x + (3 if i in (0, 5) else 1.2), top + tall)), np.asarray(insert))), thread if i in (0, 5) else '#8b949c', 0.4)
        if who == 'suv':                                   # perforated leather
            d = ImageDraw.Draw(s.c); pit = Image.new('L', s.size); e = ImageDraw.Draw(pit)
            for j, y in enumerate(np.arange(y0 + 10, y1 - 8, 6)):
                if abs((y - y0) % 62 - 31) > 26: continue
                for x in np.arange(a + 14 + (j % 2) * 3, b - 12, 6):
                    q = [(x - 0.9) * K, (y - 0.9) * K, (x + 0.9) * K, (y + 0.9) * K]; d.ellipse(q, fill=(58, 40, 26)); e.ellipse(q, fill=255)
            s.fill(pit, None, -1.6, 0.4)
            for y in np.arange(y0 + 62, y1 - 20, 62): s.seam([(a + 4, y), (b - 4, y)], thread)
        if who == 'truck':
            s.weave(insert, 6, 0.5, 0.1)
            for j, y in enumerate(np.arange(y0 + 14, y1 - 8, 22)):
                for x in np.arange(a + 16 + (j % 2) * 11, b - 10, 22): s.fill(s.area([(x, y - 5), (x + 5, y), (x, y + 5), (x - 5, y)]), '#6f86a8' if (j + int(x)) % 3 else thread, 0.5, 0.6)
        for x, off in ((a, -5), (b, 5)):
            c = [(x + (3 if x == a else -3), y0), (x, top + tall * 0.5), (x + (2 if x == a else -2), y1)]; s.seam(c, thread, off)
        s.seam([(a, y0), (b, y0)], thread, -5); s.seam([(a, y1), (b, y1)], thread, 5)
        for x in (20, 236): s.line([(x, top + 6), (x, top + tall - 6)], None, 3, -2, edge=3)
    s.done()
    p = Region('plain ' + who, rgb(side), 0.3, 1.4); p.done()

# ---- small pieces of plain material
Region('plastic', rgb('#2a2b2e'), 0.35, 1.0).done(); Region('soft', rgb('#36383c'), 0.55, 1.7).done(); Region('metal', rgb('#a4a8ac'), 0.05, 0.6, 0.03).done()

# ---- the middle of the steering wheel, and the leather around the rim with its seam on the inside
s = Region('hub', rgb('#26272a'), 0.3, 1.2)
s.fill(s.rect(14, 14, 242, 242, 60), '#2f3134', 3, 4); s.seam([(40, 178), (216, 178)], None); s.seam([(70, 178), (92, 236)], None); s.seam([(186, 178), (164, 236)], None)
ring = Image.new('L', s.size); d = ImageDraw.Draw(ring); d.ellipse([98 * K, 74 * K, 158 * K, 134 * K], outline=255, width=5 * K); s.fill(ring, '#c8ccd0', 2, 0.8)
s.fill(s.area([(128, 82), (146, 122), (128, 112), (110, 122)]), '#c8ccd0', 2, 0.8); s.text(128, 156, 'AIRBAG', 9, '#6c7076', -0.6)
for x in (34, 222):
    for i, t in enumerate(('+', '–', 'OK')): s.fill(s.rect(x - 13, 62 + i * 32, x + 13, 86 + i * 32, 5), '#1b1c1e', 1.6, 1); s.text(x, 73 + i * 32, t, 12 if i < 2 else 8, '#c9cdd2')
s.done()
s = Region('rim', rgb('#242528'), 0.3, 1.3)
s.line([(0, 34), (1536, 34)], None, 2, -2.5, edge=1.2)
for x in range(4, 1536, 8): s.line([(x, 31), (x + 4, 37)], '#7a7d82', 1.3, 0.8)
for x in (384, 1152): s.line([(x, 0), (x, 40)], None, 2, -2.5, edge=1)
s.done()

# ---- sun visor: cloth with a sewn edge, a mirror under a flap, and the label
s = Region('visor', rgb('#a7a49c'), 0.35, 0.9); s.weave(s.rect(0, 0, 256, 128), 3, 0.25, 0.03)
s.line([(9, 9), (247, 9), (247, 119), (9, 119), (9, 9)], '#8b887f', 1.4, -1.8); s.line([(13, 13), (243, 13), (243, 115), (13, 115), (13, 13)], '#c9c6be', 1.2, 0.5, dash=5)
s.fill(s.rect(84, 34, 172, 98, 6), '#8f8c84', 2.4, 1.2); s.fill(s.rect(118, 88, 138, 94, 2), '#6f6c65', -1)
s.fill(s.rect(190, 36, 236, 92, 2), '#e9e6da'); s.fill(s.rect(190, 36, 236, 48, 2), '#e8b21a'); s.text(213, 42.5, 'WARNING', 6.5, '#1a1a1a')
for i in range(6): s.line([(194, 55 + i * 6), (230 - (i % 3) * 5, 55 + i * 6)], '#55534d', 1.4)
s.done()

s = Region('bunk', rgb('#5a6474'), 0.12, 0.7); s.weave(s.rect(0, 0, 256, 128), 5, 0.4, 0.08)
for x in range(0, 257, 32): s.line([(x, 0), (x, 128)], None, 3, -3, edge=3)
for y in range(0, 129, 32): s.line([(0, y), (256, y)], None, 3, -3, edge=3)
s.done()

# ---- between the seats, from the front (top) to the armrest
s = Region('console', rgb('#2a2b2e'), 0.3, 1.0)
s.fill(s.rect(14, 12, 114, 92, 10), '#1d1e20', -2, 1.5); s.line([(20, 18), (108, 18), (108, 86), (20, 86), (20, 18)], '#8d9196', 1.6, 1)
for r in (26, 20, 14): m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([(64 - r) * K, (52 - r) * K, (64 + r) * K, (52 + r) * K], outline=255, width=3 * K); s.fill(m, '#303134', 1.6, 1.2)
for x in (38, 90):
    m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([(x - 21) * K, 112 * K, (x + 21) * K, 154 * K], fill=255); s.fill(m, '#0e0f10', -5, 1.5)
    m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([(x - 21) * K, 112 * K, (x + 21) * K, 154 * K], outline=255, width=2 * K); s.fill(m, '#8d9196', 1)
s.fill(s.rect(8, 168, 120, 252, 10), '#3a3c40', 3, 2.5); s.line([(16, 176), (112, 176), (112, 244), (16, 244), (16, 176)], '#8a8e94', 1.2, 0.5, dash=5)
s.done()

s = Region('mat', rgb('#232427'), 0.8, 0.7, 0.14)
for y in range(18, 112, 10): s.line([(18, y), (110, y)], '#1a1b1d', 4, 2, edge=1)
s.line([(5, 5), (123, 5), (123, 123), (5, 123), (5, 5)], '#4a4d52', 2.5, 1.5); s.done()
s = Region('pedal', rgb('#8f9396'), 0.05, 0.6)
for y in range(16, 120, 20): s.fill(s.rect(12, y, 116, y + 10, 5), '#17181a', 4, 1)
s.done()

# ---- door: from the hinge (right) to the lock (left)
s = Region('door', rgb('#303236'), 0.5, 1.4)
s.fill(s.rect(0, 0, 768, 46), '#3b3d42', 1.6, 2); s.seam([(0, 47), (768, 47)], '#85898f', -6)
s.fill(s.area([(60, 62), (700, 62), (720, 128), (40, 128)]), '#6f747c', 1.6, 3); s.weave(s.area([(60, 62), (700, 62), (720, 128), (40, 128)]), 4)
s.fill(s.area([(30, 136), (600, 136), (640, 166), (30, 166)]), '#25262a', 5, 3)                 # armrest
for i in range(3): s.fill(s.rect(500 + i * 30, 143, 522 + i * 30, 158, 3), '#0f1011', 1.6, 0.8); s.line([(506 + i * 30, 150), (516 + i * 30, 150)], '#9da1a6', 1.4)
s.fill(s.rect(560, 76, 668, 116, 16), '#141517', -4, 2.5); s.fill(s.rect(574, 88, 656, 104, 8), '#c3c7cb', 3, 1.2)  # handle in its hollow
s.fill(s.rect(210, 190, 520, 244, 16), '#191a1c', -5, 3); s.line([(214, 200), (516, 200)], '#3f4247', 5, 3)      # pocket
grille = Image.new('L', s.size); d = ImageDraw.Draw(grille); disc = Image.new('L', s.size); ImageDraw.Draw(disc).ellipse([596 * K, 170 * K, 676 * K, 250 * K], fill=255)
s.fill(disc, '#1c1d1f', 1.5, 1.5)
for j in range(17):
    for i in range(17):
        x, y = 636 + (i - 8) * 4.6 + (j % 2) * 2.3, 210 + (j - 8) * 4.6
        if math.hypot(x - 636, y - 210) < 36: d.ellipse([(x - 1.4) * K, (y - 1.4) * K, (x + 1.4) * K, (y + 1.4) * K], fill=255)
s.fill(grille, '#050505', -2, 0.5); s.done()

# ---- dashboard, as the driver sees it: left end of the car on the left. The dials stand in front of it at the left.
s = Region('dash', rgb('#2e3034'), 0.5, 1.5)
s.fill(s.rect(0, 0, 1536, 40), '#36383c', 0.5); s.seam([(0, 42), (1536, 42)], '#8b8f95', -6)
s.fill(s.rect(0, 122, 1536, 136), '#9aa0a5', 1.6, 1); s.fill(s.rect(0, 127, 1536, 131), '#b9bec2')      # trim strip
def vent(x0, x1):
    s.fill(s.rect(x0, 56, x1, 114, 10), '#8d9297', 2, 1.4); s.fill(s.rect(x0 + 4, 60, x1 - 4, 110, 8), '#0a0b0c', -5, 1.5)
    for y in range(68, 108, 9): s.line([(x0 + 7, y), (x1 - 7, y)], '#33363a', 3.4, 3, edge=0.8)
    s.fill(s.rect((x0 + x1) / 2 - 7, 80, (x0 + x1) / 2 + 7, 92, 3), '#6c7075', 3, 0.8)
for a, b in ((22, 128), (572, 664), (872, 964), (1408, 1514)): vent(a, b)
s.fill(s.rect(672, 50, 864, 188, 8), '#0c0d0f', 4, 2); s.fill(s.rect(680, 58, 856, 172, 3), '#12202b')      # screen with a map
for pts, col, w in (([(680, 140), (730, 120), (760, 128), (856, 84)], '#39566b', 5), ([(720, 58), (738, 110), (730, 172)], '#2b4354', 4), ([(800, 58), (806, 100), (840, 172)], '#2b4354', 4), ([(706, 172), (730, 120), (760, 128), (806, 104), (812, 70)], '#3fa7ff', 3)): s.line(pts, col, w)
s.fill(s.area([(806, 92), (814, 110), (806, 105), (798, 110)]), '#ffffff'); s.fill(s.rect(680, 58, 856, 70), '#0b141b'); s.text(696, 64, '10:24', 7.5, '#dfe7ec'); s.text(838, 64, '18°C', 7.5, '#dfe7ec')
for i in range(6): s.fill(s.rect(684 + i * 29, 176, 706 + i * 29, 184, 2), '#2b2e32', 1)
for x in (700, 768, 836):                                  # heating
    for r, col, up in ((24, '#8d9297', 2), (21, '#1b1c1f', 3), (15, '#2c2e32', 2)):
        m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([(x - r) * K, (226 - r) * K, (x + r) * K, (226 + r) * K], fill=255); s.fill(m, col, up, 0.8)
    s.line([(x, 206), (x, 214)], '#ffffff', 2)
for i, x in enumerate(range(684, 856, 30)): s.fill(s.rect(x, 262, x + 24, 278, 3), '#17181a', 1.6, 0.8); s.line([(x + 6, 270), (x + 18, 270)], '#e36a2a' if i == 2 else '#aeb2b7', 1.6)
s.line([(990, 152), (1386, 152), (1376, 292), (1000, 292), (990, 152)], '#0d0d0e', 2.4, -3)                    # glove box
s.fill(s.rect(1160, 164, 1216, 178, 5), '#17181a', -2, 1); s.fill(s.rect(1166, 168, 1210, 174, 3), '#a9adb1', 2, 0.8); s.text(1310, 100, 'AIRBAG', 10, '#5f6369', -0.6)
s.fill(s.rect(60, 170, 150, 236, 8), '#232427', 2, 1.5)                                                       # light switch
m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([84 * K, 182 * K, 126 * K, 224 * K], fill=255); s.fill(m, '#141517', 3, 1); s.line([(105, 186), (105, 203)], '#e8eaec', 2.4)
s.fill(s.rect(0, 298, 1536, 320), '#1b1c1e'); s.done()

# ---- dials; the needles are separate and turn. A dial runs over 240 degrees, from lower left to lower right.
def dials(name, speeds, step, turns, red, labels):
    s = Region(name, rgb('#0b0c0e'), 0.05, 0.6, 0.02)
    for cx, top, by, unit, warn in ((128, speeds, step, 'km/h', None), (384, turns, labels, 'x1000', red)):
        for r, col in ((88, '#8b9096'), (85, '#101215')): m = Image.new('L', s.size); ImageDraw.Draw(m).ellipse([(cx - r) * K, (96 - r) * K, (cx + r) * K, (96 + r) * K], fill=255); s.fill(m, col, 1, 0.8)
        at = lambda v, r: (cx - r * math.cos(math.radians(-30 + 240 * v / top)), 96 - r * math.sin(math.radians(-30 + 240 * v / top)))
        if warn: s.line([at(warn + (top - warn) * i / 12, 78) for i in range(13)], '#d9302c', 5)
        n = round(top / by); minor = 2 if n > 7 else 5
        for i in range(n * minor + 1): s.line([at(i * by / minor, 82), at(i * by / minor, 70 if i % minor == 0 else 76)], '#f2f4f5' if not warn or i * by / minor < warn else '#ff5a50', 2.4 if i % minor == 0 else 1.2)
        for i in range(0, n + 1, 2 if n > 10 else 1): x, y = at(i * by, 56); s.text(x, y, f'{i * by:g}', 13, '#f2f4f5')
        s.text(cx, 140, unit, 10, '#9fb0bc')
    s.fill(s.rect(238, 30, 274, 160, 4), '#13202a'); s.text(256, 46, 'F', 11, '#6fd0ff')
    for i in range(6): s.fill(s.rect(246, 140 - i * 12, 266, 148 - i * 12, 1.5), '#59c27a' if i < 4 else '#2c4a44')
    s.done()
dials('dials', 260, 20, 8, 6.5, 1); dials('dials truck', 140, 20, 3, 2.3, 0.5)
# The electric limousine: one wide screen in the middle, and the same dials painted smaller, for a motor that turns twice as fast.
s = Region('screen', rgb('#0a0c10'), 0.02, 0.6, 0.01); s.fill(s.rect(3, 3, 285, 109, 6), '#111a24', 1, 0.6); s.fill(s.rect(3, 3, 285, 15), '#0b1119')
s.text(20, 9, '10:24', 7, '#dfe7ec'); s.text(262, 9, '18°C', 7, '#dfe7ec'); s.fill(s.rect(8, 20, 186, 104, 4), '#16283a')
for pts, col, w in (([(8, 84), (60, 62), (96, 70), (186, 30)], '#33526a', 5), ([(48, 20), (66, 60), (58, 104)], '#28425a', 4), ([(130, 20), (136, 54), (168, 104)], '#28425a', 4), ([(34, 104), (60, 62), (96, 70), (136, 52), (140, 26)], '#46b4ff', 4)): s.line(pts, col, w)
s.fill(s.area([(136, 44), (143, 60), (136, 56), (129, 60)]), '#ffffff')
s.text(236, 30, '82%', 15, '#f2f6f8'); s.fill(s.rect(198, 42, 274, 54, 3), '#22303c'); s.fill(s.rect(200, 44, 260, 52, 2), '#3fd08a'); s.text(236, 64, '468 km', 9, '#a9bac6')
for i, col in enumerate(('#46b4ff', '#e36a2a', '#8c97a1', '#8c97a1')): s.fill(s.rect(198 + i * 20, 82, 213 + i * 20, 97, 4), col)
s.done()
def patch(name): x, y, w, h = (v * K for v in SHEET[name]); return np.s_[y:y + h, x:x + w]
big, little = patch('dials'), patch('dials limo'); kept = color[big].copy(), height[big].copy()
dials('dials', 260, 20, 16, 16, 2)                         # painted where there is room, made smaller, and the others put back
to = (SHEET['dials limo'][2] * K, SHEET['dials limo'][3] * K); height[little] = np.asarray(Image.fromarray(height[big]).resize(to, Image.LANCZOS)) * 0.6
color[little] = np.asarray(Image.fromarray(np.clip(color[big], 0, 255).astype(np.uint8)).resize(to, Image.LANCZOS)); color[big], height[big] = kept

# ---- finish: smaller, and the slopes of the relief as colors
small = lambda a: a.reshape(H, K, W, K, *a.shape[2:]).mean((1, 3))
c, h = small(color), small(height) * 0.55
dy, dx = np.gradient(h); n = np.stack([-dx, dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
out = os.path.join(ROOT, 'web/src/textures')
Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(os.path.join(out, 'cabin-color.webp'), quality=84, method=6)
Image.fromarray((n * 127.5 + 127.5).round().astype(np.uint8)).save(os.path.join(out, 'cabin-normal.webp'), quality=82, method=6)
