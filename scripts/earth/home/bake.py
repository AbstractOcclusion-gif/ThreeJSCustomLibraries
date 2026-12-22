"""Append an independently indexed LiDAR core to an unchanged regional payload."""

from pathlib import Path
import sys, hashlib, struct, gzip, zlib, json, io, subprocess
import urllib.parse as url
import numpy as np
from scipy import ndimage as nd
from PIL import Image
from pyproj import Transformer
from structures import build

BBOX = "665134,6262479,667134,6264479"
ROOT = Path(__file__).resolve().parents[3]


def sha(b):
    return hashlib.sha256(b).hexdigest()


def acquire(work):
    folder = work / "inputs"
    folder.mkdir(exist_ok=True)
    records = {}
    for name in ["MNT", "MNH", "photo", "pylone"]:
        params = dict(
            SERVICE="WMS",
            VERSION="1.3.0",
            REQUEST="GetMap",
            LAYERS=f"IGNF_LIDAR-HD_{name}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
            STYLES="",
            CRS="EPSG:2154",
            BBOX=BBOX,
            WIDTH=2048,
            HEIGHT=2048,
            FORMAT="image/x-bil;bits=32",
        )
        root = "https://data.geopf.fr/wms-r?"
        if name == "photo":
            params.update(
                LAYERS="ORTHOIMAGERY.ORTHOPHOTOS.BDORTHO", WIDTH=4096, HEIGHT=4096, FORMAT="image/jpeg"
            )
        if name == "pylone":
            root = "https://data.geopf.fr/wfs/ows?"
            params = dict(
                SERVICE="WFS",
                VERSION="2.0.0",
                REQUEST="GetFeature",
                TYPENAMES="BDTOPO_V3:pylone",
                OUTPUTFORMAT="application/json",
                SRSNAME="EPSG:2154",
                BBOX=BBOX + ",EPSG:2154",
                COUNT=5000,
            )
        uri = root + url.urlencode(params)
        file = folder / name
        if not file.exists():
            subprocess.run(["curl", "-fsSL", "--retry", "2", uri, "-o", str(file)], check=True)
        records[name] = [uri, sha(file.read_bytes())]
    for layer in json.loads((work / "ign/vectors/sources.json").read_bytes()):
        assert (
            sha((work / ("ign/vectors/" + layer["name"] + ".geojson")).read_bytes()) == layer["savedSHA256"]
        )
        records[layer["name"]] = layer["savedSHA256"]
    return records


