"""Bake nine aligned 8 km surveys into the offline ETS2 directory.
Python 3.12, numpy, scipy, tifffile and imagecodecs. No API credentials.
Each input must cover the whole square. Stops at missing cells or degree seams.
"""

import argparse
import gzip
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import zlib
import numpy as np
from scipy.ndimage import map_coordinates, distance_transform_edt
from tifffile import TiffFile
from bake_survey import coast, FLY, MAPS, ROOT, unpack

N = 768
SIDE = 24000
NOTICES = [
    "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.",
    "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30",
    "https://registry.opendata.aws/copernicus-dem/ 2021 AWS release. Reprojected and filtered.",
    "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
    "Zanaga et al. ESA WorldCover 2021 v200 https://doi.org/10.5281/zenodo.7254221 and Sentinel-2 RGBNIR annual composite. CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ Colour graded, water classification and canopy adapted.",
]


def key(lat, lon, span=1):
    y = math.floor(lat / span) * span
    x = math.floor(lon / span) * span
    return f"{'N' if y >= 0 else 'S'}{abs(y):02}{'E' if x >= 0 else 'W'}{abs(x):03}"


def sources(lat, lon):
    k, m = key(lat, lon), key(lat, lon, 3)
    dem = f"Copernicus_DSM_COG_10_{k[:3]}_00_{k[3:]}_00_DEM"
    return dict(
        dem=f"https://copernicus-dem-30m.s3.amazonaws.com/{dem}/{dem}.tif",
        rgb=f"https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{k[:3]}/ESA_WorldCover_10m_2021_v200_{k}_S2RGBNIR.tif",
        cover=f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{m}_Map.tif",
    )


def read(path, latitude, longitude, order):
    # Decode only the intersecting native COG blocks, never a 36k full array.
    with TiffFile(path) as tif:
        geo, page = tif.geotiff_metadata, tif.pages[0]
        if geo["GeographicTypeGeoKey"] != 4326 or not page.is_tiled:
            raise ValueError("Expected tiled WGS84")
        west, north = geo["ModelTiepoint"][3:5]
        dx, dy = geo["ModelPixelScale"][:2]
        bias = 0.5 if geo["GTRasterTypeGeoKey"] == 1 else 0
        x, y = (longitude - west) / dx - bias, (north - latitude) / dy - bias
        if min(x.min(), y.min()) < 0 or x.max() >= page.imagewidth - 1 or y.max() >= page.imagelength - 1:
            raise ValueError(f"{path} does not cover this area. Mosaic adjacent degree tiles first.")
        w, h = page.tilewidth, page.tilelength
        a, b = int(x.min()) // w, int(y.min()) // h
        cols, rows = (int(x.max()) + 1) // w - a + 1, (int(y.max()) + 1) // h - b + 1
        data = np.empty((rows * h, cols * w, page.samplesperpixel), page.dtype)
        with open(path, "rb") as f:
            for j in range(rows):
                for i in range(cols):
                    t = (b + j) * math.ceil(page.imagewidth / w) + a + i
                    f.seek(page.dataoffsets[t])
                    block = page.decode(f.read(page.databytecounts[t]), t)[0]
                    data[j * h : (j + 1) * h, i * w : (i + 1) * w] = block[0]
        coords = (y - b * h, x - a * w)
        planes = [
            map_coordinates(data[:, :, i], coords, order=order, output="f")
            for i in range(min(3, page.samplesperpixel))
        ]
        return np.stack(planes, axis=-1) if len(planes) > 1 else planes[0]


def coordinates(origin, radii, rect, size):
    lat, lon = map(math.radians, origin)
    # Inverse of the flight tangent projection, pixel centres or footprint corners.
    t = np.linspace(0, SIDE, 2) if size == 2 else (np.arange(size) + 0.5) * SIDE / size
    x, z = (rect[0] + t) / radii[0], (rect[1] + t[:, None]) / radii[1]
    a = np.sqrt(1 - x * x - z * z)
    return (
        np.degrees(np.arcsin(a * math.sin(lat) - z * math.cos(lat))),
        np.degrees(lon + np.arctan2(x, a * math.cos(lat) + z * math.sin(lat))),
    )


