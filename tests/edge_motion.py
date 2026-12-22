"""Offline tests for sidebar snow and the independent SiGesit launcher."""
import os
from playwright.sync_api import sync_playwright
from sidebar import RAIL, HANDLE, setup, tap, open_menu

SNOW=RAIL+' .pv-snow'

def snow(browser):
    page,errors=setup(browser,'admin',1366,800,'no-preference')
    try:
        layer=page.locator(SNOW)
        layer.wait_for()
        def live():
            return layer.evaluate("""canvas=>{
              const r=canvas.getBoundingClientRect(), panel=canvas.parentElement.getBoundingClientRect()
              return getComputedStyle(canvas).pointerEvents==='none' &&
                r.width===panel.width && r.height===panel.height && canvas.getAttribute('aria-hidden')==='true'
            }""")
        def image():
            return layer.evaluate('c=>c.toDataURL()')
        assert live()
        start=image()
        page.wait_for_timeout(150)
        assert image()!=start
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_timeout(150)
        still=image()
        page.wait_for_timeout(120)
        assert image()==still
        tap(page,HANDLE)
        assert live() and layer.bounding_box()['width']==68
        tap(page,HANDLE)
        for enabled in (False,True):
            tap(page,RAIL+' .pv-rail-profile')
            toggle=page.get_by_role('switch',name='Efek salju')
            toggle.click()
            assert toggle.get_attribute('aria-checked')==str(enabled).lower()
            page.keyboard.press('Escape')
            page.reload()
            page.locator(HANDLE).wait_for()
            layer.wait_for(state='visible' if enabled else 'hidden')
        pet=page.locator('sicepat-pet')
        pet.locator('.launcher').click()
        page.locator('sicepat-pet[data-mode=expanded]').wait_for()
        pet.locator('.reduce').click()
        pet.locator('.launcher').wait_for()
        assert not page.locator('.pv-edge-fx,.pv-spider-rest').count()
        assert not errors, errors
        print('PASS animated snow, reduced motion, clipping, saved preference and SiGesit',flush=True)
    finally:page.context.close()

def drawer(browser):
    page,errors=setup(browser,'vendor',390,844)
    try:
        assert not page.locator(SNOW).is_visible()
        open_menu(page)
        page.locator(SNOW).wait_for()
        tap(page,HANDLE)
        page.locator(SNOW).wait_for(state='hidden')
        assert not errors,errors
        print('PASS mobile snow only inside the open drawer',flush=True)
    finally:page.context.close()

def composer(browser):
    page,errors=setup(browser,'vendor',390,844,route_name='live-chat')
    try:
        page.get_by_text('Procurement SiCepat',exact=True).first.click()
        form=page.locator('#root form.items-end:has(>textarea)')
        form.wait_for()
        for width in (390,320):
            page.set_viewport_size(dict(width=width,height=680))
            page.wait_for_timeout(100)
            menu=page.locator(HANDLE).bounding_box()
            assert form.evaluate("""(f,m)=>[...f.querySelectorAll('button,textarea')].every(e=>{
              const r=e.getBoundingClientRect()
              return !r.width || r.left>=m.x+m.width || r.bottom<=m.y
            })""",menu)
        assert not errors,errors
        print('PASS chat composer clear of menu button',flush=True)
    finally:page.context.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        snow(browser)
        drawer(browser)
        composer(browser)
        browser.close()
