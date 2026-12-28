"""IGN BD ORTHO close passes, cache in the current directory. Needs Pillow."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
import json
from PIL import Image

ASSETS=Path(__file__).resolve().parents[1]/'bench/demo-flyby/assets'
# Centres in flight X/Z, each square spans 320 m in Lambert-93.
CENTRES=[[-260,1340],[-1120,2120],[2140,2240],[-1380,424],[-1620,2080],[-620,2420]]
SIDE=1024
SPAN=320

def inset(p):
    x,z=p
    cx,cy,r=707000+x,6159000-z,SPAN//2
    box=f'{cx-r},{cy-r},{cx+r},{cy+r}'
    cache=Path('ortho_'+box+'.jpg')
    if not cache.exists():
        url=('https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
             '&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=&CRS=EPSG:2154&BBOX='+box+
             f'&WIDTH={SIDE}&HEIGHT={SIDE}&FORMAT=image/jpeg')
        with urlopen(url,timeout=100) as response:
            data=response.read()
        if not data.startswith(b'\xff\xd8'):
            raise ValueError(box)
        cache.write_bytes(data)
    image=Image.open(cache)
    assert image.size==(SIDE,SIDE)
    return image

if __name__=='__main__':
    atlas=Image.new('RGB',(SIDE*2,SIDE*3))
    with ThreadPoolExecutor(3) as pool:
        for i,image in enumerate(pool.map(inset,CENTRES)):
            atlas.paste(image,(i%2*SIDE,i//2*SIDE))
    atlas.save(ASSETS/'insets.webp',quality=91)
    (ASSETS/'insets.json').write_text(json.dumps(dict(centres=CENTRES,span=SPAN))+'\n')
