"""Aggregate Playwright frames. Never treat simulation clock as wall time."""

import json, sys, itertools
from pathlib import Path
import numpy as np

root = Path(sys.argv[1])


def read(name):
    return json.loads((root / name).read_bytes())


def pct(values, q):
    return round(float(np.percentile(values, q)), 2)


def frames(rows):
    a = np.diff([f["now"] for f in rows])
    s = [f["horizon"] for f in rows if f.get("horizon")]
    result = dict(
        intervals=len(a),
        fps=round(1000 / float(a.mean()), 3),
        median=pct(a, 50),
        p90=pct(a, 90),
        p95=pct(a, 95),
        p99=pct(a, 99),
        worst=pct(a, 100),
        over33=int(sum(a > 100 / 3)),
        over50=int(sum(a > 50)),
        hitch=max([sum(1 for _ in v) for k, v in itertools.groupby(a > 50) if k] + [0]),
        calls=pct([r["calls"] for r in rows], 50),
        triangles=pct([r["triangles"] for r in rows], 50),
        mesh=max(r["mesh"] for r in rows),
        upload=max([p["uploadMs"] for p in s] if s else [r["uploadMs"] for r in rows]),
    )
    if rows[-1].get("routeTime") != None and rows[0].get("routeTime") != None:
        result.update(
            simulationFactor=round(float((rows[-1]["routeTime"] - rows[0]["routeTime"]) * 1000 / a.sum()), 3)
        )
    return result


report = {}
for m in ["Cube", "NASA"]:
    rows = read("checks/" + m + ".json")["route"]
    result = frames(rows)
    low = [a for a in rows if a["km"] < 2]
    h = [a["horizon"] for a in low]
    changes = [
        a["last"] for i, a in enumerate(h) if a["last"] and (i == 0 or a["loaded"] != h[i - 1]["loaded"])
    ]
    c = [r["clearance"] for r in low if r["clearance"]]
    peak = max(
        v["bytes"] - next(j["horizon"]["bytes"] for j in low if j["now"] >= a["now"] - 1000)
        for a, v in zip(low, h)
    )
    result.update(
        lowSamples=len(low),
        missing=sum(not p["resident"] for p in h),
        blank=sum(bool(a["blank"]) for a in rows),
        fallback=sum(not a["visible"] for a in rows),
        parentOnly=sum(a["horizon"] == None or not a["horizon"]["resident"] for a in low),
        peakRequestedPerWallSecond=peak,
        holds=sum(bool(r.get("hold")) for r in c),
        corrections=sum(r["correction"] > 0 for r in c),
        minimumMargin=min(r["margin"] for r in c),
        minimumPredicted=min(r["predicted"] for r in c),
        lastTraversal=low[-1]["traversal"],
        read95=pct([a["read"] for a in changes], 95),
        decode95=pct([a["decode"] for a in changes], 95),
        activation95=pct([a["elapsed"] for a in changes], 95),
        requestedPerKm=round(h[-1]["bytes"] / 40.189),
        timeOverBridge=[
            (a["routeTime"], "-1,-1" in a["horizon"]["active"])
            for a in low
            if int(a["routeTime"]) in (7, 323, 726)
        ],
        **{
            k: max(a[k] for a in h)
            for k in [
                "cpu",
                "gpu",
                "workerCopy",
                "staging",
                "pages",
                "evicted",
                "reloaded",
                "cancelled",
                "failed",
                "bytes",
                "uploadBytes",
            ]
        }
    )
    report[m] = result
for f in ["base/home-bench.json", "checks/timing.json"]:
    if (root / f).exists():
        report[f] = {k: frames(rows) for k, rows in read(f).items() if k != "limits" and len(rows) > 1}
(root / "checks/summary.json").write_text(json.dumps(report, indent=2))
