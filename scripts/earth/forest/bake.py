from playwright.sync_api import sync_playwright
from pathlib import Path
import base64
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=browser.new_page()
    page.context.set_offline(True)
    page.set_content('<html><body></body></html>')
    page.add_script_tag(path="bake.out.js")
    Path('atlas.png').write_bytes(base64.b64decode(page.evaluate("window.atlas").split(',')[1]))
    browser.close()
