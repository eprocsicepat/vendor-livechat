"""Run after build:ui with Python Playwright. Uses sidebar.py's offline portal and mock sessions."""
import os
import time
from playwright.sync_api import sync_playwright
from sidebar import setup, tap, open_menu, RAIL, MENUS

PANEL = {
    'dashboard': '[aria-label="Filter Periodik Dashboard"]',
    'reverse-auction': 'div:has(>section.no-print+main) > section',
    'timeline': '.timeline .card',
    'workspace': '.portal-topics .topic-tools',
    'live-chat': 'div.grid:has(>aside+section) > aside',
    'saving': 'section[aria-labelledby="saving-title"] > div.bg-white',
    'projects': '#app .crystal-stat',
    'notifications': '#stage-settings',
    'announcement': 'dialog[open]',
    'users': '#app .users-toolbar',
    'categories': '#app .section-head',
    'barang': 'main:has(>div>section.bg-white) section.bg-white',
    'alamat': 'main:has(>div>section.bg-white) section.bg-white',
}
FRAMES = {'timeline','projects','notifications','announcement','users','categories'}
KPI = '[aria-label="Ringkasan KPI Pengadaan"] > button'


def plain_background(p):
    assert p.evaluate("""() => {
      const body = getComputedStyle(document.body)
      return body.backgroundImage === 'none'
        && body.backgroundColor !== 'rgba(0, 0, 0, 0)'
        && getComputedStyle(document.body, '::before').backgroundImage === 'none'
        && !performance.getEntriesByType('resource').some(
          entry => /langit-sicepat-4k|sky-half/.test(entry.name))
    }"""), p.url


def glass(target, selector, *, blur=True):
    card = target.locator(selector).first
    card.wait_for()
    props = card.evaluate("""e=>{
      const s=getComputedStyle(e), r=e.getBoundingClientRect()
      return [s.backgroundImage,s.boxShadow,s.backdropFilter,r.x,r.right,innerWidth]
    }""")
    image, shadow, filter_, left, right, width = props
    assert 'linear-gradient' in image and shadow != 'none', (selector,props)
    assert not blur or 'blur(' in filter_, (selector,props)
    assert left >= -1 and right <= width + 1, (selector,props)


def fixtures(p):
    now = int(time.time()*1000)
    auction = dict(id='qa',reference='RFQ-001',title='Pengadaan alat kantor',status='live',
                   deadline=now+3600000,rfq_version=1,currency='IDR',bid_count=0,vendor_count=2,specification='QA')
    topic = dict(topic_id='t1',topic_title='Informasi vendor',topic_description='Pengiriman',
                 topic_status='open',project_name='QA',project_id='p1',project_status='open',
                 last_activity=now,can_read=True)
    p.route('**/api/public/auctions*',lambda r:r.fulfill(json=dict(auctions=[auction])))
    p.route('**/api/auctions*',lambda r:r.fulfill(json=dict(auctions=[auction],vendors=[],
            user=dict(id='qa-admin',role='admin'),serverTime=now,selectedDetail=None)))
    p.route('**/api/workspace/topics*',lambda r:r.fulfill(json=dict(topics=[topic],total_unread=0)))
    p.route('**/api/timeline-updates*',lambda r:r.fulfill(json=dict(revision=1,canEdit=False,
            updates=[dict(date='2026-12-01',title='Pengadaan',description='Informasi pengadaan')])))


