"""Bake the N01 road and rail field for the Collioure bay from IGN BD TOPO.

Run by absolute path in an empty scratch directory with numpy installed.
WFS replies are cached there. Two derived assets ship: networks.gz, the
nearest centreline segment for every texel of the bay, which the terrain
shader measures exactly, and networks.json, the surface kinds, the
elevated spans and the walls and quays that become geometry.
"""
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import gzip
import json
import time

import numpy as np

ASSETS = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
# Same Lambert-93 origin and 8 km bay as bake-flyby.py. Z increases south.
ORIGIN_X, ORIGIN_Y = 707000, 6159000
BAY, SOUTH = 8000, 1000
FETCH_TILE = 2000  # m, keeps each WFS reply under the 5000-record limit
WFS_LIMIT = 5000

# Field layout, mirrored by bench/demo-flyby/networks.js.
SIZE = 2048  # texels across the bay, about 3.9 m each
SEARCH = 14.0  # m, a texel keeps a segment only when its centre is this close
STEP = 0.25  # m per count of a stored endpoint offset
WINDOW = 17.0  # m of segment kept either side of its nearest point; with SEARCH it fits a byte
DASH_PERIOD = 13.0  # m from one centre-line dash to the next, stored as a phase per texel

# Surface levels stored in A. The shader blends between neighbours, so the
# order runs from bare earth to painted asphalt.
DIRT, GRAVEL, ASPHALT, MARKED = 0.25, 0.5, 0.75, 1.0
# Half widths in metres for natures that carry no carriageway width.
UNPAVED = {
    'Sentier': (0.6, DIRT),
    'Escalier': (1.0, GRAVEL),
    'Chemin': (1.5, GRAVEL),
    'Route empierrée': (1.75, GRAVEL),
}
SKIPPED = {'Bac ou liaison maritime'}
DEFAULT_CARRIAGEWAY = 4.0  # m, paved roads without a surveyed width
MARKED_MIN_WIDTH = 5.0  # m
MARKED_MIN_LANES = 2
MARKED_MAX_IMPORTANCE = 4  # BD TOPO: 1 is a motorway, 6 a footpath
TRACK_HALF = 2.3  # m of ballast on each side of one track's axis
# BD TOPO construction_lineaire natures that become walls. The line is the
# wall's axis and its altitude the top of the wall.
WALLS = {'Mur de soutènement': 'retaining', 'Mur': 'wall', 'Mur anti-bruit': 'wall', 'Quai': 'quay', 'Ruines': 'ruin'}
WALL_POINT_GAP = 1.0  # m, closer vertices are dropped
NO_HEIGHT = -999  # BD TOPO writes -1000 where a vertex has no altitude


def get(name, url):
    path = Path(name)
    if path.exists():
        return json.loads(path.read_text(encoding='utf-8'))
    for attempt in range(3):
        try:
            with urlopen(url, timeout=85) as r:
                body = r.read()
            reply = json.loads(body)
            if len(reply['features']) < int(reply['numberMatched']):
                raise ValueError('Truncated BD TOPO response')
            path.write_bytes(body)
            print(name, len(reply['features']), flush=True)
            return reply
        except Exception as e:
            print(name, str(e)[:250], flush=True)
            time.sleep(2 + 3 * attempt)
    raise RuntimeError(name)


