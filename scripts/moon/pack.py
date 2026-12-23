"""Joins the baked relief, colour and Earth picture into one file: 'MOON', header length, JSON directory, data.

Usage: pack.py <bake folder> <Earth colour map> <Earth cloud map> <output .moonpack>
"""
import gzip, io, json, struct, sys
import numpy as np
from PIL import Image

folder, earth, clouds, out = sys.argv[1:5]
EARTH_WIDTH, CLOUD_WHITE = 1024, .8
directory, body, at = dict(roots=[], groups={}, albedo=[], tint=[], levels={}), [], 0


def add(data):
    global at
    body.append(data)
    at += len(data)
    return [at - len(data), len(data)]


read = lambda name: open(f'{folder}/{name}', 'rb').read()
for f in range(6):
    directory['roots'].append(add(gzip.compress(np.load(f'{folder}/root{f}.npy').astype('<i2').tobytes(), 9, mtime=0)))
for f in range(6):
    directory['albedo'].append(add(read(f'albedo{f}.avif')))
    directory['tint'].append(add(read(f'tint{f}.webp')))
day = np.asarray(Image.open(earth).convert('RGB').resize((EARTH_WIDTH, EARTH_WIDTH // 2), Image.LANCZOS)).astype(np.float32)
cover = np.asarray(Image.open(clouds).convert('RGB').resize((EARTH_WIDTH, EARTH_WIDTH // 2), Image.LANCZOS)).astype(np.float32)[..., 2:] / 255
picture = io.BytesIO()
Image.fromarray((day * (1 - cover * CLOUD_WHITE) + 255 * cover * CLOUD_WHITE).astype(np.uint8)).save(picture, 'WEBP', quality=84, method=6)
directory['earth'] = add(picture.getvalue())
for name in ['soil', 'rubble']:
    directory[name] = add(read(name + '.avif'))
groups = {}
for f in range(6):
    groups.update(np.load(f'{folder}/face{f}.npz'))
    for z, r in json.load(open(f'{folder}/face{f}.json'))['report'].items():
        if z.isdigit():
            directory['levels'].setdefault(z, []).append([round(r['rms'], 2), round(r['worst'], 1), round(r['slope'], 3), r['bytes']])
# Coarse groups first, so the start of the file is enough to draw the whole Moon.
for key in sorted(groups, key=lambda k: (int(k.split('_')[1]), k)):
    directory['groups'][key] = add(groups[key].tobytes())
head = json.dumps(directory, separators=(',', ':')).encode()
open(out, 'wb').write(b'MOON' + struct.pack('<I', len(head)) + head + b''.join(body))
print(len(groups), 'groups', at / 1e6, 'MB')
