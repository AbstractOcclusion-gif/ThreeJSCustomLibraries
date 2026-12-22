"""Shared by the bakes of 21 June 2020: ERA5 fields and the six faces of the weather cube."""
import datetime as dt
from pathlib import Path
import subprocess
import sys
import numpy as np
from numcodecs import Blosc
from scipy.ndimage import map_coordinates

CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
DEST = Path(__file__).resolve().parents[2] / "bench/demo-earth/maps"
ERA = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3/"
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
