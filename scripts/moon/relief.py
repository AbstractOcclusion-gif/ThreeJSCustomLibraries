"""Bakes the lunar relief pyramid: height tiles on the cube sphere of bench/demo-earth/terrain/projection.js.

Level 0 is stored whole. Every deeper level stores what its parent misses, one AVIF per group of four siblings.
Usage: relief.py <folder with the 64 pixel-per-degree tiles> <output folder>
"""
import io, json, os, sys
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
from PIL import Image

PPD, HALF_METRES = 64, 2          # source grid, and the unit of a stored height
CELLS, BORDER, LAST = 256, 4, 5   # samples across a tile, shared margin, finest level
SOURCE_TILE, SOURCE_OFFSET = 256, 10000
PAD = 8
# Metres per grey step and AVIF quality of each level's residual. Coarse levels carry the tall relief.
STEP = {1: 14, 2: 12, 3: 8, 4: 5, 5: 4}
QUALITY = {1: 80, 2: 76, 3: 68, 4: 60, 5: 50}


def read_source(folder):
    columns, rows = 360 * PPD // SOURCE_TILE, 180 * PPD // SOURCE_TILE
    grid = np.zeros((180 * PPD, 360 * PPD), np.float32)
    for x in range(columns):
        for y in range(rows):
            bgr = cv2.imread(f'{folder}/{x}/64p-{x}-{y}.png', cv2.IMREAD_COLOR).astype(np.int32)
            grid[y * 256:y * 256 + 256, x * 256:x * 256 + 256] = bgr[..., 2] + 256 * bgr[..., 1] + 65536 * bgr[..., 0] - SOURCE_OFFSET
    grid[0] = grid[1]   # the first line of the source holds file-header bytes
    return grid


def wrap(grid):
    """Margins that continue across the date line and over the poles."""
    half = grid.shape[1] // 2
    tall = np.concatenate([np.roll(grid[:PAD][::-1], half, 1), grid, np.roll(grid[-PAD:][::-1], half, 1)])
    return np.concatenate([tall[:, -PAD:], tall, tall[:, :PAD]], 1)


def cube(f, u, v):
    o = np.ones_like(u)
    return [(o, u, v), (-o, -u, v), (-u, o, v), (u, -o, v), (u, v, o), (u, -v, -o)][f]


def face_grid(f, level, margin):
    n = CELLS * 2 ** level
    line = np.arange(-margin, n + margin + 1) * 2 / n - 1
    return np.meshgrid(line, line)


def sample(wrapped, f, u, v, ppd):
    x, y, z = cube(f, u, v)
    lon = np.degrees(np.arctan2(y, x)) % 360
    lat = np.degrees(np.arcsin(z / np.sqrt(x * x + y * y + z * z)))
    return cv2.remap(wrapped, (lon * ppd - .5 + PAD).astype(np.float32), ((90 - lat) * ppd - .5 + PAD).astype(np.float32), cv2.INTER_CUBIC)


def halve(a):
    k = np.array([1, 4, 6, 4, 1], np.float32) / 16
    return cv2.sepFilter2D(a, -1, k, k, borderType=cv2.BORDER_REFLECT_101)[::2, ::2]


def cubic(p):
    return (9 * (p[1:-2] + p[2:-1]) - p[:-3] - p[3:]) / 16


def predict(parent, i, j):
    """Child group from the parent tile: samples -BORDER..2*CELLS+BORDER on the doubled lattice."""
    reach = BORDER // 2 + 1
    p = parent[BORDER - reach:BORDER + CELLS + reach + 1, BORDER - reach:BORDER + CELLS + reach + 1].astype(np.float64)
    rows = np.empty((2 * p.shape[0] - 5, p.shape[1]))
    rows[::2], rows[1::2] = p[1:-1], cubic(p)
    out = np.empty((rows.shape[0], 2 * p.shape[1] - 5))
    out[:, ::2], out[:, 1::2] = rows[:, 1:-1], cubic(rows.T).T
    return out


def encode(grey, quality):
    b = io.BytesIO()
    Image.fromarray(grey).save(b, 'AVIF', quality=quality, speed=4, subsampling='4:0:0', range='full')
    data = b.getvalue()
    return data, np.asarray(Image.open(io.BytesIO(data)).convert('L')).astype(np.float64)


