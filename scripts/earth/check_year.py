"""Run against the Vite bench URL or a standalone Earth HTML with CHROMIUM set."""

import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def check(page, target):
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.set_default_timeout(240000)
    if not target.startswith('http'):
        target=Path(target).resolve().as_uri()
        page.context.set_offline(True)
    page.goto(target+'?survey-test',wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    page.evaluate("""() => {
      document.querySelector('#quality button').click();
      Cube.click(); flights.click(); labBtn.click();
      surveyTest.read=true; surveyTest.step=.5;
    }""")
    assert page.locator('#yearStart').is_visible()
    rows=page.evaluate("""async() => {
      const r=surveyTest, rows=[];
      async function sample(name, count=2) {
        for(let i=0;i<count;i++){
          const last=r.frame;
          while(last===r.frame)await new Promise(requestAnimationFrame);
        }
        const f=r.frame;
        if (f.links || f.blank) throw Error(name+' shader/frame');
        rows.push([name,f.year,f.utc,f.km,f.seasonPair,yearBar.hidden]);
      }
      await sample('initial');
      yearStart.click();yearPause.click();
      await sample('jan');
      yearSpeed.value=2920;yearSpeed.dispatchEvent(new Event('change'));
      for(const view of ['north','south']){
        document.querySelector('#yearViews [data-view='+view+']').click();
        await sample(view);
        const f=r.frame;
        if(f.yearView!==view || f.km!==4800 || Math.sign(f.up[2])!==(view==='north'?1:-1))
          throw Error('low camera '+view);
      }
      yearSpeed.value=365;yearSpeed.dispatchEvent(new Event('change'));
      document.querySelector('#yearViews [data-view=tour]').click();
      yearScrub.value=364;yearScrub.dispatchEvent(new Event('input'));
      await sample('dec');
      yearPause.click();
      await sample('wrap');
      yearSpeed.value=730;
      await sample('slow');
      yearPause.click();await sample('paused');
      yearSpeed.value=21900;yearSpeed.dispatchEvent(new Event('change'));
      await sample('noon');
      yearScrub.value=.75;yearScrub.dispatchEvent(new Event('input'));
      await sample('dusk');
      yearSpeed.value=365;yearSpeed.dispatchEvent(new Event('change'));
      yearExit.click();await sample('return');
      clock.click();document.querySelector('[data-route="yearStart"]').click();
      await sample('clock');
      yearExit.click();atlOrbit.click();await sample('atlantic');
      return rows;
    }""")
    for row in rows:
        print(row)
    start,jan,north,south,dec,wrap,slow,paused,noon,dusk,back,clock,atlantic=rows
    assert 6*3600000 <= dusk[2]-noon[2] < 6.1*3600000
    assert start[1] is None and start[5] and not jan[5]
    assert jan[1]==0 and dec[1]==364 and jan[1:]==wrap[1:]
    assert slow[1]==.5 and paused[1:]==slow[1:]
    assert back[1:]==start[1:] and clock[1] is not None
    assert atlantic[1] is None and atlantic[3]==3500 and atlantic[4][0]==0
    assert not errors,errors


with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                              args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    try:
        page=browser.new_page(viewport={'width':960,'height':600},device_scale_factor=.36)
        check(page,sys.argv[1])
    finally:
        browser.close()
