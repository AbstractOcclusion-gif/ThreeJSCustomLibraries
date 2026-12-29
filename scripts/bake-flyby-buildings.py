"""Flyby N08. Run in an external IGN cache with NumPy, SciPy, Pillow and Shapely >= 2.1.
BD TOPO batiment in Lambert-93. Only the derived binary enters the offline application.
"""
import gzip
import importlib
import json
from collections import Counter
import math
import numpy as np
from scipy.spatial import cKDTree
import shapely as sh
from shapely.ops import split

kit = importlib.import_module('bake-flyby-cover')
ASSETS = kit.ASSETS
USES = ['Indifférencié', 'Résidentiel', 'Commercial et services', 'Industriel',
        'Annexe', 'Agricole', 'Sportif', 'Religieux']

# Last year of each age class. The tax file rounds most old houses to 1900.
AGES = [1900, 1948, 1974, 1999]
NEIGHBOURS, STREET = 5, 80  # known years looked at around a lot, within metres


def district(box):
    w, s, e, n = box
    name = f'b8-{w}-{n}-{e-w}.json'
    q = kit.urlencode(dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES='BDTOPO_V3:batiment',
                           SRSNAME='EPSG:2154', BBOX=f'{w},{s},{e},{n},urn:ogc:def:crs:EPSG::2154',
                           OUTPUTFORMAT='application/json', COUNT=5000))
    reply = json.loads(kit.fetch(name, 'https://data.geopf.fr/wfs/ows?'+q).read_bytes())
    if int(reply['numberMatched']) != len(reply['features']):
        raise ValueError(f'Incomplete district {name}')
    return reply['features']


def survey():
    boxes = [(w, n-2000, w+2000, n) for w in range(703000, 711000, 2000) for n in range(6156000, 6164000, 2000)]
    with kit.ThreadPoolExecutor(3) as pool:
        unique = {f['properties']['cleabs']: f for batch in pool.map(district, boxes) for f in batch}
    features = [unique[k] for k in sorted(unique)]
    polygons = sh.from_geojson([json.dumps(f['geometry']) for f in features])
    if not np.all(sh.get_num_geometries(polygons) == 1):
        raise ValueError('Review new multipart buildings before baking')
    polygons = sh.get_geometry(polygons, 0)
    polygons = sh.transform(polygons, lambda xy: np.round((xy-[707000, 6159000])*[1, -1], 1))
    return polygons, [f['properties'] for f in features]


def shell(polygon, x, z, angle):
    # The ridge follows the long axis already used by the village. Split
    # the surveyed footprint at that line before triangulating each pitch.
    # This preserves courtyards and avoids triangles bridging a ridge.
    c, s = math.cos(angle), math.sin(angle)
    polygon = sh.orient_polygons(polygon, exterior_cw=True)
    rings = [list(r.coords)[:-1] for r in [polygon.exterior, *polygon.interiors]]
    mid = sum([min(s*px+c*pz for px,pz in rings[0]), max(s*px+c*pz for px,pz in rings[0])])/2
    v = mid-s*x-c*z
    ridge = sh.LineString([(x+s*v+c*t, z+c*v-s*t) for t in (-500, 500)])
    # Local centimetres, with the original N07 centre retained as the key.
    def key(pt):
        return round((pt[0]-x)*100), round((pt[1]-z)*100)
    vertices = {}
    counts = []
    for ring in rings:
        before = len(vertices)
        for a,b in zip(ring, ring[1:]+ring[:1]):
            vertices[key(a)] = len(vertices)
            va, vb = (s*px+c*pz-mid for px,pz in [a,b])
            if va*vb < 0:
                t = va/(va-vb)
                p = key((a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])))
                if p not in (key(a),key(b)):
                    vertices[p] = len(vertices)
        counts.append(len(vertices)-before)
    assert list(vertices.values()) == list(range(len(vertices)))
    indices = []
    area = 0
    for part in split(polygon, ridge).geoms:
        for tri in sh.get_parts(sh.constrained_delaunay_triangles(part)):
            a,b,d = [key(p) for p in list(tri.exterior.coords)[:3]]
            cross = (b[0]-a[0])*(d[1]-a[1])-(d[0]-a[0])*(b[1]-a[1])
            if cross == 0:
                continue
            if cross > 0:
                b,d = d,b
            indices.extend([vertices[a], vertices[b], vertices[d]])
            area += abs(cross)/20000
    assert len(indices) and abs(area-polygon.area) < .02*polygon.area+.1
    return [len(counts),len(indices),*counts,*(n for p in vertices for n in p),*indices]


