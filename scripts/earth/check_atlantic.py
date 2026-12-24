"""E57.2 offline smoke test. Run with the private standalone as the first argument."""

import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def check(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if 'Shader Error' in m.text else None)
    page.set_default_timeout(240000)
    page.goto(Path(sys.argv[1]).resolve().as_uri() + '?survey-test', wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    rows = page.evaluate("""async () => {
        const r = surveyTest, rows = [], wait = () => new Promise(requestAnimationFrame);
        const sample = async (label, steps=2) => {
            for(let i=0;i<steps;i++){
                const prev = r.frame;
                while (r.frame === prev) await wait();
            }
            const f = r.frame;
            if(f.links || f.blank || r.weather.valid !== f.utc) throw Error(label + ' frame');
            if(Math.abs(r.weather.conditions.low-f.banks[0])>1e-6) throw Error(label + ' cover');
            rows.push([label,f.km,(f.utc-Date.UTC(2020,5,21,9))/1000,f.detailSeconds,
                       f.atlantic[2],f.fxaa,f.banks,run.checked]);
        };
        if (+duration.value!==1800 || run.checked || fxaa.checked || fastWind.checked)
            throw Error('changed defaults');
        document.querySelector('#quality button').click();
        Cube.click(); r.read=true; r.step=.5;
        await sample('start');
        duration.value=180; run.checked=true;
        await sample('normal advance',3);
        run.checked=false;
        atlPlay.click(); await sample('lab');
        atlPause.click(); await sample('pause');
        fxaa.click(); await sample('fxaa');
        atlMid.click(); await sample('middle',3);
        NASA.click(); atlSea.click(); await sample('sea',3);
        atlanticEnabled.click(); await sample('archive');
        atlanticEnabled.click(); await sample('restore');
        fxaa.click(); r.step=15; atlPause.click(); await sample('end',4);
        orbit57.click(); await sample('Mediterranean',3);
        return rows;
    }""")
    for row in rows:
        print(*row)
    start, advance, play, pause, fx, mid, sea, archive, restored, end, med = rows
    assert abs(start[1]-12100)<1e-6 and start[2]==0 and start[4:6]==[1, False]
    assert advance[2] == 720 and abs(advance[1]-12100)<1e-6 and play[1]==12100
    assert play[2] == pause[2] == fx[2] == mid[2] == sea[2] > 0
    assert not pause[-1] and fx[5] and not end[5]
    assert mid[1] == 6.6 and sea[1] == .35 and mid[3] == sea[3] and abs(sea[3]-sea[2])<1e-6
    assert mid[6] == sea[6] == restored[6] and archive[6] != sea[6]
    assert archive[4] == med[4] == 0 and med[1] == 400
    assert end[2] == end[3] == 21600 and not end[-1]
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
