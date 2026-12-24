"""Actual browser. Supply a working folder and a URL or path."""

from playwright.sync_api import sync_playwright
from pathlib import Path
import os, json, sys, time, base64

folder = Path(sys.argv[1])
url = sys.argv[2]
mode = sys.argv[3] if len(sys.argv) > 3 else "dev"
out = folder / "checks"
errors = []
results = {}


def run(p):
    p.set_default_timeout(120000)
    p.on("pageerror", lambda e: print("ERROR", e, flush=True) or errors.append(str(e)))
    p.on("console", lambda m: print(m.text[:1500], flush=True) if m.type in ("error", "warning") else None)
    if not url.startswith("http"):
        p.context.set_offline(True)
        p.on("request", lambda r: errors.append(r.url) if r.url.startswith("http") else None)
    p.goto((url if url.startswith("http") else Path(url).resolve().as_uri()) + "?survey-test")

    def act(id):
        p.evaluate("(id)=>document.getElementById(id).click()", id)

    def wait(condition):
        p.wait_for_function("()=>window.surveyTest?.frame && (" + condition + ")")

    def sample(name, n=1):
        rows = p.evaluate(
            """async n=>{let rows=[];for(let i=0;i<n;i++){let t=surveyTest.frame.now;do{await new Promise(r=>requestAnimationFrame(r))}while(surveyTest.frame.now===t);rows.push(surveyTest.frame)}return rows}""",
            n,
        )
        results[name] = rows
        a = rows[-1]
        h = a.get("horizon") or {}
        print(
            name,
            a["source"],
            a["km"],
            a.get("routeTime"),
            h.get("pages"),
            h.get("failed"),
            a.get("crowns"),
            a["traversal"],
            flush=True,
        )
        (out / (mode + ".json")).write_text(json.dumps(results))

    def shot(name):
        p.evaluate("document.body.classList.add('clean')")
        p.evaluate("surveyTest.capture=true")
        wait("!surveyTest.capture")
        (folder / "captures" / (name + ".jpg")).write_bytes(
            base64.b64decode(p.evaluate("surveyTest.image.split(',')[1]"))
        )
        p.evaluate("document.body.classList.remove('clean')")

    wait("surveyTest.frame.files>=2")
    act("pace")
    act("Cube")
    p.evaluate("document.querySelector('#quality button').click()")
    results["limits"] = p.evaluate(
        "()=>{const gl=document.querySelector('canvas').getContext('webgl2');return [gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),gl.getParameter(gl.MAX_TEXTURE_SIZE)]}"
    )
    sample("initial")
    if mode == "dev":
        act("cessnaPreview")
        sample("launch", 12)
        wait("surveyTest.frame.routeTime>0")
        sample("boundary", 15)
        shot("dev")
        act("dive")
        act("homeChurch")
        sample("bridge", 12)
        shot("dev-D52")
        return

    def mount(path):
        act("views")
        with p.expect_file_chooser() as picker:
            p.locator("#importZip").tap()
        picker.value.set_files(str(path))
        act("close")
        wait('!document.querySelector("#saint").disabled')

    def change(code):
        p.evaluate(code)

    if mode in ("Cube", "NASA"):
        act(mode)
        mount(folder / "E15-Thore.zip")
        act("cessnaPreview")
        wait("surveyTest.frame.routeTime>0")
        sample("departure", 5)
        change("surveyTest.step=1;surveyTest.read=true")
        rows = []
        for i in range(25):
            chunk = p.evaluate("""async()=>{const r=[];const s=surveyTest;for(let i=0;i<50;i++){
          let t=s.frame.now;do{await new Promise(f=>requestAnimationFrame(f))}while(s.frame.now===t);
          r.push(s.frame); if(s.frame.routeTime>=794)break;}return r}""")
            rows.extend(chunk)
            f = rows[-1]
            print(
                mode,
                len(rows),
                f["routeTime"],
                f["km"],
                (f.get("horizon") or {}).get("evicted"),
                (f.get("clearance") or {}).get("reason"),
                flush=True,
            )
            results["route"] = rows
            (out / (mode + ".json")).write_text(json.dumps(results))
            if f["routeTime"] >= 794:
                break
        assert rows[-1]["routeTime"] >= 794
        assert max((r.get("horizon") or {}).get("reloaded", 0) for r in rows) > 0
        return
    if mode in ("controls", "timing"):
        p.set_viewport_size(dict(width=320, height=200))
        if mode == "timing":
            act("homeChurch")
            wait("surveyTest.frame.horizon?.pages>=19 && surveyTest.frame.town>0")
            for engine in ["Cube", "NASA"]:
                act(engine)
                sample(engine + "-warm", 12)
                for i, quality in enumerate(["Eco", "Auto", "Fine"]):
                    change('document.querySelector("#quality").children[' + str(i) + "].click()")
                    sample(engine + "-" + quality, 12)
                change('document.querySelector("#quality button").click()')
                for label, town, trees, clouds, water in [
                    ("land", 0, 0, 0, 0),
                    ("water", 0, 0, 0, 1),
                    ("village", 1, 0, 0, 1),
                    ("trees", 0, 1, 0, 1),
                    ("sky", 0, 0, 1, 1),
                    ("all", 1, 1, 1, 1),
                ]:
                    p.evaluate(
                        "a=>['homeTown','homeTrees','clouds','homeWater'].forEach((id,i)=>document.getElementById(id).checked=a[i])",
                        [town, trees, clouds, water],
                    )
                    sample(engine + "-" + label, 10)
                act("boundary")
                wait("surveyTest.frame.routeTime>0")
                sample(engine + "-live", 16)
                act("homeChurch")
            return
        change("surveyTest.delay=80")
        p.locator("#flights").tap()
        p.locator("#cessnaPreview").tap()
        wait("surveyTest.frame.routeTime>0")
        sample("launch", 4)
        act("dive")
        sample("paused", 3)
        act("NASA")
        act("dive")
        change("surveyTest.step=.75")
        wait("surveyTest.frame.routeTime>=60")
        sample("finish", 2)
        assert p.evaluate("!document.getElementById('record').hidden")
        with p.expect_download() as save:
            act("saveFlight")
        save.value.save_as(out / "export.json")
        assert "bookmark" not in (out / "export.json").read_text()
        act("homeChurch")
        sample("bridge", 3)
        act("homeMark")
        act("homeMeadow")
        wait("surveyTest.frame.clearance?.agl<30")
        sample("meadow", 4)
        act("homeRecall")
        act("homeForget")
        sample("recall", 3)
        change(
            "window.loss=document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context');loss?.loseContext();setTimeout(()=>loss?.restoreContext(),700)"
        )
        p.wait_for_timeout(1200)
        wait('!document.querySelector("canvas").getContext("webgl2").isContextLost()')
        sample("context", 6)
        act("unload")
        wait("!surveyTest.frame.files")
        sample("empty", 3)
        p.set_viewport_size(dict(width=668, height=400))
        act("views")
        with p.expect_file_chooser() as picker:
            p.locator("#importZip").tap()
        picker.value.set_files(str(folder / "E14-Lacabarede.zip"))
        act("close")
        wait("surveyTest.frame.source.includes('Lacabar') && surveyTest.frame.siteGPU>0")
        act("homeChurch")
        wait("surveyTest.frame.town>0")
        sample("legacy", 4)
        act("unload")
        wait("!surveyTest.frame.files")
        for _ in range(2):
            mount(folder / "E15-Thore.zip")
            wait("surveyTest.frame.horizon?.resident")
            act("unload")
            wait("!surveyTest.frame.files")
        act("restorePacks")
        wait("surveyTest.frame.files===3")
        act("unload")
        wait("!surveyTest.frame.files")
        sample("afterRestore", 3)
        return
    if mode == "west":
        mount(folder / "E15-Thore.zip")
        p.set_viewport_size(dict(width=320, height=200))
        act("arrival")
        wait("surveyTest.frame.routeTime>286 && surveyTest.frame.km<.5")
        sample("town", 5)
        act("lookBack")
        sample("look", 3)
        change("surveyTest.step=.2")
        act("orbit")
        wait("surveyTest.frame.km>.63")
        sample("up", 2)
        act("dive")
        sample("down", 7)
        for key in ["town", "look", "up", "down"]:
            assert results[key][-1]["clearance"]["x"] < -14000
        assert results["down"][-1]["km"] < results["up"][-1]["km"]
        change("surveyTest.step=.4")
        act("saint")
        wait("surveyTest.frame.routeTime>=12 && surveyTest.frame.routeTime<20")
        change("surveyTest.pauseUploads=true")
        sample("freeze", 6)
        act("NASA")
        change("surveyTest.pauseUploads=false")
        wait("surveyTest.frame.routeTime>=50")
        sample("reversal", 4)
        act("returnValley")
        wait("surveyTest.frame.routeTime>413 && surveyTest.frame.km<.5")
        sample("return", 3)
        for key in ["town", "return"]:
            assert results[key][0]["horizon"]["pages"] >= 10
            assert results[key][0]["horizon"]["resident"]
        return
    if mode == "visual":
        mount(folder / "E15-Thore.zip")
        act("homeChurch")
        wait("surveyTest.frame.horizon?.pages>=15 && surveyTest.frame.town>0")
        sample("bridge", 5)
        shot("Cube-D52")
        act("homeMeadow")
        sample("meadow", 4)
        shot("Cube-meadow")

        def pose(name, point, n=10):
            change("surveyTest.pose=" + json.dumps(point))
            wait(
                "surveyTest.frame.horizon?.ready && surveyTest.frame.horizon.pages>="
                + str(n)
                + " && Math.abs(surveyTest.frame.clearance?.x-("
                + str(point[0])
                + "))<2"
            )
            sample(name, 5)
            shot(name)

        pose("Cube-first", [178, -100, 415, 72, 289], 17)
        for i, x in enumerate([-899, -995, -1010, -1130]):
            pose("edge" + str(i), [x, -300, 413, 74, 275], 15)
        act("gridToggle")
        sample("grid")
        shot("grid")
        act("gridToggle")
        change("surveyTest.pose=null")
        act("lookBack")
        sample("reverse", 4)
        shot("reverse")
        act("NASA")
        pose("NASA-Saint-Amans", [-7165, -1060, 378, 68, 272], 16)
        pose("NASA-D53", [-7280, -1145, 353, 58, 209], 18)
        pose("NASA-old-parent", [-12070, -2700, 352, 74, 266], 14)
        pose("NASA-Mazamet", [-16502, -3110, 384, 63, 300], 18)
        pose("NASA-turn", [-16990, -2900, 451, 62, 81], 18)
        act("Cube")
        sample("switch", 12)
        shot("Cube-turn")
        pose("Cube-return", [178, -100, 415, 72, 289], 18)
        act("NASA")
        sample("switched", 14)
        shot("NASA-return")
        change("surveyTest.pose=null")
        act("homeMeadow")
        sample("NASA-meadow", 3)
        shot("NASA-meadow")
        change("let el=document.getElementById('homeSky');el.value='2';el.dispatchEvent(new Event('change'))")
        sample("dawn", 3)
        shot("dawn")
        return


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        p = b.new_page(
            viewport=dict(
                width=288 if mode in ("Cube", "NASA") else 840,
                height=172 if mode in ("Cube", "NASA") else 500,
            ),
            has_touch=True,
        )
        try:
            run(p)
            assert not errors, errors
        finally:
            b.close()
