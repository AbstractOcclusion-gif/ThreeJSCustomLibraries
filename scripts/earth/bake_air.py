"""Cloud base, cloud depth, temperature, humidity and water temperature of 21 June 2020.
Usage: python bake_air.py <cache dir>. Same packages as bake_june.py."""
import gzip
import numpy as np
from numcodecs import Blosc
from scipy.ndimage import distance_transform_edt, gaussian_filter
from june_grid import CACHE, DEST, ERA, HOURS, N, START, directions, era, fetch, pack, sample

GRAVITY = 9.80665
LEVELS = 37
# Lifting condensation level: metres per degree of dew point depression.
LIFT = 125
LOW_CLOUD = 3500 # m above the ground
EDGE, FAINT = .1, .02 # a layer ends where its cloud fraction drops to this share, or below this

def column(key, h):
    path = CACHE / (key + str(h) + '.npy')
    if not path.exists():
        chunk = fetch(ERA + key + '/' + str(START+h) + '.0.0.0')
        np.save(path, np.frombuffer(Blosc().decode(chunk), '<f4').reshape(LEVELS,721,1440))
    return np.load(path)[::-1] # from the ground up

def blur(a, weight, sigma=1.5):
    smooth = lambda x: gaussian_filter(x, sigma, mode=('nearest','wrap'))
    return smooth(a*weight) / smooth(weight)

def cloud_depth(h, base, ground):
    fraction, height = column('fraction_of_cloud_cover',h), column('geopotential',h)/GRAVITY
    fraction = np.where(height > ground+15, fraction, 0)
    peak = np.where(height-ground < LOW_CLOUD, fraction, 0).max(0)
    cloudy = fraction >= np.maximum(FAINT, EDGE*peak)
    j,i = np.indices(ground.shape)
    first = np.argmax(cloudy & (height > base-250), 0)
    top,alive = first.copy(),np.ones_like(first,dtype=bool)
    for step in range(1,LEVELS):
        k = np.minimum(first+step, LEVELS-1)
        alive &= cloudy[k,j,i] & (first+step < LEVELS)
        top = np.where(alive, k, top)
    above = np.minimum(top+1, LEVELS-1)
    return np.maximum(120, .5*(height[top,j,i]+height[above,j,i]) - base)

ground = era('geopotential_at_surface',0)/GRAVITY
faces = directions(N)
out = []
for h in HOURS:
    air,dew = era('2m_temperature',h)-273.15, era('2m_dewpoint_temperature',h)-273.15
    low,above = era('low_cloud_cover',h), era('cloud_base_height',h)
    condensation = LIFT*np.maximum(0, air-dew)
    # The archived base where low cloud exists. Elsewhere, the height at which
    # surface air would condense, so that a passing cumulus is not misplaced.
    seen = np.where(np.isfinite(above) & (above < LOW_CLOUD), np.clip((low-.02)/.13,0,1), 0)
    above = np.where(seen > 0, np.nan_to_num(above), 0)
    height = blur(above*seen + condensation*(1-seen), np.ones_like(low))
    depth = cloud_depth(h, ground+np.where(seen > 0, above, 1e5), ground)
    depth = blur(np.where(seen > 0, np.minimum(depth,7000), 0), seen*low + 1e-6)
    sea = era('sea_surface_temperature',h)-273.15
    # Land has no water temperature. Copy the nearest sea so that coasts interpolate.
    near = distance_transform_edt(np.isnan(sea), return_distances=False, return_indices=True)
    fields = [sample(a,faces) for a in (height,depth,air,air-dew,sea[tuple(near)],ground)]
    scale = [(20,0),(30,0),(.5,-75),(.2,0),(.2,-5),(25,-100)]
    out.append(pack(*[(a-low)/step for a,(step,low) in zip(fields,scale)]))
raw = np.moveaxis(np.stack(out),-1,0) # one plane per field, which packs better
(DEST/'air.gz').write_bytes(gzip.compress(raw.tobytes(),mtime=0))
print(raw.shape, (DEST/'air.gz').stat().st_size//1024, 'KB', [np.percentile(raw[k],[1,50,99]) for k in range(6)])
