"""IGN BD ORTHO close passes, cache in the current directory. Needs Pillow."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
import json
from PIL import Image, ImageDraw, ImageFilter
import gzip
import numpy as np

ASSETS=Path(__file__).resolve().parents[1]/'bench/demo-flyby/assets'
# Centres in flight X/Z, each square spans 320 m in Lambert-93.
CENTRES=[[-260,1340],[-1120,2120],[2140,2240],[-1380,424],[-1620,2080],[-620,2420]]
DISTRICTS=[[-40,344],[194,774],[1778,1730],[2066,1468]]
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

def district_shade():
    # Build contact shade from the matched footprints, preserving open courts.
    # This occupies the alpha channel in the last atlas row.
    masks=[Image.new('L',(SIDE//2,SIDE//2),255) for centre in DISTRICTS]
    pens=[ImageDraw.Draw(mask) for mask in masks]
    lots=np.fromfile(ASSETS/'buildings.bin','<i2').reshape(-1,8)
    data=np.frombuffer(gzip.decompress((ASSETS/'district.gz').read_bytes()),'<i2')
    assert data[0]==8 and data[1]==len(lots)
    k=2
    for lot in lots:
        x,z=lot[:2]/4
        nr,nt=map(int,data[k+6:k+8])
        sizes=data[k+8:k+8+nr]
        k+=8+int(nr)
        points=data[k:k+2*int(sum(sizes))].reshape(-1,2)/100+[x,z]
        k+=points.size+int(nt)
        for pen,(cx,cz) in zip(pens,DISTRICTS):
            if max(abs(x-cx),abs(z-cz))>SPAN: continue
            uv=(points-[cx,cz])*(SIDE/2/SPAN)+SIDE/4
            i=0
            for n,size in enumerate(sizes):
                pen.polygon(list(map(tuple,uv[i:i+size])),fill=255 if n else 75)
                i+=int(size)
    assert k==len(data)
    for mask in masks:
        yield Image.blend(mask.filter(ImageFilter.GaussianBlur(1.7)),mask.filter(ImageFilter.GaussianBlur(6)),.32)


if __name__=='__main__':
    atlas=Image.new('RGB',(SIDE*2,SIDE*3+SIDE//2))
    with ThreadPoolExecutor(3) as pool:
        for i,image in enumerate(pool.map(inset,CENTRES)):
            atlas.paste(image,(i%2*SIDE,i//2*SIDE))
        for i,image in enumerate(pool.map(inset,DISTRICTS)):
            atlas.paste(image.resize((SIDE//2,SIDE//2),Image.Resampling.LANCZOS),(i*SIDE//2,3*SIDE))
    alpha=Image.new('L',atlas.size,255)
    for i,shade in enumerate(district_shade()):
        alpha.paste(shade,(i*SIDE//2,3*SIDE))
    atlas.putalpha(alpha)
    atlas.save(ASSETS/'insets.webp',quality=91)
    (ASSETS/'insets.json').write_text(json.dumps(dict(centres=CENTRES,span=SPAN,districts=DISTRICTS))+'\n')
