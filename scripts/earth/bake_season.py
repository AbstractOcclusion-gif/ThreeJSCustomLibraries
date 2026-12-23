"""Seasonal colour of the ground as gains against June, for france/season.js.

    python scripts/earth/bake_season.py <folder with 01.jpg to 12.jpg>

The images are the twelve months of NASA's Blue Marble Next Generation without relief
shading, world.2004MM.3x5400x2700.jpg. Snow and water say nothing about plants and are left
out; their ground takes the gains around it. Same layout as colour.gz, see colour-bake.js.
"""

import gzip
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

BOUNDS = {'north': 52.5, 'west': -7.0, 'south': 40.0, 'east': 11.5}  # degrees, France and its neighbours
ZOOM = 11  # of the nodes, about 14 km apart, twice a pixel of the source
REFERENCE = 6  # June, the month of the weather archive and the look without a season
RANGE, STEPS = (0.4, 2.2), 254  # as in colour-bake.js
NEAR, WIDE = 1.2, 7.0  # pixels: smoothing, and the reach that fills snow and coasts
SNOW = 0.27  # of full scale in the darkest channel
# A month of short days is darker in the source as well. The sun of the page adds its own,
# so only this share of the change in brightness is kept. Hue is kept whole.
BRIGHTNESS = 0.5
# Blue is a few steps above black in the source, so half of its gain comes from the others.
BLUE_TRUST = 0.5
OUT = Path('bench/demo-earth/maps/season.gz')


def month(folder, m):
    image = cv2.imread(str(folder / f'{m:02d}.jpg'))
    if image is None or image.shape[1] != 2 * image.shape[0]:
        raise SystemExit(f'Month {m} is missing or not a whole globe')
    c = image[:, :, ::-1].astype(np.float32) / 255
    water = (c[:, :, 2] > c[:, :, 0]) & (c[:, :, 2] >= c[:, :, 1] * 0.95) & (c.max(2) < 0.3)
    return c * c, ~(water | (c.min(2) > SNOW))  # the shaders light squared colours


def smooth(colour, weight, sigma):
    blur = lambda a: cv2.GaussianBlur(a, (0, 0), sigma)
    return blur(colour * weight[..., None]), blur(weight)


def main():
    folder = Path(sys.argv[1])
    images = {m: month(folder, m) for m in range(1, 13)}
    height, width = images[REFERENCE][1].shape
    n = 2**ZOOM
    column = lambda lon: n * (0.5 + lon / 360)
    row = lambda lat: n * (0.5 - math.asinh(math.tan(math.radians(lat))) / (2 * math.pi))
    x0, x1 = math.floor(column(BOUNDS['west'])), math.ceil(column(BOUNDS['east']))
    y0, y1 = math.floor(row(BOUNDS['north'])), math.ceil(row(BOUNDS['south']))
    w, h = x1 - x0 + 1, y1 - y0 + 1
    lon = (np.arange(x0, x1 + 1) / n - 0.5) * 360
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * np.arange(y0, y1 + 1) / n))))
    at = np.meshgrid(((lon + 180) / 360 * width - 0.5).astype(np.float32), ((90 - lat) / 180 * height - 0.5).astype(np.float32))
    names, planes = [], []
    for m in range(1, 13):
        both = (images[m][1] & images[REFERENCE][1]).astype(np.float32)
        gain = 0
        share = 0
        for sigma, trust in ((NEAR, 1.0), (WIDE, 0.02)):
            now, weight = smooth(images[m][0], both, sigma)
            then, _ = smooth(images[REFERENCE][0], both, sigma)
            k = (weight * trust)[..., None]
            gain = gain + k * now / np.maximum(then, 1e-6)
            share = share + k
        gain = np.where(share > 1e-4, gain / np.maximum(share, 1e-6), 1)
        steady = np.sqrt(np.maximum(gain[..., 0] * gain[..., 1], 1e-6))
        gain[..., 2] = np.maximum(gain[..., 2], 1e-3) ** BLUE_TRUST * steady ** (1 - BLUE_TRUST)
        luma = gain @ np.array([0.27, 0.6, 0.13], np.float32)
        gain = gain * (np.maximum(luma, 1e-3) ** (BRIGHTNESS - 1))[..., None]
        grid = cv2.remap(gain.astype(np.float32), *at, cv2.INTER_LINEAR)
        clipped = np.clip(grid, *RANGE)
        names.append({'name': f'{m:02d}', 'mean': [round(float(v), 4) for v in clipped.mean((0, 1))]})
        planes.append((1 + np.round((clipped - RANGE[0]) / (RANGE[1] - RANGE[0]) * STEPS)).astype(np.uint8))
        print(names[-1]['name'], names[-1]['mean'], f'{(grid != clipped).mean():.2%} outside the range')
    header = json.dumps({'zoom': ZOOM, 'x0': x0, 'y0': y0, 'w': w, 'h': h, 'sets': names}, separators=(',', ':')).encode()
    raw = len(header).to_bytes(4, 'little') + header + b''.join(p.tobytes() for p in planes)
    OUT.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f'{OUT}: {w} x {h} nodes, {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
