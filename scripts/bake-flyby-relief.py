"""N07 Collioure. Run in an external IGN cache with N06 cover already built.
IGN LiDAR HD MNT, EPSG:2154, 50 cm pixels. Python, Pillow, NumPy, SciPy.
"""
import gzip
import importlib
import json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

kit = importlib.import_module('bake-flyby-cover')
assets = kit.ASSETS
step = 1.5
x0, z0 = -2001, -1000.5
width, height = 3335, 2668
shape = height, width


def ramp(a, low, high):
    q = np.clip((a-low)/(high-low), 0, 1)
    return q*q*(3-2*q)


def sample_mnt():
    # Join before filtering. The NW corner in the IGN label is the centre
    # of pixel (0,0). Keep the exact 1.5 m clipmap phase across tile edges.
    grid = np.full((8004, 10005), -9999, 'f')
    tiles = {f['properties']['coordonnees_nw']: f['properties']['url_mnt']
             for f in kit.vectors('IGNF_LIDAR-HD_METADONNEE:metadata')}
    keys = sorted(kit.CORE - {'0707-6160', '0708-6160'})
    for key in keys:
        east, north = (int(v)*1000 for v in key.split('-'))
        with Image.open(kit.fetch('MNT_'+key+'.tif', tiles[key])) as tile:
            assert tile.size == (2000, 2000)
            assert tile.tag_v2[33922][3:5] == (east-.25, north+.25)
            assert tile.tag_v2[33550][:2] == (.5, .5)
            i, j = int((east-707000-x0)*2), int((6159000-north-z0)*2)
            grid[j:j+2000, i:i+2000] = np.asarray(tile)
    good = np.isfinite(grid) & (grid > -10) & (grid < 1000)
    # No perturbation near an unmeasured pixel, including coastal voids.
    valid = nd.minimum_filter(good, 3, mode='constant')[::3, ::3].copy()
    grid[~good] = 0
    return nd.gaussian_filter(grid, .73)[::3, ::3].copy(), valid


def protected():
    # Footprints, bridge ramps and static wall mesh must keep their N06 bases.
    def pixel(x, z, *_):
        return round((x-x0)/step), round((z-z0)/step)

    mask = Image.new('L', (width, height), 1)
    pen = ImageDraw.Draw(mask)
    for x, z, w, d, _, _, yaw, _ in np.fromfile(assets/'buildings.bin', '<i2').reshape(-1, 8):
        c, s = np.cos(yaw/1e4), np.sin(yaw/1e4)
        pen.polygon([pixel(x/4+c*a+s*b, z/4-s*a+c*b)
                     for a, b in [(-w/20, -d/20), (w/20, -d/20), (w/20, d/20), (-w/20, d/20)]], 0)
    for obj in json.loads((assets/'landmarks.json').read_text()):
        pen.polygon([pixel(*p) for p in obj['outline']], 0)
    network = json.loads((assets/'networks.json').read_text())
    for line in network['bridges']+network['walls']:
        pen.line([pixel(*p) for p in line['points']], 0, width=max(1, round(line.get('width', 1)/step)))
    return nd.distance_transform_edt(np.asarray(mask)).astype('f')*step


def bake():
    fine, valid = sample_mnt()
    x = x0+step*np.arange(width, dtype='f')
    z = z0+step*np.arange(height, dtype='f')
    old = np.frombuffer(gzip.decompress((assets/'collioure.gz').read_bytes()), '<u2',
                        offset=3*1024**2, count=1024**2).reshape(1024, 1024)
    old = old.cumsum(axis=1, dtype=np.uint16).astype('f')/32-64
    base = nd.map_coordinates(old, np.meshgrid((z-1000)*.128+511.5, x*.128+511.5, indexing='ij'), order=1)
    zones = np.frombuffer(gzip.decompress((assets/'cover.gz').read_bytes()), 'u1',
                          count=4000**2).reshape(4000, 4000)
    vineyard = zones[np.ix_(((z+3000)/2).astype(int), ((x+4000)/2).astype(int))] >= 32
    # Suppress the coastal shelf, missing neighbours and seams at the survey rim.
    edge = nd.distance_transform_edt(valid).astype('f')*step
    weight = ramp(edge, 12, 55)*ramp(np.minimum(fine, base), 4, 12)*ramp(protected(), 3, 10)
    # Split the actual measured profile into a continuous hillside and
    # local benches. Never create a staircase from absolute elevation.
    broad = nd.gaussian_filter(fine, 1.45)
    parcel = nd.gaussian_filter(nd.maximum_filter(vineyard, 3).astype('f'), .85)
    terrain = fine + parcel*(broad-fine)
    dz, dx = np.gradient(fine, step)
    slope = np.hypot(dx, dz)
    contrast = slope - nd.gaussian_filter(slope, 2.4)
    face = ramp(slope, .38, .82)*ramp(contrast, .035, .24)*parcel*weight
    # Two signed planes. 5 cm terrain, 4 cm bench with two low bits of
    # riser confidence. Group by channel for better gzip compression.
    delta = np.rint((terrain-base)*weight*20).clip(-127, 127).astype('i1')
    bench = np.rint((fine-broad)*parcel*weight*25).clip(-31, 31).astype('i1')
    strength = np.rint(face*3).astype('i1')
    packed = delta.tobytes()+((bench << 2) | strength).tobytes()
    data = gzip.compress(packed, compresslevel=6, mtime=0)
    (assets/'relief.gz').write_bytes(data)
    for name, a in [('terrain', delta), ('bench', bench), ('faces', strength)]:
        print(name, np.count_nonzero(a), np.percentile(a, [0, 1, 50, 99, 100]))
    print(len(data), 'bytes')


if __name__ == '__main__':
    bake()
