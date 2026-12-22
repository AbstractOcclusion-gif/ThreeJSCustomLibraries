"""Reproject the IGN parent to the existing nine-root ETS2 layout."""

from pathlib import Path
import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd
import zlib, gzip
from fetch import X, Y


def parent(root):
    to_ll = Transformer.from_crs(2154, 4326, always_xy=True).transform
    to_grid = Transformer.from_crs(4326, 2154, always_xy=True).transform
    lon, lat = to_ll(658000, 6265000)
    phi, lam = np.radians([lat, lon])
    size = 21450

    def grid(n):
        a = (np.arange(n) + 0.5 - n / 2) * size / n / 6371000
        e, s = np.meshgrid(a, a)
        up = np.sqrt(1 - e * e - s * s)
        la = np.degrees(np.arcsin(np.sin(phi) * up - np.cos(phi) * s))
        lo = lon + np.degrees(np.arctan2(e, np.cos(phi) * up + np.sin(phi) * s))
        x, y = to_grid(lo, la)
        return [(6265000 + 13500 - y) * 2048 / 27000 - 0.5, (x - 658000 + 13500) * 2048 / 27000 - 0.5], [
            lo.min(),
            la.min(),
            lo.max(),
            la.max(),
        ]

    uv, bbox = grid(768)
    d = np.fromfile(root / "10MNT", "<f").reshape(2048, 2048)
    assert d[: int(uv[0].max()) + 6].min() > 120
    dem = nd.map_coordinates(nd.gaussian_filter(d, 0.92), uv, order=1)
    assert 120 < dem.min() < dem.max() < 1800
    h = np.rint((dem + 64) * 32).astype("<u2")
    image = np.asarray(Image.open(root / "10photo").convert("RGB"))

    def colors(uv, sigma, alpha):
        rgb = [
            nd.map_coordinates(nd.gaussian_filter(c.astype("f"), sigma), uv, order=1)
            for c in image.transpose(2, 0, 1)
        ]
        return np.dstack([*rgb, np.full(rgb[0].shape, alpha)]).astype("u1")

    rgb = colors(uv, 1.05, 0)
    uv, bbox = grid(1536)
    fine = np.pad(colors(uv, 0.44, 128), ((1, 1), (1, 1), (0, 0)), mode="edge")
    m = dict(
        version=2,
        name="Thoré · Horizon",
        sourceCRS="EPSG:2154",
        projection="tangent-east-south",
        horizontal="m",
        vertical="m",
        datum="IGN69",
        origin=[lat, lon],
        rect=[-10725, -10725, size],
        radii=[6371000] * 2,
        sourceDEM=27000 / 2048,
        sourceRGB=27000 / 2048,
        levels=[size / 768, size / 1536],
        nodata=65535,
        wgs84=bbox,
        scale=1 / 32,
        offset=-64,
        chunks=[],
        credits=[
            "© IGN France. RGE ALTI, LiDAR HD MNT/MNH, BD ORTHO and BD TOPO V3. Géoplateforme 2026-12-21. Licence Ouverte 2.0. Modelled roofs, canopy, wires. Simulation only."
        ],
    )
    payload = bytearray()

    def add(data):
        block = gzip.compress(data, 5, mtime=0)
        m["chunks"].append([len(payload), len(block), zlib.crc32(data)])
        payload.extend(block)

    for i in range(9):
        j, k = divmod(i, 3)
        s = np.s_[j * 256 : j * 256 + 256, k * 256 : k * 256 + 256]
        add(h[s].tobytes() + bytes(65536) + rgb[s].tobytes())
    for i in range(144):
        j, k = divmod(i, 12)
        add(fine[j * 128 : j * 128 + 130, k * 128 : k * 128 + 130].tobytes())
    return m, payload
