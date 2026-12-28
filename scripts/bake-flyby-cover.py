"""Bake N06 in a cache directory, using Python 3, Pillow, NumPy and SciPy.
Only this script accesses IGN. Input cache stays outside the demo.
"""
import gzip
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter

ASSETS = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
WEST, NORTH, SPAN = 703000, 6162000, 8000
STEP = 2
SIZE = SPAN // STEP
# The central four by four km, excluding the sea where no tile was published.
CORE = {f'{x:04}-{y}' for x in range(705, 709) for y in range(6157, 6161)} | {"0709-6157"}  # plus pine hillside

def fetch(name, url):
    path = Path(name)
    if not path.exists():
        with urlopen(url, timeout=100) as response:
            data = response.read()
        if name.endswith('.json'):
            json.loads(data)
        elif not data.startswith((b'II', b'MM')):
            raise ValueError(f'No GeoTIFF for {name}')
        path.write_bytes(data)
        print(name, len(data), flush=True)
    return path

def vectors(layer):
    name = layer.split(':')[1]
    bbox = f'{WEST},{NORTH-SPAN},{WEST+SPAN},{NORTH},urn:ogc:def:crs:EPSG::2154'
    q = urlencode(dict(SERVICE='WFS', VERSION='2.0.0', REQUEST='GetFeature', TYPENAMES=layer,
                       SRSNAME='EPSG:2154', BBOX=bbox, OUTPUTFORMAT='application/json', COUNT=5000))
    reply = json.loads(fetch(name+'.json', 'https://data.geopf.fr/wfs/ows?'+q).read_bytes())
    if len(reply['features']) != int(reply['numberMatched']):
        raise ValueError('Incomplete survey')
    return reply['features']

def tiles():
    items = [f['properties'] for f in vectors('IGNF_LIDAR-HD_METADONNEE:metadata')]
    return {f['coordonnees_nw']: f['url_mnh'] for f in items if f['coordonnees_nw'] in CORE}

def download():
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda item: fetch(item[0]+'.tif', item[1]), tiles().items()))
    for name in ['haie', 'zone_de_vegetation']:
        vectors('BDTOPO_V3:'+name)

def xy(ring):
    return [((x-WEST)/STEP-.5, (NORTH-y)/STEP-.5) for x,y,*_ in ring]

def zone_mask():
    # 8 scrub, 16 woods, 32..95 vineyard row bearing in half-turns.
    # Preserve holes without erasing any previous polygon in the hole.
    mask = Image.new('L', (SIZE,SIZE))
    for f in sorted(vectors('BDTOPO_V3:zone_de_vegetation'),key=lambda f:f['properties']['nature']=='Vigne'):
        nature = f['properties']['nature']
        for rings in f['geometry']['coordinates']:
            outer = xy(rings[0])
            tag = 8 if nature in ('Lande ligneuse','Haie','Verger') else 16
            if nature=='Vigne':
                # Long axis of the parcel, an estimate of planting direction.
                axis = np.linalg.eigh(np.cov(np.array(outer).T))[1][:,-1]
                tag = 32 + round(np.arctan2(axis[1],axis[0])*64/np.pi)%64
            if len(rings)==1:
                ImageDraw.Draw(mask).polygon(outer,fill=tag)
                continue
            stamp = Image.new('1',mask.size)
            pen = ImageDraw.Draw(stamp)
            pen.polygon(outer,fill=1)
            for hole in rings[1:]:
                pen.polygon(xy(hole),fill=0)
            mask.paste(tag, (0,0,SIZE,SIZE), stamp)
    return np.array(mask)

