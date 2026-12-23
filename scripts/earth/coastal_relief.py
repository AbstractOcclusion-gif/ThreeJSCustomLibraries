"""E36 visual relief for the Flyby bay. Never use as measured soundings.
Run from the repo root with numpy, scipy and ImageMagick. All inputs are local.
"""
from pathlib import Path
import gzip
import subprocess
import numpy as np
from scipy.ndimage import gaussian_filter, median_filter

ASSETS = Path('bench/demo-flyby/assets')
N = 1024
MAX_DEPTH = 42.0


def ramp(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


def bake():
    # Use the same sea mask the wave sampler uses. Exclude all dry surfaces.
    raw = gzip.decompress((ASSETS / 'surf.gz').read_bytes())
    surf = np.frombuffer(raw, 'u1').reshape(2, N, N, 4)[1]
    distance = (surf[..., 0].astype('f') - 32) / .75
    sea = distance > 0
    # Box-filter valid measurements only. White no-data, wakes and beach
    # contamination are common, even in the middle of otherwise useful tiles.
    pixels = subprocess.check_output(['convert', str(ASSETS/'bay.webp'), '-depth', '8', 'rgb:-'])
    rgb = np.frombuffer(pixels, 'u1').reshape(N, 3, N, 3, 3)
    r, g, b = np.moveaxis(rgb.astype('f'), -1, 0)
    good = (b-r > 13) & (g-r > 5) & (b > 29) & (g < 180) & (r < 122)
    def pool(x):
        return x.mean(axis=(1,3))
    valid = pool(good.astype('f')) * sea
    def blur(a, sigma):
        return gaussian_filter(a, sigma, mode='nearest')
    norm = np.maximum(blur(valid, .9), .001)
    def band(x):
        signal = blur(pool(x*good)*sea, .9)/norm
        return median_filter(signal, size=3)
    green, blue = band(g), band(b)
    # Display RGB is not reflectance. Use a relative spectral cue bounded by
    # local water colours and distance. No metric inversion or extrapolation.
    ratio = np.log1p(blue)/np.maximum(1, np.log1p(green))
    light = ramp(32, 111, green)
    shoal = .56*light + .44*(1-ramp(.99, 1.21, ratio))
    detail = np.clip((green-blur(green, 2.8))/24, -1, 1)
    support = ramp(.12, .65, valid)*ramp(.32, .93, norm)*ramp(1, 13, distance)
    confidence = support*ramp(18, 49, green)*(1-ramp(165, 277, distance))
    prior = np.minimum(MAX_DEPTH, 1.5 + .19*np.maximum(0,distance))
    depth = prior*(1-confidence*(.18+.63*shoal))
    depth = np.clip(depth - 1.8*confidence*detail, .45, MAX_DEPTH)
    # Gradually return to the original shelf near all edges of the bay.
    t = np.abs((np.arange(N)+.5)/N-.5)
    fade = 1-ramp(.437,.497,np.maximum(t[:,None],t))
    depth = prior + (depth-prior)*fade
    # Fixed world-space sediment variation. Keep procedural texture separate
    # from the relief inversion and its confidence.
    rng = np.random.default_rng(36)
    noise = rng.normal(size=green.shape).astype('f')
    sediment = .9*blur(noise, 1.8) + 2.8*blur(noise, 6)
    sand = np.clip(.17+.62*shoal+.23*detail+.54*sediment,0,1)
    data = np.stack((depth/MAX_DEPTH, sand, .5+.5*detail, confidence*fade), axis=-1)
    packed = np.rint(data*255).astype('u1')
    packed[confidence < .01, 1:3] = 128
    packed[~sea]=0
    path = Path('bench/demo-earth/maps/shallows.gz')
    path.write_bytes(gzip.compress(packed.tobytes(), compresslevel=9, mtime=0))
    print('wet, supported, shallower by 1m+, dry leaks, bytes',sea.sum(),
          (packed[...,3]>64).sum(),((prior-depth)>1).sum(),packed[~sea].sum(),path.stat().st_size)
    assert np.isfinite(data).all() and (depth <= prior+1e-4).all()
    assert not packed[~sea].any()
    assert not packed[valid == 0,3].any()


if __name__ == '__main__':
    bake()
