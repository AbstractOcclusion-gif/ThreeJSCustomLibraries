"""Bake the bed of a river: stones on gravel, and the ripples and foam over them.

Usage: python3 scripts/make-riverbed.py
Writes river-rock.webp, the skin of standing rocks, riverbed.webp (colour) and riverbed.gz, two slices for src/water/river/:
the bed (normal XY, damp shade, height) and the water (slope XY, foam lace, height).
The tile repeats every TILE metres. Colours come from the CC0 sets Mossy Rock and Gravelly Sand.
"""
from pathlib import Path
import gzip

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets/water'
SEED = 11
TILE = 5.0  # m, BED.tile in src/water/river/bed.js
SIDE, RELIEF = 1024, 512  # px, the sizes of the two ground arrays
TOP = .3  # m of height in the full range, BED.relief in bed.js
STONES = 1500
RADIUS = (.035, .36)  # m
SPREAD = 2.1  # power law: how much rarer large stones are
FLAT = (.55, 1.)  # width over length
RISE = (.45, .75)  # height over half length
SUNK = .02  # m, foot of a stone under the gravel
GRAVEL = .05  # m, mean height of the gravel
GREY = np.array([.98, 1., .97])  # tint of the wet gneiss of the Montagne Noire
LICHEN = .35  # share of the photographed colour that stays, as water keeps stones clean
SPECKLE = .55  # share of its light and dark that stays
PERCHED = .06  # m of gravel height above which no small stone comes to rest
RIPPLE = 1.6  # m covered by the water slice, BED.ripple in bed.js
BANDS = ((5, 1.), (11, .5), (23, .22))  # waves across the water slice, amplitude
LACE = (4, 9, 18)  # cells of foam across the slice
QUALITY = 88
ROCK_SIDE = 512  # px of the skin of standing rocks


def noise(rng, side, cells, width=.45):
    """Periodic noise around one spatial frequency, unit variance."""
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(side, 1 / side), np.fft.fftfreq(side, 1 / side)))
    band = np.exp(-(np.log(np.maximum(k, 1e-6) / cells) / width) ** 2)
    out = np.fft.ifft2(np.fft.fft2(rng.standard_normal((side, side))) * band).real
    return out / out.std()


def grey(rgb, share):
    lum = rgb @ np.array([.2126, .7152, .0722])
    return lum[..., None] * (1 - share) + rgb * share


def photo(folder, name):
    image = Image.open(folder / f'{name}.jpg').convert('RGB').resize((SIDE, SIDE), Image.Resampling.LANCZOS)
    return np.asarray(image, np.float32) / 255


def skin(moss):
    """Mossy rock as a stream keeps it: greyer, and without its strongest speckles."""
    moss = grey(moss, LICHEN) * GREY
    return moss.mean((0, 1)) + SPECKLE * (moss - moss.mean((0, 1)))


