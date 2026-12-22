"""Cache only the required native COG blocks. Keep source versions coherent."""

from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from tifffile import TiffFile


def fetch(url, folder, name, start, end, etag=None):
    target = folder / name
    if target.exists() and etag:
        return target.read_bytes()
    with TemporaryDirectory(dir=folder) as temp:
        hdr, body = Path(temp) / "headers", Path(temp) / "body"
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--max-time",
                "90",
                "--retry",
                "2",
                "--max-filesize",
                str(end - start),
                "-D",
                str(hdr),
                "-r",
                f"{start}-{end - 1}",
                url,
                "-o",
                str(body),
            ],
            check=True,
        )
        headers = hdr.read_text()
        version = re.search(r"^etag:\s*(.+)$", headers, re.I | re.M)
        if (
            not version
            or (etag and version[1] != etag)
            or f"bytes {start}-{end - 1}/" not in headers
            or body.stat().st_size != end - start
        ):
            raise ValueError("Changed or incomplete COG")
        body.replace(target)
        if etag:
            return target.read_bytes()
        return version[1]


def blocks(url, cache, coords):
    import math

    folder = cache / (url.split("/")[-1] + ".blocks")
    folder.mkdir(exist_ok=True)
    tag = folder / "version"
    if not tag.exists():
        tag.write_text(fetch(url, folder, "head", 0, 262144))
    etag = tag.read_text()
    with TiffFile(folder / "head") as tif:
        geo, p = tif.geotiff_metadata, tif.pages[0]
        if geo["GeographicTypeGeoKey"] != 4326 or not p.is_tiled:
            raise ValueError("Expected tiled WGS84")
        west, north = geo["ModelTiepoint"][3:5]
        dx, dy = geo["ModelPixelScale"][:2]
        bias = 0.5 if geo["GTRasterTypeGeoKey"] == 1 else 0
        lat, lon = coords
        x, y = (lon - west) / dx - bias, (north - lat) / dy - bias
        if min(x.min(), y.min()) < 0 or x.max() >= p.imagewidth - 1 or y.max() >= p.imagelength - 1:
            raise ValueError("COG does not cover region")
        w, h = p.tilewidth, p.tilelength
        ranges = []
        for j in range(int(y.min()) // h, (int(y.max()) + 1) // h + 1):
            start = j * math.ceil(p.imagewidth / w) + int(x.min()) // w
            last = start + (int(x.max()) + 1) // w - int(x.min()) // w
            ranges.append((p.dataoffsets[start], p.dataoffsets[last] + p.databytecounts[last]))

    def grab(pair):
        a, b = pair
        data = fetch(url, folder, f"{a}-{b}", a, b, etag)
        return a, data

    with ThreadPoolExecutor(4) as pool:
        parts = list(pool.map(grab, ranges))
    # A local sparse TIFF provides the same random-access decode as a full COG.
    # This file is internal scratch. No other window may use it.
    name = sha256(json.dumps(ranges).encode()).hexdigest()[:16]
    out = folder / (name + ".sparse")
    with out.open("wb") as f:
        f.write((folder / "head").read_bytes())
        for at, data in parts:
            f.seek(at)
            f.write(data)
    return out, dict(etag=etag, ranges=[[a, len(data), sha256(data).hexdigest()] for a, data in parts])
