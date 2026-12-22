"""North-up plate. Recreate with restored input cache, profile and shuttle reports."""

from pathlib import Path
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle, Circle
from matplotlib.collections import LineCollection
from matplotlib.lines import Line2D
import numpy as np, json, struct, sys
from pyproj import Transformer
from shapely.geometry import box, Point
from shapely.ops import unary_union
from fetch import X, Y
from bake import header

root = Path(sys.argv[1])
m = header(root / "Thore-Horizon.earthpack")
pages = [(r[1] * 0.5, -r[2] * 0.5 - 0.5) for r in m["horizon"]["pages"]]
area = unary_union([box(x, y, x + 0.5, y + 0.5) for x, y in pages])
prof = json.loads((root / "checks/profile.json").read_text())
route = np.array(prof["paths"]["full"])
s = np.array(prof["paths"]["saint"])
stats = json.loads((root / "checks/shuttle.json").read_text())["predicted"]["history"]
dist = np.array([1000 * area.boundary.distance(Point(x / 1000, -z / 1000)) for x, z in route[:, 1:3]])
np.savetxt(
    root / "checks/flight.csv",
    np.column_stack([route, dist]),
    delimiter=",",
    fmt="%.3f",
    header="seconds,east,south,msl_m,ground_m,obstacle_m,track_m,bearing_deg,mps,roll_rad,distance_to_unsupported_m",
)
print(
    "edge m",
    dist.min(),
    "MSL",
    route[:, 3].min(),
    "AGL max before ascent",
    max(route[route[:, 0] <= 732, 3] - route[route[:, 0] <= 732, 4]),
)


def lines(name, prop, value):
    a = json.loads((root / "data" / (name + ".geojson")).read_bytes())
    return [
        (np.array(f["geometry"]["coordinates"])[:, :2] - [X, Y]) / 1000
        for f in a["features"]
        if value in str(f["properties"].get(prop))
    ]


river = lines("troncon_hydrographique", "cpx_toponyme_de_cours_d_eau", "Thoré")
road = lines("troncon_de_route", "cpx_numero", "D612")
navy = "#102940"
teal = "#007b77"
blue = "#1876ca"
red = "#bd4632"
gold = "#bd7806"
faint = "#d7e8e4"
fig = plt.figure(figsize=(16, 12), facecolor="#fafbf8")


def text(x, y, t, size=11, c=navy, bold=False):
    fig.text(x, y, t, fontsize=size, color=c, weight="bold" if bold else "normal")


def panel(pos):
    a = fig.add_axes(pos, facecolor="#f1f5f4")
    for sp in a.spines.values():
        sp.set_visible(False)
    a.tick_params(labelsize=9, length=0, pad=6, colors=navy)
    return a


text(
    0.048,
    0.952,
    "THORÉ    /    FLIGHT SURVEY                                          E15      •      21 DEC 2026",
    11,
    teal,
    True,
)
text(0.046, 0.905, "Lacabarède to Mazamet", 32, navy, True)
text(0.592, 0.917, "18.08 km to the station     /     310 m turn radius", 15, navy, True)
text(0.592, 0.89, "North up   •   EPSG 2154   •   offsets in km from 666134 E, 6263479 N", 10)
a = panel([0.05, 0.571, 0.9, 0.293])
for x, y in pages:
    a.add_patch(Rectangle((x, y), 0.5, 0.5, fc=faint, ec="#96bab6", lw=0.48))
a.add_collection(LineCollection(river, colors=blue, linewidths=1.6))
a.add_collection(LineCollection(road, colors=gold, linewidths=0.85))
for j in [-1, 1]:
    a.add_patch(Rectangle((-abs(j), -1), 2, 2, fill=False, ec=red, lw=1.25))
a.add_patch(Rectangle((-0.67, -0.67), 1.34, 1.34, fill=False, ec=red, ls=":", lw=1.25))


def parent(lat, lon, side):
    u = np.linspace(-side / 2, side / 2, 100)
    x = np.r_[u, u * 0 + u[-1], u[::-1], u * 0 + u[0]] / 6371000
    z = np.roll(x, 100)
    h = np.sqrt(1 - x * x - z * z)
    p = np.radians(lat)
    l = lon + np.degrees(np.arctan2(x, np.cos(p) * h + np.sin(p) * z))
    t = np.degrees(np.arcsin(h * np.sin(p) - z * np.cos(p)))
    east, north = Transformer.from_crs(4326, 2154, always_xy=True).transform(l, t)
    return (east - X) / 1000, (north - Y) / 1000


old = parent(43.4696, 2.58165, 24000)
new = parent(*m["origin"], 21450)
a.plot(*old, "--", color=red, lw=1.4)


def plot(ax, r, c, lw=1.5, ls="-"):
    ax.plot(r[:, 1] / 1000, -r[:, 2] / 1000, c=c, lw=lw, ls=ls)


