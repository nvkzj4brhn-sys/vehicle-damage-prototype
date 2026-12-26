# Paints the one picture that all trailers share (web/src/textures/trailer-*.webp). Where everything lies on it: ATLAS in web/src/garage/trailer.ts.
#    python3 tools/trailer-textures.py
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, PX, OUT = 2048, 1088, 140, os.path.join(os.path.dirname(__file__), '..', 'web', 'src', 'textures')
dice = np.random.default_rng(7)
color = Image.new('RGB', (W, H), (240, 241, 241)); C = ImageDraw.Draw(color)
high = Image.new('L', (W, H), 128); Z = ImageDraw.Draw(high)          # how far something stands out
rough = Image.new('L', (W, H), 110); R = ImageDraw.Draw(rough)
def font(size):
    for name in ('DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        try: return ImageFont.truetype(name, size)
        except OSError: pass
    return ImageFont.load_default(size)
def rect(x, y, w, h, c, z=None, r=None):
    C.rectangle([x, y, x + w - 1, y + h - 1], fill=c)
    if z is not None: Z.rectangle([x, y, x + w - 1, y + h - 1], fill=z)
    if r is not None: R.rectangle([x, y, x + w - 1, y + h - 1], fill=r)
def groove(x, y, w, h, deep=60, c=(150, 152, 154)): rect(x, y, w, h, c, deep)
def tape(x, y, w, h, step=36):
    for k in range(0, w, step): rect(x + k, y, min(step, w - k), h, (190, 32, 26) if (k // step) % 2 == 0 else (236, 236, 232), 134, 60)

# Semi-trailer: the side with its panels, a painted band and a name nobody owns; then the doors at the rear.
x0, y0, w, h = 0, 0, 1904, 384
for k in range(1, 23): groove(x0 + k * w // 23, y0 + 14, 2, h - 40, 84, (214, 216, 217))
C.polygon([(x0 + 560, y0 + 96), (x0 + 1500, y0 + 96), (x0 + 1440, y0 + 268), (x0 + 500, y0 + 268)], fill=(28, 74, 120))
C.polygon([(x0 + 1520, y0 + 96), (x0 + 1570, y0 + 96), (x0 + 1510, y0 + 268), (x0 + 1460, y0 + 268)], fill=(222, 122, 34))
C.text((x0 + 978, y0 + 170), 'LAB LOGISTICS', font=font(92), fill=(242, 243, 243), anchor='mm'); C.text((x0 + 978, y0 + 238), 'every crash delivered', font=font(26), fill=(176, 200, 224), anchor='mm')
rect(x0, y0, w, 12, (168, 171, 174), 170, 90); rect(x0, y0 + h - 24, w, 24, (150, 153, 156), 170, 90); tape(x0, y0 + h - 17, w, 8, 42)
x0, y0, w, h = 0, 392, 350, 384
rect(x0, y0, w, 14, (150, 153, 156), 165); rect(x0, y0 + h - 18, w, 18, (150, 153, 156), 165)
for x in (0, w - 10): rect(x0 + x, y0, 10, h, (160, 163, 166), 165)
groove(x0 + w // 2 - 2, y0 + 14, 4, h - 32, 30, (70, 72, 74))
for s in (-1, 1):
    for d in (58, 118):
        x = x0 + w // 2 + s * d; rect(x - 4, y0 + 8, 8, h - 16, (178, 181, 184), 215, 60)
        for y in (0.06, 0.33, 0.62, 0.93): rect(x - 9, y0 + int(h * y) - 5, 18, 10, (120, 123, 126), 230, 80)
        rect(x - (0 if s > 0 else 34), y0 + int(h * 0.7), 34, 7, (120, 123, 126), 235, 70)
    for y in (0.12, 0.37, 0.62, 0.87): rect(x0 + (w - 24 if s > 0 else 8), y0 + int(h * y), 16, 14, (128, 131, 134), 220)
for s in (0, 1): tape(x0 + 12 + s * (w - 62), y0 + h - 34, 38, 10, 19)
# Caravan: right side with the door, left side without, front and rear.
def caravan(x0, y0, door):
    w, h = 658, 300
    for k in range(9): groove(x0, y0 + 24 + k * 30, w, 2, 100, (226, 226, 222))
    rect(x0, y0 + int(h * 0.66), w, 14, (36, 92, 120), 128); rect(x0, y0 + int(h * 0.66) + 18, w, 5, (208, 120, 44), 128)
    C.polygon([(x0 + w - 250, y0 + int(h * .66)), (x0 + w - 40, y0 + int(h * .66)), (x0 + w - 130, y0 + int(h * .5))], fill=(36, 92, 120))
    rect(x0, y0 + h - 10, w, 10, (170, 172, 173), 150)
    if door:
        a, b, c, d = x0 + 400, y0 + 30, 92, h - 46
        for q in ((a, b, c, 3), (a, b + d, c + 3, 3), (a, b, 3, d), (a + c, b, 3, d)): groove(*q, 30, (90, 92, 92))
        rect(a + 8, b + 120, 14, 6, (60, 62, 64), 220)
    rect(x0 + 120, y0 + h - 62, 34, 26, (214, 214, 210), 165); groove(x0 + 120, y0 + h - 62, 34, 2, 60)
caravan(358, 392, True); caravan(1340, 784, False)
x0, y0, w, h = 1024, 392, 308, 300
for k in range(9): groove(x0, y0 + 24 + k * 30, w, 2, 100, (226, 226, 222))
rect(x0, y0 + int(h * 0.66), w, 14, (36, 92, 120), 128); rect(x0, y0 + int(h * 0.66) + 18, w, 5, (208, 120, 44), 128); rect(x0, y0 + h - 10, w, 10, (170, 172, 173), 150)
# Cargo trailer: a grey tarpaulin over a metal tub, laced down all around.
def cargo(x0, y0, w, h, rear):
    lip = int(h * 0.62)
    rect(x0, y0, w, lip + 8, (92, 104, 114), 128, 190)
    for k in range(1, max(2, w // 70)): x = x0 + k * w // max(2, w // 70); rect(x - 3, y0, 6, lip, (102, 114, 124), 160, 190)
    rect(x0, y0 + lip, w, 8, (60, 68, 76), 150, 190)
    for k in range(w // 24 + 1): x = x0 + min(w - 5, k * 24); rect(x, y0 + lip - 2, 5, 14, (206, 206, 200), 220, 120)
    rect(x0, y0 + lip + 8, w, h - lip - 8, (186, 190, 193), 128, 80)
    for y in (0.30, 0.68): groove(x0, y0 + lip + 8 + int((h - lip - 8) * y), w, 3, 200, (170, 174, 177))
    if rear:
        for x in (10, w - 20): rect(x0 + x, y0 + lip + 14, 10, 20, (120, 123, 126), 230, 70)
    for x in (0, w - 6): rect(x0 + x, y0 + lip, 6, h - lip, (150, 154, 157), 180, 80)
cargo(1340, 392, 350, 171, False); cargo(1698, 392, 190, 171, True)
# Small things: lamps, number plate, black plastic; the rest is plain.
rect(520, 784, 256, 96, (46, 6, 6), 128, 40); rect(524, 788, 120, 88, (186, 18, 14), 160, 40); rect(648, 788, 60, 88, (226, 120, 20), 160, 40); rect(712, 788, 60, 88, (214, 214, 208), 160, 40)
for x in range(524, 772, 8): C.line([x, 788, x, 875], fill=tuple(int(v * 0.86) for v in color.getpixel((min(x, 771), 830))))
rect(800, 784, 256, 56, (238, 238, 232), 128, 90); rect(800, 784, 20, 56, (24, 60, 150)); C.text((938, 812), 'LAB T 26', font=font(38), fill=(18, 18, 20), anchor='mm')
rect(1060, 784, 128, 128, (26, 27, 29), 128, 170); rect(1200, 784, 64, 64, (232, 138, 30), 150, 40)

# Dirt from below and behind the wheels, streaks from above, and a grain so that nothing is perfectly flat.
fx, fy = np.meshgrid(np.fft.fftfreq(W) * W, np.fft.fftfreq(H) * H)
def clouds(size, slope, down=1.0):
    k = np.hypot(fx, fy * down); a = np.fft.ifft2(np.fft.fft2(dice.standard_normal((H, W))) * np.exp(-(k * size / W) ** 2) / (1 + k) ** slope).real
    return a / np.abs(a).max()
dirt, streaks, grain = clouds(10, 1.0), clouds(6, 0.8, 0.08), clouds(2, 0.1)
a = np.asarray(color, float) / 255; low = np.zeros((H, W))
for x, y, w, h in ((0, 0, 1904, 384), (0, 392, 350, 384), (358, 392, 658, 300), (1340, 784, 658, 300), (1024, 392, 308, 300), (1340, 392, 350, 171), (1698, 392, 190, 171)):
    t = np.linspace(0, 1, h)[:, None]; low[y:y + h, x:x + w] = np.clip((t - 0.7) / 0.3, 0, 1) ** 1.6
soil = np.clip(low * (0.55 + 0.8 * dirt) + 0.12 * np.clip(streaks + 0.2, 0, 1) + 0.05 * dirt, 0, 0.6)[..., None]
a = a * (1 - soil) + np.array([0.42, 0.37, 0.31]) * soil; a = np.clip(a * (1 + 0.025 * grain[..., None]), 0, 1)
z = np.asarray(high, float) / 40 + 0.12 * grain; z = (z + np.roll(z, 1, 0) + np.roll(z, 1, 1) + np.roll(z, (1, 1), (0, 1))) / 4
dx, dy = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * 0.6, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * 0.6
n = np.dstack([-dx, dy, np.ones((H, W))]); n /= np.linalg.norm(n, axis=2, keepdims=True)
torn = clouds(4, 0.5); torn = (np.argsort(np.argsort(torn.ravel())) / W / H).reshape(H, W)
surface = np.dstack([np.ones((H, W)), np.clip(np.asarray(rough, float) / 255 + 0.5 * soil[..., 0], 0, 1), torn])
for name, p, q in (('color', a, 80), ('normal', n / 2 + 0.5, 76), ('surface', surface, 62)):
    f = os.path.join(OUT, f'trailer-{name}.webp'); Image.fromarray((np.clip(p, 0, 1) * 255).round().astype('uint8')).save(f, quality=q, method=6); print(f, os.path.getsize(f))
