# Makes the small pictures of the tank's plates (web/src/textures/tank-*.webp). They repeat every 1.6 m; the camouflage itself is
# worked out while drawing, see `camouflaged` in web/src/scene.ts.    python3 tools/tank-textures.py
import os
import numpy as np
from PIL import Image

N, OUT = 512, os.path.join(os.path.dirname(__file__), '..', 'web', 'src', 'textures')
dice = np.random.default_rng(4)
fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
far = np.hypot(fx, fy)

def clouds(size, slope=1.0, stretch=1.0):
    """Noise that repeats, with details of about `size` pixels; from -1 to 1. `stretch`: drawn out downwards."""
    k = np.hypot(fx, fy * stretch)
    a = np.fft.ifft2(np.fft.fft2(dice.standard_normal((N, N))) * np.exp(-(k * size / N) ** 2) / (1 + k) ** slope).real
    return a / np.abs(a).max()

def scratches(count, long, wide):
    a = np.zeros((N, N))
    for _ in range(count):
        x, y, t, l = dice.random() * N, dice.random() * N, dice.normal(0.3, 0.9), long * dice.random() ** 2 + 6
        n = int(l * 2); s = np.linspace(0, l, n)
        for o in range(wide):
            a[(y + s * np.sin(t) + o).astype(int) % N, (x + s * np.cos(t)).astype(int) % N] = np.maximum(a[(y + s * np.sin(t) + o).astype(int) % N, (x + s * np.cos(t)).astype(int) % N], dice.uniform(0.3, 1))
    return a

dirt, grain, streaks, fine = clouds(18, 1.1), clouds(3, 0.2), clouds(8, 0.9, 0.12), clouds(1.2, 0)
nicks = scratches(260, 46, 1)
light = np.clip(0.86 + 0.1 * dirt + 0.05 * grain + 0.06 * streaks + 0.03 * fine + 0.12 * nicks, 0, 1)
warm = np.clip(0.5 + 0.9 * dirt - 0.3 * streaks, 0, 1)[..., None] * 0.1
color = np.clip(light[..., None] * (1 - warm * np.array([0.1, 0.45, 1.3])), 0, 1)
high = 1.1 * grain + 0.35 * fine + 1.6 * dirt - 1.3 * nicks          # cast steel under thick paint
dx, dy = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) * 0.6, (np.roll(high, -1, 0) - np.roll(high, 1, 0)) * 0.6
n = np.dstack([-dx, dy, np.ones((N, N))]); n /= np.linalg.norm(n, axis=2, keepdims=True)
torn = clouds(9, 0.6); torn = (np.argsort(np.argsort(torn.ravel())) / N / N).reshape(N, N)  # evenly spread: paint comes off bit by bit
surface = np.dstack([np.full((N, N), 1.0), np.clip(0.84 + 0.1 * dirt - 0.12 * nicks, 0, 1), np.clip(0.8 * torn + 0.2 * nicks, 0, 1)])
for name, a, q in (('color', color, 78), ('normal', n / 2 + 0.5, 80), ('surface', surface, 72)):
    p = os.path.join(OUT, f'tank-{name}.webp'); Image.fromarray((np.clip(a, 0, 1) * 255).round().astype('uint8')).save(p, quality=q, method=6); print(p, os.path.getsize(p))