def year(f):
    return int(f['date_d_apparition'][:4]) if f['date_d_apparition'] else 0


def facts(lots, records):
    # Four bytes per lot: age class, first Cerema wall code, homes, flags.
    # Flag 1 is a light structure, 2 an age taken from the neighbours.
    years = np.array([year(f) for f in records])
    where = lots[:, :2]/4
    known = np.flatnonzero(years)
    far, near = cKDTree(where[known]).query(where, k=NEIGHBOURS, distance_upper_bound=STREET)
    out = np.zeros((len(lots), 4), 'u1')
    for i, f in enumerate(records):
        guess = years[known[near[i][np.isfinite(far[i])]]]
        when = years[i] or (int(np.median(guess)) if len(guess) else 0)
        wall = (f['materiaux_des_murs'] or '0').strip('0')[:1] or '0'
        out[i] = [np.searchsorted(AGES, when) + 1 if when else 0, int(wall) if wall.isdigit() else 0,
                  min(255, f['nombre_de_logements'] or 0),
                  bool(f['construction_legere']) + 2*(not years[i] and when > 0)]
    print('Age classes', Counter(out[:, 0].tolist()), 'own year', int((years > 0).sum()),
          'light', int((out[:, 3] & 1).sum()), 'walls', Counter(out[:, 1].tolist()))
    return out


def bake():
    polys, props = survey()
    lots = np.fromfile(ASSETS/'buildings.bin', '<i2').reshape(-1, 8)
    centres = sh.get_coordinates(sh.centroid(sh.oriented_envelope(polys)))
    distance, ids = cKDTree(centres).query(lots[:, :2]/4)
    if len(set(ids)) != len(lots):
        raise ValueError('Building match is not one to one')
    values = [8, len(lots)]
    uses = Counter()
    for lot, i, error in zip(lots, ids, distance):
        x,z = lot[:2]/4
        poly, f = polys[i], props[i]
        # The old rectangular lots were deliberately narrowed. Reapply the
        # same packing rule to verify matches wherever the centre differs.
        w,d = lot[2:4]/20
        angle = lot[6]/10000
        c,s = math.cos(angle),math.sin(angle)
        old = sh.Polygon([(x+c*a+s*b,z-s*a+c*b) for a,b in [(w,d),(-w,d),(-w,-d),(w,-d)]])
        overlap = sh.intersection(old,poly).area/min(poly.area,old.area)
        if error > 3 or (error > .19 and overlap < .42):
            raise ValueError(f'Check {f["cleabs"]} at {x},{z} ({error}, {overlap})')
        use = USES.index(f['usage_1'])
        second = USES.index(f['usage_2']) if f['usage_2'] else 0
        uses[(use, second)] += 1
        height = round(10*(f['hauteur'] or 0))
        peak = f['altitude_maximale_toit']
        floors = f['nombre_d_etages'] or 0
        values += [use, second, height, round(10*peak) if peak is not None else -32768,
                   floors, round(poly.area), *shell(poly,x,z,angle)]
    print('Primary / secondary usages', uses)
    payload = np.asarray(values, dtype='<i2').tobytes()
    data = gzip.compress(payload, mtime=0)
    print(len(payload),len(data))
    (ASSETS/'district.gz').write_bytes(data)
    (ASSETS/'facts.bin').write_bytes(facts(lots, [props[i] for i in ids]).tobytes())


if __name__ == '__main__':
    bake()
