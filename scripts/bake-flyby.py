"""Offline Flight 12 bake. Run with TerraSketch on PYTHONPATH. See the accompanying source notes."""

from pathlib import Path
from urllib.request import urlretrieve
import gzip
import json
import math
from PIL import ImageDraw
from terrasketch.source.ign_buildings import fetch_buildings
from terrasketch.ingest.buildings_parser import parse_buildings
from terrasketch.transform.building_volumes import build_building_solids
from terrasketch.transform.splatmap import generate_splatmap
import numpy as np
from PIL import Image, ImageEnhance
import rasterio
from pyproj import Transformer
from scipy import ndimage as nd
from terrasketch.config import TerraSketchConfig
from terrasketch.ingest.elevation_parser import ElevationData
from terrasketch.transform.heightmap import process_heightmap

OUT = Path(__file__).resolve().parents[1] / "bench/demo-flyby/assets"
WGS = Transformer.from_crs(2154, 4326, always_xy=True)
SIZE = 1024
BASE = -64
SCALE = 32
N = 2048


# Small, overlapping WFS queries stay under TerraSketch's 5000-record limit.
DISTRICTS = {
    "collioure": (705000, 6157400, 708100, 6159800),
    "port": (708100, 6155000, 710900, 6159800),
    "west": (703000, 6154500, 705000, 6162000),
    "south": (705000, 6154000, 708100, 6157400),
    "north": (705000, 6159800, 708100, 6162000),
}


def houses(result):
    features = {}
    for district, bounds in DISTRICTS.items():
        path = Path(district) / "bdtopo_buildings_raw.geojson"
        data = (
            json.loads(path.read_text(encoding="utf-8"))
            if path.exists()
            else fetch_buildings(bounds, path.parent)
        )
        if int(data.get("numberMatched", len(data["features"]))) > len(
            data["features"]
        ):
            raise ValueError(f"Truncated {district} building query")
        features.update((f["id"], f) for f in data["features"])
    buildings = parse_buildings(
        {"type": "FeatureCollection", "features": list(features.values())}
    )
    solids = build_building_solids(
        buildings,
        result.array,
        703000,
        6154000,
        8000,
        8000,
        result.min_meters,
        result.max_meters,
    )
    records = []
    landmarks = []
    mask = Image.new("L", (SIZE, SIZE))
    draw = ImageDraw.Draw(mask)
    for solid in solids:
        rect = solid.roof
        x, y = rect.center
        if not (0 <= x < 8000 and 0 <= y < 8000):
            continue
        ring = solid.footprint_local
        draw.polygon(
            [(a * SIZE / 8000, (8000 - b) * SIZE / 8000) for a, b in ring], fill=255
        )
        area = (
            abs(sum(a * d - b * c for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1])))
            * 0.5
        )
        if area < 16:
            continue
        # Keep the long street frontage, narrowing bounding rectangles on irregular lots.
        length, width = 2 * rect.half_long, 2 * rect.half_short
        cover = max(0.48, min(1, area / (length * width)))
        wall = solid.eave_y - solid.floor_y
        rise = solid.ridge_y - solid.eave_y
        # Preserve non-rectangular curtain walls, buttresses and large courtyard blocks.
        town = math.hypot(x - 4000, y - 4550) < 940
        if town and (length > 46 or solid.nature in ("Château", "Eglise")):
            kind = (
                "fort"
                if solid.nature == "Château"
                else "church" if solid.nature == "Eglise" else "block"
            )
            landmarks.append(
                dict(
                    kind=kind,
                    wall=round(wall, 1),
                    outline=[[round(a - 4000, 1), round(5000 - b, 1)] for a, b in ring],
                )
            )
            continue
        ang = math.atan2(rect.long_axis[1], rect.long_axis[0])
        records.append(
            [
                round(4 * (x - 4000)),
                round(4 * (5000 - y)),
                round(10 * length * cover**0.25),
                round(10 * width * cover**0.65),
                round(10 * wall),
                round(10 * min(rise, 5.5)),
                round(ang * 10000),
                round(10 * (solid.floor_y + result.min_meters)),
            ]
        )
    print("TerraSketch solids packed", len(records), "landmarks", len(landmarks))
    (OUT / "landmarks.json").write_text(
        json.dumps(landmarks, separators=(",", ":")) + "\n"
    )
    (OUT / "buildings.bin").write_bytes(np.array(records, dtype="<i2").tobytes())
    return nd.maximum_filter(np.asarray(mask), size=3) > 0


def canopy(result, im, cfg, detail):
    # TerraSketch uses south-first arrays. Supplement its blurred forest class
    # with local canopy colour, so small roadside stands survive.
    photo = np.asarray(im.resize((SIZE, SIZE), Image.Resampling.LANCZOS))
    biome = generate_splatmap(result, photo[::-1].copy(), cfg)[::-1]
    r, g, b = photo.transpose(2, 0, 1).astype("f")
    dark = np.clip((143 - g) / 65, 0, 1)
    green = np.clip((g - 0.72 * r - 0.28 * b + 4) / 13, 0, 1)
    amount = dark * green * (0.75 + 0.25 * biome[:, :, 2] / 255)
    height = result.array[::-1] / SCALE + BASE
    amount[(height < 3) | (b > g + 19) | (r > g + 12)] = 0
    if detail:
        amount[houses(result)] = 0
    print("canopy", amount.mean(), np.percentile(amount, [75, 90, 98]))
    return (np.round(amount * 15) * 17).astype("u1")