def summary(browser):
    p,errors = setup(browser,'admin',1366,900)
    try:
        fixtures(p)
        p.route('**/api/auctions/qa/summary-pdf*',lambda r:r.fulfill(content_type='text/html',body='QA'))
        p.evaluate("location.hash='/reverse-auction'")
        p.locator('section.no-print button').filter(has_text='RFQ-001').first.click()
        actions=p.locator('.rfq-summary-actions button')
        actions.first.wait_for()
        assert actions.count()==2
        # The selected RFQ has a separate title and ranking heading, absent from the list.
        title=p.locator('section.no-print + main h2').first
        rank=p.get_by_text('Peringkat Penawaran',exact=True).first
        for heading in (title,rank):
            heading.wait_for()
            assert heading.evaluate("""e=>{
              const s=getComputedStyle(e)
              return s.fontSize==='13px' && Number(s.fontWeight)>=600
            }""")
        assert actions.evaluate_all("""buttons=>buttons.every(b=>{
          const s=getComputedStyle(b)
          return s.backgroundColor==='rgb(255, 255, 255)' && s.color==='rgb(0, 0, 0)'
        })""")
        actions.first.click()
        dialog=p.locator('#rfq-summary[open]')
        dialog.wait_for()
        for w,h in [(1366,900),(768,1024),(390,844),(844,390),(320,568)]:
            p.set_viewport_size(dict(width=w,height=h))
            assert dialog.evaluate("""d=>{
              const box=d.getBoundingClientRect(),f=d.querySelector('iframe').getBoundingClientRect()
              return d.matches(':modal') && box.x===0 && box.y===0 &&
                box.width===innerWidth && box.height===innerHeight && f.width===innerWidth &&
                f.height>innerHeight/2 && d.scrollWidth<=d.clientWidth+1 &&
                [...d.querySelectorAll('button')].every(b=>{
                  const r=b.getBoundingClientRect()
                  return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth
                })
            }"""),(w,h)
        p.keyboard.press('Escape')
        dialog.wait_for(state='hidden')
        assert not errors,errors
        print('PASS fullscreen RFQ summary',flush=True)
    finally:
        p.context.close()


def public(browser,w,h):
    p,errors = setup(browser,'guest',w,h)
    try:
        fixtures(p)
        glass(p,'.partner-form')
        plain_background(p)
        p.locator('.partner-form input').first.fill('qa')
        p.evaluate("location.hash='/'")
        glass(p,'div:has(>main>section[aria-label="Pengadaan aktif"]) article')
        plain_background(p)
        p.locator('div:has(>main>section[aria-label="Pengadaan aktif"]) article a').first.click()
        glass(p,'.partner-form')
        assert not errors, errors
        print('PASS login and public RFQ',w,flush=True)
    finally:
        p.context.close()


