"""Rasterize the four international test sites from OpenFreeMap and Mapzen tiles."""

import math, io, gzip, json, glob, random
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy import ndimage as nd
import mapbox_vector_tile as mvt
from global_fetch import sites, tile

OUT = Path(__file__).resolve().parents[2] / "bench/demo-earth/maps"
SIZE = 1024
SIDE = 5100
R = 6371000


def readtiles(key, z):
    for f in sorted(glob.glob(f"{key}_*_{z}.tile")):
        _, x, y, _ = f.split("_")
        yield int(x), int(y), Path(f).read_bytes()


def scale(lat, z):
    return 2 * math.pi * R * math.cos(math.radians(lat)) / 2**z


def heights(key, lat, lon):
    cx, cy = tile(lat, lon, 12)
    h = np.zeros((257, 257), dtype="f")
    grid = (np.arange(257) / 256 - 0.5) * SIDE / scale(lat, 12)
    u, v = np.meshgrid(grid + cx, grid + cy)
    mask = np.zeros_like(h)
    for x, y, data in readtiles(key, 12):
        rgb = np.asarray(Image.open(io.BytesIO(data)).convert("RGB")).astype("f")
        dem = rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768
        idx = (u >= x) & (u < x + 1) & (v >= y) & (v < y + 1)
        h[idx] = nd.map_coordinates(
            dem, [(v[idx] - y) * 256 - 0.5, (u[idx] - x) * 256 - 0.5], order=1, mode="nearest"
        )
        mask[idx] = 1
    assert mask.min() == 1
    return np.maximum(0, nd.gaussian_filter(h, 0.9))


def style(key, lat, lon):
    rng = random.Random(18)
    cx, cy = tile(lat, lon, 14)
    count = SIZE * 2
    rows = {
        k: [] for k in ["landuse", "landcover", "park", "water", "waterway", "transportation", "building"]
    }
    for x, y, data in readtiles(key, 14):
        d = mvt.decode(data, default_options={"y_coord_down": True})
        for name in rows:
            if name not in d:
                continue
            layer = d[name]

            def points(pts):
                return [
                    (
                        (x + a / layer["extent"] - cx) * scale(lat, 14) * count / SIDE + count * 0.5,
                        (y + b / layer["extent"] - cy) * scale(lat, 14) * count / SIDE + count * 0.5,
                    )
                    for a, b in pts
                ]

            for f in layer["features"]:
                g = f["geometry"]
                t = g["type"]
                props = f["properties"]
                for coords in (g["coordinates"] if t.startswith("Multi") else [g["coordinates"]]):
                    if t.endswith("Polygon"):
                        p = points(coords[0])
                    elif t.endswith("LineString"):
                        p = points(coords)
                    else:
                        continue
                    if len(p) < 2:
                        continue
                    rows[name].append((props, p))
    base = Image.new("RGB", (count, count), (144, 144, 106))
    d = ImageDraw.Draw(base)
    for k in ["landuse", "landcover", "park"]:
        for props, p in rows[k]:
            c = props.get("class")
            col = {
                "residential": (147, 136, 119),
                "industrial": (155, 146, 131),
                "wood": (59, 95, 66),
                "forest": (54, 91, 60),
                "grass": (110, 139, 79),
                "farmland": (143, 144, 76),
                "park": (78, 121, 73),
                "sand": (197, 180, 132),
                "rock": (131, 121, 107),
            }.get(c, (86, 117, 69) if k == "park" else (128, 127, 99))
            d.polygon(p, fill=col)
    water = Image.new("L", base.size)
    for k in ["water", "waterway"]:
        for props, p in rows[k]:
            if k == "water":
                ImageDraw.Draw(water).polygon(p, fill=255)
            elif props.get("class") in ["river", "canal", "stream"]:
                ImageDraw.Draw(water).line(p, fill=255, width=3)
    wet = water.resize((SIZE, SIZE), Image.Resampling.BILINEAR)
    base.paste((27, 79, 107), mask=water)
    for props, p in rows["building"]:
        if props.get("hide_3d"):
            continue
        t = rng.randint(0, 55)
        color = (
            (151 + t, 107 + t, 83 + t)
            if key == "porto" and rng.random() < 0.66
            else (124 + t, 119 + t, 109 + t)
        )
        height = min(14, max(1, props.get("render_height", 6) // 4))
        d.polygon([(x - height * 0.7, y + height) for x, y in p], fill=(77, 73, 69))
        d.polygon(p, fill=color)
    for props, p in sorted(rows["transportation"], key=lambda t: t[0].get("brunnel") == "bridge"):
        c = props.get("class")
        if props.get("brunnel") == "tunnel" or c in [
            "path",
            "ferry",
            "aerialway",
            "pier",
            "platform",
            "track",
        ]:
            continue
        w = {
            "motorway": 7,
            "trunk": 6,
            "primary": 5,
            "secondary": 4,
            "tertiary": 3,
            "minor": 2,
            "service": 1,
            "rail": 2,
        }.get(c, 1)
        bridge = props.get("brunnel") == "bridge"
        if bridge:
            d.line(p, fill=(49, 57, 61), width=w + 3)
        d.line(
            p,
            fill=(
                ((207, 115, 74) if key == "sfo" else (211, 197, 173))
                if bridge
                else (176, 165, 146) if w >= 3 else (97, 96, 88)
            ),
            width=w,
        )
    tex = np.array(base.resize((SIZE, SIZE), Image.Resampling.LANCZOS)).astype("f")
    dem = heights(key, lat, lon)
    if key != "kyoto":
        dem[np.array(wet.resize((257, 257))) > 176] = 0
    elev = nd.zoom(dem, SIZE / 257, order=1)
    gz, gx = np.gradient(elev, SIDE / SIZE)
    shade = np.clip((1 + 0.52 * gx + 0.4 * gz) / np.sqrt(1 + gx * gx + gz * gz), 0.56, 1.27)
    r = np.random.default_rng(7632)
    noise = sum(
        nd.zoom(r.standard_normal((n, n)), SIZE / n, order=1) * s
        for n, s in [(64, 0.05), (256, 0.08), (SIZE, 0.09)]
    )
    wet = np.asarray(wet) / 255
    dist = nd.distance_transform_edt(wet > 0.5)
    tex[:, :, 1] += 24 * wet * np.exp(-dist / 12)
    tex[:, :, 2] += 15 * wet * np.exp(-dist / 12)
    tex *= ((shade + noise) * (1 - wet) + wet * (1 + noise * 0.22))[:, :, None]
    print(key, len(rows["building"]), len(rows["transportation"]), dem.min(), dem.max(), flush=True)
    return Image.fromarray(tex.clip(0, 255).astype("uint8")), np.round(dem * 8).astype("<u2")


if __name__ == "__main__":
    atlas = Image.new("RGB", (SIZE * 2, SIZE * 2))
    terrain = bytearray()
    for i, site in enumerate(sites):
        img, h = style(*site)
        atlas.paste(img, ((i % 2) * SIZE, (i // 2) * SIZE))
        terrain.extend(h.tobytes())
    atlas.save(OUT / "cities.webp", quality=91, method=5)
    (OUT / "cities.gz").write_bytes(gzip.compress(terrain, mtime=0))
