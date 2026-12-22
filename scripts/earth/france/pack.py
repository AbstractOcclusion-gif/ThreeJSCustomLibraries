"""Resumable, bounded local sample builder. Run from repository root with Python 3, numpy, Pillow and Node 24."""
from pathlib import Path
import argparse, datetime, json, os, struct, subprocess, time, io, hashlib
import numpy as np
from PIL import Image

MIME = dict(rgb='image/jpeg', dem='image/x-bil;bits=32', map='application/x-protobuf')
VERSION = 'ign-3857-f32-2026-v1/'


def from_grid(array, south_first=False):
    """Input is an aligned WMS 129 x 129 grid of physical metres, before TerraSketch normalisation."""
    a = np.asarray(array)
    if a.shape != (129, 129) or a.dtype.kind != 'f' or not np.isfinite(a).all() or a.max() > 9000:
        raise ValueError('Expected a finite float MNT with absolute physical heights')
    return np.asarray(a[::-1] if south_first else a, dtype='<f4').tobytes()


def from_tiff(raw):
    with Image.open(io.BytesIO(raw)) as im:
        if im.mode != 'F' or im.size != (129, 129):
            raise ValueError('Not a physical GeoTIFF grid')
        return from_grid(im)


def write_pack(records, out):
    payload = []
    directory = []
    for key, layer, timestamp, data in sorted(records):
        directory.append([key, layer, timestamp, MIME[layer], len(data)])
        payload.append(data)
    if sum(map(len, payload)) > 96 * 1024**2:
        raise ValueError('Over local budget')
    head = json.dumps([VERSION, directory], separators=(',', ':')).encode()
    out.write_bytes(struct.pack('<I', len(head)) + head + b''.join(payload))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('latitude', type=float)
    parser.add_argument('longitude', type=float)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--fetch', action='store_true', help='Contact IGN for a single forward window')
    parser.add_argument('--tiff', action='store_true', help='Convert GeoTIFF in place of BIL')
    args = parser.parse_args()
    if not (-84 <= args.latitude <= 84 and -180 <= args.longitude <= 180):
        parser.error('Invalid location')
    root = args.directory
    root.mkdir(exist_ok=True, parents=True)
    records, ledger = [], []
    plan = json.loads(subprocess.check_output(['node', 'scripts/earth/france/plan.mjs', str(args.latitude), str(args.longitude), '105']))
    for key, layer, url in plan:
        tiff = args.tiff and layer == 'dem'
        if tiff:
            url = url.replace('image%2Fx-bil%3Bbits%3D32', 'image%2Fgeotiff')
        path = root / (key.replace('/', '_') + '.' + ('tif' if tiff else layer))
        if not path.exists():
            if not args.fetch:
                continue
            time.sleep(.6)
            tmp = path.with_suffix('.partial')
            subprocess.run(['curl', '--max-time', '30', '--max-filesize', '1536000', '--compressed', '-fsS', url, '-o', str(tmp)], check=True)
            tmp.replace(path)
        data = path.read_bytes()
        if tiff:
            data = from_tiff(data)
        elif layer == 'dem':
            data = from_grid(np.frombuffer(data, '<f4').reshape(129, 129))
        elif layer == 'rgb':
            with Image.open(io.BytesIO(data)) as photo:
                n = 258 if key.startswith('12/') else 514
                if photo.format != 'JPEG' or photo.size != (n, n):
                    raise ValueError(path.name)
        if not 0 < len(data) <= (800000 if layer == 'rgb' else 1536000):
            raise ValueError(path.name)
        stamp = int(path.stat().st_mtime*1000)
        records.append((key, layer, stamp, data))
        ledger.append(dict(key=key, source=url, retrieved=stamp, sha256=hashlib.sha256(data).hexdigest()))
    if not records:
        parser.error('No cached data. Use --fetch to request a window.')
    write_pack(records, root / 'local.e18')
    (root / 'sources.json').write_text(json.dumps(ledger, indent=2))
    print(len(records), 'of', len(plan), 'responses included')


if __name__ == '__main__':
    main()
