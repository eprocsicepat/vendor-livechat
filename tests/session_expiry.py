"""Use the offline sidebar fixtures to exercise daily expiration without any live accounts."""
from playwright.sync_api import sync_playwright
import os
from sidebar import setup, HANDLE


def exercise(browser, role, width, height, wake=False, renewed=False):
    page, errors = setup(browser, role, width, height)
    try:
        calls = []
        person = {'id':'qa-'+role,'name':'QA','role':role}
        def session(route):
            # Deliberately use an arbitrary server date, independent of device time.
            now = 1797786060000
            first = not calls
            calls.append('session')
            user = person if first or renewed else None
            route.fulfill(json={'user':user,'serverTime':now,
                'sessionExpiresAt':now + (86400000 if wake or not first else 1500) if user else None})
        writes=[]
        page.route('**/api/session', session)
        page.on('request', lambda req: writes.append(req.url) if '/api/logout' in req.url else None)
        page.goto('http://127.0.0.1:8810/#/live-chat')
        page.reload(wait_until='domcontentloaded')
        page.locator(HANDLE).wait_for()
        if wake:
            page.evaluate("""()=>{
              const start=Date.now()
              Date.now=()=>start+86400001
              window.dispatchEvent(new Event('pageshow'))
            }""")
        page.wait_for_function('()=>performance.getEntriesByType("navigation").length>0')
        if renewed:
            page.wait_for_url('**/#/dashboard')
            page.locator(HANDLE).wait_for()
            assert not page.locator('.partner-login').count()
        else:
            page.locator('.partner-login').wait_for()
            assert page.url.endswith('/#/login') and not page.locator(HANDLE).is_visible()
        assert len(calls)==2 and not writes and not errors,(calls,writes,errors)
        print('PASS expiry',role,'wake',wake,'new session',renewed,flush=True)
    finally:
        page.context.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        exercise(browser,'vendor',390,844)
        exercise(browser,'admin',1366,900,True)
        exercise(browser,'procurement',740,360,True,True)
        browser.close()
