"""Offline Flight 11 bake. Run with TerraSketch on PYTHONPATH. See the accompanying source notes."""

from pathlib import Path
from urllib.request import urlretrieve
import gzip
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
    if name == "bay":
        sea = candidates & (np.indices(raw.shape)[1] > 380)
    land = ~sea
    shore = nd.distance_transform_edt(sea) * cell
    h = np.where(land, np.maximum(raw, 1.3), -np.minimum(42, 1.5 + shore * 0.19))
    if name == "region":
        # Taper the outer flight boundary into the infinite ocean.
        d = np.minimum(np.arange(N), np.arange(N)[::-1]) * cell
        edge = np.clip(np.minimum(d[None, :], d[:, None]) / 2300, 0, 1)
        h = -42 + (h + 42) * (edge * edge * (3 - 2 * edge))
        shore[edge < 0.65] = 512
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
    height = process_heightmap(dem, cfg).array[::-1].copy()
    print(name, np.percentile(height.astype(float) / SCALE + BASE, [0, 50, 99, 100]))
    # Delta coding for the offline file. North-first rows, each reset at its west edge.
    packed = np.diff(height, axis=1, prepend=np.zeros((SIZE, 1), np.uint16)).astype(
        "<u2"
    )
    shelf = np.clip(
        shore.reshape(SIZE, 2, SIZE, 2).mean((1, 3)) * (255 / 320), 0, 255
    ).astype("u1")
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
    else:
        # Local red-tile roof clusters drive approximate village dressing.
        r, g, b = rgb.transpose(2, 0, 1).astype("f")
        warm = (r > 145) & (r > g + 19) & (g > b + 4) & (r > b + 28)
        heat = nd.gaussian_filter(warm.astype("f"), 2)
        peaks = (nd.maximum_filter(heat, size=7) == heat) & (heat > 0.28)
        y, x = np.nonzero(peaks)
        x, z = ((x + 0.5) / pixels - 0.5) * extent, (
            (y + 0.5) / pixels - 0.5
        ) * extent + 1000
        points = np.column_stack((x, z)).round().astype("<i2")
        print("roof clusters", len(points))
        (OUT / "roofs.bin").write_bytes(points.tobytes())
    im = ImageEnhance.Color(Image.fromarray(rgb)).enhance(1.37)
    im.save(OUT / (name + ".webp"), quality=85, method=5)
    return packed.tobytes() + shelf.tobytes()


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
