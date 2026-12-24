"""E57.4 linked camera smoke check. Supply a bench URL or offline HTML."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def check(page,target):
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text[:300]) if 'Shader Error' in m.text else None)
    if not target.startswith('http'):
        target=Path(target).resolve().as_uri()
        page.context.set_offline(True)
    page.set_default_timeout(180000)
    page.goto(target+'?survey-test',wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    page.evaluate("""() => {
      document.querySelector('#quality button').click();
      surveyTest.read=true; surveyTest.step=.5;
      flights.click();labBtn.click();yearStart.click();yearPause.click();
    }""")

    def sample(view):
        f=page.evaluate("""async()=>{
          const r=surveyTest;
          for(let i=0;i<2;++i){
            const f=r.frame;
            while(f===r.frame)await new Promise(requestAnimationFrame);
          }
          return r.frame;
        }""")
        print(view,f['year'],f['km'],f['yearCover'],f['yearTilt'],f['yearHeading'])
        assert f['yearView']==view and not f['links'] and not f['blank'] and not errors,errors
        assert f['yearCover']==f['banks']
        return f

    def change(view):
        page.locator('#yearViews [data-view="'+view+'"]').tap()
        return sample(view)

    def drag():
        page.mouse.move(465,304)
        page.mouse.down()
        page.mouse.move(551,328)
        page.mouse.up()

    def column(f):
        return f['utc'],f['year'],f['up'],f['yearCover']

    auto=sample('tour')
    page.touchscreen.tap(540,290)
    tapped=sample('orbit')
    assert tapped['up']!=auto['up']
    drag()
    orbit=sample('orbit')
    assert orbit['up']!=tapped['up']
    high=change('high')
    assert high['km']==15 and column(orbit)==column(high)
    drag()
    turned=sample('high')
    assert column(turned)==column(high) and turned['yearTilt']!=high['yearTilt']
    ground=change('ground')
    assert column(ground)==column(high) and ground['cloudPass']
    assert abs(ground['km']*1000-ground['yearGround']-25)<.001
    drag()
    looked=sample('ground')
    assert column(ground)==column(looked) and looked['yearHeading']!=ground['yearHeading']
    page.evaluate("""() => {
      yearScrub.value=171;yearScrub.dispatchEvent(new Event('input'));
    }""")
    june=sample('ground')
    assert june['up']==ground['up'] and june['yearCover']!=ground['yearCover']
    page.locator('#yearPause').tap()
    running=sample('ground')
    assert running['up']==ground['up'] and running['year']>171
    page.locator('#yearPause').tap()
    paused=sample('ground')
    assert column(change('orbit'))==column(paused)
    assert change('tour')['up']!=orbit['up']
    page.locator('#yearExit').tap()
    page.wait_for_function("surveyTest.frame.year===undefined && yearBar.hidden")
    assert not errors,errors


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                              args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    try:
        page=browser.new_page(viewport={'width':960,'height':600},device_scale_factor=.36,has_touch=True)
        check(page,sys.argv[1])
    finally:
        browser.close()
