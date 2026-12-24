"""Offline flight checks. Use CHROMIUM and a standalone HTML, like check_world.py."""

import os
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright


def check(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(180_000)
    page.goto(Path(sys.argv[1]).resolve().as_uri() + '?survey-test', wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    page.evaluate("""() => {
        document.querySelector('#quality button').click();
        Cube.click();
        flights.click();
        labBtn.click();
        surveyTest.read = true;
    }""")
    assert page.locator('#dive57').is_visible()

    def hold(button, altitude, engine):
        row = page.evaluate("""async id => {
            document.getElementById(id).click();
            for(let n=0;n<3;n++) await new Promise(requestAnimationFrame);
            const {frame:f, weather:w} = surveyTest;
            return [f.km,f.traversal.engine,f.blank,f.links,f.utc,w.conditions.low,f.cloudPass?.localCover];
        }""", button)
        print(button, *row, flush=True)
        assert abs(row[0]-altitude) < .001 and row[1] == engine
        assert row[2:4] == [False, 0]
        assert row[4] == (1704988800000 if button == 'rays57' else 1704985200000)
        if row[6]:
            assert abs(row[5]-row[6]) < 1e-6
        return row[5]

    hold('orbit57', 400, 'Cube')
    # UTC playback at a held viewpoint must not launch the dive. Both
    # archive and detail advance, and stopping retains the selected phase.
    result = page.evaluate("""async () => {
        const sample = async () => {
            for(let i=0;i<4;i++) await new Promise(requestAnimationFrame);
            const {frame:f, weather:w}=surveyTest;
            return [f.km,f.utc,w.valid,f.detailSeconds,f.blank,f.links];
        };
        surveyTest.step = .25;
        weatherLapse.click();
        const a = await sample();
        const b = await sample();
        run.checked = false;
        const c = await sample();
        const d = await sample();
        return [a,b,c,d];
    }""")
    a,b,c,d = result
    assert b[1] > a[1] and c == d, result
    for altitude,utc,valid,seconds,blank,links in result:
        assert altitude == 400 and utc == valid and not blank and links == 0
        assert abs((utc - 1704985200000)/1000 - seconds) < .001
    print('Parked playback and pause', result, flush=True)
    page.evaluate('surveyTest.step=0')
    with_trace = hold('rim57', 3.882, 'Cube')
    raw = hold('trace57', 3.882, 'Cube')
    assert abs(with_trace-.440685) < 1e-5 and abs(raw-.429572) < 1e-5
    hold('inside57', 2.15, 'Cube')
    hold('gap57', .45, 'Cube')
    hold('rays57', 85, 'Cube')
    page.evaluate('NASA.click()')
    hold('sea57', .45, 'NASA')
    for button in ['still57', 'dive57']:
        page.evaluate('id=>{surveyTest.step=4;document.getElementById(id).click()}', button)
        page.wait_for_function('surveyTest.frame.km<1')
        page.wait_for_function('surveyTest.frame.km>380')
        print(button, 'round trip complete', flush=True)
    assert not errors, errors


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    page = browser.new_page(viewport={'width': 960, 'height': 600}, device_scale_factor=.4)
    page.context.set_offline(True)
    try:
        check(page)
    finally:
        browser.close()
