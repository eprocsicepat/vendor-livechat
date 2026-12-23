"""Verify manual-only help after sign-in with offline portal fixtures, no real accounts."""
import os
from playwright.sync_api import sync_playwright
from sidebar import setup, tap, open_menu, RAIL, SITE

GUIDE = '#spm-menu-guide[open]'
PET = 'sicepat-pet'


def sign_in(page, role):
    page.locator('.login-form input[name=username]').fill('qa-'+role)
    page.locator('.login-form input[name=password]').fill('fixture-password')
    page.locator('.login-verification-trigger input').check()
    page.locator('input[name=localAnswer]').fill('5')
    tap(page,'.login-form .login-primary')


def auth_routes(page, role):
    session = {'user':None, 'localChallenge':True}
    person = dict(id='qa-'+role, name='QA '+role, role=role)
    def login(route):
        session['user'] = person
        route.fulfill(json={'user':person})
    def logout(route):
        session['user'] = None
        route.fulfill(json={'ok':True})
    ctx = page.context
    ctx.route('**/api/session', lambda r:r.fulfill(json=session))
    ctx.route('**/api/local-challenge*', lambda r:r.fulfill(json={'id':'qa','question':'Berapa 2 + 3?'}))
    ctx.route('**/api/login', login)
    ctx.route('**/api/logout', logout)
    return session


def assert_signed_in(page, role):
    path = 'reverse-auction' if role == 'vendor' else 'dashboard'
    page.wait_for_url('**/#/'+path)
    page.locator(RAIL).wait_for()
    assert not page.locator(GUIDE).count()
    return path


def open_guide(page):
    open_menu(page)
    tap(page, RAIL+' .pv-rail-profile')
    page.locator('#portal-settings').get_by_role('button',name='Panduan menu').click()
    page.locator(GUIDE).wait_for()
    assert not page.locator('#portal-settings[open]').count()


def first_login(browser, role, width, height, motion='reduce'):
    page, errors = setup(browser, role, width, height, motion, start_logged_out=True, route_name='login')
    try:
        page.locator('.partner-login').wait_for()
        session = auth_routes(page, role)
        page.evaluate("role=>localStorage.setItem('portal:si-gesit:enabled:v1:qa-'+role,'1')",role)
        sign_in(page, role)
        path = assert_signed_in(page, role)
        page.locator(PET+'[data-mode=expanded]').wait_for()
        page.wait_for_timeout(1100)
        assert not page.locator(GUIDE).count()
        assert not page.locator(PET).locator('.bubble').is_visible()
        open_guide(page)
        dialog = page.locator(GUIDE)
        assert 'laba-laba' not in dialog.inner_text()
        page.locator('.guide-character svg image').first.wait_for(state='attached')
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
        tap(page, '#guide-confirm')
        page.locator(PET).wait_for()
        assert not dialog.count()
        if motion == 'no-preference':
            assert not page.locator('.pv-edge-fx,.pv-spider-rest,[data-edge-motion]').count()
            page.emulate_media(reduced_motion='reduce')
        page.reload()
        page.locator(PET).wait_for()
        assert not dialog.count()
        if path == 'dashboard':
            page.locator('.dash-filters').wait_for()
            assert not page.locator('.dash-heading').count()
            open_guide(page)
            tap(page, '#guide-confirm')
            page.locator(PET).wait_for()
        open_menu(page)
        tap(page, RAIL+' [data-menu="live-chat"]')
        page.wait_for_url('**/#/live-chat')
        assert not dialog.count()
        other = page.context.new_page()
        other.goto(SITE+'/#/dashboard')
        other.locator(PET).wait_for(timeout=5000)
        assert not other.locator(GUIDE).count()
        other.close()
        page.bring_to_front()
        assert not dialog.count()

        open_menu(page)
        tap(page, RAIL+' .pv-rail-profile')
        page.locator('#portal-settings').get_by_role('button',name='Keluar').click()
        page.wait_for_url('**/#/')
        assert session['user'] is None
        page.goto(SITE+'/#/login')
        sign_in(page, role)
        assert_signed_in(page, role)
        open_guide(page)
        # A manually opened guide must also stay closed after refresh.
        page.reload()
        page.locator(PET).wait_for()
        assert not dialog.count()

        # Simulate waking past the daily cutoff, then sign in again.
        session.update(serverTime=1797786000000,sessionExpiresAt=1797786060000)
        page.reload()
        page.locator(PET).wait_for()
        session['user'] = None
        page.evaluate('''()=>{
          const start=Date.now()
          Date.now=()=>start+60001
          window.dispatchEvent(new Event('pageshow'))
        }''')
        page.locator('.partner-login').wait_for()
        assert not dialog.count()
        session.pop('sessionExpiresAt')
        sign_in(page, role)
        assert_signed_in(page, role)
        assert not errors, errors
        print('PASS manual-only guide, login, navigation, tabs, refresh, logout, expiry, relogin',role,width,height,flush=True)
    finally:
        page.context.close()


def access(browser):
    page, errors = setup(browser, 'vendor', 390, 844, start_logged_out=True, route_name='login')
    try:
        page.locator('.partner-login').wait_for()
        session = auth_routes(page,'vendor')
        assert not page.locator(GUIDE).count()
        page.route('**/api/login', lambda r:r.fulfill(status=401,json={'error':'Test failure'}),times=1)
        sign_in(page,'vendor')
        page.locator('.login-error').wait_for()
        assert not page.locator(GUIDE).count()
        session['passwordChangeRequired']=True
        page.route('**/api/login', lambda r:r.fulfill(json={'passwordChangeRequired':True}),times=1)
        sign_in(page,'vendor')
        page.locator('input[name=confirmation]').wait_for()
        assert not page.locator(GUIDE).count()
        def finish(route):
            session.update(user=dict(id='qa-vendor',name='QA vendor',role='vendor'),passwordChangeRequired=False)
            route.fulfill(json={'user':session['user']})
        page.route('**/api/change-password',finish)
        for field in ('password','confirmation'):
            page.locator('input[name='+field+']').fill('fixture-password')
        tap(page,'.login-form .login-primary')
        assert_signed_in(page, 'vendor')
        page.reload()
        page.locator(RAIL).wait_for()
        assert not page.locator(PET).is_visible()
        assert not page.locator(GUIDE).count()
        assert not errors, errors
        print('PASS guest, failed login, required password change and completion',flush=True)
    finally:
        page.context.close()


def registration(browser):
    page, errors = setup(browser, 'vendor', 390, 844, start_logged_out=True, route_name='login')
    try:
        page.locator('.partner-login').wait_for()
        session = auth_routes(page, 'vendor')
        page.route('**/views/features*', lambda r:r.fulfill(content_type='text/html',body='<button>Register</button>'))
        page.locator('a[href="#/register"]').click()
        frame = page.frame_locator('iframe[title="Fitur portal"]')
        frame.locator('button').wait_for()
        session['user'] = dict(id='qa-vendor',name='QA vendor',role='vendor')
        frame.locator('button').evaluate('()=>parent.postMessage({signedIn:true}, location.origin)')
        assert_signed_in(page, 'vendor')
        page.reload()
        page.locator(RAIL).wait_for()
        assert not page.locator(PET).is_visible()
        assert not page.locator(GUIDE).count() and not errors, errors
        print('PASS auto-login after registration',flush=True)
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
        registration(b)
        b.close()
