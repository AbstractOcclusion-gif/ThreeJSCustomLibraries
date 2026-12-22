"""E14 Lambert-93 vector baker. Emit local east, up, south. All units metres."""

import numpy as np
from shapely import constrained_delaunay_triangles, force_2d, make_valid
from shapely.affinity import affine_transform
from shapely.geometry import shape, LineString, box, Polygon
from shapely.ops import split
import json
from PIL import Image, ImageDraw

SIDE = 2000
FRAME = [1, 0, 0, -1, -666134, 6263479]
AREA = box(-1000, -1000, 1000, 1000)


def parts(g):
    if g.is_empty:
        return
    if hasattr(g, "geoms"):
        for p in g.geoms:
            yield from parts(p)
    elif isinstance(g, Polygon):
        yield g


def vectors(path, layer):
    for f in json.loads((path / (layer + ".geojson")).read_bytes())["features"]:
        yield shape(f["geometry"]), f["properties"]


def projected(g):
    return affine_transform(force_2d(g), FRAME)


def local(v):
    x, y, z = v
    return (x - 666134, z, 6263479 - y)


def raster():
    image = Image.new("L", (2048, 2048))
    return image, ImageDraw.Draw(image)


def pixels(line):
    return [((x + 1000) * 1.024, (z + 1000) * 1.024) for x, z in line.coords]


def paint(draw, g, value):
    for p in parts(g):
        draw.polygon(pixels(p.exterior), value)
        for h in p.interiors:
            draw.polygon(pixels(h), 0)