def bed(rng, moss, gravel):
    """Colour in sRGB and height in metres, both SIDE square."""
    cell = TILE / SIDE
    height = GRAVEL + .012 * noise(rng, SIDE, 9) + .006 * noise(rng, SIDE, 90)
    colour = grey(gravel, .3) * .72
    colour *= (1 + .12 * noise(rng, SIDE, 120))[..., None]
    u = rng.random(STONES)
    low, high = RADIUS[0] ** (1 - SPREAD), RADIUS[1] ** (1 - SPREAD)
    radii = np.sort((low + u * (high - low)) ** (1 / (1 - SPREAD)))
    for r in radii[::-1]:
        x, y, turn = rng.random() * TILE, rng.random() * TILE, rng.random() * np.pi
        flat, rise, tone = rng.uniform(*FLAT), rng.uniform(*RISE), rng.uniform(.62, 1.2)
        reach = int(np.ceil(r / cell)) + 2
        i = np.arange(-reach, reach + 1)
        dx, dy = np.meshgrid(i * cell, i * cell)
        a, b = dx * np.cos(turn) + dy * np.sin(turn), (dy * np.cos(turn) - dx * np.sin(turn)) / flat
        angle = np.arctan2(b, a)
        lump = 1 + .08 * np.sin(3 * angle + turn * 7) + .05 * np.sin(5 * angle + turn * 13)
        d = np.hypot(a, b) / (r * lump)
        # A stream wears stones flat on top.
        dome = rise * r * np.maximum(0, 1 - d ** 2.6) ** .6 - SUNK * min(1, r / .1)
        rows, cols = (int(y / cell) + i) % SIDE, (int(x / cell) + i) % SIDE
        at = np.ix_(rows, cols)
        base = height[at]
        # Large stones lie on the gravel, small ones fill what is left between them.
        stone = GRAVEL + dome if r > .09 else base + dome
        shown = (d < 1) & (stone > base) & ((r > .09) | (base < GRAVEL + PERCHED))
        height[at] = np.where(shown, stone, base)
        shift = rng.integers(SIDE, size=2)
        skin = moss[np.ix_((rows + shift[0]) % SIDE, (cols + shift[1]) % SIDE)] * tone
        colour[at] = np.where(shown[..., None], skin, colour[at])
    hollow = height - gaussian_filter(height, .06 / cell, mode='wrap')
    colour *= np.clip(1 + hollow * 9, .45, 1.15)[..., None]
    return np.clip(colour, 0, 1), np.minimum(height, TOP)


def slopes(height, cell):
    """Unit normal XY. The arrays are stored bottom row first, so Y rises with the row here."""
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * cell)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * cell)
    size = np.sqrt(dx * dx + dy * dy + 1)
    return -dx / size, -dy / size


def byte(x):
    return np.round(np.clip(x, 0, 1) * 255).astype('u1')


def main():
    moss_folder = ROOT / 'assets/terrain/mossy_rock'
    rng = np.random.default_rng(SEED)
    # Rows run bottom to top, as colourArray loads images.
    moss = skin(photo(moss_folder, 'color'))
    Image.fromarray(byte(moss)).resize((ROCK_SIDE, ROCK_SIDE), Image.Resampling.LANCZOS).save(
        ASSETS / 'river-rock.webp', quality=QUALITY, method=6)
    colour, height = bed(rng, moss, photo(ROOT / 'assets/terrain/gravelly_sand', 'color'))
    Image.fromarray(byte(colour[::-1])).save(ASSETS / 'riverbed.webp', quality=QUALITY, method=6)
    h = height.reshape(RELIEF, SIDE // RELIEF, RELIEF, SIDE // RELIEF).mean((1, 3))
    nx, ny = slopes(h, TILE / RELIEF)
    lum = gaussian_filter(h, .1 / (TILE / RELIEF), mode='wrap')
    stones = np.dstack([byte(.5 + .5 * nx), byte(.5 + .5 * ny), byte(.5 + (h - lum) * 5), byte(h / TOP)])
    waves = sum(size * noise(rng, RELIEF, cells) for cells, size in BANDS)
    sx = (np.roll(waves, -1, 1) - np.roll(waves, 1, 1))
    sy = (np.roll(waves, -1, 0) - np.roll(waves, 1, 0))
    steep = 3 * np.hypot(sx, sy).std()
    ridges = sum(np.abs(noise(rng, RELIEF, cells)) / 2 ** k for k, cells in enumerate(LACE))
    # Ranked, so that a threshold of s leaves a share 1 - s of the water under foam.
    lace = 1 - ridges.ravel().argsort().argsort().reshape(ridges.shape) / ridges.size
    water = np.dstack([byte(.5 - .5 * sx / steep), byte(.5 - .5 * sy / steep), byte(lace), byte(.5 + waves / 6)])
    packed = gzip.compress(np.stack([stones, water]).tobytes(), 9, mtime=0)
    (ASSETS / 'riverbed.gz').write_bytes(packed)
    share = np.percentile(h / TOP, [10, 50, 90, 99]).round(2)
    print('riverbed.webp', (ASSETS / 'riverbed.webp').stat().st_size, 'riverbed.gz', len(packed), 'height share', share)


if __name__ == '__main__':
    main()
