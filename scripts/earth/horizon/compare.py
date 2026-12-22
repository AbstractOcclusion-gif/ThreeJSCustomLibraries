"""Repartition three raster samples for cost comparison. Objects left unchanged."""

from pathlib import Path
import numpy as np
from PIL import Image
import json, gzip, struct, io, time, sys, zlib
from bake import header

root = Path(sys.argv[1])
file = root / "Thore-Horizon.earthpack"
meta = header(file)
stream = file.open("rb")
start = 12 + struct.unpack("<I", stream.read(12)[4:8])[0]


def read(row):
    at, x, z, length, packed = row[:5]
    stream.seek(start + at)
    data = gzip.decompress(stream.read(packed))
    d = np.frombuffer(data, "<u2", 259**2).reshape(259, 259).cumsum(1, dtype="<u2")
    h = np.frombuffer(data, "<u2", 128**2, 259**2 * 2).reshape(128, 128)
    mask = np.frombuffer(data, "u1", 280**2 * 4, 259**2 * 2 + 128**2 * 2).reshape(280, 280, 4)[12:-12, 12:-12]
    photo = np.asarray(Image.open(io.BytesIO(stream.read(length - packed))).convert("RGB"))[2:-2, 2:-2]
    return d[1:-2, 1:-2], h, mask, photo


rows = {(r[1], r[2]): r for r in meta["horizon"]["pages"]}
report = []
for name, x, z in [("bridge", -1, -1), ("town", -34, -6), ("forest", 0, 1)]:
    cells = [read(rows[x + i, z + j]) for j in range(2) for i in range(2)]
    layers = [
        np.concatenate([np.concatenate(pair, axis=1) for pair in (items[:2], items[2:])], axis=0)
        for items in zip(*cells)
    ]
    for side in [250, 500, 1000]:
        n = 1000 // side
        times = []
        cost = []
        raw = []
        for i in range(n):
            for j in range(n):
                d, h, m, p = [
                    a[
                        i * (len(a) // n) : (i + 1) * (len(a) // n),
                        j * (len(a) // n) : (j + 1) * (len(a) // n),
                    ]
                    for a in layers
                ]
                img = io.BytesIO()
                Image.fromarray(p).save(img, "WEBP", method=3, quality=84)
                delta = np.diff(d, axis=1, prepend=np.zeros((len(d), 1), "<u2"))
                buf = gzip.compress(delta.tobytes() + h.tobytes() + m.tobytes(), 5, mtime=0)
                data = img.getvalue()
                cost.append(len(data) + len(buf))
                for _ in range(3):
                    a = time.perf_counter()
                    blob = gzip.decompress(buf)
                    picture = Image.open(io.BytesIO(data)).convert("RGBA")
                    times.append(1000 * (time.perf_counter() - a))
                raw.append(len(blob) + picture.width * picture.height * 4)
        report.append(
            dict(
                region=name,
                side=side,
                pages=n * n,
                rasterBytes=sum(cost),
                medianRead=np.median(cost),
                medianDecodeMs=np.median(times),
                unpacked=max(raw),
                internalEdges=2 * n * (n - 1),
            )
        )
# Old tangent parent against filtered bare points over the original core.
p = root / "ref/Thore.earthpack"
m = header(p)
f = p.open("rb")
base = 12 + struct.unpack("<I", f.read(12)[4:8])[0]
a, l, _ = m["chunks"][4]
f.seek(base + a)
grid = np.frombuffer(gzip.decompress(f.read(l)), "<u2", 256**2).reshape(256, 256) * m["scale"] + m["offset"]
d, h = [np.fromfile(root / "ref/inputs" / name, "<f").reshape(2048, 2048) for name in ["MNT", "MNH"]]
offset = []
for i in range(101, 155):
    for j in range(101, 155):
        x, z = (np.array([i, j]) - 127.5) * 31.25
        u, v = np.rint((np.array([x - 0.0053 * z, z + 0.0053 * x]) + 1000) * 1.024).astype(int)
        tile = np.s_[v - 6 : v + 6, u - 6 : u + 6]
        if h[tile].max() < 0.7 and np.ptp(d[tile]) < 2:
            offset.append(grid[j, i] - d[tile].mean())
print(
    json.dumps(
        dict(
            samples=report,
            bareControls=len(offset),
            parentMinusMNT=np.percentile(offset, [10, 50, 90]).tolist(),
        ),
        indent=2,
    )
)
