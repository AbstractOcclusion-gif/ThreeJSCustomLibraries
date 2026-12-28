"""Offline shallows for the 8 km bay. Reuses the existing IGN image and terrain.
The inferred relief is visual scenery, not surveyed bathymetry.
"""
import gzip
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[1] / 'bench/demo-flyby/assets'
N = 1024
CELL = 8000 / N
LIMIT = 42


def bake():
    packed = gzip.decompress((ROOT / 'collioure.gz').read_bytes())
    rows = np.frombuffer(packed, '<u2', N*N, N*N*3).reshape(N, N)
    heights = np.cumsum(rows, axis=1, dtype=np.uint16).astype('f') / 32 - 64
    sea = heights < 0
    dist = nd.distance_transform_edt(sea)*CELL
    # Reject boats, foam, coastal roofs and the blank white aerial tiles before
    # smoothing. Sediment is inferred only on the sea side of the existing mask.
    photo = Image.open(ROOT / 'bay.webp').convert('RGB').resize((N, N), Image.Resampling.BOX)
    r, g, b = np.asarray(photo, dtype='f').transpose(2, 0, 1)
    valid = sea & (b > r+13) & (r < 94) & (g < 154) & (g > 16)
    blur = lambda a, s: nd.gaussian_filter(a.astype('f'), s)
    weight = blur(valid, 1.15)
    mean = lambda a: blur(a*valid, 1.15) / np.maximum(weight, .001)
    # Shallow, greenish returns over light sand. Keep a steeper profile beside
    # the cliffs. Dark pixels alone are not evidence of deep water.
    bright = np.clip((mean(g)-39)/57, 0, 1)
    confidence = np.clip(weight*1.7, 0, 1)
    bank = blur(np.clip(heights, 0, 18), 4) / np.maximum(.01, blur(~sea, 4))
    rock = np.clip((bank-2)/11, 0, 1)
    sand = np.clip(.46-.36*rock+confidence*(.65*bright-.10), 0, 1)
    profile = (dist-3.1)*(.097+.101*rock)+.58
    lift = (bright-.14)*confidence*np.minimum(.55*profile, 8)
    depth = np.clip(profile-lift, .6, LIMIT)
    depth += np.clip((dist-141)/88,0,1)*(-heights-depth)
    relief = np.clip(.49+np.clip((mean(g)-blur(mean(g),3))/45,-.34,.34)*confidence,0,1)
    encode = lambda a: np.rint(255*np.clip(a,0,1)).astype('u1')
    data = np.stack([encode(depth/LIMIT),encode(sand),encode(relief),encode(-heights/LIMIT)],axis=2)
    data[~sea] = 0
    data[dist>235] = (255,0,128,255)
    raw = data.tobytes()
    (ROOT / 'seabed.gz').write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    print('Wet samples', int(sea.sum()), 'with image support',int((sea & (dist<150) & valid).sum()))


if __name__ == '__main__':
    bake()