def bake(path, cache, name, origin, local, roads=False, window=False):
    rect = [1000, 4000, SIDE] if local else [-12000, -12000, SIDE]
    radii = [6387900, 6364200] if local else [6371000, 6371000]
    bounds = coordinates(origin, radii, rect, 2)
    urls = sources(*(float(v.mean()) for v in bounds))
    cache.mkdir(parents=True, exist_ok=True)
    inputs, files = [], {}
    small = coordinates(origin, radii, rect, N)
    big = coordinates(origin, radii, rect, N * 2)
    for layer, url in urls.items():
        dest = cache / url.split("/")[-1]
        if window and not dest.exists():
            from cog_window import blocks

            dest, ledger = blocks(url, cache, big if layer == "rgb" else small)
            files[layer] = dest
            inputs.append([url, ledger])
            continue
        if not dest.exists():
            tmp = dest.with_suffix(".part")
            subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", str(tmp)], check=True)
            tmp.replace(dest)
        files[layer] = dest
        with dest.open("rb") as f:
            inputs.append([url, hashlib.file_digest(f, "sha256").hexdigest()])
    height = read(files["dem"], *small, 1)
    cover = read(files["cover"], *small, 0)
    colour = read(files["rgb"], *big, 1)
    if not np.isfinite(height).all() or height.min() < -500 or height.max() > 9000 or np.any(cover == 0):
        raise ValueError("Missing source data")
    wet = (cover == 80) & (height < 5)
    if local:
        # The mixed regional source left a false sill across the real port.
        # Only classify western Mediterranean ocean cells as simulated bed.
        wet |= (height < 0.1) & (small[1] > 3.154)
        height[~wet] = np.maximum(1, height[~wet])
    shore = np.clip(
        np.rint(32 + 23.4375 * (distance_transform_edt(wet) - distance_transform_edt(~wet))), 0, 255
    ).astype("u1")
    forest = np.where(cover == 10, 190, np.where(cover == 20, 55, 0)).astype("u1")
    # Remove low aerial blue haze. No synthetic hillshade, roads or buildings.
    rgb = np.rint(233 * np.clip((colour - [120, 160, 230]) / 2750, 0, 1) ** 0.62).astype("u1")
    height[wet] = -np.minimum(42, 4 * distance_transform_edt(wet)[wet]) if local else 0
    credits = NOTICES.copy()
    offset, scale = -64, 1 / 32
    if local:
        # Keep the exact Flyby survey in its low-flight envelope. Synthetic
        # southern colours give way to the Sentinel composite before Portbou.
        base = unpack(FLY / "collioure.gz")
        region = np.cumsum(np.frombuffer(base, "<u2", 1024**2).reshape(1024, 1024), 1, dtype="<u2")
        surf = np.frombuffer(unpack(FLY / "surf.gz"), "u1").reshape(2, 1024, 1024, 4)[0, :, :, 0]
        from PIL import Image

        photo = np.asarray(Image.open(FLY / "region.webp").convert("RGB"))

        def blend(out, old, start, end):
            factor = len(out) // N
            n = factor * 384
            x = 1000 + (np.arange(n) + 0.5) * 31.25 / factor
            z = x[:, None] + 3000
            f = np.clip((np.maximum(x, z) - start) / (end - start), 0, 1)
            f = f * f * (3 - 2 * f)
            if out.ndim == 3:
                f = f[:, :, None]
            a, b = 640 * factor, 544 * factor
            out[:n, :n] = np.rint(old[a : a + n, b : b + n] * (1 - f) + out[:n, :n] * f)

        dem = np.rint((height - offset) / scale)
        # Blend once into the verified TerraSketch grid. The same small strip
        # stays in the local scene for clearance during a pack swap.
        blend(dem, region, 9670, 10400)
        blend(shore, surf, 9670, 10400)
        # One continuous ocean mask through the join. Keep the old grid
        # outside this band. Recede to the finite Flyby apron on its far edge.
        r = np.s_[176:304, :384]
        sub = dem[r].copy()
        far = region[816:944, 544:928]
        weight = np.minimum(
            1,
            np.minimum(
                np.arange(128)[::-1, None] / 20, np.minimum(np.arange(384), np.arange(384)[::-1]) / 20
            ),
        )
        sub = np.rint(sub * weight + far * (1 - weight)).astype("<u2")
        dist = distance_transform_edt(sub < 2048) - distance_transform_edt(sub >= 2048)
        mask = np.clip(np.rint(32 + 23.4375 * dist), 0, 255).astype("u1")
        # Retain exact parent shore pixels wherever elevations are unchanged.
        same = sub == far
        mask[same] = surf[816:944, 544:928][same]
        if path.parent == MAPS:
            (MAPS / "portbou.gz").write_bytes(gzip.compress(sub.tobytes() + mask.tobytes(), mtime=0))
        shore[176:272, :352] = mask[:96, :352]
        blend(rgb, photo, 6650, 9200)
        credits.extend(coast()[0]["credits"])
    else:
        if height.min() < offset:
            offset = -512
        while height.max() > offset + 65534 * scale:
            scale *= 2
        dem = np.rint((height - offset) / scale)
    if dem.max() >= 65535 or dem.min() < 0:
        raise ValueError("DEM scale")
    y, x = bounds
    meta = dict(
        version=2,
        name=name,
        projection="tangent-east-south",
        origin=origin,
        radii=radii,
        rect=rect,
        horizontal="m",
        vertical="m",
        wgs84=[x.min(), y.min(), x.max(), y.max()],
        datum=("TerraSketch NGF-IGN69 / regional border fill, blended to " if local else "")
        + "GLO-30 EGM2008 DSM, approximate MSL",
        sourceCRS="EPSG:4326",
        sourceDEM=31.25 if local else 30,
        sourceRGB=15.625 if local else 10,
        inputs=inputs,
        scale=scale,
        offset=offset,
        nodata=65535,
        levels=[31.25, 15.625],
        layout="3x3 independent 256x256 ETS1 roots followed by 12x12 guttered details, row-major, gzip per range",
        credits=credits,
        chunks=[],
    )
    # Each root is independently checked. Every detail gutter uses the
    # adjacent survey at a boundary. Overview and details have the same tint.
    smallrgb = np.rint(rgb.reshape(N, 2, N, 2, 3).mean(axis=(1, 3))).astype("u1")
    payload = bytearray()

    def add(data):
        compressor = zlib.compressobj(5, zlib.DEFLATED, 31)
        coded = compressor.compress(data) + compressor.flush()
        meta["chunks"].append([len(payload), len(coded), zlib.crc32(data)])
        payload.extend(coded)

    rgba = np.dstack((smallrgb, shore))
    for j in range(0, N, 256):
        for i in range(0, N, 256):
            r = np.s_[j : j + 256, i : i + 256]
            add(dem[r].astype("<u2").tobytes() + forest[r].tobytes() + rgba[r].tobytes())
    if roads:
        from corridor_roads import CREDIT, render

        alpha = render(cache, bounds, origin, radii, rect, N * 2)
        meta["credits"].append(CREDIT)
        meta["overlay"] = "transport-1"
        meta["layout"] += ", detail alpha 128 neutral, brighter road, darker railway"
    else:
        alpha = shore.repeat(2, 0).repeat(2, 1)
    padded = np.pad(np.dstack((rgb, alpha)), ((1, 1), (1, 1), (0, 0)), mode="edge")
    for j in range(0, 2 * N, 128):
        for i in range(0, 2 * N, 128):
            add(padded[j : j + 130, i : i + 130].tobytes())
    header = json.dumps(meta, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"ETS2" + struct.pack("<II", len(header), zlib.crc32(header)) + header + payload)
    print(
        path,
        meta["wgs84"],
        [c[2] for c in meta["chunks"][:9]],
        dem.max() * scale + offset,
        path.stat().st_size,
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("region", choices=["coast", "pico", "custom"])
    cli.add_argument("--cache", type=Path, required=True)
    cli.add_argument("--lat", type=float)
    cli.add_argument("--lon", type=float)
    cli.add_argument("--name", default="Survey")
    cli.add_argument("--out", type=Path)
    cli.add_argument("--window", action="store_true")
    cli.add_argument("--roads", action="store_true")
    args = cli.parse_args()
    if args.region == "coast":
        bake(
            args.out or MAPS / "Costa-Brava.earthpack",
            args.cache,
            "Côte Vermeille · Costa Brava",
            coast()[0]["origin"],
            True,
            args.roads,
            args.window,
        )
    elif args.region == "pico":
        bake(
            args.out or ROOT / "dist/Pico.earthpack",
            args.cache,
            "Pico · Açores",
            [38.47, -28.4],
            False,
            args.roads,
            args.window,
        )
    else:
        if args.lat is None or args.lon is None or not args.out or not 1 <= len(args.name) <= 48:
            cli.error("custom needs --lat --lon --out and a name up to 48 characters")
        bake(args.out, args.cache, args.name, [args.lat, args.lon], False, args.roads, args.window)
