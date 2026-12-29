"""Plant the trees and shrubs that stand outside mapped woodland, for N15.

bake-flyby-cover.py keeps LiDAR treetops in mapped woods only, so a lone tree
was just a green patch of the photo. Uses only the checked-in survey. Run with
Python 3, NumPy, Pillow and SciPy. No remote inputs. Writes three assets:
- lone-plants.gz, the missing plants, in the 12 m cells of crowns.gz
- the alpha of bay.webp, the green patches left with no plant on them. The
  colour stream of the photo is copied untouched
- bare-ground.gz, the colour those patches fade to
"""
from pathlib import Path
import gzip
import io
import struct

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter

ASSETS = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
SPAN = 8000  # metres across the bay
SIDE = 4000  # cells of the analysis, those of cover.gz
CELL = SPAN // SIDE  # metres per cell
SLICE = 512  # one slice of the ground surface array
NEARBY = 22  # m, how far bare ground is looked for around a patch
WIDEST = 20  # m, half width from which a green area reads as a field or a pitch
TOWN = (18, 40)  # m from a building over which gardens hand over to open land
PLANT = (1.5, 20)  # m, LiDAR height range of a tree or shrub
LEAF = .04  # green over red of a plant once drawn
DARKER = .12  # below the ground around, a patch without LiDAR is a shrub
SHRUB = (2, 6)  # m, height range of a shrub without LiDAR
PLOT = 12  # m, planting cell of forest.js
PLOTS, WEST, NORTH = 668, 334, 250  # grid of crowns.gz and its flight origin
SURROUNDED = (.25, .5)  # share of clear ground around a patch
FIRM = (.2, .6)  # detection from which a patch fades, and fades fully
LOWEST = 127  # alpha of a full patch, high enough to keep the photo's colour


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def resample(a, side):
    return np.asarray(Image.fromarray(a.astype('f4')).resize((side, side), Image.Resampling.BILINEAR))


def drawn_colour(photo):
    # The haze and vegetation remap at the top of the terrain shader. Dark
    # pixels turn green there, so patches are judged after it.
    c = np.maximum(0, (photo - [.027, .039, .061]) * [1.08, 1.1, .98])
    v = (1 - step(.28, .61, c[..., 0]))[..., None]
    return np.sqrt(c * c * ((1 - v) * [1.14, 1.02, .92] + v * [.81, 1.10, .66]))


