"""E15. Bake STORE-ready ETS2 parents and independently verified 500 m ranges."""

import gzip, hashlib, io, json, sys, struct, zlib, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from fetch import centres, X, Y
from scenery import index, features
from parent import parent


def digest(data):
    return hashlib.sha256(data).hexdigest()


def header(path):
    f = path.read_bytes()
    return json.loads(f[12 : 12 + struct.unpack_from("<I", f, 4)[0]])


def strip(folder, root, db, i):
    cx, cz = i * 2000 - 18000, -centres[i]

    def field(name):
        return np.fromfile(root / (str(i) + name), "<f").reshape(3840, 2304)

    d, h = field("MNT"), field("MNH")
    if i == 9:
        for a, name in [(d, "MNT"), (h, "MNH")]:
            assert np.array_equal(
                a[896:-896, 128:-128], np.fromfile(folder / "ref/inputs" / name, "<f").reshape(2048, 2048)
            )
    assert 140 < d.min() < d.max() < 950 and -4 < h.min() < h.max() < 90
    h = np.maximum(h, 0)
    photo = Image.open(root / (str(i) + "photo")).convert("RGB")
    objects, (veg, roads, wet, built, roofs, wires) = features(db, cx, cz, d, h)
    water = wet == 255
    bed = nd.gaussian_filter(np.where(water, d, 0), 4) / np.maximum(
        0.001, nd.gaussian_filter(water.astype("f"), 4)
    )
    ground = nd.gaussian_filter(np.where(water, bed, d), 0.8)
    # Node k lies between source pixel centres k-1 and k.
    ground = nd.uniform_filter(ground, 2)[::2, ::2]
    raw = np.rint(ground * 32).astype("<u2")
    canopy = nd.gaussian_filter(h, 1.3)
    blocked = nd.maximum_filter((roads > 0) | (wet > 0) | (built > 0) | (wires > 0), 7)
    thumb = np.asarray(photo)
    green = (thumb[:, :, 1] > thumb[:, :, 0] * 1.07) & (thumb[:, :, 1] > thumb[:, :, 2])
    j, k = np.nonzero(
        (canopy == nd.maximum_filter(canopy, 7)) & (canopy > 3) & ~blocked & ((veg > 0) | green)
    )
    rng = np.random.default_rng(815 + i)
    high = h[j, k]
    pine = (veg[j, k] == 3) | ((veg[j, k] == 1) & (rng.random(len(k)) < 0.17))
    trees = np.column_stack(
        (
            (k + 0.5) / 1.024 + cx - 1125,
            d[j, k] - 0.8,
            (j + 0.5) / 1.024 + cz - 1875,
            high,
            np.clip(high * rng.uniform(0.16, 0.27, len(k)), 1.6, 6),
            np.where(pine, -1, 1) * rng.uniform(0.65, 1.2, len(k)),
        )
    )
    top = np.maximum(d + h + 2, np.maximum(roofs, wires) / np.float32(32))
    safety = np.ceil(nd.maximum_filter(top, 9).reshape(960, 4, 576, 4).max((1, 3)) * 32).astype("<u2")
    cover = np.clip(np.maximum(h, np.where(built > 0, roofs / np.float32(32) - d - 2, 0)), 0, 63) * 4
    mask = np.stack(
        [a.reshape(1920, 2, 1152, 2).mean((1, 3), dtype="f") for a in [wet, roads, built, cover]], axis=2
    ).astype("u1")
    pages = []
    for z in range(cz - 1500, cz + 1500, 500):
        for x in range(cx - 1000, cx + 1000, 500):
            a, b = round((x - cx + 1125) * 1.024), round((z - cz + 1875) * 1.024)
            tx, tz = x // 500, z // 500
            vertices, cables, ids = objects.get((tx, tz), ([], [], []))
            town = np.array(vertices).reshape(-1, 9)
            town[:, 0] -= x
            town[:, 2] -= z
            town[:, :5] *= 32
            town[:, 5:8] *= 255
            assert np.max(np.abs(town), initial=0) < 32767
            selected = trees[(trees[:, 0] // 500 == tx) & (trees[:, 2] // 500 == tz)].copy()
            selected[:, 0] -= x
            selected[:, 2] -= z
            code = raw[b // 2 - 1 : b // 2 + 258, a // 2 - 1 : a // 2 + 258]
            safe = safety[b // 4 : b // 4 + 128, a // 4 : a // 4 + 128]
            masks = mask[b // 2 - 12 : b // 2 + 268, a // 2 - 12 : a // 2 + 268]
            block = b"".join(
                [
                    np.diff(code, axis=1, prepend=np.zeros((259, 1), dtype="<u2")).astype("<u2").tobytes(),
                    safe.tobytes(),
                    masks.tobytes(),
                    np.rint(town).astype("<i2").tobytes(),
                    np.rint(selected * 32).astype("<i2").tobytes(),
                    np.array(cables, dtype="<f4").tobytes(),
                ]
            )
            packed = gzip.compress(block, 5, mtime=0)
            image = io.BytesIO()
            photo.crop((a - 2, b - 2, a + 514, b + 514)).save(image, "WEBP", quality=84, method=3)
            blob = packed + image.getvalue()
            info = [
                tx,
                tz,
                len(blob),
                len(packed),
                len(block),
                len(town),
                len(selected),
                len(cables),
                len(ids),
                digest(blob),
            ]
            pages.append((info, blob))
    return pages


def main(folder):
    root = folder / "data"
    meta, regional = parent(root)
    db = index(root)
    out = Path("bench/demo-earth")
    site = header(out / "maps/Lacabarede.earthpack")["inland"]
    properties = {k: site[k] for k in ["crs", "datum", "up", "east", "south", "spacing", "levelStep"]}
    pages = []
    for i in [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]:
        result = strip(folder, root, db, i)
        pages.extend(result)
        print(i, len(pages), sum(len(b) for _, b in pages), flush=True)
    approved = []
    for full in (False, True):
        payload = bytearray(regional)
        rows = []
        for info, blob in pages:
            if not full and info[0] < -6:
                continue
            rows.append([len(payload), *info])
            payload.extend(blob)
        meta["horizon"] = dict(
            **properties,
            revision="IGN-20261221-1",
            version=1,
            origin=[X, Y],
            span=500,
            imagery=500 / 512,
            guard=500 / 128,
            grid="north first, east/south offsets, NW node, half-open cells, 1 node and 2 pixel gutters, 12 mask texels",
            layout="start x z bytes gzip raw vertices trees wirePoints parts SHA256. gzip[u16 delta259, max128, RGBA280, i16x9, i16x6, f32x3] + WebP516",
            full=full,
            pages=rows,
        )
        raw = json.dumps(meta, separators=(",", ":"), ensure_ascii=False, sort_keys=True).encode()
        pack = b"ETS2" + struct.pack("<II", len(raw), zlib.crc32(raw)) + raw + payload
        path = folder / "Thore-Horizon.earthpack" if full else out / "maps/Horizon.earthpack"
        path.write_bytes(pack)
        print(
            path,
            len(raw),
            len(pack),
            digest(pack),
            max(r[5] for r in rows),
            max(r[3] for r in rows),
            flush=True,
        )
        approved.append(digest(raw))
    (folder / "approved.json").write_text(json.dumps(approved))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
