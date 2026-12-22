"""Optional offline E15 comparison. Run after build-earth with Playwright and numpy.
Pass a browser executable via CHROMIUM or use Playwright Chromium.
"""

import json
import os
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
ROUTE = (
    [0] * 10
    + [
        0,
        1,
        2,
        4,
        6,
        8,
        10,
        12,
        14,
        16,
        18,
        20,
        22,
        24,
        26,
        28,
        30,
        32,
        34,
        36,
        38,
        39,
        39.6,
        40.5,
        41,
        43,
        45,
        47,
        49,
        51,
        53,
        55,
        57,
        59,
        61,
        62,
        63,
        64,
        65,
        66,
    ]
    + [68] * 20
)


BORDER = (
    [0] * 10
    + list(range(0, 40, 2))
    + [
        39,
        43,
        47,
        49,
        52,
        54,
        56,
        57,
        58,
        60,
        61,
        64,
        67,
        70,
        73,
        76,
        80,
        82,
        85,
        87,
        90,
        93,
        94,
        95,
        96,
        98,
        102,
        105,
        108,
        111,
        113,
    ]
    + [114] * 12
)


def run(browser):
    page = browser.new_page(viewport=dict(width=320, height=200), has_touch=True)
    page.context.set_offline(True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url[:100]) if r.url.startswith("http") else None)
    page.set_default_timeout(120000)
    page.goto((DIST / "Earth-to-Space-E15.html").as_uri() + "?survey-test")
    page.locator("#loading").wait_for(state="hidden")
    page.evaluate("""()=>{
      document.querySelector('#quality button').click();
      document.querySelector('#pace').click();
      document.body.classList.add('clean')
    }""")

    def act(key):
        page.evaluate("id=>document.getElementById(id).click()", key)

    def poses(times, read=True):
        return page.evaluate(
            """async ([times,read])=>{
          const test=window.surveyTest;
          const rows=[];test.read=read;
          for(const t of times){
            test.time=t;
            const old=test.frame.now;
            do{await new Promise(r=>requestAnimationFrame(r))}while(old===test.frame.now);
            rows.push({...test.frame,t});
          }
          test.read=false;return rows
        }""",
            [times, read],
        )

    report = {}

    def collect(key, rows):
        report[key] = rows
        v = np.diff([a["now"] for a in rows])
        print(
            key,
            len(rows),
            np.round(np.percentile(v, [50, 90, 95, 99]), 2),
            "fallback",
            sum(a.get("visible") == 0 for a in rows),
            "peak mesh",
            max(a["mesh"] for a in rows),
            flush=True,
        )
        assert not any(a["blank"] for a in rows)
        assert not errors, errors

    act("banyuls")
    act("unload")
    for engine in ["Cube", "NASA"]:
        act(engine)
        act("unload")
        poses([0, 0])
        act("embedded")
        for mode in ["cold", "warm"]:
            seq = poses(ROUTE)
            collect(engine + "-" + mode, seq)
            turn = next(a for a in seq if a["t"] == 39)
            assert turn["km"] < 0.31 and turn["weight"] > 0.99
    page.evaluate("surveyTest.border=true")
    for engine in ["Cube", "NASA"]:
        act(engine)
        act("unload")
        poses([0, 0])
        act("embedded")
        for mode in ["cold", "warm"]:
            seq = poses(BORDER)
            collect(engine + "-Spain-" + mode, seq)
            port = next(a for a in seq if a["t"] == 49)
            assert port["local"] and abs(port["km"] - 0.465) < 0.001 and port["weight"] > 0.99
            assert len(set(a["sheet"] for a in seq if a["sheet"])) >= 4
            assert all(a["km"] >= 2 and not a["local"] for a in seq if 61 <= a["t"] <= 95)
            assert all(a["surveys"] == 9 for a in seq if a["t"] >= 39)
    page.evaluate("surveyTest.border=false")
    poses([None])
    act("banyuls")
    page.wait_for_function("surveyTest.frame.detail && surveyTest.frame.weight>.99")
    poses([None] * 12)
    for key in ["worker", "shader", "baseline", "shader2", "worker2"]:
        page.evaluate(
            """k=>{
          document.querySelector('#reconstruct').checked=k.startsWith('shader');
          document.querySelector('#relief').checked=k!='baseline'
        }""",
            key,
        )
        poses([None] * 4)
        rows = poses([None] * 26)
        assert all(r["local"] and r["weight"] > 0.99 and abs(r["km"] - 0.69) < 0.001 for r in rows)
        collect(key, rows)
    act("unload")
    end = poses([None] * 3)[-1]
    assert end["cpu"] == end["gpu"] == end["temp"] == end["tiles"] == end["pending"] == 0
    report["released"] = end
    # Stay on the same geographic point until the five-second safety apron expires.
    for _ in range(10):
        end = poses([None] * 16)[-1]
        if end["now"] - report["released"]["now"] > 5700 and not end["meshJobs"]:
            break
    report["settled"] = end
    assert end["cpu"] == end["gpu"] == end["pending"] == 0
    (DIST / "survey-results.json").write_text(json.dumps(report, indent=1))


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        try:
            run(browser)
        finally:
            browser.close()
