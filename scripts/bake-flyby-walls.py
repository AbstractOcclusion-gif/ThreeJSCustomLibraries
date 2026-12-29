"""Bake six repeating wall skins for the N17 façades.

Shapes are drawn here, the grain comes from the kit's own structure atlas.
Run with Python 3, NumPy, Pillow and SciPy. No remote inputs. Writes
walls.gz: SKINS slices of SIDE squared RGBA texels. RG is an OpenGL normal,
B the brightness around 128, A is 255 on stone or brick and 0 in the joints.
"""
from pathlib import Path
import gzip

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
ATLAS = ROOT / 'assets/structures'
SIDE = 512
# Metres covered by one repeat of each skin, the same as SKINS in wall-skins.js.
METRES = dict(lime=2.4, render=1.2, schist=2.0, brick=1.2, concrete=2.4, block=2.0)
RENDER, CONCRETE = (8, 1), (7, 0)  # row and column in the structure atlas
CELL, PAD = 256, 16
rng = np.random.default_rng(17)
yy, xx = np.mgrid[0:SIDE, 0:SIDE] / SIDE


def noise(metres, size):
    # White noise blurred on a torus, so it repeats. Unit deviation.
    a = gaussian_filter(rng.standard_normal((SIDE, SIDE)), size / metres * SIDE, mode='wrap')
    return (a - a.mean()) / a.std()


def grain(tile):
    # Mirror the atlas cell into a repeating square.
    row, col = tile
    box = (col * CELL + PAD, row * CELL + PAD, (col + 1) * CELL - PAD, (row + 1) * CELL - PAD)
    a = np.asarray(Image.open(ATLAS / 'atlas-realistic-v2.png').convert('L').crop(box).resize((SIDE // 2,) * 2), float)
    a = np.block([[a, a[:, ::-1]], [a[::-1], a[::-1, ::-1]]])
    a -= gaussian_filter(a, 24, mode='wrap')
    return a / a.std()


def skin(height, light, metres, solid=None):
    """height in metres, light around 1."""
    texel = metres / SIDE
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * texel)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * texel)
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    solid = np.ones_like(light) if solid is None else solid
    out = np.dstack([127.5 + 127.5 * n[..., :2], 128 * light, 255 * solid])
    return np.clip(np.rint(out), 0, 255).astype('u1')


def bricks(metres, long, high, joint, soft, stagger=.5):
    # Courses of equal units. Returns solidity and a random number per unit.
    rows, columns = round(metres / high), round(metres / long)
    row = np.floor(yy * rows).astype(int)
    u = xx * columns + stagger * (row % 2)
    column = np.floor(u).astype(int) % columns
    edge = np.minimum((.5 - abs(u % 1 - .5)) * metres / columns, (.5 - abs(yy * rows % 1 - .5)) * metres / rows)
    solid = np.clip((edge - joint / 2) / soft, 0, 1)
    return solid * solid * (3 - 2 * solid), rng.random((rows, columns))[row, column]


def schist(metres, count=230, flat=3.1, joint=.011, soft=.02):
    # Flat, irregular stones: a Voronoi diagram stretched along the courses.
    points = rng.random((count, 2)) * [1, flat]
    for _ in range(4):  # relax, so no stone is a sliver
        grid = np.stack([xx.ravel(), yy.ravel() * flat], 1)
        near = cKDTree(points, boxsize=[1, flat]).query(grid)[1]
        for axis, span in ((0, 1), (1, flat)):
            away = (grid[:, axis] - points[near, axis] + span / 2) % span - span / 2
            points[:, axis] += np.bincount(near, away, count) / np.maximum(1, np.bincount(near, minlength=count))
        points %= [1, flat]
    warp = np.stack([(xx + .006 * noise(metres, .05)).ravel() % 1, (yy * flat + .012 * noise(metres, .05)).ravel() % flat], 1)
    far, near = cKDTree(points, boxsize=[1, flat]).query(warp, k=2)
    edge = ((far[:, 1] - far[:, 0]) * metres / flat).reshape(SIDE, SIDE)
    solid = np.clip((edge - joint / 2) / soft, 0, 1)
    return solid * solid * (3 - 2 * solid), rng.random(count)[near[:, 0]].reshape(SIDE, SIDE)


def bake():
    rough, fine = grain(RENDER), grain(CONCRETE)
    m = METRES
    trowel, blotch = noise(m['lime'], .09), noise(m['lime'], .3)
    layers = [skin(.0032 * trowel + .00035 * rough, 1 + .035 * blotch + .02 * trowel + .012 * rough, m['lime'])]
    layers.append(skin(.0011 * rough + .0008 * noise(m['render'], .012), 1 + .05 * rough, m['render']))
    solid, unit = schist(m['schist'])
    face = .006 * noise(m['schist'], .05) + .0012 * noise(m['schist'], .008)
    layers.append(skin(solid * (.022 + .016 * unit + face), .62 + .62 * unit * solid + .3 * (1 - solid) + .05 * fine, m['schist'], solid))
    solid, unit = bricks(m['brick'], .3, .06, .012, .006)
    layers.append(skin(solid * (.006 + .002 * unit) + .0004 * rough, .8 + .4 * unit * solid + .2 * (1 - solid) + .04 * rough, m['brick'], solid))
    # Board marks of the formwork, one lift per storey-high panel.
    solid, unit = bricks(m['concrete'], 2.4, .15, .003, .004, 0)
    layers.append(skin(.0012 * unit + .001 * solid + .0003 * fine, .95 + .07 * unit + .03 * noise(m['concrete'], .2) + .02 * fine, m['concrete']))
    solid, unit = bricks(m['block'], .5, .2, .012, .006)
    layers.append(skin(.005 * solid + .0006 * rough, .93 + .12 * unit * solid + .04 * rough, m['block'], solid))
    data = np.stack(layers)
    for name, layer in zip(m, data):
        print(name, 'brightness', layer[..., 2].mean().round(1), 'normal spread', layer[..., :2].std().round(1))
    raw = gzip.compress(data.tobytes(), 7, mtime=0)
    (ROOT / 'bench/demo-flyby/assets/walls.gz').write_bytes(raw)
    print(data.shape, len(raw), 'bytes')


if __name__ == '__main__':
    bake()
