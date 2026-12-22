"""Use surveyed polygons to resolve wide channels with virtual IGN centrelines."""

import json
import numpy as np
import shapely
from shapely.geometry import shape
from scipy import ndimage as nd
from pathlib import Path
import gzip

N = 2048
target = Path(__file__).resolve().parents[2] / "bench/demo-earth/maps/networks.gz"
pixels = np.frombuffer(gzip.decompress(target.read_bytes()), "u1").reshape(N, N, 4).copy()
polys = [
    shape(x["geometry"])
    for x in json.load(open("surface_hydrographique.json"))["features"]
    if x["properties"]["nature"] == "Ecoulement naturel"
]
for bank in polys:
    l, b, r, t = bank.bounds
    step = 8000 / N
    x = np.arange(N) * step + 703000 + step / 2
    y = 6162000 - (np.arange(N) + 0.5) * step
    ix = np.where((x > l - 20) & (x < r + 20))[0]
    iy = np.where((y > b - 20) & (y < t + 20))[0]
    xx, yy = np.meshgrid(x[ix], y[iy])
    points = shapely.points(xx, yy)
    dist = shapely.distance(points, bank.boundary)
    dist[shapely.contains(bank, points)] *= -1
    patch = pixels[np.ix_(iy, ix)]
    patch[:, :, 1] = np.minimum(patch[:, :, 1], np.clip((10 + dist) * 17, 0, 255).round())
    phase = patch[:, :, 2:].astype("f") - 128
    void = np.linalg.norm(phase, axis=2) < 75
    nearest = nd.distance_transform_edt(void, return_distances=False, return_indices=True)
    fill = void & (dist < 5)
    patch[fill, 2:] = patch[tuple(nearest[:, fill])][:, 2:]
    pixels[np.ix_(iy, ix)] = patch
target.write_bytes(gzip.compress(pixels.tobytes(), mtime=0))