def cover():
    zones=zone_mask()
    # Read the north-first orthophoto in strips. Suppress grey paving, red
    # roofs, deep shadow and blue water. Woodland gets sparser ground cover.
    photo=Image.open(ASSETS/'bay.webp').convert('RGB').resize((SIZE,SIZE), Image.Resampling.BILINEAR)
    for start in range(0,SIZE,250):
        z=zones[start:start+250]
        r,g,b=np.asarray(photo.crop((0,start,SIZE,start+250)),dtype=np.float32).transpose(2,0,1)
        green=np.clip((g-b-3)/19,0,1)*np.clip((g-r+15)/21,0,1)
        light=np.clip((g-21)/35,0,1)*np.clip((205-g)/42,0,1)
        density=np.clip((green+.36*(z==8)+.22*(z==16))*light,0,1)
        z+=np.where(z<32,np.round(density*7),0).astype('u1')
    # Upper canopy proxy: local upper quartile of the 50 cm height model,
    # grouped in 4 m cells. Zero means no coverage. 1 = measured low cover.
    heights=np.zeros((SIZE//2,SIZE//2),'u1')
    # One local maximum per forest placement cell. 12 m cells are anchored
    # at flight (0,0), independently of the 1 km Lambert-93 tile lattice.
    crowns=np.zeros((668,668,3),'u1')
    for key in tiles():
        x,y=map(int,key.split('-'))
        left,top=(x*1000-WEST)//4,(NORTH-y*1000)//4
        raw=np.array(Image.open(key+'.tif'))
        assert raw.shape==(2000,2000)
        # MNH sample centres start at the integer NW metre. Mask buildings
        # and clearings by requiring a mapped woodland pixel.
        sm=gaussian_filter(np.clip(raw,0,32),1.6)
        row,col=np.where((sm>=3.5)&(sm==maximum_filter(sm,13)))
        for r,c in zip(row,col):
            px,pz=x*1000-707000+c*.5,6159000-y*1000+r*.5
            tag=zones[int((pz+3000)//2),int((px+4000)//2)]
            if not 16<=tag<24:
                continue
            dst=crowns[int(pz//12)+250,int(px//12)+334]
            ht=round(sm[r,c]*4)
            if ht>dst[2]:
                dst[:]=[round(px%12*2),round(pz%12*2),ht]
        blocks=raw.reshape(250,8,250,8).transpose(0,2,1,3).reshape(250,250,64)
        h=np.partition(blocks,47,axis=-1)[:,:,47]
        heights[top:top+250,left:left+250]=np.where((h>=-4)&(h<80),1+np.clip(np.rint(h*2),0,60),0)
    # The road and lot masks are evaluated at exact roots in the demo.
    # Retain hedge axes as quarter-metre world points, with a sentinel.
    lines=[]
    for f in vectors('BDTOPO_V3:haie'):
        pts=[(round((x-707000)*4),round((6159000-y)*4)) for x,y,*_ in f['geometry']['coordinates']]
        if len(pts)>1:
            lines.extend(pts+[(-32768,0)])
    # Stand labels, not an inventory of individual trees.
    types={'Pin autre':1,'Conifères':1,'Mixte':2,'Chênes sempervirents':3,
           'Chênes décidus':4,'Châtaignier':5,'Hêtre':6}
    stands=Image.new('L',(SIZE//2,SIZE//2))
    for f in vectors('LANDCOVER.FORESTINVENTORY.V2:formation_vegetale'):
        code=types.get(f['properties']['essence'])
        if not code:
            continue
        for rings in f['geometry']['coordinates']:
            stamp=Image.new('1',stands.size)
            for k,ring in enumerate(rings):
                ImageDraw.Draw(stamp).polygon([((x-WEST)/4-.5,(NORTH-y)/4-.5) for x,y,*_ in ring],fill=int(k==0))
            stands.paste(code,(0,0,SIZE//2,SIZE//2),stamp)
    print('Woodland crown candidates', np.count_nonzero(crowns[:,:,2]))
    (ASSETS/'crowns.gz').write_bytes(gzip.compress(crowns.tobytes(),6,mtime=0))
    data=zones.tobytes()+heights.tobytes()+stands.tobytes()+np.asarray(lines,'<i2').tobytes()
    (ASSETS/'cover.gz').write_bytes(gzip.compress(data,6,mtime=0))
    print('Vineyard cells',np.sum(zones>=32),'MNH tiles',len(tiles()),'hedge points with separators',len(lines))

if __name__=='__main__':
    download()
    cover()
