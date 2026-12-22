"""Lossless optional raw IGN cache. Zip contains byte-shuffled uint32 differences."""

import numpy as np
from pathlib import Path
import zstandard as zstd, sys, zipfile, json, hashlib
from fetch import layers


def run(root, save):
    dest = root / "data"
    dest.mkdir(exist_ok=True)
    pack = root / "E15-IGN-Inputs.zip"
    with zipfile.ZipFile(pack, "w" if save else "r", compression=zipfile.ZIP_DEFLATED, compresslevel=5) as z:
        if save:
            for p in sorted(dest.glob("*.json")):
                z.write(p, p.name)
                src = dest / p.stem
                if src.name.endswith(("MNT", "MNH")):
                    x = np.fromfile(src, "<u4").reshape(-1, 2048 if src.name.startswith("10") else 2304)
                    delta = np.diff(x, axis=1, prepend=np.zeros((len(x), 1), "<u4"))
                    b = zstd.ZstdCompressor(level=5).compress(delta.view("u1").reshape(-1, 4).T.tobytes())
                    z.writestr(src.name + ".zst", b, compress_type=zipfile.ZIP_STORED)
                elif src.name.endswith("photo"):
                    z.write(src, src.name)
            for name in layers:
                z.write(dest / (name + ".geojson"), name + ".geojson")
            z.writestr(
                "README.txt",
                "© IGN France. BD TOPO V3, BD ORTHO, RGE ALTI and LiDAR HD MNT/MNH. 21 Dec 2026. Licence Ouverte 2.0 https://www.etalab.gouv.fr/licence-ouverte-open-licence/ . Processed WFS attributes and lossless WMS. See scripts/earth/horizon/snapshot.py in E15 source. Not an importable survey.",
            )
        else:
            for name in z.namelist():
                assert Path(name).name == name
                if name.endswith(".zst"):
                    original = name[:-4]
                    size = json.loads(z.read(original + ".json"))["bytes"]
                    assert size < 36000000
                    raw = zstd.ZstdDecompressor().decompress(z.read(name), max_output_size=size)
                    assert len(raw) == size
                    a = (
                        np.frombuffer(raw, "u1")
                        .reshape(4, -1)
                        .T.copy()
                        .view("<u4")
                        .reshape(-1, 2048 if original.startswith("10") else 2304)
                    )
                    data = a.cumsum(axis=1, dtype="<u4").tobytes()
                else:
                    original = name
                    data = z.read(name)
                if original.endswith(("MNT", "MNH", "photo")):
                    assert (
                        hashlib.sha256(data).hexdigest() == json.loads(z.read(original + ".json"))["sha256"]
                    )
                (dest / original).write_bytes(data)


if __name__ == "__main__":
    run(Path(sys.argv[1]), sys.argv[2] == "save")
