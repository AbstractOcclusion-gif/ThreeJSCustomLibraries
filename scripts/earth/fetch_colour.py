"""Download the photographs listed by bake-colour.mjs and keep only their broad colour.

    python scripts/earth/fetch_colour.py requests.tsv <folder> [seconds]

Each photograph is reduced to the small square that raster.js reads its colour from and
appended to <folder>/<kind>.bin as RGBA, with its name on the same line of <kind>.txt.
Run it again to resume: names already stored are skipped. Needs curl, numpy and OpenCV.
"""

import subprocess
import sys
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np

BATCH = 400  # requests per curl process
PARALLEL = 8  # connections at once, to stay a polite client of a public service
AGENT = 'EarthToSpace-colour-bake/1.0 (https://github.com/AbstractOcclusion-gif/ThreeJSCustomLibraries)'


def stored(folder, kind):
    index = folder / f'{kind}.txt'
    return set(index.read_text().split()) if index.exists() else set()


def fetch(rows, work):
    config = work / 'curl.cfg'
    config.write_text(''.join(f'url = "{url}"\noutput = "{work / str(n)}.jpg"\n' for n, (_, _, url) in enumerate(rows)))
    subprocess.run(
        ['curl', '--silent', '--fail', '--parallel', '--parallel-max', str(PARALLEL), '--retry', '2',
         '--max-time', '90', '--user-agent', AGENT, '--config', str(config)],
        check=False,
    )


def main():
    requests, folder = Path(sys.argv[1]), Path(sys.argv[2])
    deadline = time.time() + float(sys.argv[3]) if len(sys.argv) > 3 else float('inf')
    folder.mkdir(parents=True, exist_ok=True)
    todo = {}
    for line in requests.read_text().splitlines():
        kind, name, side, url = line.split('\t')
        todo.setdefault(kind, []).append((name, int(side), url))
    for kind, rows in todo.items():
        done = stored(folder, kind)
        rows = [row for row in rows if row[0] not in done]
        failed = 0
        while rows and time.time() < deadline:
            batch, rows = rows[:BATCH], rows[BATCH:]
            with tempfile.TemporaryDirectory() as temp, \
                    open(folder / f'{kind}.bin', 'ab') as pixels, open(folder / f'{kind}.txt', 'a') as index:
                work = Path(temp)
                fetch(batch, work)
                for n, (name, side, _) in enumerate(batch):
                    image = cv2.imread(str(work / f'{n}.jpg'))
                    if image is None:
                        failed += 1
                        continue
                    small = cv2.resize(image, (side, side), interpolation=cv2.INTER_AREA)
                    pixels.write(np.ascontiguousarray(cv2.cvtColor(small, cv2.COLOR_BGR2RGBA)).tobytes())
                    index.write(name + '\n')
            print(f'{kind}: {len(rows)} left, {failed} failed so far', flush=True)
        if rows:
            print(f'Stopped at the time limit with {len(rows)} {kind} photographs left.')
            return
        if failed:
            print(f'{kind}: {failed} photographs failed. Run again to retry them.')


if __name__ == '__main__':
    main()
