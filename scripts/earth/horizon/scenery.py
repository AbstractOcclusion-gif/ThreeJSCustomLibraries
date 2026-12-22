"""Reuse E14 footprint extrusion with deterministic whole-feature ownership."""

from pathlib import Path
import json, sys, zlib
import numpy as np
from PIL import Image, ImageDraw
from shapely import STRtree, make_valid, force_2d
from shapely.geometry import shape, box
from shapely.affinity import affine_transform
from fetch import X, Y, layers

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "home"))
import structures as st


def index(root):
    result = {}
    for name in layers:
        gs = []
        props = []
        for f in json.loads((root / (name + ".geojson")).read_bytes())["features"]:
            g = shape(f["geometry"])
            if g.is_empty:
                continue
            gs.append(g)
            props.append(f["properties"])
        result[name] = (STRtree(gs), props)
    return result


def features(db, cx, cz, d, h):
    left, top = cx - 1125, cz - 1875

    def px(x, z):
        return ((x - left) * 1.024, (z - top) * 1.024)

    def ground(x, z):
        i, j = px(x, z)
        return float(d[min(3839, max(0, int(j))), min(2303, max(0, int(i)))])

    rect = box(left, top, left + 2250, top + 3750)
    bounds = box(X + left, Y - top - 3750, X + left + 2250, Y - top)
    st.AREA = rect
    st.pixels = lambda r: [px(x, z) for x, z in r.coords]

    def query(name):
        tree, props = db[name]
        for k in sorted(tree.query(bounds, predicate="intersects")):
            yield tree.geometries[k], props[k]

    def local(g):
        return affine_transform(force_2d(g), [1, 0, 0, -1, -X, Y])

    images = [Image.new(mode, (2304, 3840)) for mode in "LLLLII"]
    veg, road, water, built, heights, wires = map(ImageDraw.Draw, images)
    for name, draw in [("zone_de_vegetation", veg), ("surface_hydrographique", water)]:
        for g, p in query(name):
            value = (
                {"Haie": 2, "Forêt fermée de conifères": 3}.get(p["nature"], 1)
                if draw == veg
                else 255 if p["nature"] == "Ecoulement naturel" else 150
            )
            st.paint(draw, make_valid(local(g)).intersection(rect), value)
    town = st.Town(ground)
    pages = {}

    def owner(x, z):
        key = (int(x // 500), int(z // 500))
        return pages.setdefault(key, [[], [], []])

    def save(x, z, id):
        if town.vertices:
            group = owner(x, z)
            group[0].extend(town.vertices)
            group[2].append(id)
            town.vertices = []

    for g, p in query("troncon_de_route"):
        width = p["largeur_de_chaussee"] or 3
        coords = st.pixels(local(g))
        road.line(coords, 255, int(width + 3))
        if p["position_par_rapport_au_sol"] == "1":
            pts = list(map(st.local, g.coords))
            for a, b in zip(pts, pts[1:]):
                x, y, z = (np.array(a) + b) / 2
                if not (left < x < left + 2250 and top < z < top + 3750):
                    continue
                if not all(abs(v[1] - ground(v[0], v[2])) < 35 for v in (a, b)):
                    continue
                town.crossing(a, b, width)
                save(x, z, p["cleabs"])
                heights.line(
                    [px(a[0], a[2]), px(b[0], b[2])], round((max(a[1], b[1]) + 3) * 32), int(width + 5)
                )
    for g, p in query("batiment"):
        for poly in st.parts(make_valid(local(g))):
            st.paint(built, poly, 255)
            town.rng = np.random.default_rng(zlib.crc32(p["cleabs"].encode()))
            town.house(poly, p, heights)
            save(*poly.centroid.coords[0], p["cleabs"])
    if cx == 0:
        j, i = np.unravel_index(h[1936:1976, 1263:1313].argmax(), (40, 50))
        i += 1263
        j += 1936
        x, z = left + (i + 0.5) / 1.024, top + (j + 0.5) / 1.024
        peak = d[j, i] + h[j, i]
        town.prism(x, z, 5.2, 5.2, d[j, i] - 2, peak - 7, (0.78, 0.66, 0.49), 1, True)
        town.prism(x, z, 5.7, 5.7, peak - 8, peak - 7, (0.55, 0.49, 0.42))
        heights.ellipse([i - 9, j - 9, i + 9, j + 9], round((peak + 6) * 32))
        save(x, z, "bell")
    for g, p in query("pylone"):
        x, y, z = st.local(g.coords[0])
        base = ground(x, z)
        if not base + 4 < y < base + 70:
            y = base + (p["hauteur"] or 16)
        town.prism(x, z, 0.56, 0.56, base - 1, y, (0.35, 0.35, 0.33))
        town.prism(x, z, 0.42, 4.7, y - 0.52, y, (0.33, 0.34, 0.33))
        i, j = px(x, z)
        wires.ellipse([i - 6, j - 6, i + 6, j + 6], round((y + 6) * 32))
        save(x, z, p["cleabs"])
    for g, p in query("ligne_electrique"):
        pts = list(map(st.local, g.coords))
        for a, b in zip(pts, pts[1:]):
            x, y, z = (np.array(a) + b) / 2
            q = np.linspace(a, b, 21)
            base = np.array([ground(i, j) for i, _, j in q])
            if np.any((q[:, 1] < base + 4) | (q[:, 1] > base + 80)):
                q[:, 1] = base + 35
            wires.line(
                [px(a[0], a[2]), px(b[0], b[2])], round(max(q[:, 1].max() + 8, base.max() + 45) * 32), 30
            )
            q[:, 1] -= np.sin(np.linspace(0, np.pi, len(q))) * 2
            owner(x, z)[1].extend(q[np.arange(40) // 2 + np.arange(40) % 2])
    return pages, [np.asarray(im) for im in images]
