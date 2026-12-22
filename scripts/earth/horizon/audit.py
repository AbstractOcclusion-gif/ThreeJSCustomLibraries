"""Count source records, intersections, emitted parts and stable identities separately."""

from collections import Counter, defaultdict
from pathlib import Path
import json, sys
import numpy as np
from shapely import box, unary_union
from fetch import centres, X, Y
from bake import header
from scenery import index, features

root = Path(sys.argv[1])
rows = header(root / "Thore-Horizon.earthpack")["horizon"]["pages"]
bounds = unary_union(
    [box(X + 500 * x, Y - 500 * z - 500, X + 500 * x + 500, Y - 500 * z) for _, x, z, *_ in rows]
)
db = index(root / "data")
lookup, totals = {"bell": "tower"}, {}
for name, (tree, props) in db.items():
    ids = {p["cleabs"] for p in props}
    assert len(ids) == len(props)
    lookup.update({code: name for code in ids})
    totals[name] = dict(returned=len(ids), intersecting=len(tree.query(bounds, predicate="intersects")))
parts, found = Counter(), defaultdict(set)
for i, c in enumerate(centres):

    def field(name):
        return np.fromfile(root / "data" / (str(i) + name), "<f").reshape(3840, 2304)

    center = 2000 * i - 18000
    objects, _ = features(db, center, -c, field("MNT"), field("MNH"))
    for _, x, z, _, _, _, _, _, _, count, _ in rows:
        if not center - 1000 <= x * 500 < center + 1000:
            continue
        ids = objects.get((x, z), [[], [], []])[2]
        assert count == len(ids)
        for code in ids:
            parts[lookup[code]] += 1
            found[lookup[code]].add(code)
result = dict(
    sources=totals,
    emittedParts=parts,
    emittedIds={k: len(v) for k, v in found.items()},
    crowns=sum(row[7] for row in rows),
    cableSegments=sum(row[8] for row in rows) // 40,
)
print(json.dumps(result, indent=2))
