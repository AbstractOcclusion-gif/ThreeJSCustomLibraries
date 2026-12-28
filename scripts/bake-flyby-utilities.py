"""N09. Run from a writable cache outside the checkout, with pyproj.
Keep Enedis support observations and overhead routes in separate files.
"""
import json
from pathlib import Path
from urllib.request import urlopen
from pyproj import Transformer

ASSETS = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
ROOT = 'https://opendata.enedis.fr/data-fair/api/v1/datasets/'
BBOX = '3.046,42.495,3.136,42.558'
PROJECT = Transformer.from_crs(4326, 2154, always_xy=True).transform


def observations(key, name):
    url = ROOT + name + '/lines?bbox=' + BBOX + '&size=1000&select=geometry'
    page, seen = 0, 0
    while url:
        path = Path(key + 'full9' + (str(page) if page else '') + '.json')
        if not path.exists():
            with urlopen(url, timeout=60) as response:
                raw = response.read()
            json.loads(raw)
            path.write_bytes(raw)
        data = json.loads(path.read_bytes())
        for row in data['results']:
            yield json.loads(row['geometry'])['coordinates']
            seen += 1
        url = data.get('next')
        if url and not url.startswith(ROOT):
            raise ValueError('Unexpected pagination host')
        page += 1
    if seen != data['total']:
        raise ValueError('Refresh the cache before baking')


def point(ll):
    x, y = PROJECT(*ll[:2])
    return round((x - 707000) * 10), round((6159000 - y) * 10)


def inside(p):
    x, z = p
    return -40000 <= x < 40000 and -30000 <= z < 50000


def routes(key, dataset):
    # Clip at existing nodes. Never connect across gaps in the survey.
    for coords in observations(key, dataset):
        chain = []
        for p in map(point, coords):
            if not inside(p):
                if len(chain) > 1:
                    yield chain
                chain = []
            elif not chain or chain[-1] != p:
                chain.append(p)
        if len(chain) > 1:
            yield chain


def save(name, values):
    (ASSETS / name).write_text(json.dumps(values, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    supports = sorted(set(filter(inside, map(point, observations('p', 'position-geographique-des-poteaux-hta-et-bt')))))
    low = sorted(routes('l', 'reseau-bt'))
    medium = sorted(routes('m', 'reseau-hta'))
    save('supports.json', supports)
    save('overhead.json', {'bt':low, 'hta':medium})
    print(len(supports), 'support records,',len(low), 'BT and',len(medium), 'HTA polylines')
