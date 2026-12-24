"""Pack four dated weather cubes. Run after fetch_calendar.py and calendar_wind.py
with the same cache directory. Needs numpy, numcodecs, scipy and Pillow.
"""
import gzip
from pathlib import Path
import subprocess
import sys
import numpy as np
from numcodecs import Blosc
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from fetch_calendar import DATES, HOURS, slot
from calendar_wind import STEP
from june_grid import DEST, directions, pack, sample

CACHE = Path(sys.argv[1])
SOURCE = 'https://raw.githubusercontent.com/fhteagle/EarthNow/376930c94195296a752ad92a979049cc48b99c08/'
N, S = 97, 96
faces, small = directions(N), directions(S)
ground = np.frombuffer(gzip.decompress((DEST / 'air.gz').read_bytes()), 'u1').reshape(6,6,6,193,193)[5,0,:,::2,::2]


def marble(month):
    path = CACHE / (month + '.jpg')
    if not path.exists():
        subprocess.run(['curl', '-fsSL', SOURCE + 'world.2004' + month + '.3x5400x2700.jpg',
                        '-o', str(path)], check=True)
    return np.array(Image.open(path).convert('RGB').resize((1440,720), Image.Resampling.BOX), dtype='f')/255


def colours(month):
    def land(c):
        r,g,b = c.transpose(2,0,1)
        return (b < np.maximum(r, g*.95)) & (c.min(2) < .27)
    a, b = marble(month), marble('06')
    mask = land(a) & land(b)
    def blur(x):
        return gaussian_filter(x, 3, mode=('nearest', 'wrap'))
    def gain(k):
        ref = blur(b[:,:,k] * mask)
        return np.clip((blur(a[:,:,k]*mask)+.005)/(ref+.005), .68, 1.48)
    # Bound brightness as in the detailed French colour bake. Two free channels.
    red, green = gain(0), gain(1)
    tone = np.sqrt(.33*red+.67*green)
    # NASA pixels begin at 180 W, ERA5 samples at Greenwich.
    from scipy.ndimage import map_coordinates
    lat, lon = small
    xy = [np.clip((90-lat)*4-.5, 0, 719), (lon+180)*4-.5]
    return [map_coordinates(v/tone, xy, order=1, mode='grid-wrap')*128 for v in (red, green)]


def winds(date, hour):
    lo = min(24-STEP, hour//STEP*STEP)
    f = (hour-lo)/STEP
    def read(axis, t):
        p = CACHE / (axis + '_component_of_wind' + str(slot(date, t)) + '.npy')
        return np.stack([sample(v, small) for v in np.load(p)])
    return [x for pair in zip(*[read(k,lo)*(1-f)+read(k,lo+STEP)*f for k in ('u','v')]) for x in pair]


def frame(date, hour, colour):
    def read(name):
        raw = (CACHE / (name+str(slot(date,hour)))).read_bytes()
        return np.frombuffer(Blosc().decode(raw), '<f4').reshape(721,1440)
    def smooth(a):
        return gaussian_filter(a, 1.1, mode=('nearest','wrap'))
    low, mid, high = [read(k+'_cloud_cover') for k in ('low','medium','high')]
    rain = np.maximum(0,read('total_precipitation')*1000)
    clouds = pack(*[sample(smooth(c),faces)*255 for c in (low,mid,high)],np.sqrt(sample(smooth(rain),faces))*75)
    air, dew = read('2m_temperature'), read('2m_dewpoint_temperature')
    spread = np.maximum(air-dew,0)
    base = read('cloud_base_height')
    base = np.where(np.isfinite(base) & (base<3500) & (low>.05),base,125*spread)
    water = read('sea_surface_temperature')
    near = distance_transform_edt(np.isnan(water),return_distances=False,return_indices=True)
    # Depth zero selects the existing cover/shear estimate, never June cloud depth.
    atmosphere = pack(sample(smooth(base),faces)/20, np.zeros_like(ground),
                      (sample(air,faces)-198.15)*2, sample(spread,faces)*5,
                      (sample(water[tuple(near)],faces)-268.15)*5, ground)
    surface = [sample(read('10m_'+k+'_component_of_wind'),small) for k in ('u','v')]
    flow = winds(date,hour)
    pressure = sample(read('mean_sea_level_pressure'),small)/100
    # Snow water equivalent stored as sqrt(mm) in sixteenths. No sea-ice extension.
    snow = sample(np.nan_to_num(read('snow_depth')),small)
    layers = [pack(*[128+v*2 for v in flow[:4]]),
              pack(*[128+v*1.35 for v in flow[4:]],*[128+v*3 for v in surface]),
              pack((pressure-900)*1.5, np.sqrt(np.maximum(0,snow*1000))*16, *colour)]
    for v in (base,air,spread,pressure,*flow,*surface,rain,low,mid,high):
        assert np.isfinite(v).all()
    return clouds, np.stack(layers), atmosphere


for date in DATES:
    tint = colours(date[5:7])
    c,w,a = [np.stack(parts) for parts in zip(*(frame(date,h,tint) for h in HOURS))]
    raw = c.tobytes() + w.tobytes() + np.moveaxis(a,-1,0).tobytes()
    target = DEST / (date + '.gz')
    target.write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
    print(date, len(raw), target.stat().st_size, flush=True)
