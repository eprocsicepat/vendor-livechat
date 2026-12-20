"""First sign-in and replay with the offline portal fixtures, no real accounts."""
import os
from playwright.sync_api import sync_playwright
from sidebar import setup, tap, HANDLE, RAIL

GUIDE = '#spm-menu-guide[open]'
PET = 'sicepat-pet[data-spm-edge]'


def first_login(browser, role, width, height, motion='reduce'):
    page, errors = setup(browser, role, width, height, motion, first_visit=True, route_name='login')
    try:
        dialog = page.locator(GUIDE)
        dialog.wait_for()
        page.locator('.guide-character svg image').first.wait_for(state='attached')
        path = 'reverse-auction' if role == 'vendor' else 'dashboard'
        page.wait_for_url('**/#/'+path)
        key = 'portal:menu-guide:v1:qa-'+role
        assert not page.evaluate('(key)=>localStorage.getItem(key)', key)
        assert not page.locator('.pv-edge-fx').count()
        assert not page.locator(PET).is_visible()
        assert dialog.evaluate('''d=>{
          const r=d.getBoundingClientRect(), c=d.querySelector('#guide-confirm').getBoundingClientRect()
          return d.matches(':modal') && r.left>=0 && r.right<=innerWidth && r.top>=0 &&
            r.bottom<=innerHeight && c.bottom<=r.bottom && d.scrollWidth<=d.clientWidth
        }''')
        page.mouse.click(3,3)
        page.keyboard.press('Escape')
        assert dialog.is_visible()
        if width >= 993:
            page.keyboard.press('Tab')
            assert page.evaluate('document.activeElement.id') == 'guide-target'
            page.keyboard.press('Enter')
        else:
            tap(page, '#guide-target')
        for name in ('Live Chat', 'Dashboard', 'Submit Penawaran'):
            dialog.get_by_role('button', name=name, exact=True).click()
            assert page.locator('#guide-heading').inner_text() == name
            assert page.url.endswith('/'+path)
        tap(page, '#guide-sample button:first-child')
        tap(page, '#guide-trial')
        page.keyboard.press('Escape')
        assert dialog.is_visible() and not page.locator('#guide-sample').is_visible()
        assert not page.evaluate('(key)=>localStorage.getItem(key)', key)
        page.reload()
        dialog.wait_for()
        tap(page, '#guide-confirm')
        page.locator(PET).wait_for()
        assert page.evaluate('(key)=>localStorage.getItem(key)', key) == 'yes'
        assert not dialog.count()
        if motion == 'no-preference':
            page.locator(HANDLE+'[data-edge-motion]').wait_for()
            page.emulate_media(reduced_motion='reduce')
        page.reload()
        page.locator(PET).wait_for()
        assert not dialog.count()
        if path == 'dashboard':
            tap(page, '.dash-heading button')
            dialog.wait_for()
            tap(page, '#guide-confirm')
            page.locator(PET).wait_for()
        tap(page, HANDLE)
        tap(page, RAIL+' .pv-rail-profile')
        page.locator('#portal-settings').get_by_role('button',name='Panduan menu').click()
        dialog.wait_for()
        assert not page.locator('#portal-settings[open]').count()
        tap(page,'#guide-confirm')
        page.locator(PET).wait_for()
        assert not errors, errors
        print('PASS first login, practice, confirmation, replay',role,width,height,flush=True)
    finally:
        page.context.close()


def access(browser):
    page, errors = setup(browser, 'guest', 390, 844, first_visit=True)
    try:
        page.locator('.partner-login').wait_for()
        assert not page.locator(GUIDE).count()
        person = dict(id='account-a', name='QA', role='vendor')
        session = dict(user=person, passwordChangeRequired=True)
        page.route('**/api/session', lambda r:r.fulfill(json=session))
        page.reload()
        page.locator('.partner-login').wait_for()
        assert not page.locator(GUIDE).count()
        session['passwordChangeRequired'] = False
        page.reload()
        tap(page,'#guide-confirm')
        person['id'] = 'account-b'
        page.reload()
        page.locator(GUIDE).wait_for()
        assert not errors, errors
        print('PASS guest, required password change, account isolation',flush=True)
    finally:
        page.context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        first_login(b, 'vendor', 390, 844, 'no-preference')
        first_login(b, 'admin', 1366, 900)
        first_login(b, 'procurement', 320, 568)
        first_login(b, 'vendor', 740, 360)
        access(b)
        b.close()