class Town:
    def __init__(self, ground):
        self.vertices = []
        self.ground = ground
        self.rng = np.random.default_rng(814)
        self.count = 0

    def face(self, points, color, kind=0):
        # UV in metres, reset at every wall.
        a, b = points[:2]
        width = np.hypot(b[0] - a[0], b[2] - a[2])
        for i in ([0, 1, 2] if len(points) == 3 else [0, 1, 2, 0, 2, 3]):
            x, y, z = points[i]
            self.vertices.append([x, y, z, width if i in (1, 2) else 0, y - a[1], *color, kind])

    def house(self, p, info, heights):
        if p.area < 3 or not AREA.contains(p):
            return
        p = p.simplify(0.22)
        pts = np.array(p.exterior.coords)
        ground = [self.ground(x, z) for x, z in pts]
        center = p.centroid
        rect = np.array(p.minimum_rotated_rectangle.exterior.coords)
        edges = np.diff(rect, axis=0)
        lens = np.linalg.norm(edges, axis=1)
        axis = edges[lens.argmax()] / lens.max()
        mid = rect[:-1].mean(axis=0)
        perp = np.array([-axis[1], axis[0]])
        line = LineString([mid - axis * 200, mid + axis * 200])
        half = lens.min() * 0.5
        industrial = p.area > 430 or "Industriel" in info["nature"]
        h = info["hauteur"] or (max(1, info["nombre_d_etages"] or 1) * 2.85 + 0.9)
        top = max(max(ground) + 1.4, min(ground) + min(h, 30))
        # Where present the maximum roof attribute bounds the inferred ridge.
        peak = info["altitude_maximale_toit"]
        rise = min(half * (0.13 if industrial else 0.39), 1.8 if industrial else 3.8)
        if peak and 0 <= peak - top < 6:
            rise = peak - top

        def at(a):
            x, z = a
            return x, top + rise * max(0, 1 - abs((a - mid) @ perp) / half), z

        base = min(ground) - 2
        colors = (
            [(0.54, 0.55, 0.53), (0.71, 0.70, 0.65), (0.45, 0.44, 0.42)]
            if industrial
            else [
                (0.58, 0.34, 0.25),
                (0.48, 0.28, 0.22),
                (0.64, 0.39, 0.30),
                (0.49, 0.43, 0.36),
                (0.44, 0.35, 0.30),
            ]
        )
        roof = np.array(colors[self.rng.integers(len(colors))])
        if info["materiaux_de_la_toiture"] == "01":
            roof = np.array([0.33, 0.35, 0.37])
        wall = np.array([0.83, 0.755, 0.64]) * self.rng.uniform(0.72, 1.08)
        if industrial:
            wall = np.array([0.72, 0.71, 0.65])
        for r in [p.exterior, *p.interiors]:
            a = np.array(r.coords)
            for x, y in zip(a, a[1:]):
                ax, by = (x - mid) @ perp, (y - mid) @ perp
                joint = [x, y] if ax * by >= 0 else [x, x + (y - x) * (ax / (ax - by)), y]
                for l, k in zip(joint, joint[1:]):
                    self.face(
                        [(l[0], base, l[1]), (k[0], base, k[1]), at(k), at(l)], wall, 3 if industrial else 1
                    )
        for poly in parts(split(p, line)):
            for tri in parts(constrained_delaunay_triangles(poly)):
                self.face([at(v) for v in np.array(tri.exterior.coords)[:3]], roof, 2)
        paint(heights, p, round((top + rise + 2) * 32))
        self.count += 1

    def prism(self, x, z, w, d, b, t, col, kind=0, spire=False):
        pts = [(x + i * w / 2, t, z + j * d / 2) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
        for a, k in zip(pts, pts[1:] + pts[:1]):
            self.face([(a[0], b, a[2]), (k[0], b, k[2]), k, a], col, kind)
            if spire:
                self.face([a, k, (x, t + 7, z)], (0.27, 0.29, 0.31), 2)
        if not spire:
            self.face(pts, col)

    def crossing(self, a, b, width):
        x, y, z = a
        u, v, w = b
        l = np.hypot(u - x, w - z)
        if l < 0.01:
            return

        def pt(p, k, h):
            return p[0] + k * (w - z) / l, p[1] + h, p[2] - k * (u - x) / l

        c = (0.55, 0.53, 0.49)
        r = width * 0.5 + 0.42
        self.face([pt(a, -r, 0), pt(b, -r, 0), pt(b, r, 0), pt(a, r, 0)], (0.38, 0.38, 0.37))
        for side in (-r, r):
            self.face([pt(a, side, -0.85), pt(b, side, -0.85), pt(b, side, 0.68), pt(a, side, 0.68)], c)
            self.face(
                [pt(a, side, 0.68), pt(b, side, 0.68), pt(b, side * 0.92, 0.68), pt(a, side * 0.92, 0.68)],
                (0.79, 0.76, 0.67),
            )

    def encode(self):
        a = np.array(self.vertices)
        a[:, :5] *= 32
        a[:, 5:8] *= 255
        return np.rint(a).astype("<i2").tobytes()


def build(path, ground, dtm, mnh):
    v, veg = raster()
    r, road = raster()
    w, water = raster()
    b, building = raster()
    obstacles = Image.new("I", (2048, 2048))
    heights = ImageDraw.Draw(obstacles)
    town = Town(ground)
    for g, p in vectors(path, "zone_de_vegetation"):
        paint(
            veg,
            make_valid(projected(g)).intersection(AREA),
            {"Haie": 2, "Forêt fermée de conifères": 3, "Verger": 4}.get(p["nature"], 1),
        )
    for g, p in vectors(path, "surface_hydrographique"):
        paint(
            water,
            make_valid(projected(g)).intersection(AREA),
            255 if p["nature"] == "Ecoulement naturel" else 150,
        )
    for g, p in vectors(path, "troncon_de_route"):
        width = p["largeur_de_chaussee"] or 3
        road.line(pixels(projected(g)), 255, int(width + 3))
        if str(p["position_par_rapport_au_sol"]) == "1":
            pts = list(map(local, g.coords))
            for a, k in zip(pts, pts[1:]):
                town.crossing(a, k, width)
            heights.line(pixels(projected(g)), round((max(y for x, y, z in pts) + 2) * 32), int(width + 4))
    for g, p in vectors(path, "batiment"):
        for poly in parts(make_valid(projected(g))):
            paint(building, poly, 255)
            town.house(poly, p, heights)
    # The MNH maximum is over the NW end of the church. Infer a square bell tower.
    block = mnh[1040:1080, 1135:1185]
    j, i = np.unravel_index(block.argmax(), block.shape)
    i += 1135
    j += 1040
    x, z = (np.array([i, j]) + 0.5) / 1.024 - 1000
    top = dtm[j, i] + mnh[j, i]
    town.prism(x, z, 5.2, 5.2, dtm[j, i] - 2, top - 7, (0.78, 0.66, 0.49), 1, True)
    town.prism(x, z, 5.7, 5.7, top - 8, top - 7, (0.55, 0.49, 0.42))
    heights.ellipse([i - 9, j - 9, i + 9, j + 9], round((top + 6) * 32))
    cables = []
    for g, p in vectors(path, "ligne_electrique"):
        heights.line(pixels(projected(g)), round(395 * 32), 18)
        pts = [local(a) for a in g.coords]
        for a, k in zip(pts, pts[1:]):
            if max(abs(a[0]), abs(a[2]), abs(k[0]), abs(k[2])) > 1000:
                continue
            for j in range(10):
                for f in (j / 10, (j + 1) / 10):
                    point = np.array(a) * (1 - f) + np.array(k) * f
                    point[1] -= 10 * f * (1 - f)
                    cables.append(point)
    for g in json.loads((path.parent.parent / "inputs/pylone").read_bytes())["features"]:
        x, y, z = local(g["geometry"]["coordinates"])
        base = ground(x, z)
        if not base + 4 < y < base + 50:
            y = base + (g["properties"]["hauteur"] or 14)
        town.prism(x, z, 0.56, 0.56, base - 1, y, (0.35, 0.35, 0.33))
        town.prism(x, z, 0.42, 4.7, y - 0.52, y, (0.33, 0.34, 0.33))
        i, j = (np.array([x, z]) + 1000) * 1.024
        heights.ellipse([i - 5, j - 5, i + 5, j + 5], int((y + 3) * 32))
    print("Church peak MSL", top, "parts", town.count)
    return (
        town,
        np.array(cables, dtype="<f4"),
        np.array(obstacles) / 32,
        np.array(v),
        np.array(r),
        np.array(w),
        np.array(b),
    )
