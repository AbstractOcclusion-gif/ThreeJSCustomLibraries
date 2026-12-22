"""Rebuild the local flight index from an API Découpage administratif JSON snapshot.
Download https://geo.api.gouv.fr/communes?fields=nom,code,mairie,centre&format=json once.
From the repository root run python scripts/earth/france/communes.py snapshot.json
"""
import gzip
import json
from pathlib import Path
import sys

def build(rows):
    cells = {}
    seen = set()
    for row in sorted(rows, key=lambda x: x['code']):
        name, code = row['nom'], row['code']
        lon, lat = (row.get('mairie') or row['centre'])['coordinates']
        if not name or code in seen or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(code)
        seen.add(code)
        # 0.25 degree cells, 0.0001 degree coordinates.
        x, y = round(lon * 10000), round(lat * 10000)
        key = f'{y // 2500}/{x // 2500}'
        cells.setdefault(key, []).extend([y, x, name])
    if len(seen) < 34000:
        raise ValueError('Incomplete extract')
    return json.dumps(cells, separators=(',', ':'), ensure_ascii=False).encode()

if __name__ == '__main__':
    data = build(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')))
    out = Path('bench/demo-earth/maps/communes.gz')
    out.write_bytes(gzip.compress(data, mtime=0))
