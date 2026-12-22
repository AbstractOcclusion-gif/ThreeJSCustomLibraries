"""Small raster transport overlay from the same source as E05. Optional."""

from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import math
import subprocess
import numpy as np
from PIL import Image, ImageDraw

ZOOM = 12
SIZE = 1 << ZOOM
REVISION = "20261214_190122_pt"
CREDIT = f"OpenFreeMap {REVISION} · © OpenMapTiles · © OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright. Simplified visual road and rail raster. Tunnels omitted."


def fetch(cache, bounds):
    y, x = bounds
    xt = (x + 180) / 360 * SIZE
    yt = (1 - np.arcsinh(np.tan(np.radians(y))) / math.pi) * SIZE / 2

    def load(pair):
        a, b = pair
        path = cache / f"{REVISION}-{a}-{b}.pbf"
        if not path.exists():
            url = f"https://tiles.openfreemap.org/planet/{REVISION}/{ZOOM}/{a}/{b}.pbf"
            tmp = path.with_suffix(".part")
            subprocess.run(
                ["curl", "-fsSL", "--compressed", "--retry", "2", "--max-time", "35", url, "-o", str(tmp)],
                check=True,
            )
            tmp.replace(path)
        return a, b, path

    with ThreadPoolExecutor(4) as pool:
        return list(
            pool.map(
                load,
                [
                    (i, j)
                    for i in range(int(xt.min()), int(xt.max()) + 1)
                    for j in range(int(yt.min()), int(yt.max()) + 1)
                ],
            )
        )


def render(cache, bounds, origin, radii, rect, n):
    import mapbox_vector_tile as mvt

    lat, lon = map(math.radians, origin)
    # Supersample to keep the visual width below one photo pixel.
    width = n * 4
    lines = [Image.new("L", (width, width)) for i in range(2)]
    paints = [ImageDraw.Draw(im) for im in lines]
    counts = Counter()
    for x, y, path in fetch(cache, bounds):
        if not path.stat().st_size:
            continue
        data = mvt.decode(path.read_bytes(), default_options={"y_coord_down": True})
        layer = data.get("transportation")
        if not layer:
            continue

        def point(a, b):
            dl = (x + a / layer["extent"]) * 2 * math.pi / SIZE - math.pi - lon
            phi = math.atan(math.sinh(math.pi * (1 - 2 * (y + b / layer["extent"]) / SIZE)))
            east = math.cos(phi) * math.sin(dl) * radii[0]
            south = (math.sin(lat) * math.cos(phi) * math.cos(dl) - math.cos(lat) * math.sin(phi)) * radii[1]
            return ((east - rect[0]) * width / rect[2], (south - rect[1]) * width / rect[2])

        for item in layer["features"]:
            props, g = item["properties"], item["geometry"]
            road = props.get("class")
            if props.get("brunnel") == "tunnel" or not g["type"].endswith("LineString"):
                continue
            size = {
                "motorway": 4,
                "trunk": 3,
                "primary": 3,
                "secondary": 3,
                "tertiary": 2,
                "minor": 1,
                "rail": 2,
            }.get(road)
            if not size:
                continue
            for line in g["coordinates"] if g["type"].startswith("Multi") else [g["coordinates"]]:
                coords = [point(*v[:2]) for v in line]
                if len(coords) > 1 and any(0 <= a < width and 0 <= b < width for a, b in coords):
                    paints[int(road == "rail")].line(coords, fill=255, width=size)
                    counts[road] += 1
    print("Rendered line fragments", dict(counts))
    a, b = [np.asarray(im.resize((n, n), Image.Resampling.BOX), dtype="i2") for im in lines]
    return np.where(b > 0, 127 - b // 2, 128 + a // 2).astype("u1")
