"""Offline flight regression. Pass a standalone Earth HTML and optionally CHROMIUM."""

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(page):
    page.set_default_timeout(180_000)
    page.goto(Path(sys.argv[1]).resolve().as_uri() + '?survey-test', wait_until='domcontentloaded')
    page.wait_for_function('window.surveyTest?.frame')
    page.evaluate("""() => {
        document.querySelector('#quality button').click();
        worldRoads.click();
        worldRivers.click();
        Cube.click();
        flights.click();
        views.click();
        coastStart.click();
        coastShots.children[5].click();
    }""")
    state = """() => [showRoads.checked, worldRoads.checked, routes.checked,
                       showRivers.checked, worldRivers.checked, homeWater.checked,
                       bayRoads.checked, bayRivers.checked, bayBridges.checked === showSpans.checked,
                       ...Array.from(waysRow.children).slice(0, 2).map(b => b.ariaPressed)]"""
    assert page.evaluate(state) == [False] * 8 + [True, 'false', 'false']
    page.evaluate("""() => {
        leaveBay.click();
        bayRoads.click();
        bayBridges.click();
        if (showSpans.checked) throw Error('Bridge layer did not follow aircraft');
        showSpans.click();
        homeWater.click();
        NASA.click();
    }""")
    assert page.evaluate(state) == [True] * 9 + ['true', 'true']
    print('Layer controls agree across Fly World, coast, valley and engine swaps.', flush=True)

    # No scenery download required. The high fallback still renders multiple
    # passes, so an accidental reset on the final screen quad is detectable.
    page.evaluate("""() => {
        franceStart.click();
        offline18.checked = true;
        air20.value = 'cessna';
        go18.click();
    }""")
    page.wait_for_function('window.surveyTest.flight?.stream')
    page.evaluate("""() => {
        franceStart.click();
        fallback18.click();
        franceStart.click();
        short18.click();
    }""")
    page.wait_for_function('window.surveyTest.flight?.result')
    result = page.evaluate('window.surveyTest.flight.result')
    assert result['peakDraw'] > 1 and result['peakTriangles'] > 2
    assert result['session']['requests'] == 0
    assert not result['path']
    assert page.title().split(' · ')[-1] in result['release']
    print(result['release'], result['peakDraw'], 'draws,', result['peakTriangles'], 'triangles')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                 args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    page = browser.new_page(viewport={'width': 960, 'height': 600}, device_scale_factor=0.5)
    page.context.set_offline(True)
    try:
        check(page)
    finally:
        browser.close()
