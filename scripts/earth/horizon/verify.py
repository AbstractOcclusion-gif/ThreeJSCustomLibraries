"""Verify recovered offline content independently of esbuild asset ordering."""

from pathlib import Path
import base64, hashlib, json, re, sys, zipfile

root = Path(sys.argv[1])
tablet = Path(sys.argv[2])
bench = Path("bench/demo-earth/maps")
digest = lambda x: hashlib.sha256(x).hexdigest()


def assets(path):
    text = path.read_bytes()
    chunks = re.findall(rb'data-horizon="(\d+)" data-end="(\d+)">([^<]+)</script>', text)
    data = bytearray()
    for a, b, encoded in chunks:
        assert len(data) == int(a)
        data.extend(base64.b64decode(encoded, validate=True))
        assert len(data) == int(b)
    assert len(chunks) == 49 and data == (bench / "Horizon.earthpack").read_bytes()
    pico = base64.b64decode(text.split(b"data-survey>")[1].split(b"<")[0], validate=True)
    assert pico == (root / "Pico.earthpack").read_bytes()
    media = json.loads(text.split(b"const __earthMedia=")[1].split(b";\n", 1)[0])
    hashes = sorted(digest(base64.b64decode(x.split(",", 1)[1], validate=True)) for x in media)
    assert digest((bench / "Costa-Brava.earthpack").read_bytes()) in hashes
    print(
        "preview",
        digest(data),
        "Pico",
        digest(pico),
        "media",
        len(media),
        "manifest",
        digest("".join(hashes).encode()),
    )
    return hashes


with zipfile.ZipFile(tablet.parent / "E15-Thore.zip") as z:
    (info,) = z.infolist()
    assert info.compress_type == zipfile.ZIP_STORED
    data = z.read(info)
    assert data == (root / "Thore-Horizon.earthpack").read_bytes()
    print("full", digest(data))
result = assets(tablet)
if len(sys.argv) > 3:
    assert assets(Path(sys.argv[3])) == result