def border(bounds):
    # The IGN data ends along the French border. Fill only missing relief to the south.
    left, bottom, right, top = bounds
    x = np.linspace(left, right, N, endpoint=False) + (right - left) / (2 * N)
    y = np.linspace(top, bottom, N, endpoint=False) - (top - bottom) / (2 * N)
    lon, lat = WGS.transform(*np.meshgrid(x, y))

    def tile(east):
        with gzip.open(f"N42E00{east}.hgt.gz") as f:
            return np.frombuffer(f.read(), ">i2").reshape(3601, 3601)

    mosaic = np.hstack((tile(2)[:, :-1], tile(3)))
    return nd.map_coordinates(
        mosaic, [(43 - lat) * 3600, (lon - 2) * 3600], order=1, output=np.float32
    )


def make(name, extent, image, pixels):
    with rasterio.open(name + ".tif") as src:
        bounds = src.bounds
        raw = src.read(1)
        assert raw.shape == (N, N) and bounds.right - bounds.left == extent
    cell = extent / N
    if name == "region":
        missing = (raw < -10) & (np.arange(N)[:, None] > 1270)
        filler = border(bounds)
        raw[missing] = filler[missing]
    # The sea has both NODATA and shallow negative cells. A separate distance
    # channel describes a synthetic shelf. Keep inland depressions above ocean.
    candidates = raw <= 0.06
    sea = nd.binary_propagation(
        (np.indices(raw.shape)[1] == N - 1) & candidates, mask=candidates
    )
    land = ~sea
    shore = nd.distance_transform_edt(sea) * cell
    h = np.where(land, np.maximum(raw, 1.3), -np.minimum(42, 1.5 + shore * 0.19))
    if name == "region":
        # Taper the outer flight boundary into the infinite ocean.
        d = np.minimum(np.arange(N), np.arange(N)[::-1]) * cell
        # Break up the artificial outer coastline instead of drawing a rectangle.
        u, v = np.indices((N, N), dtype=np.float32) * cell
        width = (
            2370
            + 355 * np.sin(0.0021 * u + 0.003 * v)
            + 160 * np.cos(0.006 * v - 0.0047 * u)
            + 90 * np.sin(0.017 * u + 0.009 * v)
        )
        edge = np.clip(np.minimum(d[None, :], d[:, None]) / width, 0, 1)
        h = -42 + (h + 42) * (edge * edge * (3 - 2 * edge))

    a, b, c, d = bounds
    west, south = WGS.transform(a, b)
    east, north = WGS.transform(c, d)
    cfg = TerraSketchConfig(
        bbox_south=south,
        bbox_west=west,
        bbox_north=north,
        bbox_east=east,
        resolution=SIZE,
        output_dir=Path(name),
    )
    dem = ElevationData(h[::-1], BASE, BASE + 65535 / SCALE, cell, tuple(bounds))
    result = process_heightmap(dem, cfg)
    height = result.array[::-1].copy()
    print(name, np.percentile(height.astype(float) / SCALE + BASE, [0, 50, 99, 100]))
    # Delta coding for the offline file. North-first rows, each reset at its west edge.
    packed = np.diff(height, axis=1, prepend=np.zeros((SIZE, 1), np.uint16)).astype(
        "<u2"
    )
    im = (
        Image.open(image)
        .convert("RGB")
        .resize((pixels, pixels), Image.Resampling.LANCZOS)
    )
    rgb = np.asarray(im).copy()
    if name == "region":
        # The ortho also stops at the border. Continue with shaded natural ground.
        y, x = np.indices((pixels, pixels), dtype=np.float32)
        blank = (rgb.min(axis=2) > 236) & (y > pixels * 0.64)
        rng = np.random.default_rng(42)
        tint = nd.gaussian_filter(rng.normal(size=blank.shape).astype("f"), 3) * 86
        tint += (
            7 * np.sin(x * 0.034 + y * 0.02)
            + 9 * np.sin(y * 0.045)
            + rng.normal(size=blank.shape) * 6
        )
        rgb[blank] = np.clip(tint[blank, None] + [75, 83, 60], 0, 255)
    forest = canopy(result, Image.fromarray(rgb), cfg, name == "bay")
    im = ImageEnhance.Color(Image.fromarray(rgb)).enhance(1.37)
    im.save(OUT / (name + ".webp"), quality=85, method=5)
    return packed.tobytes() + forest.tobytes()


def download():
    # Keep local input files so the exact bake can be repeated after imagery changes.
    def get(name, url):
        if not Path(name).exists():
            urlretrieve(url, name)

    wms = "https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
    for name, bounds, size, photo in [
        ("region", "691000,6143000,723000,6175000", 3072, "region.jpg"),
        ("bay", "703000,6154000,711000,6162000", 4096, "bayfull.jpg"),
    ]:
        params = f"&STYLES=&CRS=EPSG:2154&BBOX={bounds}"
        get(
            name + ".tif",
            wms
            + "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"
            + params
            + "&WIDTH=2048&HEIGHT=2048&FORMAT=image/geotiff",
        )
        get(
            photo,
            wms
            + "&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS"
            + params
            + f"&WIDTH={size}&HEIGHT={size}&FORMAT=image/jpeg",
        )
    for east in (2, 3):
        file = f"N42E00{east}.hgt.gz"
        get(file, "https://s3.amazonaws.com/elevation-tiles-prod/skadi/N42/" + file)


if __name__ == "__main__":
    download()
    data = make("region", 32000, "region.jpg", 2048) + make(
        "bay", 8000, "bayfull.jpg", 3072
    )
    (OUT / "collioure.gz").write_bytes(gzip.compress(data, compresslevel=8, mtime=0))
