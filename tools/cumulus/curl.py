import numpy as np
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(515)


def octave(s):
    n = gaussian_filter(rng.normal(size=(48, 48, 48)), s, mode="wrap")
    return n / n.std()


def dd(v, k):
    return np.roll(v, 1, k) - np.roll(v, -1, k)


p, q, r = [octave(3) + 0.26 * octave(1.42) for _ in range(3)]
u, v, w = dd(r, 1) - dd(q, 0), dd(p, 0) - dd(r, 2), dd(q, 2) - dd(p, 1)
a = octave(2.4) + 0.48 * octave(1.1) + 0.17 * octave(0.6)
np.clip(np.stack([128 + v / v.std() * 48 for v in (u, v, w, a)], -1), 0, 255).astype(
    "uint8"
).tofile("flow.bin")
