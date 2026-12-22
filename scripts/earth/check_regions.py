"""Exercise the actual touch chooser and regional flights from the repository root.
Pass a directory containing Pico.earthpack and Thore.earthpack.
Defaults to file: with networking disabled. To check a running Vite instance
pass --dev http://127.0.0.1:5184/bench/demo-earth/ as well.
"""

import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("packs", type=Path)
parser.add_argument("--dev")
args = parser.parse_args()
pico = str((args.packs / "Pico.earthpack").resolve())
thore = str((args.packs / "Thore.earthpack").resolve())
with sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.environ.get("CHROMIUM"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    p = b.new_page(viewport=dict(width=660, height=410), device_scale_factor=0.72, has_touch=True)
    errors = []

    def err(e):
        errors.append(str(e))
        print("ERROR", str(e)[:1500], flush=True)

    p.on("pageerror", err)
    p.on("console", lambda msg: err(msg.text) if msg.type == "error" else None)
    p.set_default_timeout(120000)
    if args.dev:
        url = args.dev
    else:
        p.context.set_offline(True)
        p.on("request", lambda r: err(r.url[:100]) if r.url.startswith("http") else None)
        url = Path("dist/Earth-to-Space-E15.html").resolve().as_uri()
    p.goto(url + "?survey-test")
    p.locator("#loading").wait_for(state="hidden")

    def act(id):
        p.evaluate("i=>document.getElementById(i).click()", id)

    def wait(n=5):
        p.evaluate("async n=>{while(n-->0)await new Promise(r=>requestAnimationFrame(r))}", n)

    def poll(expr):
        try:
            p.wait_for_function("()=>" + expr, timeout=90000)
        except Exception:
            print("timeout",p.evaluate("surveyTest.frame"),flush=True)
            raise

    def check(label, clean=True):
        if clean:
            p.evaluate('document.body.classList.add("clean")')
        wait(2)
        assert p.evaluate("document.querySelector('canvas').getContext('webgl2').getError()") == 0, label
        print(label, p.evaluate("surveyTest.frame"), flush=True)
        p.evaluate('document.body.classList.remove("clean")')

    def pick(path):
        if p.locator("#viewPane").is_hidden():
            act("views")
        with p.expect_file_chooser() as info:
            p.locator("#importPack").tap()
        info.value.set_files(path)
        p.locator("#close").tap()

    act("borderRun")
    wait(3)
    act("dive")
    check("start", False)
    act("portbou")
    poll("surveyTest.frame.detail")
    act("portbou")
    wait(9)
    check("port")
    act("routes")
    wait(3)
    check("noink")
    act("routes")
    act("creus")
    poll("surveyTest.frame.level>=10 && surveyTest.frame.detail")
    wait(15)
    check("cape")
    act("cadaques")
    wait(14)
    check("cada")
    act("views")
    check("panel", False)
    act("close")
    pick(pico)
    poll("surveyTest.frame.files===3")
    act("views")
    p.get_by_text("Visit · Pico", exact=False).tap()
    poll('surveyTest.frame.source.includes("Pico") && surveyTest.frame.detail && surveyTest.frame.level>=10')
    wait(16)
    check("pico")
    act("views")
    p.get_by_text("Circle Pico", exact=False).tap()
    wait(8)
    act("dive")
    check("circle")
    act("morph")
    wait(3)
    check("base")
    act("morph")
    pick(thore)
    poll("surveyTest.frame.files===4")
    act("views")
    p.get_by_text("Visit · Lacabarède", exact=False).tap()
    poll('surveyTest.frame.source.includes("Thor") && surveyTest.frame.detail && surveyTest.frame.level>=10')
    wait(18)
    check("thore")
    act("views")
    p.get_by_text("Thoré valley", exact=False).first.tap()
    wait(15)
    act("dive")
    check("valley")
    act("Cube")
    act("cerbere")
    poll('surveyTest.frame.source.includes("Costa") && surveyTest.frame.detail')
    act("cerbere")
    wait(7)
    check("french")
    pick(dict(name="broken.earthpack", mimeType="application/octet-stream", buffer=b"bad"))
    poll('document.querySelector("#packStatus").innerText.includes("Rejected")')
    act("unload")
    wait(3)
    check("off")
    assert p.evaluate("!surveyTest.frame.cpu && !surveyTest.frame.gpu && !surveyTest.frame.files")
    pick([str(Path("bench/demo-earth/maps/Costa-Brava.earthpack").absolute()), pico])
    poll("surveyTest.frame.files===2 && surveyTest.frame.surveys===9")
    act("unload")
    wait(3)
    pick(str(Path("bench/demo-earth/maps/Vermeille.earthpack").absolute()))
    poll("surveyTest.frame.surveys===1 && surveyTest.frame.detail")
    check("legacy")
    act("chase")
    wait(4)
    act("dive")
    check("storm")
    assert not errors
    b.close()
