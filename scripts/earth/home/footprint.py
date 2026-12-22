"""Generate the printable route card using the cached source photo and measured pose log."""

import json, sys
from pathlib import Path
from PIL import Image
import numpy as np
from matplotlib import pyplot as plt
from matplotlib.patches import Rectangle
from matplotlib import patheffects as pe

work = Path(sys.argv[1])
flight = json.loads((work / "flight.json").read_text())
route = flight["route"]


def series(k):
    return np.array([a[k] for a in route])


def dist(k):
    return np.array([a[k] for a in flight["seam"]])


print(
    "edge offsets (P05 median P95)",
    np.percentile(dist("raw"), [5, 50, 95]),
    "matched max",
    abs(dist("matched")).max(),
)
print("AGL and margin", series("agl").min(), series("margin").min())
fig = plt.figure(figsize=(14, 10), facecolor="#f6f5f0")
dark = "#102f37"
fig.text(0.055, 0.923, "Lacabarède   /   From orbit to home", color=dark, fontsize=26, weight=650)
fig.text(
    0.055,
    0.883,
    "E14     •     THORÉ VALLEY, FRANCE     /     SIMULATED FLIGHT     /     LAMBERT-93 METRES",
    color="#32616b",
    size=11,
    weight=600,
)
ax = fig.add_axes([0.055, 0.15, 0.515, 0.69])
ax.imshow(Image.open(work / "inputs/photo").resize((1600, 1600)), extent=(-1000, 1000, -1000, 1000))
for d, col, style in [(933, "#e3ffff", "--"), (670, "#77ffda", "-")]:
    ax.add_patch(Rectangle((-d, -d), 2 * d, 2 * d, ec=col, fc="none", ls=style, lw=1.6))
sel = series("alt") < 2000
ax.plot(
    series("x")[sel],
    -series("z")[sel],
    color="#ffcc59",
    lw=2.5,
    path_effects=[pe.Stroke(linewidth=4.2, foreground="#40291e"), pe.Normal()],
)
for i, (x, z) in enumerate([(-272, -490), (-4, -155), (129, 36), (276, -70), (424, 21)]):
    ax.text(
        x,
        -z,
        str(i + 1),
        ha="center",
        va="center",
        color="white",
        weight="bold",
        bbox=dict(boxstyle="circle", fc=dark, ec="white", lw=1),
    )
ax.tick_params(colors=dark, labelsize=9)
ax.set_xlabel("East of 666 134 m", color=dark)
ax.set_ylabel("North of 6 263 479 m", color=dark)
ax.set_xticks(np.arange(-1000, 1001, 500))
ax.text(-940, -904, "N ↑", color="white", weight="bold", size=13)


def label(y, txt, size=12, bold=False):
    fig.text(0.60, y, txt, color=dark, size=size, weight=650 if bold else 400, va="top", linespacing=1.55)


label(0.839, "Survey and flight limits", 17, True)
label(
    0.791,
    "The 24 × 24 km Thoré survey surrounds this\n2 × 2 km IGN core. The photo, ground, obstacle,\nroad, water, building and canopy layers share\nthe map extent. Edge buildings are omitted.",
)
label(
    0.646,
    "Gold     Guided leg below 2 km MSL\nMint     Full low-flight area, ±670 m\nWhite   Climb apron ends at ±933 m",
    12,
    True,
)
label(
    0.542,
    "1    Château                         2    D52 bridge\n3    Church                           4    East crossing\n5    East meadow",
    12,
)
label(0.426, "Minimum height over ground    29.35 m\nMinimum obstacle clearance     22.59 m", 13, True)
ax2 = fig.add_axes([0.637, 0.179, 0.31, 0.154], facecolor="#eef1ed")
ax2.fill_between(series("t"), series("ground"), 310, color="#8bafa2")
ax2.plot(series("t"), series("high"), color="#a15b36", lw=1)
ax2.plot(series("t"), series("alt"), color=dark, lw=1.9)
ax2.set_xlim(55, 140)
ax2.set_ylim(310, 500)
ax2.set_xlabel("Flight time (s)")
ax2.set_ylabel("m MSL")
ax2.tick_params(labelsize=9)
ax2.grid(alpha=0.22)
fig.text(
    0.64,
    0.111,
    "Ground in green   /   Swept obstacle height in rust   /   Flight in blue",
    size=9,
    color=dark,
)
fig.text(
    0.055,
    0.055,
    "© IGN · BD ORTHO, BD TOPO, LiDAR HD · Géoplateforme, 21 Dec 2026 · Licence Ouverte 2.0                              Simulation only · Unsuitable for navigation",
    size=10,
    color=dark,
)
fig.savefig(work / "E14-Flight-Map.png", dpi=145)