plot(a, route[:647], navy, 1.7)
plot(a, route[646:], teal, 1.7, "--")
a.add_patch(Circle((-16.726, 2.933), 0.31, fill=False, ec=navy, lw=1))
for x, y, t, off in [
    (-16.726, 3.243, "Mazamet station", (-0.4, 1.5)),
    (-15.42, 3.34, "Bout-du-Pont", (0.65, 1.18)),
    (-7.343, 1.048, "Saint-Amans  ·  D53", (-0.3, 1.67)),
    (-0.003, 0.162, "D52", (-0.25, 1.77)),
    (0.424, -0.021, "East meadow", (-1.2, -1.62)),
]:
    a.scatter(x, y, s=31, color=navy, zorder=6, ec="white")
    a.annotate(
        t,
        (x, y),
        xytext=(x + off[0], y + off[1]),
        ha="center",
        color=navy,
        weight="bold",
        size=10,
        arrowprops={"arrowstyle": "-", "color": navy, "lw": 0.8},
    )
a.text(-11.82, -1.7, "E14 west limit", color=red, fontsize=10)
a.text(-18.85, -1.65, "N ↑", fontsize=15, weight="bold", color=navy)
a.set(xlim=(-19.25, 1.3), ylim=(-2, 5.25))
a.set_aspect("equal", adjustable="box")
a.set_xticks(np.arange(-18, 1, 2))
fig.legend(
    [
        Line2D([], [], color=c, ls=l, lw=2)
        for c, l in [(navy, "-"), (teal, "--"), (blue, "-"), (gold, "-"), (red, "--"), ("#96bab6", "-")]
    ],
    ["Outbound", "Turn and return", "Thoré", "D612", "E14 parent and core", "500 m page"],
    ncol=6,
    frameon=False,
    loc="center",
    bbox_to_anchor=(0.50, 0.532),
)
text(0.05, 0.481, "01    /    Terrain and clearance", 15, navy, True)
text(0.59, 0.481, "Minimum    68.8 m AGL    •    36.7 m above swept obstacles", 11, teal, True)
ax = panel([0.05, 0.30, 0.90, 0.156])
cut = route[route[:, 0] <= 740]
km = cut[:, 6] / 1000
ax.fill_between(km, 150, cut[:, 4], color="#a4c6bc")
ax.plot(km, cut[:, 5], lw=1, c=gold)
ax.plot(km, cut[:, 3], lw=1.9, c=navy)
ax.set(xlim=(0, 40), ylim=(160, 510), ylabel="m MSL")
ax.grid(axis="y", alpha=0.14)
for x, t in [(8.06, "D53"), (18.08, "Station"), (21, "Turn ends"), (39.25, "D52")]:
    ax.axvline(x, color=teal, alpha=0.5, lw=0.8)
    ax.text(x, 186, t, color=teal, size=9, ha="center")
text(
    0.05,
    0.258,
    "Distance flown (km)     /     green fill  •  bare earth       ochre  •  obstacle maximum       navy  •  camera       /       Final climb continues to orbit.",
    10,
)
text(0.05, 0.215, "02    /    Parent footprints", 13, navy, True)
text(0.39, 0.215, "03    /    Reversal at Mazamet", 13, navy, True)
b = panel([0.048, 0.043, 0.125, 0.151])
b.plot(*old, c=red, lw=1.4)
b.plot(*new, c=teal, lw=1.4)
plot(b, route, navy, 0.9)
b.axis("equal")
b.set_xticks([])
b.set_yticks([])
text(0.178, 0.159, "E14   24 km", 11, red, True)
text(0.178, 0.135, "E15   21.45 km, shifted west", 11, teal, True)
text(0.178, 0.103, "9 adjacent roots  /  60 km² detail", 10)
text(0.178, 0.08, "125 m lateral source buffers", 10)
text(0.178, 0.057, "No missing detail cells", 10)
c = panel([0.39, 0.043, 0.168, 0.151])
frame = next(v for v in stats if v[0] == 0 and v[1] == 350)
for x, y in pages:
    k = str(int(2 * x)) + "," + str(int(-2 * y - 1))
    c.add_patch(Rectangle((x, y), 0.5, 0.5, ec="white", fc=teal if k in frame[2] else faint, lw=0.6))
plot(c, route[646:827], navy, 1.3)
c.scatter(route[700, 1] / 1000, -route[700, 2] / 1000, c="#ffd165", s=62, zorder=5, edgecolor=navy)
c.set(xlim=(-18.7, -14.7), ylim=(1.35, 4.6))
c.set_xticks([])
c.set_yticks([])
c.set_aspect("equal")
text(0.57, 0.166, "350 s    /    " + str(len(frame[2])) + " pages resident", 11, teal, True)
text(0.57, 0.138, "Gold marks the camera. Teal shows loaded pages in the cache replay.", 10)
text(0.57, 0.111, "The D52 page is absent here. It returns for the same pose at 726 s.", 10)
text(0.57, 0.076, "© IGN France   •   BD TOPO, LiDAR HD, RGE ALTI, BD ORTHO   •   Licence Ouverte 2.0", 9)
text(0.57, 0.054, "Retrieved 21 Dec 2026. Image acquisition dates unknown. Simulation only.", 9)
fig.savefig(root / "E15-Flight-Map.png", dpi=165)
