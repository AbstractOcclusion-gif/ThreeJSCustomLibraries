"""Deterministic Mediterranean low, east and south in km. NumPy and SciPy."""
from pathlib import Path
import gzip

import numpy as np
from scipy.ndimage import map_coordinates

# R is cloud fraction, G is vertical development. The close-up volume
# supplies the high frequencies over the bay. No photos or live observations.
N = 1536
rng = np.random.default_rng(606)
axis = (np.arange(N, dtype="f") + 0.5 - N / 2) * (1440 / N)
east, south = np.meshgrid(axis, axis)


def noise(x, z, period):
    grid = rng.standard_normal((192, 192), dtype="f")
    return map_coordinates(grid, [z / period, x / period], mode="grid-wrap", order=1)


def ramp(a, b, field):
    u = np.clip((field - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


# Differential rotation curls a broken front around a dry intrusion.
# The northeastern curl is much tighter than the outer filaments.
x = east - 94
z = south - 36
r = np.hypot(x, z)
angle = 6.7 * np.exp(-r / 190) + 1.1 * np.exp(-r / 450)
cs, sn = np.cos(angle), np.sin(angle)
p, q = x * cs - z * sn, x * sn + z * cs
u = p + noise(p, q, 74) * 13 + noise(p, q, 18) * 3.2
v = q + noise(p, q, 91) * 19 + noise(p, q, 22) * 4.4
u += noise(x, z, 17) * 2.4
v += noise(x, z, 11) * 2.1
bands = (0.50 * noise(u, v, 80) + 0.30 * noise(u, v, 34)
         + 0.22 * noise(u, v, 13) + 0.16 * noise(u, v, 5)
         + 0.12 * noise(u, v, 2))
billow = (noise(x, z, 9) * 0.24 + noise(x, z, 3.5) * 0.21
          + noise(x, z, 1.6) * 0.11)
front = np.exp(-((v - 23 + u * 0.24) / 86) ** 2) * ramp(-480, -75, u)
arc = np.exp(-((v + 142 + u * 0.28) / 48) ** 2) * ramp(450, 80, u)
curl = np.exp(-((r - 76) / 101) ** 2) * ramp(13, 61, r)
cells = 0.59 * bands + billow * 0.42
mass = 0.95 * front + arc * 0.66 + curl * 0.72 + cells
mass *= ramp(9, 43, r + bands * 13)
# Collioure is in the northwestern convective arm, not at the low centre.
feeder = np.exp(-((east + 0.35 * south) / 46) ** 2 - (south / 96) ** 2)
mass = np.maximum(mass, feeder * 1.31 + cells * 0.58)
mass += 0.16 * noise(p, q, 3.6)
cover = ramp(0.17, 1.02, mass)
depth = ramp(0.13, 1.55, mass * 0.77 + billow * 0.78 + 0.32 * feeder)
field = np.stack((cover, depth), axis=-1)
target = Path(__file__).resolve().parents[2] / "bench/demo-earth/maps/gulf.gz"
target.write_bytes(gzip.compress(np.rint(field * 255).astype("u1").tobytes(), mtime=0))
