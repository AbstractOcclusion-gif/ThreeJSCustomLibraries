"""Generate E19 local navigation data. See maps/CREDITS.md for input URLs."""
import gzip, json, math, sys, zipfile
from pathlib import Path
from shapely.geometry import shape, LineString

folder = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / 'bench/demo-earth/maps'
regions = []
# The generalized coastline displaces the border by several hundred metres
# near Cerbère. Sample the southern limit of its official commune polygon.
commune = shape(json.loads((folder/'cerbere.json').read_text())['features'][0]['geometry'])
edge = []
for k in range(49):
    x = 3.124 + k*.001
    line = LineString([(x,42.4),(x,42.47)])
    edge.append(round(commune.intersection(line).bounds[1],6))
(out/'cerbere.json').write_text(json.dumps(dict(west=3.124,step=.001,edge=edge))+'\n')
for feature in json.loads((folder/'countries.json').read_text())['features']:
    country = feature['properties']['ADMIN']
    if country not in ('Spain', 'France'):
        continue
    for polygon in shape(feature['geometry']).geoms:
        if polygon.area < .00004:
            continue
        p = polygon.simplify(.003)
        regions.append([country[:2], list(p.bounds),
                        [[[round(x,4),round(y,4)] for x,y in ring.coords]
                         for ring in [p.exterior,*p.interiors]]])
(out/'coverage.json').write_text(json.dumps(regions,separators=(',',':'))+'\n')
cells = {}
for src, name in [('cities','cities15000'),('ES','ES')]:
    with zipfile.ZipFile(folder/(src+'.zip')).open(name+'.txt') as rows:
        for line in rows:
            p = line.decode().split('\t')
            if p[8]=='FR' or (src=='cities' and p[8]=='ES'):
                continue
            if p[7] not in ('PPL','PPLA','PPLA2','PPLA3','PPLA4','PPLC'):
                continue
            y,x = map(float,p[4:6])
            key = f'{math.floor(y*4)}/{math.floor(x*4)}'
            cells.setdefault(key,[]).extend([round(y*10000),round(x*10000),p[1]])
raw = json.dumps(cells,ensure_ascii=False,separators=(',',':')).encode()
(out/'world-names.gz').write_bytes(gzip.compress(raw,mtime=0))
print(len(regions), sum(len(v)//3 for v in cells.values()))
