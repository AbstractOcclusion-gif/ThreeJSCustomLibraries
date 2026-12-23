"""Run against the public or private standalone flight. Uses no map service."""
import json
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright


def launch(browser):
    page = browser.new_page(viewport={'width': 960, 'height': 600}, device_scale_factor=0.25, has_touch=True)
    page.context.set_offline(True)
    page.set_default_timeout(180_000)
    page.on('pageerror', lambda e: print(e, flush=True))
    page.goto(Path(sys.argv[1]).resolve().as_uri() + '?survey-test', wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    page.evaluate("""() => {
        document.querySelector('#quality button').click();
        freeze22.checked = true;
        weatherBtn.click();
        surveyTest.read = true;
        Cube.click();
    }""")
    page.wait_for_function("surveyTest.frame.traversal.engine==='Cube' && surveyTest.frame.blank===false")
    return page


def test(browser, path):
    page = launch(browser)
    page.evaluate("""() => {
        date.value='2020-12-21';
        date.dispatchEvent(new Event('change'));
        hour.value=12;
        hour.dispatchEvent(new Event('input'));
    }""")
    page.wait_for_function("weatherTime.textContent.includes('2020-12-21') && weatherTime.textContent.includes('2020-06-21')")
    print(page.locator('#weatherTime').text_content(), flush=True)
    with page.expect_download(timeout=30_000) as download:
        page.tap('#saveWeather')
        print(page.locator('#replayStatus').text_content(), flush=True)
    download.value.save_as(path)
    original = json.loads(path.read_text())
    assert original['validUtcMs'] == 1592740800000
    assert original['sunUtcMs'] == 1608552000000
    assert original['source']['runUtcMs'] is None
    page.context.close()
    page = launch(browser)
    page.evaluate('instantWeather.checked=true')
    page.set_input_files('#weatherFile', path)
    page.wait_for_function('surveyTest.weather.generation===1')
    sample = page.evaluate('surveyTest.weather')
    assert sample['valid'] == original['validUtcMs']
    assert sample['drift'] == original['phase']['drift']
    page.select_option('#homeSky', 'snowy')
    page.wait_for_function('surveyTest.weather.snowy===1')
    page.evaluate('NASA.click()')
    page.wait_for_function("surveyTest.frame.traversal.engine==='NASA'")
    page.tap('#restoreWeather')
    page.wait_for_function('surveyTest.weather.generation===2')
    assert page.evaluate('surveyTest.weather') == {**sample, 'generation': 2}
    for contents in [b'{"version":', json.dumps({**original, 'validUtcMs': None}).encode()]:
        page.set_input_files('#weatherFile', {'name': 'bad.json', 'mimeType': 'application/json', 'buffer': contents})
        page.wait_for_function('/Unreadable|Invalid/.test(replayStatus.textContent)')
        assert page.evaluate('surveyTest.weather.generation===2')
    page.select_option('#homeSky', 'snowy')
    page.wait_for_function('surveyTest.weather.snowy===1')
    page.evaluate('instantWeather.checked=false;freeze22.checked=false;surveyTest.step=.5')
    page.tap('#restoreWeather')
    page.wait_for_function('surveyTest.weather.blending')
    page.wait_for_function('!surveyTest.weather.blending')
    assert page.evaluate("homeSky.value==='june' && !surveyTest.frame.blank && pace.checked")
    page.tap('#loopWeather')
    page.wait_for_function("weatherTime.textContent.includes('June loop')")
    print('Offline replay, cold import, two engines, snow, invalid files, instant and smooth restore passed.')


with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    try:
        test(browser, Path(folder) / 'weather.json')
    finally:
        browser.close()