def layer(typename):
    """Every feature of one BD TOPO class that touches the bay, once."""
    west, south = ORIGIN_X - BAY // 2, ORIGIN_Y - SOUTH - BAY // 2
    found = {}
    for u in range(BAY // FETCH_TILE):
        for v in range(BAY // FETCH_TILE):
            x, y = west + u * FETCH_TILE, south + v * FETCH_TILE
            bbox = f'{x},{y},{x + FETCH_TILE},{y + FETCH_TILE},urn:ogc:def:crs:EPSG::2154'
            query = urlencode(dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature',
                                   TYPENAMES='BDTOPO_V3:' + typename, SRSNAME='EPSG:2154',
                                   BBOX=bbox, OUTPUTFORMAT='application/json', COUNT=WFS_LIMIT))
            reply = get(f'{typename}_{u}_{v}.json', 'https://data.geopf.fr/wfs/ows?' + query)
            found.update((f['properties']['cleabs'], f) for f in reply['features'])
    return list(found.values())


def lines(feature):
    g = feature['geometry']
    parts = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    for part in parts:
        # World metres: X east, Z south, then the surveyed altitude.
        yield np.array([[c[0] - ORIGIN_X, ORIGIN_Y - c[1], c[2] if len(c) > 2 else NO_HEIGHT - 1] for c in part])


def road(p):
    """Half width and surface level of one road segment, or None to leave it out."""
    nature = p['nature']
    if nature in SKIPPED or p.get('fictif'):
        return None
    width = p.get('largeur_de_chaussee') or 0
    if nature in UNPAVED:
        half, level = UNPAVED[nature]
        return max(half, width / 2), level
    width = width or DEFAULT_CARRIAGEWAY
    marked = (width >= MARKED_MIN_WIDTH and (p.get('nombre_de_voies') or 0) >= MARKED_MIN_LANES
              and int(p.get('importance') or 6) <= MARKED_MAX_IMPORTANCE)
    return width / 2, MARKED if marked else ASPHALT


def level_of(p):
    """BD TOPO position relative to the ground: 0 on it, above 0 bridges, below 0 tunnels."""
    try:
        return int(p.get('position_par_rapport_au_sol') or 0)
    except ValueError:
        return 0  # fords and causeways stay on the ground


class Field:
    def __init__(self):
        self.edge = np.full((SIZE, SIZE), np.inf, dtype=np.float32)
        self.segment = np.full((SIZE, SIZE), -1, dtype=np.int32)
        self.ends = []  # ax, az, bx, bz per segment, then the road's length before it
        self.kind = []  # index into self.kinds per segment
        self.kinds = [None]  # 0 means no road near this texel
        self.cell = BAY / SIZE

    def kind_of(self, half, level, rail):
        style = (round(half, 2), level, rail)
        if style not in self.kinds:
            self.kinds.append(style)
        return self.kinds.index(style)

    def stroke(self, a, b, half, level, rail, travelled):
        """Keep, per texel, the segment whose edge it is deepest inside."""
        lo = np.minimum(a, b) - SEARCH
        hi = np.maximum(a, b) + SEARCH
        i0, i1 = (np.floor((np.array([lo[0], hi[0]]) / BAY + 0.5) * SIZE)).astype(int)
        j0, j1 = (np.floor((np.array([lo[1] - SOUTH, hi[1] - SOUTH]) / BAY + 0.5) * SIZE)).astype(int)
        i0, j0 = max(i0, 0), max(j0, 0)
        i1, j1 = min(i1, SIZE - 1), min(j1, SIZE - 1)
        if i0 > i1 or j0 > j1:
            return
        x = ((np.arange(i0, i1 + 1) + 0.5) / SIZE - 0.5) * BAY
        z = ((np.arange(j0, j1 + 1) + 0.5) / SIZE - 0.5) * BAY + SOUTH
        d = b - a
        t = np.clip(((x[None, :] - a[0]) * d[0] + (z[:, None] - a[1]) * d[1]) / max(d @ d, 1e-6), 0, 1)
        distance = np.hypot(a[0] + d[0] * t - x[None, :], a[1] + d[1] * t - z[:, None])
        edge = distance - half
        window = (slice(j0, j1 + 1), slice(i0, i1 + 1))
        closer = (edge < self.edge[window]) & (distance < SEARCH)
        self.edge[window][closer] = edge[closer]
        self.segment[window][closer] = len(self.kind)
        self.ends.append([*a, *b, travelled])
        self.kind.append(self.kind_of(half, level, rail))

    def bytes(self):
        """Endpoint offsets from each texel centre, then a kind index and a dash phase per texel."""
        ends = np.array(self.ends, dtype=np.float64)
        j, i = np.nonzero(self.segment >= 0)
        s = self.segment[j, i]
        centre = np.stack([((i + 0.5) / SIZE - 0.5) * BAY, ((j + 0.5) / SIZE - 0.5) * BAY + SOUTH], axis=1)
        a, b = ends[s, :2], ends[s, 2:4]
        d = b - a
        length = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)
        # Long straights are cut to a window around the point nearest the
        # texel. The cut ends stay on the same line, so nearby distances hold.
        t = np.clip(((centre - a) * d).sum(axis=1) / length**2, 0, 1)
        reach = WINDOW / length
        t0, t1 = np.clip(t - reach, 0, 1), np.clip(t + reach, 0, 1)
        offsets = np.concatenate([a + d * t0[:, None] - centre, a + d * t1[:, None] - centre], axis=1)
        counts = np.round(offsets / STEP) + 128
        if counts.min() < 0 or counts.max() > 255:
            raise ValueError('Segment offset does not fit a byte')
        segments = np.zeros((SIZE, SIZE, 4), dtype=np.uint8)
        segments[j, i] = counts
        kinds = np.zeros((SIZE, SIZE, 2), dtype=np.uint8)
        kinds[j, i, 0] = np.array(self.kind)[s]
        # Where the kept piece starts along its road, as a share of the dash period.
        phase = (ends[s, 4] + t0 * length) % DASH_PERIOD / DASH_PERIOD
        kinds[j, i, 1] = np.round(phase * 256).astype(np.int64) % 256
        return segments.tobytes() + kinds.tobytes()


