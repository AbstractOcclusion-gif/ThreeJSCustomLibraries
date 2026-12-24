"""Stepped comparisons, live controls and direct offline picker. Run from repository root."""

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(os.environ.get("HOME_REPORT", "dist"))
DIST = Path("dist").resolve()
ROUTE = [
    0,
    15,
    21,
    25,
    30,
    34,
    36,
    36,
    36,
    37,
    37,
    39,
    42,
    47,
    53,
    59,
    66,
    72,
    78,
    83,
    89,
    96,
    100,
    102,
    104,
    107,
    113,
    120,
    129,
    135,
    139,
    144,
    149,
    155,
    162,
    170,
]
REPORT = {}


def test(browser, mode):
    p = browser.new_page(
        viewport=dict(width=320, height=200) if mode == "bench" else dict(width=812, height=486),
        has_touch=True,
    )
    p.set_default_timeout(120000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda msg: errors.append(msg.text[:600]) if msg.type == "error" else None)
    if mode.startswith("http"):
        url = mode
    else:
        p.context.set_offline(True)
        p.on("request", lambda r: errors.append(r.url[:100]) if r.url.startswith("http") else None)
        url = (DIST / "Earth-to-Space-E14-Tablet.html").as_uri()
    p.goto(url + "?survey-test")
    p.locator("#loading").wait_for(state="hidden")

    def act(key):
        p.evaluate("(id)=>document.getElementById(id).click()", key)

    def wait(expr):
        p.wait_for_function("()=>" + expr)

    def record(label, times, read=False):
        rows = p.evaluate(
            """async ([times,read])=>{
          const test=window.surveyTest;
          const rows=[];test.read=read;
          for(const t of times){
            test.home=t;
            const old=test.frame.now;
            do{await new Promise(r=>requestAnimationFrame(r))}while(old===test.frame.now);
            rows.push({...test.frame,t});
          }
          test.read=false;return rows
        }""",
            [times, read],
        )
        REPORT[label] = rows
        print(label, len(rows), rows[-1]["km"], rows[-1]["crowns"], rows[-1]["source"], flush=True)
        (OUT / ("home-" + mode.split(":")[0] + ".json")).write_text(json.dumps(REPORT))
        assert not errors, errors
        assert not any(a["blank"] for a in rows)
        return rows

    def shot(name):
        p.evaluate('document.body.classList.add("clean")')
        p.screenshot(path=str(OUT / (name + ".jpg")), quality=95)
        p.evaluate('document.body.classList.remove("clean")')

    def picker(path):
        act("views")
        with p.expect_file_chooser() as info:
            p.locator("#importZip").tap()
        info.value.set_files(path)
        act("close")

    def sky(n):
        (
            p.select_option("#homeSky", str(n), force=True, timeout=5000)
            if p.locator("#homeSky").is_visible()
            else p.evaluate(
                """n=>{const el=document.querySelector('#homeSky');el.value=n;el.dispatchEvent(new Event('change'))}""",
                n,
            )
        )

    REPORT["limits"] = p.evaluate(
        """()=>{const gl=document.querySelector('canvas').getContext('webgl2');return [gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),gl.getParameter(gl.MAX_TEXTURE_SIZE)]}"""
    )
    wait("surveyTest.frame.files>=2")
    act("pace")
    if mode == "bench":
        p.evaluate('document.body.classList.add("clean")')
        for engine in ["Cube", "NASA"]:
            act(engine)
            p.evaluate('document.querySelector("#quality button").click()')
            for phase in ["cold", "warm"]:
                if phase == "warm":
                    record(engine + "-warmup", [36] * 10)
                    wait('surveyTest.frame.source.includes("Thor") && surveyTest.frame.clearance')
                rows = record(
                    engine + "-" + phase,
                    ROUTE if phase == "cold" else [t for t in ROUTE if 20 <= t <= 155],
                    True,
                )
                if phase == "cold":
                    assert rows[-1]["km"] > 12000 and rows[-1]["siteGPU"] == 0
                assert min(r["clearance"]["margin"] for r in rows if r["clearance"]) >= 14
            p.evaluate("window.surveyTest.home=null")
            act("homeChurch")
            wait("surveyTest.frame.town>0 && surveyTest.frame.km<.5")
            for index, name in enumerate(["Eco", "Auto", "Fine"]):
                p.evaluate('(i)=>document.querySelector("#quality").children[i].click()', index)
                record(engine + "-" + name, [None] * 12)
            p.evaluate('document.querySelector("#quality button").click()')
            for n, town, trees, clouds in [
                ("land", False, False, False),
                ("village", True, False, False),
                ("trees", False, True, False),
                ("sky", False, False, True),
                ("all", True, True, True),
            ]:
                p.evaluate(
                    "a=>['homeTown','homeTrees','clouds'].forEach((id,i)=>document.getElementById(id).checked=a[i])",
                    [town, trees, clouds],
                )
                record(engine + "-" + n, [None] * 12)
            act("homeLoop")
            record(engine + "-live", [None] * 16)
            act("dive")
            act("homeTour")
            act("dive")
            wait("surveyTest.frame.km>10000")
        return
    act("cessnaPreview")
    record("opening", [None] * 5)
    act("dive")
    act("homeChurch")
    wait("surveyTest.frame.km<.5 && surveyTest.frame.town>0")
    record("bridge", [None] * 9, True)
    if mode.startswith("http"):
        return
    shot("D52")
    act("homeMark")
    act("homeMeadow")
    for engine in ["Cube", "NASA"]:
        act(engine)
        record(engine + "-meadow", [None] * 9, True)
        shot(engine + "-meadow")
    act("lookBack")
    record("reverse", [None] * 6, True)
    shot("reverse")
    act("homeRecall")
    act("homeForget")
    record("recall", [None] * 3)
    for n, name in [(2, "dawn"), (3, "showers"), (0, "clear"), (1, "broken")]:
        sky(n)
        record(name, [None] * 4)
        shot(name)
    record("ascent", [100, 89, 78, 66, 59, 53, 47, 41, 38, 36, 32, 31], True)
    shot("clouds")
    record("high", [24, 17, 8, 0, None], True)
    shot("orbit")
    act("homeMeadow")
    wait("surveyTest.frame.km<.38")
    act("unload")
    rows = record("retreat", [None] * 8)
    wait("!surveyTest.frame.files && !surveyTest.frame.siteGPU")
    assert all(r["km"] >= 0.35 for r in rows)
    for i in range(2):
        picker(str(DIST / "E14-Lacabarede.zip"))
        wait("surveyTest.frame.files===1 && surveyTest.frame.siteGPU>0")
        record("loaded" + str(i), [None] * 4)
        picker(dict(name="broken.zip", mimeType="application/zip", buffer=b"bad"))
        wait('document.querySelector("#packStatus").textContent.includes("Rejected")')
        assert p.evaluate("surveyTest.frame.siteGPU") > 0
        act("unload")
        wait("!surveyTest.frame.files")
    act("restorePacks")
    wait("surveyTest.frame.pending")
    act("unload")
    end = record("settled", [None] * 8)[-1]
    assert not any(end[k] for k in ["cpu", "gpu", "siteGPU", "siteCPU", "pending", "tiles", "files"])
    act("restorePacks")
    wait("surveyTest.frame.files===3")
    act("rainBay")
    record("storm", [None] * 6, True)
    shot("storm")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        try:
            test(browser, sys.argv[1] if len(sys.argv) > 1 else "bench")
        finally:
            browser.close()
