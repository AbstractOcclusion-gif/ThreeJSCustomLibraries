"""IGN bounded, restartable survey in EPSG:2154. Run with an empty cache directory."""

from pathlib import Path
import json, urllib.parse, time, subprocess, hashlib, sys, datetime, concurrent.futures, threading
import numpy as np
from PIL import Image

X, Y = 666134, 6263479
centres = [3000, 3000, 2500, 2500, 2000, 1500, 500, 500, 500, 0]
layers = [
    "troncon_hydrographique",
    "troncon_de_route",
    "batiment",
    "surface_hydrographique",
    "zone_de_vegetation",
    "pylone",
    "ligne_electrique",
]
lock = threading.Lock()


def get(name, service, params):
    path = root / name
    url = "https://data.geopf.fr/" + service + "?" + urllib.parse.urlencode(params)
    record = path.with_suffix(".json")
    if record.exists():
        r = json.loads(record.read_text())
        assert r["url"] == url and r["sha256"] == hashlib.sha256(path.read_bytes()).hexdigest()
        return path
    for i in range(4):
        with lock:
            time.sleep(0.65)
        if (
            not subprocess.run(["curl", "-fsSL", "--max-time", "110", url, "-o", str(path)]).returncode
            and path.stat().st_size > 500
        ):
            break
        time.sleep(6 + 3 * i)
    else:
        raise RuntimeError(name)
    if service == "wms-r":
        w, h = params["WIDTH"], params["HEIGHT"]
        if params["FORMAT"] == "image/jpeg":
            assert Image.open(path).size == (w, h)
        else:
            d = np.fromfile(path, "<f").reshape(h, w)
            print(name, d.min(), d.max(), np.sum(d < -10), flush=True)
    else:
        json.loads(path.read_bytes())["features"]
    record.write_text(
        json.dumps(
            dict(
                url=url,
                utc=datetime.datetime.now(datetime.UTC).isoformat(),
                bytes=path.stat().st_size,
                sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
            )
        )
    )
    return path


def raster(args):
    i, name = args
    photo = name == "photo"
    if i < 10:
        x = X - 18000 + 2000 * i
        y = Y + centres[i]
        a, b, w, h = 1125, 1875, 2304, 3840
        layer = f"IGNF_LIDAR-HD_{name}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93"
    else:
        x, y, a, b, w, h = 658000, 6265000, 13500, 13500, 2048, 2048
        layer = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"
    bbox = f"{x-a},{y-b},{x+a},{y+b}"
    if photo:
        layer = "ORTHOIMAGERY.ORTHOPHOTOS.BDORTHO"
    get(
        str(i) + name,
        "wms-r",
        dict(
            SERVICE="WMS",
            VERSION="1.3.0",
            REQUEST="GetMap",
            LAYERS=layer,
            STYLES="",
            CRS="EPSG:2154",
            BBOX=bbox,
            WIDTH=w,
            HEIGHT=h,
            FORMAT="image/jpeg" if photo else "image/x-bil;bits=32",
        ),
    )


def vector(name):
    features = {}
    start = 0
    while True:
        params = dict(
            SERVICE="WFS",
            VERSION="2.0.0",
            REQUEST="GetFeature",
            TYPENAMES="BDTOPO_V3:" + name,
            OUTPUTFORMAT="application/json",
            SRSNAME="EPSG:2154",
            BBOX="646900,6261400,667400,6268600,EPSG:2154",
            COUNT=2500,
            STARTINDEX=start,
            SORTBY="cleabs",
        )
        obj = json.loads(get(name + str(start), "wfs/ows", params).read_bytes())
        assert obj["crs"]["properties"]["name"].endswith(":2154")
        for f in obj["features"]:
            p = f["properties"]
            f["properties"] = {
                k: p.get(k)
                for k in "cleabs nature hauteur nombre_d_etages materiaux_de_la_toiture altitude_maximale_toit position_par_rapport_au_sol largeur_de_chaussee cpx_numero cpx_toponyme_de_cours_d_eau sens_de_l_ecoulement".split()
            }
            features[p["cleabs"]] = f
        start += len(obj["features"])
        print(name, start, obj["numberMatched"], len(features), flush=True)
        if start >= int(obj["numberMatched"]):
            break
        assert obj["features"]
    assert len(features) == start == int(obj["numberMatched"])
    (root / (name + ".geojson")).write_text(
        json.dumps(dict(features=list(features.values())), separators=(",", ":"))
    )


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        tasks = [
            pool.submit(raster, (i, n))
            for i in [10, 0, 9, 5, 1, 2, 3, 4, 6, 7, 8]
            for n in (["MNT", "photo"] if i == 10 else ["MNT", "MNH", "photo"])
        ]
        tasks.extend(pool.submit(vector, name) for name in layers)
        for t in concurrent.futures.as_completed(tasks):
            if t.exception():
                print("FAILED", repr(t.exception()), flush=True)
