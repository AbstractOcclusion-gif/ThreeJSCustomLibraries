"""Read three pressure levels from the ERA5 Blosc chunks using byte ranges."""
from pathlib import Path
import concurrent.futures
import struct
import subprocess
import sys
import time
import numpy as np
from numcodecs import Blosc
from fetch_calendar import DATES, ERA, slot

LEVELS = (850, 500, 250)
STEP = 12


def block(url, start, end):
    for wait in (0, 3, 10):
        time.sleep(wait)
        try:
            raw = subprocess.check_output(['curl', '-fsSL', '--max-time', '80', '--range',
                                           f'{start}-{end-1}', url])
            if len(raw) == end-start:
                return raw
        except subprocess.CalledProcessError:
            pass
    raise IOError((url, start, end))


def wind(folder, date, h, field, indices):
    name = field + '_component_of_wind'
    out = folder / (name + str(slot(date, h)) + '.npy')
    if out.exists():
        return
    url = ERA + name + '/' + str(slot(date, h)) + '.0.0.0'
    head = block(url, 0, 4096)
    size, stride, compressed = struct.unpack_from('<III', head, 4)
    plane = 721 * 1440 * 4
    assert size == plane * 37
    count = (size + stride - 1) // stride
    offsets = list(struct.unpack_from('<' + 'I'*count, head, 16)) + [compressed]
    assert all(x < y for x, y in zip(offsets, offsets[1:]))
    result = []
    for i in indices:
        first, skip = divmod(i * plane, stride)
        end = ((i + 1) * plane + stride - 1) // stride
        data = block(url, offsets[first], offsets[end])
        # Copy the selected complete blocks under a local Blosc header.
        base = 16 + 4 * (end - first)
        pos = [base + x - offsets[first] for x in offsets[first:end]]
        raw = head[:4] + struct.pack('<III', (end-first)*stride, stride, base+len(data))
        raw += struct.pack('<'+'I'*len(pos), *pos) + data
        values = np.frombuffer(Blosc().decode(raw), '<f4', offset=skip, count=721*1440)
        assert np.isfinite(values).all() and np.abs(values).max() < 240
        result.append(values.reshape(721,1440))
    np.save(out, np.stack(result))


if __name__ == '__main__':
    levels = np.frombuffer(Blosc().decode(subprocess.check_output(
        ['curl', '-fsSL', ERA + 'level/0'])), '<i8').tolist()
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(wind, Path(sys.argv[1]), date, hour, field,
                            [levels.index(k) for k in LEVELS])
                for date in DATES for hour in range(0, 25, STEP) for field in ('u', 'v')]
        for j, job in enumerate(concurrent.futures.as_completed(jobs)):
            job.result()
            print(j + 1, '/', len(jobs), flush=True)
