"""Bake the C04 village colours from IGN imagery and optional BD TOPO attributes.

Run in an empty scratch directory with numpy, scipy and Pillow installed.
Raster and WFS input files are cached there. Only the compact style table ships.
"""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
import hashlib
import json
import time

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

ASSETS = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
# Same 8 km bay and Lambert-93 origin as bake-flyby.py, with Z increasing south.
EAST, NORTH, TILE = 707000, 6159000, 800
DISTRICTS = {
    'collioure': (705000, 6157400, 708100, 6159800),
    'port': (708100, 6155000, 710900, 6159800),
    'west': (703000, 6154500, 705000, 6162000),
    'south': (705000, 6154000, 708100, 6157400),
    'north': (705000, 6159800, 708100, 6162000),
}
raw = (ASSETS / 'buildings.bin').read_bytes()
lots = np.frombuffer(raw, '<i2').reshape(-1, 8) / [4, 4, 10, 10, 10, 10, 10000, 10]
tiles = {}
for i, (x, z, *_) in enumerate(lots):
    tiles.setdefault((int(x // TILE), int(z // TILE)), []).append(i)


def get(name, url):
    path = Path(name)
    if path.exists():
        return path
    for attempt in range(3):
        try:
            with urlopen(url, timeout=85) as r:
                body = r.read()
            if name.endswith('.jpg'):
                if not body.startswith(b'\xff\xd8'):
                    raise ValueError(body[:240])
            else:
                reply = json.loads(body)
                if len(reply['features']) < int(reply['numberMatched']):
                    raise ValueError('Truncated BD TOPO response')
            path.write_bytes(body)
            print(name, len(body), flush=True)
            return path
        except Exception as e:
            print(name, str(e)[:250], flush=True)
            time.sleep(2 + 3 * attempt)
    raise RuntimeError(name)


def vector(district):
    bbox = ','.join(map(str, DISTRICTS[district])) + ',urn:ogc:def:crs:EPSG::2154'
    query = urlencode(dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature',
                           TYPENAMES='BDTOPO_V3:batiment', SRSNAME='EPSG:2154',
                           BBOX=bbox, OUTPUTFORMAT='application/json', COUNT=5000))
    return get(district + '.json', 'https://data.geopf.fr/wfs/ows?' + query)


def raster(cell):
    u, v = cell
    # Keep a 9 m rim for buildings spanning a seam. Dense areas at 20 cm per
    # requested pixel, scattered buildings at 40 cm.
    span = 4090 if len(tiles[cell]) >= 65 else 2045
    west, north = EAST + u * TILE, NORTH - v * TILE
    bbox = f'{west-9},{north-TILE-9},{west+TILE+9},{north+9}'
    url = ('https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
           '&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:2154&BBOX='
           f'{bbox}&WIDTH={span}&HEIGHT={span}&FORMAT=image/jpeg')
    return get(f'bay_{u}_{v}_{span}.jpg', url)


def download():
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(vector, name) for name in DISTRICTS]
        jobs += [pool.submit(raster, key) for key in sorted(tiles, key=lambda a: -len(tiles[a]))]
        for job in jobs:
            job.result()


def match_footprints():
    """Recover the source polygon lost by the C03 oriented-box export."""
    by_id = {}
    for district in DISTRICTS:
        for f in json.loads(vector(district).read_bytes())['features']:
            by_id[f['id']] = f
    candidates = []
    for f in by_id.values():
        geom = f['geometry']
        if not geom:
            continue
        polygons = geom['coordinates']
        if geom['type'] == 'Polygon':
            polygons = [polygons]
        for poly in polygons:
            ring = (np.array(poly[0])[:, :2] - [EAST, NORTH]) * [1, -1]
            candidates.append((ring, f['properties']))
    tree = cKDTree([(r.max(0)+r.min(0))/2 for r, _ in candidates])
    result = {}
    for i, (x, z, w, d, _, _, yaw, _) in enumerate(lots):
        axes = rotation(yaw)
        best = .24  # quarter-metre quantisation in buildings.bin
        for j in tree.query_ball_point([x, z], max(3, w*.45)):
            ring, attrs = candidates[j]
            xy = (ring - [x, z]) @ axes
            a, b = xy.min(0), xy.max(0)
            error = np.linalg.norm((a+b)*.5)
            if error < best and np.all(b - a >= np.array([w, d]) - .2):
                result[i] = ring, attrs
                best = error
    return result


def rotation(yaw):
    c, s = np.cos(yaw), np.sin(yaw)
    return np.array([[c, s], [-s, c]])


def corners(lot):
    x, z, w, d, _, _, yaw, _ = lot
    return np.array([[-w, d], [w, d], [w, -d], [-w, -d]]) @ rotation(yaw).T * .5 + [x, z]


def roof_pixels(image, key, ring):
    """Erode the actual outline before sampling, keeping street pixels out."""
    from scipy.ndimage import binary_erosion
    scale = image.width / (TILE + 18)
    edge = (ring - np.array(key)*TILE + 9)*scale
    a = np.maximum(0, np.floor(edge.min(0)).astype(int))
    b = np.minimum(image.width, np.ceil(edge.max(0)).astype(int))
    mask = Image.new('1', tuple(b-a))
    ImageDraw.Draw(mask).polygon([tuple(p) for p in edge-a], fill=1)
    core = binary_erosion(np.asarray(mask), iterations=round(.85*scale))
    if core.sum() < 12:
        core = binary_erosion(np.asarray(mask))
    rgb = np.asarray(image.crop((*a, *b)))[core].astype(float)
    if len(rgb) < 10:
        return None
    r, g, b = rgb.T
    valid = (rgb.mean(1) > 69) & (rgb.mean(1) < 237) & (g < r*1.05+4) & (b-r < 35)
    if valid.mean() < .28 or valid.sum() < 10:
        return None
    return np.median(rgb[valid], axis=0)


# Approximate limewash / joinery pairings from Collioure's ZPPAUP, plates
# 27–29. These are illustrative sRGB paints, not observations of individual walls.
PAIRS = [
    ('f3e5cd', '498582'), ('f5e1c4', '486d85'), ('ecd0ad', '708e88'),
    ('f2dcbc', '76817c'), ('f3e9d8', '43789a'), ('e1bd9b', '6e8187'),
    ('efbf78', '597b77'), ('e8a575', '576779'), ('eeb29e', '708b88'),
    ('e5aa88', '698092'), ('d98972', 'f1dec0'), ('f1cc86', '829d88'),
    ('ddac84', '775440'), ('f8d2bb', '527990'), ('eda977', 'eee2cc'),
    ('e79279', '567d85'), ('e6bf9e', '815649'), ('efc3ab', '758779'),
]
PAIRS = np.array([[list(bytes.fromhex(c)) for c in p] for p in PAIRS], dtype=float)


def descriptors(lot, attrs, sample, stats):
    x, z, w, d, h, _, yaw, _ = lot
    # Stable per address even when a new export changes the record order.
    seed = int.from_bytes(hashlib.blake2s(f'{x},{z}'.encode(), digest_size=4).digest(), 'little')
    rng = np.random.default_rng(seed)
    roof = attrs.get('materiaux_de_la_toiture') or ''
    walls = attrs.get('materiaux_des_murs') or ''
    levels = attrs.get('nombre_d_etages') or 0
    use = attrs.get('usage_1')
    industrial = use in ('Industriel', 'Agricole') or (w*d > 470 and h < 8)
    historic = (x/540)**2 + ((z-540)/610)**2 < 1 or ((x-1830)/520)**2 + ((z-1380)/600)**2 < 1
    stone = '1' in walls or '2' in walls
    if levels and 2.15 < h/levels < 4.65:
        stats['storeys'] += 1
    else:
        levels = max(1, round(h/3.15))
    # Cerema Dmatto codes. Combine weak/absent metadata with observed chroma.
    material = next((i for i in [1, 2, 3, 4] if str(i) in roof), 0)
    if material:
        stats['roof material'] += 1
    if stone:
        stats['stone structure'] += 1
    if sample is not None:
        stats['measured'] += 1
        clay = sample[0] - sample[2] > 28
        # A changed covering or mixed-use building can disagree with the tax record.
        if clay:
            material = 1
        elif material == 1 and sample[0] - sample[2] < 9:
            material = 4
    if not material:
        material = 4 if industrial or sample is not None else 1
    if sample is None:
        stats['fallback'] += 1
        sample = np.array([193, 139, 110] if material == 1 else [158, 158, 151]) + rng.uniform(-17, 15)
    # Remove aerial blue haze and temper highlights before dynamic relighting.
    pigment = np.clip((sample - [5, 9, 15]) * .93, 46, 214)
    if material == 1:
        pigment = .82*pigment + .18*np.array([186, 98, 68])
    grand = w > 19 or levels >= 5
    vivid = historic and not grand and rng.random() < .81
    wall, trim = PAIRS[rng.integers(6, len(PAIRS)) if vivid else rng.integers(0, 6 if grand else 12)]
    finish = 0  # limewash
    if industrial:
        finish = 3
        wall = np.array([192, 188, 175])
    elif stone and rng.random() < (.22 if historic else .13):
        finish = 1
        wall = np.array([184, 150, 124])
    elif use == 'Commercial et services' or attrs.get('usage_2') == 'Commercial et services':
        finish = 2
    wall = wall*rng.uniform(.91, 1.01)
    return np.clip(np.round([*pigment, material, *wall, levels, *trim, finish]), 0, 255)


def occlusion():
    """Precompute relative enclosure on the four sides of each house."""
    tree = cKDTree(lots[:, :2])
    out = np.zeros((len(lots), 4), dtype=np.uint8)
    for i, lot in enumerate(lots):
        ring = corners(lot)
        mid = (ring + np.roll(ring, -1, axis=0))/2
        neighbours = tree.query_ball_point(lot[:2], 32+lot[2]/2)
        neighbours.remove(i)
        if not neighbours:
            continue
        near = lots[neighbours]
        rel = mid[:, None, :] - near[None, :, :2]
        c, s = np.cos(near[:, 6]), np.sin(near[:, 6])
        a, b = rel.transpose(2, 0, 1)
        local = np.stack((a*c-b*s, a*s+b*c), axis=-1)
        gap = np.linalg.norm(np.maximum(0, abs(local)-near[:, 2:4]/2), axis=-1)
        outward = (rel * (mid-lot[:2])[:, None, :]).sum(2) < 0
        height = np.maximum(0, near[:, 7]+near[:, 4]-lot[7])
        out[i] = 255 * np.max(outward * height/(height+gap*1.8+1) * np.exp(-gap/14), axis=1)
    return out



def harbour():
    """Blend a sharper ground layer and soft contact darkening below the village."""
    from PIL import ImageEnhance, ImageFilter
    # Each source square maps to a 1024 px quadrant of this north-first inset.
    size = 2048
    photo = Image.new('RGB', (size, size))
    for u in (-1, 0):
        for v in (0, 1):
            with Image.open(raster((u, v))) as img:
                pad = round(img.width * 9 / (TILE+18))
                square = img.crop((pad, pad, img.width-pad, img.height-pad))
                photo.paste(square.resize((size//2, size//2), Image.Resampling.LANCZOS),
                            ((u+1)*size//2, v*size//2))
    photo = ImageEnhance.Color(photo).enhance(1.22)
    mask = Image.new('L', photo.size)
    draw = ImageDraw.Draw(mask)

    def stamp(ring):
        draw.polygon([tuple(p) for p in (ring+[TILE, 0])*(size/(2*TILE))], fill=255)

    for lot in lots:
        stamp(corners(lot))
    for building in json.loads((ASSETS / 'landmarks.json').read_text()):
        stamp(np.asarray(building['outline']))
    contact = np.asarray(mask.filter(ImageFilter.GaussianBlur(2.2)), dtype='f')/255
    alley = np.asarray(mask.filter(ImageFilter.GaussianBlur(8)), dtype='f')/255
    shaded = np.asarray(photo)*(1-.32*contact-.16*alley)[:, :, None]
    Image.fromarray(shaded.astype('uint8')).save(ASSETS/'harbour.webp', quality=89, method=5)


if __name__ == '__main__':
    download()
    shapes = match_footprints()
    print('matched polygons', len(shapes))
    styles = np.zeros((len(lots), 16), dtype=np.uint8)
    stats = Counter()
    for key, ids in tiles.items():
        with Image.open(raster(key)) as image:
            for i in ids:
                ring, attrs = shapes[i] if i in shapes else (corners(lots[i]), {})
                sample = roof_pixels(image, key, ring)
                styles[i, :12] = descriptors(lots[i], attrs, sample, stats)
    styles[:, 12:] = occlusion()
    print(stats)
    harbour()
    (ASSETS/'colours.bin').write_bytes(styles.tobytes())
