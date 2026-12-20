import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

rng = np.random.default_rng(1337)
N, H = 224, 72
S = N * 40
D = np.full((H, N, N), -640, dtype="f")


# union with round junctions. xyz in metres from the base, periodic horizontal boundaries.
def lobe(x, y, z, rx, ry, rz):
    a = []
    for i, pt, r, step, num in zip(
        range(3), (y, z, x), (ry, rz, rx), (32, 40, 40), (H, N, N)
    ):
        c = pt / step + (-0.5 if i == 0 else num / 2 - 0.5)
        k = np.arange(int(c - (r + 400) / step), int(c + (r + 400) / step) + 1)
        if i == 0:
            k = k[(k >= 0) & (k < H)]
        a.append((k % num, (((k - c) * step / r) ** 2).astype("f")))
    idx = np.ix_(*(v[0] for v in a))
    b, c, e = np.ix_(*(v[1] for v in a))
    d = (1 - np.sqrt(b + c + e)) * min(rx, ry, rz)
    old = D[idx]
    smooth = min(90, min(rx, ry, rz) * 0.26)
    D[idx] = np.maximum(old, d) + np.maximum(smooth - np.abs(d - old), 0) ** 2 / (
        4 * smooth
    )


def pile(x, z, top, r):
    # clustered updrafts, with a broader skirt at cloud base
    lobe(x, 0.27 * top, z, 1.21 * r, 0.33 * top, 1.03 * r)
    lobe(x, 0.5 * top, z, 0.87 * r, 0.45 * top, 0.78 * r)
    parents = []
    for i in range(10):
        a = i * 2.39996
        dist = r * rng.uniform(0.66, 1.2) if i else 0
        dx, dz = np.cos(a) * dist, np.sin(a) * dist
        radius = r * rng.uniform(0.33, 0.63) if i else r * 0.67
        height = top * (rng.uniform(0.43, 0.91) if i else 1)
        yy = height - min(radius, height * 0.38)
        xx, zz = x + dx + height * 0.09, z + dz
        lobe(xx, yy, zz, radius, min(radius, height * 0.38), radius * 0.88)
        lobe(xx, 0.45 * yy, zz, radius * 0.92, yy * 0.58, radius * 0.83)
        parents.append((xx, yy, zz, radius, min(radius, height * 0.38)))
    for level in range(2):
        new = []
        for xx, yy, zz, radius, ry in parents:
            for j in range(7 if level == 0 else 4):
                a = j * 2.39996 + rng.uniform(-0.6, 0.6)
                u = rng.uniform(-0.29, 1)
                w = np.sqrt(1 - u * u)
                small = radius * rng.uniform(0.26, 0.46)
                if small < 48:
                    continue
                pt = (
                    xx + np.cos(a) * w * radius * 0.91,
                    yy + u * ry * 0.94,
                    zz + np.sin(a) * w * radius * 0.82,
                )
                lobe(*pt, small, small * 0.95, small)
                new.append((*pt, small, small * 0.95))
        parents = new


for p in [
    (-160, 0, 1800, 680),
    (2100, 630, 1350, 610),
    (-2580, 850, 1130, 770),
    (2940, -1520, 810, 620),
    (-2200, -2200, 1580, 610),
    (120, -3400, 700, 535),
    (2550, -3710, 1650, 740),
    (-3480, 3370, 1850, 810),
    (2930, 3050, 730, 530),
    (-1130, 3490, 510, 490),
    (1230, 3950, 940, 470),
    (-1070, -910, 650, 430),
    (1160, -200, 650, 390),
    (-3990, -340, 500, 450),
]:
    pile(*p)
print("piles", flush=True)


def noise(n):
    vol = rng.standard_normal((n, n, n)).astype("f")
    a, b, c = np.ogrid[0:H, 0:N, 0:N]
    return map_coordinates(
        vol,
        np.broadcast_arrays(a * (n * 32 / S), b * (n / N), c * (n / N)),
        order=1,
        mode="grid-wrap",
    )


def warp():
    return noise(18) * 54 + noise(39) * 30 + noise(78) * 13


y, z, x = np.ogrid[0:H, 0:N, 0:N]
D = map_coordinates(
    D,
    [np.clip(y + warp() / 32, 0, H - 1), z + warp() / 40, x + warp() / 40],
    order=1,
    mode="grid-wrap",
)
for count, amp in [(29, 74), (57, 39), (102, 19)]:
    # inverted Worley ridges
    pts = rng.random((count**3, 3)) * count
    tree = cKDTree(pts, boxsize=count)
    for j in range(0, H, 4):
        pos = np.stack(
            np.broadcast_arrays(
                y[j : j + 4] * 32 * count / S, z * count / N, x * count / N
            ),
            axis=-1,
        )
        dist = tree.query(pos, workers=6)[0]
        D[j : j + 4] += (0.54 - dist) * amp * 2.1
print("wisps", flush=True)
D += noise(114) * 10
D = np.minimum(D, (y + 0.5) * 32 - 115 + noise(18) * 31 + noise(62) * 12)
D = np.minimum(D, (H - y - 0.5) * 32 - 54)
# one voxel channel, negative distances allow long skips.
D = np.clip(D, -640, 230).astype("f")
D.tofile("map.bin")
print("fill", np.mean(D > 0))
