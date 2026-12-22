"""Reproduce E07 from public, fixed UTC model runs. Python, curl, numpy, scipy, numcodecs."""
import datetime as dt
import gzip
import json
from pathlib import Path
import subprocess
import sys
import numpy as np
from numcodecs import Blosc
from scipy.ndimage import map_coordinates, gaussian_filter

CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
DEST = Path(__file__).resolve().parents[2] / "bench/demo-earth/maps"
ERA = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/"
NCEP = "https://psl.noaa.gov/thredds/dodsC/Datasets/ncep.reanalysis/pressure/"
HYCOM = "https://tds.hycom.org/thredds/dodsC/GLBy0.08/expt_93.0/uv3z/2020.ascii?"
HOURS = [0, 6, 9, 12, 18, 24]
START = (dt.date(2020, 6, 21) - dt.date(1900, 1, 1)).days * 24
N = 193
SIDE = 96

def fetch(url):
    return subprocess.check_output(["curl", "-gfsSL", "--max-time", "180", "--retry", "2", url])

def era(key, h):
    path = CACHE / (key + str(h) + ".npy")
    if not path.exists():
        chunk = fetch(ERA + key + "/" + str(START+h) + ".0.0")
        a = np.frombuffer(Blosc().decode(chunk), "<f4").reshape(721,1440)
        np.save(path,a)
    return np.load(path)

def grid(name, url, shape):
    path = CACHE / name
    buf = path.read_bytes() if path.exists() else fetch(url)
    rows = [np.fromstring(line.split(', ',1)[1],sep=',') for line in buf.decode().splitlines() if line.startswith('[')]
    data = np.stack(rows).reshape(shape)
    if not path.exists():
        path.write_bytes(buf)
    return data

def currents(name,t,y,x,shape):
    spec = ','.join('water_'+c+f'[{t}][0][{y}][{x}]' for c in 'uv')
    return grid(name,HYCOM+spec.replace('[','%5B').replace(']','%5D'),shape)*.001

def directions(n):
    x,y = np.meshgrid(np.linspace(-1,1,n),np.linspace(-1,1,n))
    o = np.ones_like(x)
    p = np.stack([np.stack(f,-1) for f in [(o,x,y),(-o,-x,y),(-x,o,y),(x,-o,y),(x,y,o),(x,-y,-o)]])
    p /= np.linalg.norm(p,axis=-1)[...,None]
    return np.rad2deg(np.arcsin(p[...,2])),np.rad2deg(np.arctan2(p[...,1],p[...,0]))%360

def sample(a,ll):
    lat,lon=ll
    wrap = np.column_stack([a,a[:,0]])
    return map_coordinates(wrap, [(90-lat)*(len(a)-1)/180,lon*a.shape[1]/360],order=1,mode="nearest")

def pack(*fields):
    return np.round(np.clip(np.stack(fields,-1),0,255)).astype('u1')

def octave_noise():
    rng=np.random.default_rng(721)
    out=[]
    for levels in [(3,6,12,24,48,96),(9,18,36,72),(20,40,80),(48,96,144)]:
        a=np.zeros((N,N))
        for i,k in enumerate(levels):
            a+=map_coordinates(rng.normal(size=(k,k)),np.indices((N,N))*k/N,mode='grid-wrap',order=3)*.65**i
        out.append(128+a*43/a.std())
    return pack(*out)

# The upper-air grids are in hours since 1800. June 21 is the 173rd day in 2020.
wind = np.array([grid(f,NCEP+f+'.2020.nc.ascii?'+f+'%5B688:1:692%5D%5B2:3:8%5D%5B0:1:72%5D%5B0:1:143%5D',(5,3,73,144)) for f in ['uwnd','vwnd']])
gulf=currents('gulf','1372:1:1380','3025:1:3100','20:1:65',(2,9,76,46))
ll,small=directions(N),directions(SIDE)
clouds=[]
vectors=[]
local=[]
for h in HOURS:
    raw=[era(f,h) for f in ('low_cloud_cover','medium_cloud_cover','high_cloud_cover','total_precipitation','10m_u_component_of_wind','10m_v_component_of_wind','mean_sea_level_pressure')]
    # Local Flyby sample uses the nearest 0.25 degree ERA5 node.
    local.append([round(float(a[190,12]),6) for a in raw])
    low,mid,high,rain=[sample(gaussian_filter(a,.85,mode=('nearest','wrap')),ll) for a in raw[:4]]
    clouds.append(pack(low*255,mid*255,high*255,np.sqrt(np.maximum(0,rain)*1000)*75))
    lo=h//6
    fields=wind[:,lo] if h%6==0 else .5*(wind[:,lo]+wind[:,lo+1])
    v = [sample(a,small) for a in fields.transpose(1,0,2,3).reshape(6,73,144)]
    surf=[sample(a,small) for a in raw[4:]]
    planes=np.zeros((6,N,N,4),dtype='u1')
    planes[:,:SIDE,:SIDE]=pack(*[128+w*2 for w in v[:4]])
    planes[:,:SIDE,SIDE:2*SIDE]=pack(*[128+w*1.35 for w in v[4:]],*[128+w*3 for w in surf[:2]])
    planes[:,SIDE:2*SIDE,:SIDE]=pack((surf[2]/100-900)*1.5,*(np.zeros_like(surf[0]) for i in range(3)))
    vectors.append(planes)
raw=np.concatenate([*clouds,*vectors,octave_noise()[None]])
(DEST/'june.gz').write_bytes(gzip.compress(raw.tobytes(),mtime=0))
# Gulf of Lion 0.08° × 0.04° native subset, three-hourly sea surface vectors.
sea=np.rint(np.clip(gulf*1000,-30000,32767)).astype('<i2')
(DEST/'lion.gz').write_bytes(gzip.compress(sea.tobytes(),mtime=0))
(DEST/'coast.json').write_text(json.dumps(local,indent=2)+'\n')
print(raw.shape,local[2],gulf[:,3,38,20])
world=[]
for i in range(9):
    last=min(4250,500*i+450)
    world.append(currents("tile"+str(i),1375,f"{500*i}:50:{last}","0:25:4499",(2,1+(last-i*500)//50,180)))
global_sea=np.rint(np.concatenate(world,axis=1)*1000).astype('<i2')
assert global_sea.shape==(2,86,180)
(DEST/'current.gz').write_bytes(gzip.compress(global_sea.tobytes(),mtime=0))