def routes(browser,w,h):
    p,errors = setup(browser,'admin',w,h)
    try:
        fixtures(p)
        plain_background(p)
        assert set(PANEL) == set(MENUS['admin'])
        family=p.locator(RAIL).evaluate("r=>getComputedStyle(r).fontFamily")
        for key,selector in PANEL.items():
            open_menu(p)
            tap(p,RAIL+' [data-menu="'+key+'"]')
            p.wait_for_function("v=>location.hash==='#/'+v",arg=key)
            target = p.frame_locator('#root main iframe') if key in FRAMES else p
            glass(target,selector)
            # Check the actual document for embedded pages, not just the parent.
            mismatches=target.locator(selector).first.evaluate("""(panel,family)=>{
              const css=el=>el.ownerDocument.defaultView.getComputedStyle(el)
              const fields=[...panel.querySelectorAll('label,button,input,textarea,select,th,td')]
              return fields.filter(el=>el.getClientRects().length && !el.matches('[aria-hidden=true],.bi,.icon') &&
                (css(el).fontFamily!==family || css(el).fontSize!=='13px')
              ).map(el=>[el.tagName,el.className,css(el).fontFamily,css(el).fontSize]).slice(0,3)
            }""",family)
            assert not mismatches,(key,mismatches)
            if key == 'dashboard':
                assert p.locator(KPI).count() == 4
                glass(p,KPI)
                p.locator(KPI).first.click()
                active = p.locator(KPI+'[aria-expanded=true]').first
                active.wait_for()
                assert active.evaluate('e=>getComputedStyle(e).backgroundImage') != p.locator(KPI).last.evaluate('e=>getComputedStyle(e).backgroundImage')
                glass(p,'[aria-label="Panel Rincian KPI"]')
                p.locator('button[aria-pressed]').nth(1).click()
                assert p.locator('#dash-start-date').input_value()
                p.get_by_text('Reset Filter',exact=True).click()
                assert not p.locator('#dash-start-date').input_value()
            elif key == 'reverse-auction':
                glass(p,'div:has(>section.no-print+main)>section>div:last-child>button',blur=False)
                p.locator('[title="Semua RFQ ditutup"]').click()
                popup = p.locator('[aria-label="Filter RFQ ditutup"]')
                popup.locator('input').first.check()
                p.keyboard.press('Escape')
                popup.wait_for(state='hidden')
                p.locator('div:has(>section.no-print+main)>section button').filter(has_text='Buat Sesi').first.click()
                glass(p,'div:has(>section.no-print+main) main>div:has(>form)')
                p.locator('[aria-label="Tutup form"]').click()
            elif key == 'workspace':
                glass(p,'div:has(>section:not(.no-print)+main)>section>div:last-child>button',blur=False)
            elif key == 'timeline':
                heading=target.locator('.hero h1').first
                heading.wait_for()
                assert heading.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
            elif key == 'notifications':
                target.locator('#stage-settings [data-setting="notification-help"]').click()
                modal=target.locator('#modal-root .modal')
                modal.wait_for()
                assert modal.evaluate("""(e,font)=>[...e.querySelectorAll('h2,button,p')].every(node=>{
                    const c=getComputedStyle(node)
                    return c.fontFamily===font && c.fontSize==='13px'
                })""",family)
                p.keyboard.press('Escape')
                modal.wait_for(state='hidden')
            elif key == 'saving':
                glass(p,'section[aria-labelledby="saving-title"]>section>div.bg-white')
                p.locator('section[aria-labelledby="saving-title"] details summary').click()
                assert p.locator('section[aria-labelledby="saving-title"] details[open]').count()
            elif key == 'barang':
                p.get_by_text('Tambah Barang',exact=True).first.click()
                glass(p,'.fixed.inset-0>.bg-white')
                p.locator('[aria-label="Tutup modal barang"]').click()
            assert not errors, (key,errors)
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), key
        print('PASS glass and controls on 13 pages',w,h,flush=True)
        p.evaluate("localStorage.setItem('vdp-theme','dark'); location.hash='/dashboard'")
        p.reload()
        glass(p,KPI)
        assert p.locator('html').get_attribute('data-portal-theme') == 'light'
        p.evaluate("location.hash='/notifications'")
        controls=p.frame_locator('#root main iframe')
        controls.locator('#stage-settings [data-setting=theme]').click()
        p.wait_for_function("()=>document.documentElement.dataset.portalTheme==='dark'")
        assert p.evaluate("localStorage.getItem('vdp-theme:v2:qa-admin')") == 'dark'
        p.evaluate("location.hash='/dashboard'")
        p.reload()
        glass(p,KPI)
        plain_background(p)
        assert p.locator(KPI+' > span:nth-child(2)').first.evaluate('e=>getComputedStyle(e).color') == 'rgb(244, 248, 255)'
        p.evaluate("location.hash='/timeline'")
        frame = p.frame_locator('iframe[title="Update Pengadaan"]')
        glass(frame,'.timeline .card')
        frame.locator('html[data-theme=dark] .timeline .card').first.wait_for()
        p.evaluate("location.hash='/dashboard'")
        glass(p,KPI)
        cdp = p.context.new_cdp_session(p)
        cdp.send('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-transparency','value':'reduce'}]})
        assert p.locator(KPI).first.evaluate('e=>getComputedStyle(e).backdropFilter') == 'none'
        p.emulate_media(media='print')
        assert p.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--spm-pane')")== ''
        assert not errors,errors
        print('PASS dark, reduced transparency and print',w,flush=True)
    except Exception:
        print('FAIL',w,p.url,errors,flush=True)
        raise
    finally:
        p.context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        for width,height in [(360,740),(1366,900)]:
            public(browser,width,height)
            routes(browser,width,height)
        summary(browser)
        browser.close()