def survey():
    raw = gzip.decompress((ASSETS / 'cover.gz').read_bytes())
    half = SIDE // 2
    zones = np.frombuffer(raw, 'u1', SIDE**2).reshape(SIDE, SIDE)
    heights = np.frombuffer(raw, 'u1', half**2, SIDE**2).reshape(half, half)
    heights = (heights.repeat(2, 0).repeat(2, 1) - 1.) * .5
    hedges = Image.new('L', (SIDE, SIDE))
    pen, run = ImageDraw.Draw(hedges), []
    for x, z in [*np.frombuffer(raw, '<i2', -1, SIDE**2 + 2 * half**2).reshape(-1, 2).tolist(), (-32768, 0)]:
        if x == -32768:
            if len(run) > 1:
                pen.line(run, fill=1, width=5)
            run = []
        else:
            run.append(((x / 4 + SPAN / 2) / CELL, (z / 4 + SPAN / 2 - 1000) / CELL))
    grid = 1024
    raw = gzip.decompress((ASSETS / 'collioure.gz').read_bytes())
    delta = np.frombuffer(raw, '<u2', grid**2, 3 * grid**2).reshape(grid, grid)
    land = resample(np.cumsum(delta, axis=1, dtype='u2') / 32. - 64, SIDE) > 2
    canopy = np.frombuffer(raw, 'u1', grid**2, 5 * grid**2).reshape(grid, grid) / 255
    index = (np.arange(SIDE) * CELL + CELL // 2) * grid // SPAN
    vines = zones >= 32
    # Vines and mapped scrub do not count. They are low and stop at 78 m, so
    # the photographed trees among them show without a plant.
    plants = np.maximum.reduce([
        ((zones >= 16) & (zones < 32)) * 1.,
        np.asarray(hedges),
        step(.15, .5, canopy[index][:, index]) * ~vines,
    ])
    lots = np.fromfile(ASSETS / 'buildings.bin', '<i2').reshape(-1, 8)[:, :2] / 4
    town = np.ones((SIDE, SIDE), bool)
    i, j = np.clip((lots + [SPAN / 2, SPAN / 2 - 1000]) // CELL, 0, SIDE - 1).astype(int).T
    town[j, i] = False
    return plants, heights, land, land * step(*TOWN, distance_transform_edt(town) * CELL)


def strays(photo, plants, open_land):
    shown = drawn_colour(photo)
    green = shown[..., 1] - shown[..., 0]
    bare = step(.34, .48, photo[..., 0]) * (1 - step(-.02, .04, green)) * (1 - plants) * open_land
    bare *= 1 - step(.12, .2, photo[..., 0] - photo[..., 1])  # roofs
    share = gaussian_filter(bare, NEARBY / CELL)
    ground = np.stack([gaussian_filter(bare * photo[..., c], NEARBY / CELL) for c in range(3)], -1)
    ground /= np.maximum(share, 1e-4)[..., None]
    near = drawn_colour(ground)
    darker = near[..., 0] - shown[..., 0]
    differs = step(.05, .12, green - near[..., 1] + near[..., 0]) * step(.05, .15, darker)
    # Opening keeps what is wide enough to be read as a field or a pitch.
    core = distance_transform_edt(green > LEAF) * CELL >= WIDEST
    field = distance_transform_edt(~core) * CELL < WIDEST + CELL
    patch = differs * (1 - plants) * open_land * ~field * step(*SURROUNDED, share)
    return green, darker, patch, np.where(share[..., None] > .001, ground, photo)


def lone_plants(green, darker, patch, plants, heights, land):
    """Height in metres of each unplanted tree or shrub, else 0."""
    measured = (heights >= PLANT[0]) & (heights <= PLANT[1]) & (green > LEAF)
    # Without LiDAR, a shrub is taken to be as tall as its patch is wide.
    guess = (heights < 0) & (patch > .5) & (darker > DARKER)
    tall = np.where(measured, heights, 0)
    tall += guess * np.clip(2 * CELL * distance_transform_edt(guess), *SHRUB)
    return tall * land * (plants < .5)


def plots(tall):
    # One plant per cell, like crowns.gz: X and Z in half metres, height in
    # quarter metres. Cells hold a mapped treetop first, see cover.js.
    out = np.zeros((PLOTS, PLOTS, 3), 'u1')
    z, x = np.nonzero(tall)
    order = np.argsort(gaussian_filter(tall, 1)[z, x], kind='stable')
    z, x, top = z[order], x[order], tall[z[order], x[order]]
    px, pz = (x + .5) * CELL - SPAN / 2, (z + .5) * CELL - SPAN / 2 + 1000
    i, j = (px // PLOT).astype(int), (pz // PLOT).astype(int)
    # The tallest is written last and wins its cell.
    out[j + NORTH, i + WEST] = np.stack([2 * (px - i * PLOT), 2 * (pz - j * PLOT), 4 * top], -1).astype('u1')
    return out


def chunks(data):
    at = 12
    while at < len(data):
        size = struct.unpack('<I', data[at + 4:at + 8])[0]
        yield data[at:at + 4], data[at + 8:at + 8 + size]
        at += 8 + size + size % 2


def set_alpha(path, alpha):
    # Pillow would compress the photo a second time. Swap the alpha chunk only.
    probe = io.BytesIO()
    Image.merge('RGBA', [Image.new('L', alpha.size)] * 3 + [alpha]).save(probe, 'WEBP', quality=1, alpha_quality=100)
    parts = {**dict(chunks(probe.getvalue())), b'VP8 ': dict(chunks(path.read_bytes()))[b'VP8 ']}
    body = b'WEBP' + b''.join(
        k + struct.pack('<I', len(parts[k])) + parts[k] + b'\0' * (len(parts[k]) % 2) for k in (b'VP8X', b'ALPH', b'VP8 '))
    path.write_bytes(b'RIFF' + struct.pack('<I', len(body)) + body)


if __name__ == '__main__':
    path = ASSETS / 'bay.webp'
    image = Image.open(path).convert('RGB')
    photo = np.asarray(image.resize((SIDE, SIDE), Image.Resampling.BILINEAR)) / 255
    plants, heights, land, open_land = survey()
    green, darker, patch, ground = strays(photo, plants, open_land)
    tall = lone_plants(green, darker, patch, plants, heights, land)
    lone = plots(tall)
    (ASSETS / 'lone-plants.gz').write_bytes(gzip.compress(lone.tobytes(), 7, mtime=0))
    # Cover the soft rim of a patch too, or it stays as a green ring.
    patch *= ~maximum_filter(tall > 0, 5)
    patch = gaussian_filter(step(*FIRM, maximum_filter(patch, 3)), .8)
    levels = np.rint(resample(patch, image.width) * 16) / 16
    set_alpha(path, Image.fromarray(np.rint(255 - (255 - LOWEST) * levels).astype('u1')))
    assert np.array_equal(np.asarray(Image.open(path).convert('RGB')), np.asarray(image))
    colour = np.stack([resample(ground[..., c], SLICE) for c in range(3)] + [np.ones((SLICE, SLICE))], -1)
    raw = np.rint(np.clip(colour, 0, 1) * 255).astype('u1').tobytes()
    (ASSETS / 'bare-ground.gz').write_bytes(gzip.compress(raw, 7, mtime=0))
    measured = plots(tall * (heights >= 0))[..., 2] > 0
    print('plants', np.count_nonzero(lone[..., 2]), 'of which LiDAR', np.count_nonzero(measured))
    print('faded', round((patch > .4).sum() * CELL**2 / 1e4, 1), 'ha, photo', path.stat().st_size, 'bytes')