def bake(work):
    inputs = acquire(work)
    original = (work / "Thore.earthpack").read_bytes()
    size = struct.unpack_from("<I", original, 4)[0]
    meta = json.loads(original[12 : 12 + size])
    assert meta["origin"] == [43.4696, 2.58165] and "inland" not in meta
    payload = bytearray(original[12 + size :])

    def read(name):
        return np.fromfile(work / "inputs" / name, "<f").reshape(2048, 2048)

    d, h = read("MNT"), read("MNH")
    if not (300 < d.min() < d.max() < 610 and -2 < h.min() < h.max() < 65):
        raise ValueError("Check DTM and MNH voids")
    h = np.maximum(h, 0)

    # North-first metre lattice. Reuse TerraSketch's 16-bit range and Flyby scale.
    def ground(x, z):
        return float(d[np.clip(int((z + 1000) * 1.024), 0, 2047), np.clip(int((x + 1000) * 1.024), 0, 2047)])

    town, cables, art, veg, roads, wet, buildings = build(work / "ign/vectors", ground, d, h)
    # Average the bare-earth grid under the channel, leaving bridge decks separate.
    water = wet == 255
    bed = nd.gaussian_filter(np.where(water, d, 0), 4) / np.maximum(
        0.001, nd.gaussian_filter(water.astype("f"), 4)
    )
    terrain = np.where(water, bed, d)
    coords = np.linspace(-0.5, 2047.5, 1025)
    field = nd.map_coordinates(
        nd.gaussian_filter(terrain, 0.8), np.meshgrid(coords, coords, indexing="ij"), order=1, mode="nearest"
    )
    try:
        from terrasketch.transform.heightmap import _normalize_to_16bit
    except ImportError:

        def _normalize_to_16bit(a, lo, hi):
            return (np.clip((a - lo) / (hi - lo), 0, 1) * 65535).astype("<u2")

    codes = _normalize_to_16bit(field, 0, 65535 / 32)
    rgb = Image.open(work / "inputs/photo").convert("RGB")
    assert rgb.size == (4096, 4096)
    thumb = np.array(rgb.resize((2048, 2048)))
    # Candidate crowns come from local height maxima supported by a mapped stand or green imagery.
    canopy = nd.gaussian_filter(h, 1.3)
    blocked = nd.maximum_filter((roads > 0) | (wet > 0) | (buildings > 0), 7)
    green = (thumb[:, :, 1].astype(float) > thumb[:, :, 0] * 1.07) & (thumb[:, :, 1] > thumb[:, :, 2])
    pick = (canopy == nd.maximum_filter(canopy, 7)) & (canopy > 3.0) & ~blocked & ((veg > 0) | green)
    pick[:10] = pick[-10:] = pick[:, :10] = pick[:, -10:] = False
    j, i = np.nonzero(pick)
    rng = np.random.default_rng(140)
    high = h[j, i]
    rad = np.clip(high * rng.uniform(0.16, 0.27, len(i)), 1.6, 6)
    pine = (veg[j, i] == 3) | ((veg[j, i] == 1) & (rng.random(len(i)) < 0.17))
    tree = np.column_stack(
        (
            (i + 0.5) / 1.024 - 1000,
            d[j, i] - 0.8,
            (j + 0.5) / 1.024 - 1000,
            high,
            rad,
            np.where(pine, -1, 1) * rng.uniform(0.65, 1.20, len(i)),
        )
    )
    # Broad-phase maximum includes real returns, inferred roofs, uncertain wires and extra margin.
    top = np.maximum(d + h, art)
    np.maximum.at(top, (j, i), d[j, i] + high + 1)
    safety = nd.maximum_filter(top, 9).reshape(512, 4, 512, 4).max(axis=(1, 3))
    mask = np.stack(
        [nd.uniform_filter(a.astype("f"), 2)[1::2, 1::2] for a in [wet, roads, buildings]], axis=-1
    ).astype("u1")
    # Independent height channel for a short solar occlusion trace (25 cm steps).
    cover = np.clip(np.maximum(h, np.where(buildings > 0, art - d - 2, 0)), 0, 63)
    mask = np.dstack([mask, np.rint(cover.reshape(1024, 2, 1024, 2).mean((1, 3)) * 4).astype("u1")])
    photo = io.BytesIO()
    rgb.resize((3072, 3072), Image.Resampling.LANCZOS).save(photo, "WEBP", quality=84, method=4)
    t = Transformer.from_crs(2154, 4326, always_xy=True).transform

    def unit(x, z):
        lon, lat = np.radians(t(x + 666134, 6263479 - z))
        return np.array([np.cos(lon) * np.cos(lat), np.sin(lon) * np.cos(lat), np.sin(lat)])

    def axis(x, z):
        return ((unit(x, z) - unit(-x, -z)) * 6371000 / 2000).tolist()

    site = dict(
        version=1,
        crs="EPSG:2154",
        bounds=BBOX,
        datum="IGN69",
        up=unit(0, 0).tolist(),
        east=axis(1000, 0),
        south=axis(0, 1000),
        width=2000,
        spacing=2000 / 1024,
        levelStep=1 / 32,
        imagery=2000 / 3072,
        trees=len(i),
        buildings=town.count,
        inputs=inputs,
        ranges={},
    )
    meta["inland"] = site
    meta["credits"].append(
        "© IGN BD TOPO, LiDAR HD MNT + MNH and BD ORTHO via Géoplateforme 2026-12-21, Licence Ouverte 2.0. Line data RTE 2024. Resampled, modelled roofs, wires and crowns. Simulation only."
    )

    def add(name, data):
        block = gzip.compress(data, compresslevel=5, mtime=0) if name != "photo" else data
        site["ranges"][name] = [len(payload), len(block), len(data), sha(block)]
        payload.extend(block)

    add("ground", np.diff(codes, axis=1, prepend=np.zeros((1025, 1), dtype="<u2")).astype("<u2").tobytes())
    add("safety", np.ceil(safety * 32).astype("<u2").tobytes())
    add("mask", mask.tobytes())
    add("town", town.encode())
    add("cables", cables.tobytes())
    add("trees", np.rint(tree * 32).astype("<i2").tobytes())
    add("photo", photo.getvalue())
    raw = json.dumps(meta, separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()
    assert len(raw) < 16384 and len(payload) < 19_900_000
    out = ROOT / "bench/demo-earth/maps/Lacabarede.earthpack"
    out.write_bytes(b"ETS2" + struct.pack("<II", len(raw), zlib.crc32(raw)) + raw + payload)
    (ROOT / "bench/demo-earth/inland/reviewed.js").write_text(
        "// Approved site header including the per-range digests. Recheck before enabling a new bake.\nexport const reviewed = '"
        + sha(raw)
        + "';\n"
    )
    print(out, len(raw), len(payload), len(i), site["ranges"])


if __name__ == "__main__":
    bake(Path(sys.argv[1]))
