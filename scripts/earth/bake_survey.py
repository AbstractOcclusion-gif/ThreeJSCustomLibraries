"""E13 v1, little-endian, pixel centres, north first. No remote dependencies."""
import gzip
import json
import math
import struct
import zlib
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FLY = ROOT / 'bench/demo-flyby/assets'
MAPS = ROOT / 'bench/demo-earth/maps'
N = 256


def unpack(path):
    return gzip.decompress(path.read_bytes())


def coast():
    # Keep the original pixel centres and 16-bit samples. No interpolation.
    raw = unpack(FLY/'collioure.gz')
    h = np.frombuffer(raw, '<u2', 1024**2).reshape(1024, 1024)
    h = np.cumsum(h, axis=1, dtype='<u2')
    biome = np.frombuffer(raw, 'u1', 1024**2, 2*1024**2).reshape(h.shape)
    shore = np.frombuffer(unpack(FLY/'surf.gz'), 'u1').reshape(2, 1024, 1024, 4)[0,:,:,0]
    box = np.s_[576:832,544:800]
    rgb = np.asarray(Image.open(FLY/'region.webp').convert('RGB'))[1152:1664,1088:1600]
    meta = dict(name='Côte Vermeille', origin=[42.53075413376,3.08508081656],
                radii=[6387900,6364200], rect=[1000,2000,8000],
                sourceCRS='EPSG:2154', sourceBounds=[708000,6149000,716000,6157000],
                datum='NGF-IGN69 on IGN land, border fill approximate, sea simulated',
                sourceDEM=31.25, sourceRGB=15.625,
                credits=['IGN RGE ALTI + BD ORTHO via Géoplateforme 2026-12-21. Licence Ouverte 2.0 https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
                         'TerraSketch d733b88 + Flyby coast. Filtered terrain, synthetic seabed and possible border fill colour.',
                         'Mapzen border fallback. Copernicus data and information funded by the European Union, EU-DEM. USGS SRTM/GMTED2010, NOAA ETOPO1. https://github.com/tilezen/joerd/blob/master/docs/attribution.md'])
    return meta, h[box], biome[box], shore[box], rgb


def cape():
    # E05 control in another hemisphere. Reuse its cartographic water classification.
    nodes = np.frombuffer(unpack(MAPS/'cities.gz'), '<u2', 257**2).reshape(257,257).astype('i4')
    h = sum(nodes[i:i+256,j:j+256] for i in range(2) for j in range(2)) + 2048
    img = Image.open(MAPS/'cities.webp').crop((0,0,1024,1024))
    rgb = np.asarray(img.resize((512,512), Image.Resampling.BOX))
    small = np.asarray(img.resize((256,256), Image.Resampling.BOX)).astype('f')
    wet = small[:,:,2]-small[:,:,0] > 51
    meta = dict(name='Cape Town', origin=[-33.934,18.384], radii=[6371000]*2,
                rect=[-2550,-2550,5100], sourceCRS='E05 local tangent',
                datum='Mapzen mixed orthometric, approximate MSL, unverified',
                sourceDEM=round(2*math.pi*6371000*math.cos(math.radians(33.934))/2**20,3),
                sourceRGB=5100/1024,
                credits=['E05 stylized shaded map. OpenFreeMap © OpenMapTiles, © OpenStreetMap contributors ODbL 1.0 https://www.openstreetmap.org/copyright',
                         'Mapzen Terrain Tiles Terrarium z12 resampled. NASA/USGS SRTM and NOAA ETOPO1. https://github.com/tilezen/joerd/blob/master/docs/attribution.md'])
    return meta, h.astype('<u2'), np.zeros_like(wet,'u1'), np.where(wet,220,0).astype('u1'), rgb


def write(path, meta, h, biome, shore, rgb):
    lat, lon = map(math.radians, meta['origin'])
    u = np.array([math.cos(lat)*math.cos(lon), math.cos(lat)*math.sin(lon), math.sin(lat)])
    e = np.array([-math.sin(lon),math.cos(lon),0])
    x,z,side = meta['rect']
    def geographic(a,b):
        i,j = a/meta['radii'][0], b/meta['radii'][1]
        p = u*math.sqrt(1-i*i-j*j)+e*i-np.cross(u,e)*j
        return [math.degrees(math.atan2(p[1],p[0])),math.degrees(math.asin(p[2]))]
    corners = [geographic(a,b) for a in (x,x+side) for b in (z,z+side)]
    meta.update(version=1, projection='tangent-east-south', horizontal='m', vertical='m',
                wgs84=[min(c[0] for c in corners),min(c[1] for c in corners),
                       max(c[0] for c in corners),max(c[1] for c in corners)],
                scale=meta.get("scale",1/32), offset=meta.get("offset",-64), nodata=65535, levels=[side/256,side/512],
                layout='u16le DEM + u8 canopy + RGBA8 overview, then 4x4 RGBA8 tiles with 1px gutter. Alpha 32 at shore, positive seaward. Offsets relative to payload.',
                chunks=[])
    payload = bytearray()

    def add(data):
        meta['chunks'].append([len(payload),len(data),zlib.crc32(data)])
        payload.extend(data)

    base = np.asarray(Image.fromarray(rgb).resize((256,256),Image.Resampling.BOX))
    add(h.astype('<u2').tobytes()+biome.tobytes()+np.dstack((base,shore)).tobytes())
    rgba = np.dstack((rgb,shore.repeat(2,0).repeat(2,1)))
    padded = np.pad(rgba,((1,1),(1,1),(0,0)),mode='edge')
    for j in range(0,512,128):
        for i in range(0,512,128):
            add(padded[j:j+130,i:i+130].tobytes())
    header = json.dumps(meta,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(b'ETS1'+struct.pack('<II',len(header),zlib.crc32(header))+header+payload)
    print(path, meta['wgs84'],meta['chunks'][0],meta['sourceDEM'])


if __name__ == '__main__':
    write(MAPS/'Vermeille.earthpack', *coast())
    write(ROOT/'dist/Cape-Town.earthpack', *cape())
