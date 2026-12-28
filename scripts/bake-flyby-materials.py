"""Offline material weights and close surface data for the N08.1 flight.

Uses only the checked-in Collioure survey and CC0 terrain textures.
Run with Python 3, NumPy, Pillow and SciPy. No remote inputs.
"""
from pathlib import Path
import gzip

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'bench/demo-flyby/assets'
SIDE = 1000
STEP = 8  # metres per texel
RELIEF = 512
LAYERS = ('sparse_grass', 'dry_ground_rocks', 'gravelly_sand', 'grass_path_2')


def save(name, data):
    raw = data.tobytes()
    packed = gzip.compress(raw, 7, mtime=0)
    (ASSETS / name).write_bytes(packed)
    print(name, len(raw), 'bytes, packed', len(packed))


def resample(image, side):
    return np.asarray(image.resize((side, side), Image.Resampling.BILINEAR), dtype=np.float32)


def saturate(x):
    return np.clip(x, 0, 1)


def material_map():
    # Same 2 m density samples and polygon tags as growTile. Average the
    # fractions of each cover type, never average vineyard bearing codes.
    with gzip.open(ASSETS / 'cover.gz') as f:
        zones = np.frombuffer(f.read(4000**2), 'u1').reshape(4000, 4000)

    def fraction(values):
        return values.reshape(SIDE, 4, SIDE, 4).mean(axis=(1, 3), dtype=np.float32)

    vine = fraction(zones >= 32)
    wood = fraction((zones >= 16) & (zones < 32))
    scrub = fraction((zones >= 8) & (zones < 16))
    green = fraction(np.where(zones >= 32, .17, (zones & 7) / 7))
    # Decode the north-first 8 km bay exactly as in coast.js.
    with gzip.open(ASSETS / 'collioure.gz') as f:
        f.seek(3 * 1024**2)
        delta = np.frombuffer(f.read(2 * 1024**2), '<u2').reshape(1024, 1024)
    h = np.cumsum(delta, axis=1, dtype='uint16').astype('f') / 32 - 64
    elevation = resample(Image.fromarray(h), SIDE)
    slope = np.hypot(*np.gradient(elevation, STEP))
    r, g, b = resample(Image.open(ASSETS / 'bay.webp').convert('RGB'), SIDE).transpose(2, 0, 1)
    # These are preferences, not surveyed geology. Favour dry soil between
    # vines. Limit beach gravel to low, level, relatively bright foreshore.
    bright = saturate((g - 58) / 65)
    coast = saturate((7 - elevation) / 5) * saturate((.38 - slope) / .25)
    sand = coast * bright * (1 - green)
    grass = saturate(.86 * green + .13 * wood + .09 * scrub) * (1 - .5 * vine)
    rock = saturate(.12 + .82 * saturate((slope - .11) / .57) + .21 * vine + .10 * scrub)
    rock *= (1 - .6 * green) * (1 - sand)
    # Bare, grey or roof-coloured urban sites keep more of their photograph.
    natural = saturate(wood + scrub + vine + green + sand + .6 * rock)
    confidence = (.18 + .82 * natural) * (1 - .7 * saturate((r - g - 19) / 25) * (1 - natural))
    confidence *= saturate((elevation + 3) / 4) * saturate((g - b + 21) / 23)
    # XYZ are candidate weights over a shared soil base. W controls the
    # strength. Quantisation makes the map small and bilinear-safe.
    planes = [gaussian_filter(channel, .58) for channel in (grass, rock, sand, confidence)]
    field = np.stack(planes, axis=-1)
    assert np.isfinite(field).all() and field.min() >= 0 and field.max() <= 1.00001
    save('materials.gz', (np.rint(field * 51) * 5).astype('u1'))


def surface_array():
    # Normal XY, roughness and height aligned with the four colour layers.
    # Re-centre each height distribution so tall features win locally only.
    layers = []
    for name in LAYERS:
        folder = ROOT / 'assets/terrain' / name
        normal = resample(Image.open(folder / 'normal.jpg').convert('RGB'), RELIEF)
        rough = resample(Image.open(folder / 'roughness.jpg').convert('L'), RELIEF)
        height = resample(Image.open(folder / 'height.jpg').convert('L'), RELIEF)
        height = np.clip(128 + (height - height.mean()) * 40 / max(1, height.std()), 0, 255)
        surface = np.dstack((normal[:, :, :2], rough, height))
        layers.append(np.flipud(surface).astype('u1'))
    save('ground-surface.gz', np.stack(layers))


if __name__ == '__main__':
    material_map()
    surface_array()