def half_metres(a):
    return np.floor(a + .5).astype(np.int16)


def bake_face(f):
    wrapped = np.load(CACHE, mmap_mode='r')
    wrapped = np.ascontiguousarray(wrapped)
    margin = BORDER * 2 ** LAST
    fine = np.empty((CELLS * 2 ** LAST + 1 + 2 * margin,) * 2, np.float32)
    line = (np.arange(fine.shape[0]) - margin) * 2 / (CELLS * 2 ** LAST) - 1
    for a in range(0, fine.shape[0], 512):
        u, v = np.meshgrid(line, line[a:a + 512])
        fine[a:a + 512] = sample(wrapped, f, u, v, PPD)
    del wrapped
    levels = {LAST: (fine, margin)}
    for z in range(LAST - 1, -1, -1):
        levels[z] = (halve(levels[z + 1][0]), levels[z + 1][1] // 2)
    grid, m = levels[0]
    size = CELLS + 1 + 2 * BORDER
    root = half_metres(HALF_METRES * grid[m - BORDER:m - BORDER + size, m - BORDER:m - BORDER + size])
    np.save(f'{OUT}/root{f}.npy', root)
    decoded, files, errors, slopes, report = {(0, 0): root}, {}, {}, {}, {}
    for z in range(1, LAST + 1):
        grid, m = levels.pop(z)
        nxt, sq, worst, total = {}, 0., 0., 0
        spacing = 2 * 1737400 / (CELLS * 2 ** z)
        gradient = 0.
        for (x, y), parent in decoded.items():
            guess = predict(parent, 0, 0)
            a, b = m + 2 * x * CELLS - BORDER, m + 2 * y * CELLS - BORDER
            truth = grid[b:b + guess.shape[0], a:a + guess.shape[1]]
            residual = truth - guess / HALF_METRES
            data, seen = encode(np.clip(np.round(residual / STEP[z]) + 128, 0, 255).astype(np.uint8), QUALITY[z])
            group = half_metres(guess + (seen - 128) * STEP[z] * HALF_METRES)
            files[f'{f}_{z - 1}_{x}_{y}'] = data   # named after the parent
            e = group / HALF_METRES - truth
            sq += float((e ** 2).mean()); worst = max(worst, float(np.abs(e).max())); total += len(data)
            gradient += float((((e[:, 2:] - e[:, :-2]) / (2 * spacing)) ** 2).mean())
            # What the parent's shape gets wrong, in metres. It drives the tessellation.
            errors[f'{z - 1}_{x}_{y}'] = float(np.sqrt((residual ** 2).mean()))
            for k in range(4):
                i, j = k % 2, k >> 1
                nxt[2 * x + i, 2 * y + j] = group[j * CELLS:j * CELLS + size, i * CELLS:i * CELLS + size]
        n = len(decoded)
        report[z] = dict(groups=n, bytes=total, rms=(sq / n) ** .5, worst=worst, slope=float(np.degrees((gradient / n) ** .5)))
        decoded = nxt
    # Heights along the four edges: how far do neighbours decoded from separate files disagree?
    gaps = [decoded[x, y][BORDER:-BORDER, BORDER + CELLS] - decoded[x + 1, y][BORDER:-BORDER, BORDER].astype(np.int32)
            for x in range(2 ** LAST - 1) for y in range(2 ** LAST)]
    report['seam'] = float(np.sqrt(np.mean(np.square(gaps)))) / HALF_METRES
    np.savez(f'{OUT}/face{f}.npz', **{k: np.frombuffer(d, np.uint8) for k, d in files.items()})
    json.dump(dict(report=report, errors=errors), open(f'{OUT}/face{f}.json', 'w'))
    return f, report


if __name__ == '__main__':
    SRC, OUT = sys.argv[1:3]
    os.makedirs(OUT, exist_ok=True)
    CACHE = f'{OUT}/source.npy'
    if not os.path.exists(CACHE):
        np.save(CACHE, wrap(read_source(SRC)))
    cv2.setNumThreads(1)
    with ProcessPoolExecutor(2) as pool:
        for f, r in pool.map(bake_face, range(6)):
            print(f, json.dumps(r), flush=True)
