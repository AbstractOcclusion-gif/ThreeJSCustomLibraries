"""Collioure E05 bake. Run with TerraSketch d733b88 on PYTHONPATH after fetch_collioure.py."""

from pathlib import Path
import numpy as np
from scipy import ndimage as nd
import gzip, json, math
from shapely.geometry import LineString, box
from shapely.strtree import STRtree
from terrasketch.transform.road_mask import RoadPolyline
from terrasketch.transform.road_carve import carve_roads_into_heightmap
from terrasketch.transform.river_carve import carve_river_into_heightmap

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "bench/demo-earth/maps"
N = 1024
CELL = 8000 / N
SIDE = 8000 - CELL
SCALE = 32
LOW = -64
HIGH = LOW + 65535 / SCALE


def get(name):
    for f in json.load(open(name + ".json"))["features"]:
        p = f["properties"]
        if p["etat_de_l_objet"] != "En service":
            continue

        def local(c):
            return [round(c[0] - 707000, 1), round(6159000 - c[1], 1), c[2]]

        g = f["geometry"]
        yield p, ([local(g["coordinates"])] if g["type"] == "Point" else [local(c) for c in g["coordinates"]])


def pack(name, s):
    (OUT / (name + ".gz")).write_bytes(gzip.compress(s, mtime=0))


def write(name, obj):
    pack(name, json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode())


def sw(points):
    return tuple((x + 4000 - CELL / 2, 5000 - z - CELL / 2) for x, z, *_ in points)


def grid(x, z):
    return (z + 3000) / CELL - 0.5, (x + 4000) / CELL - 0.5


data = gzip.decompress((ROOT / "bench/demo-flyby/assets/collioure.gz").read_bytes())
original = np.cumsum(
    np.frombuffer(data, dtype="<u2", offset=N * N * 3, count=N * N).reshape(N, N), axis=1, dtype="uint16"
)


def height(x, z):
    i, j = grid(x, z)
    return float(nd.map_coordinates(original, [[i], [j]], order=1, mode="nearest")[0]) / SCALE + LOW


def inside(a):
    return abs(a[0]) < 3995 and abs(a[1] - 1000) < 3995


def linestring(path):
    return LineString([t[:2] for t in path])


def route(p, pts, width, channel):
    return dict(id=p["cleabs"], points=[[x, z - 1000] for x, z, *_ in pts], widthM=width, surface=channel)


roads = []
grading = []
decks = []
channels = []
counts = {}
bridges = [linestring(c) for p, c in get("construction_lineaire") if p["nature"] == "Pont"]
tree = STRtree(bridges)
for p, c in get("troncon_de_route"):
    kind = p["nature"]
    layer = p["position_par_rapport_au_sol"]
    if layer == "-1" or p["fictif"] or kind in ["Bac ou liaison maritime", "Escalier", "Sentier", "Chemin"]:
        continue
    wide = int(p["importance"]) <= 3
    width = max(3.2, min(13, p["largeur_de_chaussee"] or (7 if wide else 4)))
    if kind == "Route empierrée":
        width = 3.4
    if layer == "1":
        line = linestring(c)
        if line.length < 4 or not all(inside(a) for a in c):
            continue
        ident = tree.nearest(line)
        if line.distance(bridges[ident]) > 4:
            continue
        top = [max(y if 0 < y < 1000 else 0, height(x, z) + 0.45) for x, z, y in c]
        for i, t in enumerate(top):
            for j in range(len(top)):
                top[j] = max(top[j], t - 0.12 * math.dist(c[i][:2], c[j][:2]))
        thickness = min(2.1, max(0.55, line.length / 42))
        pts = [[x, round(t, 2), z, round(t - thickness, 2)] for (x, z, _), t in zip(c, top)]
        decks.append(
            dict(
                id=p["cleabs"],
                name=p["cpx_numero"] or p["nom_voie_ban_gauche"],
                widthM=width,
                surface="asphalt",
                points=pts,
            )
        )
        continue
    roads.append(route(p, c, width, "asphalt" if wide or width >= 6 else "gravel"))
    if all(inside(a) for a in c) and len(c) > 1:
        grading.append(RoadPolyline("primary" if wide else "residential", sw(c)))
print("roads", len(roads), len(grading), "bridges", len(decks), flush=True)
cut = carve_roads_into_heightmap(original[::-1].copy(), tuple(grading), SIDE, SIDE, LOW, HIGH)
streams = []
for p, c in get("troncon_hydrographique"):
    if (
        p["position_par_rapport_au_sol"] != "0"
        or p["nature"] not in ["Ecoulement naturel", "Canal", "Retenue"]
        or (p["fictif"] and not p["liens_vers_surface_hydrographique"])
    ):
        continue
    permanent = p["persistance"] == "Permanent"
    if not permanent and (int(p["numero_d_ordre"] or 1) < 2 or not p["cpx_toponyme_de_cours_d_eau"]):
        continue
    width = {"Entre 15 et 50 m": 19, "Entre 5 et 15 m": 7}.get(
        p["classe_de_largeur"], 4.5 if permanent else 3.2
    )
    if p["sens_de_l_ecoulement"] == "Sens inverse":
        c.reverse()
    row = route(p, c, width, "dirt" if permanent else "grass")
    row["virtual"] = p["fictif"]
    channels.append(row)
    if permanent and all(inside(a) for a in c) and len(c) > 1:
        streams.append((sw(c), width))
print("rivers", len(channels), len(streams), flush=True)
for path, width in streams:
    cut = carve_river_into_heightmap(
        cut, path, (width,) * len(path), SIDE, SIDE, LOW, HIGH, depth_m=0.85, bank_width_m=3
    )
# Retain the TerraSketch shoreline and limit earthworks in the 7.8 m grid.
delta = np.clip(cut[::-1].astype("i4") - original, -64, 48)
delta[original < (2 - LOW) * SCALE] = 0
delta[:10] = delta[-10:] = 0
delta[:, :10] = delta[:, -10:] = 0
pack("cuts", delta.astype("i1").tobytes())
supports = {tuple(c[0][:2]): p for p, c in get("pylone")}
lines = []
for p, c in get("ligne_electrique"):
    span = [
        dict(
            position=[x, z],
            heightM=supports[(x, z)]["hauteur"] or 26,
            estimated=not supports[(x, z)]["hauteur"],
            id=supports[(x, z)]["cleabs"],
        )
        for x, z, _ in c
        if (x, z) in supports
    ]
    if len(span) >= 2:
        lines.append(
            dict(id=p["cleabs"], kind="hv", voltage=p["voltage"], supports=span, heightM=26, sagPercent=1.6)
        )
counts = {
    "roads": len(roads),
    "permanent": sum(r["surface"] == "dirt" for r in channels),
    "seasonal": sum(r["surface"] == "grass" for r in channels),
    "bridges": len(decks),
    "pylons": sum(len(l["supports"]) for l in lines),
}
print(counts, flush=True)
write("structures", dict(bridges=decks, parapetWidthM=0.36, parapetHeightM=0.94, lines=lines, counts=counts))
Path("strokes.json").write_text(json.dumps(roads + channels))