def main():
    field = Field()
    bridges = []
    stats = dict(ground=0, bridge=0, tunnel=0, skipped=0, metres=0.0)

    def add(feature, half, level, rail):
        height = level_of(feature['properties'])
        for line in lines(feature):
            if height < 0:
                stats['tunnel'] += 1
                continue
            if height > 0:
                stats['bridge'] += 1
                bridges.append(dict(
                    kind='rail' if rail else 'road',
                    width=round(2 * half, 1),
                    level=level,
                    points=[[round(x, 1), round(z, 1)] for x, z, _ in line],
                ))
                continue
            stats['ground'] += 1
            travelled = 0.0
            for a, b in zip(line[:-1, :2], line[1:, :2]):
                field.stroke(a, b, half, level, rail, travelled)
                travelled += float(np.hypot(*(b - a)))
            stats['metres'] += travelled

    for feature in layer('troncon_de_route'):
        style = road(feature['properties'])
        if style is None:
            stats['skipped'] += 1
            continue
        add(feature, style[0], style[1], 0)
    for feature in layer('troncon_de_voie_ferree'):
        tracks = feature['properties'].get('nombre_de_voies') or 1
        add(feature, TRACK_HALF * tracks, GRAVEL, 1)

    walls = []
    for feature in layer('construction_lineaire'):
        kind = WALLS.get(feature['properties']['nature'])
        for line in lines(feature) if kind else []:
            points = [line[0]]
            for point in line[1:]:
                if np.hypot(*(point[:2] - points[-1][:2])) >= WALL_POINT_GAP:
                    points.append(point)
            if len(points) > 1:
                # A missing altitude is null: the page then gives the wall a typical height.
                walls.append(dict(kind=kind, points=[[round(x, 1), round(z, 1), round(y, 1) if y > NO_HEIGHT else None]
                                                     for x, z, y in points]))
    inside = (field.edge < 0).mean()
    print(stats, f'covered {100 * inside:.2f}% of the bay', 'kinds', len(field.kinds) - 1, 'walls', len(walls))
    if len(field.kinds) > 256:
        raise ValueError('Too many surface kinds for one byte')
    (ASSETS / 'networks.gz').write_bytes(gzip.compress(field.bytes(), 9, mtime=0))
    pack = dict(kinds=[[0, 0, 0]] + [list(k) for k in field.kinds[1:]], bridges=bridges, walls=walls)
    (ASSETS / 'networks.json').write_text(json.dumps(pack, separators=(',', ':')) + '\n')


main()
