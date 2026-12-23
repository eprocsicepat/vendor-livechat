"""Run with python tests/sidebar.py after VITE_SI_GESIT=1 npm run build:ui.
Requires Playwright for Python and Chromium. No live requests or real accounts.
"""
import os, sys, time, mimetypes
from urllib.parse import urlsplit
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
SITE = 'http://127.0.0.1:8810'
RAIL = '.pv-rail:not([aria-hidden])'
HANDLE = RAIL+' .pv-rail-brand'
PUBLIC = ['dashboard','reverse-auction','timeline','workspace','live-chat']
MENUS = {
 'vendor': PUBLIC+['notifications'],
 'procurement': PUBLIC+['saving','notifications','users','barang','alamat'],
 'admin': PUBLIC+['saving','projects','notifications','announcement','users','categories','barang','alamat'],
}
def setup(browser, role, w, h, motion='reduce', touch_desktop=False, *, start_logged_out=False, route_name=None):
    ctx=browser.new_context(viewport={'width':w,'height':h},is_mobile=w<993,has_touch=w<993 or touch_desktop,
                            reduced_motion=motion, service_workers='block')
    person={'role':role,'name':'QA '+role,'id':'qa-'+role} if role!='guest' else None
    def route(r):
        url=urlsplit(r.request.url)
        if url.hostname!='127.0.0.1': return r.abort()
        path=url.path
        if path=='/api/session' and start_logged_out:
            return r.fulfill(json={'user':None,'localChallenge':True})
        if path.startswith('/api/'):
            data={'user':person,'viewer':person,'people':[],'auctions':[],'selectedDetail':None,'unread':7,
                  'vendors':[],'serverTime':int(time.time()*1000),'topics':[],'conversations':[],'conversation':None,
                  'activity':[],'records':[],'messages':[],'projects':[],'announcements':[],'users':[],
                  'notifications':[],'categories':[],'creatorOptions':[],'summary':[],'groups':[],'hasMore':False,
                  'data':[],'meta':{},'totalUnread':0}
            if 'mode=summary' in url.query:
                data['data']={'count':0,'values':[],'vendors':[],'delivery':{'PASS':0,'FAIL':0}}
            return r.fulfill(json=data)
        name=path.lstrip('/') or 'index.html'
        if name=='views/features':name+='.html'
        if '..' in Path(name).parts: return r.abort()
        for base in ('ui/dist','assets'):
            file=ROOT/base/name
            if file.is_file():return r.fulfill(path=file,content_type=mimetypes.guess_type(name)[0] or 'application/octet-stream')
        return r.fulfill(status=404,body='')
    ctx.route('**/*',route)
    ctx.route_web_socket('**/*',lambda sock:None)
    p=ctx.new_page()
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.set_default_timeout(4500)
    p.goto(SITE+'/#/'+(route_name or ('login' if role=='guest' else 'dashboard')),wait_until='domcontentloaded')
    if role!='guest' and not start_logged_out:
        p.locator(HANDLE).wait_for(timeout=15000)
        p.locator('sicepat-pet').wait_for(state='attached',timeout=15000)
        p.evaluate('document.fonts.ready')
    return p,errors

def tap(p,sel):
    if p.viewport_size['width']<993: p.locator(sel).tap()
    else:p.locator(sel).click()

def open_menu(p):
    if p.locator(RAIL).get_attribute('data-pv-menu')!='open':
        tap(p,HANDLE)
    p.locator(RAIL+'[data-pv-menu=open] .pv-section').wait_for()


def check(p,role,opened):
    desktop=p.viewport_size['width']>=768
    mode='open' if opened else ('mini' if desktop else 'closed')
    inset=(236 if opened else 68) if desktop else 0
    p.locator(RAIL+'[data-pv-menu="'+mode+'"]').wait_for(state='attached')
    # The main page follows the width transition only in desktop mode.
    p.wait_for_function("""width=>{
      const main=document.querySelector('#root .portal-settings + *')
      return main && main.tagName!=='P' && Math.abs(main.getBoundingClientRect().left-width)<=1
    }""",arg=inset)
    status=p.locator(RAIL).evaluate("""rail=>{
      const root=document.querySelector('#root'), main=root.querySelector('.portal-settings + *')
      const m=main.getBoundingClientRect(), r=rail.getBoundingClientRect()
      const handle=rail.querySelector('.pv-rail-brand').getBoundingClientRect()
      const links=[...rail.querySelectorAll('[data-menu]:not([hidden])')]
      const labels=links.filter(b=>{
        const l=b.querySelector('.pv-rail-name'), a=l.getBoundingClientRect(), c=b.getBoundingClientRect()
        return !a.width||!a.height||a.left<c.left-1||a.right>c.right+1||a.bottom>c.bottom+1||
          a.top<c.top-1||l.scrollWidth>l.clientWidth+1||getComputedStyle(l).fontSize!=='13px'
      }).map(b=>b.dataset.menu)
      const within=a=>a.x>=-1&&a.y>=-1&&a.right<=innerWidth+1&&a.bottom<=innerHeight+1
      return {main:[m.x,m.y,m.width,m.height],w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,
        rail:[r.x,r.y,r.width,r.height],handle:[handle.x,handle.y,handle.width,handle.height],
        fit:within(r),buttonFits:within(handle),inert:root.inert,
        shade:!!document.querySelector('.rail-shade')?.getClientRects().length,
        labels, keys:links.map(b=>b.dataset.menu),
        icons:links.every(b=>{
          const icon=b.querySelector('svg').getBoundingClientRect()
          return icon.width===16 && icon.height===16
        }),
        titles:links.every(b=>!!b.title),frame:main.querySelector('iframe')?.getBoundingClientRect().height}
    }""")
    assert status['buttonFits'],status
    if desktop or opened:
        assert p.locator(RAIL).evaluate("""r=>{
          const css=getComputedStyle(r)
          return css.borderTopRightRadius==='22px' && css.borderBottomRightRadius==='22px'
        }""")
    assert status['inert']==status['shade']==(opened and not desktop),status
    assert sorted(status['keys'])==sorted(MENUS[role]),status
    assert not p.locator('.pv-edge-fx,.pv-spider-rest,[data-edge-motion],sicepat-pet[data-spm-edge]').count()
    x,y,w,h=status['main']
    assert abs(x-inset)<=1 and abs(y)<=1 and abs(w+inset-status['w'])<=1 and h>=status['h']-1,status
    assert status['sw']<=status['w']+1,status
    if status.get('frame'):assert abs(status['frame']-status['h'])<=1,status
    if desktop or opened:
        left,top,width,height=status['rail']
        target=inset if desktop else min(252,status['w']-32)
        assert status['fit'] and abs(width-target)<=1 and abs(left)<=1 and abs(top)<=1,status
        assert abs(height-status['h'])<=1 and status['icons'],status
    if opened:
        assert not status['labels'],status
        mark=p.locator(RAIL+' .pv-wordmark')
        mark.evaluate('img=>img.decode()')
        assert mark.is_visible() and mark.get_attribute('src')=='/media/sicepat-header-dark.png'
        style=p.locator(RAIL).evaluate("""r=>{
          const group=r.querySelector('.pv-menu-group'), head=r.querySelector('.pv-section')
          const active=group.querySelector('[aria-current=page]')
          return [head.innerText.includes('Menu utama'),getComputedStyle(head).fontSize,
                  getComputedStyle(group.querySelector('.pv-rail-badge')).fontSize,
                  getComputedStyle(group).rowGap,getComputedStyle(group).borderRadius,
                  getComputedStyle(r).backgroundImage.includes('linear-gradient'),
                  !!active && getComputedStyle(active).backgroundColor!=='rgba(0, 0, 0, 0)']
        }""")
        assert style==[True,'13px','13px','2px','16px',True,True],style
    elif desktop:
        assert status['titles'],status
        assert p.locator(HANDLE+' .pv-logo').evaluate("""e=>{
          const logo=e.getBoundingClientRect()
          return logo.width===16 && logo.height===16 && getComputedStyle(e).backgroundImage.includes('spm-white')
        }""")
        assert not p.locator(RAIL+' .pv-section').is_visible()
    else:
        left,top,width,height=status['handle']
        assert left<=32 and top>=status['h']-80 and width==height==44,status
        assert not p.locator(RAIL+' [data-menu="dashboard"]').is_visible()
    return status['main']


def sweep(browser,role,w,h):
    p,errors=setup(browser,role,w,h)
    desktop=w>=768
    try:
        check(p,role,desktop)
        open_menu(p)
        group=p.locator(RAIL+' .pv-menu-group')
        for show in (False,True):
            tap(p,RAIL+' .pv-section')
            group.wait_for(state='visible' if show else 'hidden')
            assert p.locator(RAIL+' .pv-section').get_attribute('aria-expanded')==str(show).lower()
        for key in MENUS[role]:
            open_menu(p)
            check(p,role,True)
            selector=RAIL+' [data-menu="'+key+'"]'
            tap(p,selector)
            p.wait_for_function("key=>location.hash==='#/'+key",arg=key)
            p.locator(selector+'[aria-current=page]').wait_for(state='attached')
            if key in ['timeline','projects','notifications','announcement','users','categories']:
                p.locator('#root main iframe').wait_for()
            check(p,role,desktop)
            assert not errors,(key,errors[:3])
        open_menu(p)
        # On mobile the rail becomes the round launcher while settings is open.
        style=p.locator(RAIL).evaluate("""r=>{
          const s=getComputedStyle(r)
          return [s.backgroundImage,s.borderRadius,s.fontFamily,r.offsetWidth]
        }""")
        tap(p,RAIL+' .pv-rail-profile')
        drawer=p.locator('#portal-settings[open]')
        drawer.wait_for()
        for route, label in [('live-chat','Live Chat'), ('notifications','Notifikasi')]:
            assert p.locator(RAIL+' [data-menu="'+route+'"]:not([hidden])').count()==1
            assert label not in drawer.locator('.settings-tile > span:first-of-type').evaluate_all(
                "rows=>rows.map(e=>e.firstChild.textContent.trim())")
        assert drawer.evaluate("""(d,rail)=>{
          const row=getComputedStyle(d.querySelector('.settings-tile'))
          const panel=getComputedStyle(d)
          const group=getComputedStyle(d.querySelector('.settings-list'))
          return d.matches(':modal') && panel.backgroundImage===rail[0] &&
            panel.backgroundImage.includes('linear-gradient') && panel.borderRadius===rail[1] && d.offsetWidth===rail[3] &&
            row.fontFamily===rail[2] && row.fontSize==='13px' && group.rowGap==='2px' &&
            row.backgroundImage==='none' && d.scrollWidth<=d.clientWidth+1
        }""",style)
        drawer.locator('.pv-snow').wait_for()
        drawer.locator('input[type=search]').fill('privasi')
        drawer.get_by_role('button',name='Privasi Status Online').click()
        drawer.locator('.settings-detail').get_by_text('Status online',exact=True).wait_for()
        assert not drawer.locator('.settings-detail input[type=checkbox]').count()
        p.keyboard.press('Escape')
        search=drawer.locator('input[type=search]')
        search.fill('')
        for item in ['Akun','Pintasan keyboard','Bantuan dan masukan']:
            drawer.get_by_role('button',name=item).first.click()
            drawer.locator('.settings-detail').wait_for()
            assert drawer.get_by_role('button',name='Kembali').evaluate('b=>document.activeElement===b')
            p.keyboard.press('Escape')
            search.wait_for()
        p.keyboard.press('Escape')
        p.locator('dialog[open]').wait_for(state='hidden')
        check(p,role,desktop)
        print('PASS',role,w,h,len(MENUS[role]),'routes + profile',flush=True)
    except Exception:
        print('FAIL',role,w,p.url,errors[:3],flush=True)
        raise
    finally:p.context.close()


def touch_desktop(b):
    p,errors=setup(b,'admin',1225,840,'no-preference',touch_desktop=True)
    try:
        check(p,'admin',True)
        p.locator(HANDLE).tap()
        check(p,'admin',False)
        tap(p,RAIL+' [data-menu="users"]')
        p.wait_for_url('**/#/users')
        frame=p.frame_locator('iframe[title="Fitur portal"]')
        field=frame.locator('#user-search')
        field.wait_for()
        check(p,'admin',False)
        # A persistent sidebar must not trap focus or reload the current page.
        field.fill('QA Vendor')
        p.locator(HANDLE).tap()
        check(p,'admin',True)
        assert field.input_value()=='QA Vendor'
        field.tap()
        assert field.evaluate('e=>e.ownerDocument.activeElement===e')
        check(p,'admin',True)
        p.locator(HANDLE).focus()
        p.keyboard.press('Enter')
        check(p,'admin',False)
        p.keyboard.press('Enter')
        check(p,'admin',True)
        assert not errors,errors
        print('PASS persistent sidebar, touch, keyboard, iframe state',flush=True)
    finally:p.context.close()


def switches(b):
    p,errors=setup(b,'admin',767,640)
    try:
        main=check(p,'admin',False)
        for action in ('escape','outside','button'):
            open_menu(p)
            assert check(p,'admin',True)==main
            if action=='escape':p.keyboard.press('Escape')
            elif action=='outside':p.touchscreen.tap(480,250)
            else:tap(p,HANDLE)
            assert check(p,'admin',False)==main
        # Resize while the overlay is active. Never leave the page inert on desktop.
        open_menu(p)
        p.set_viewport_size({'width':768,'height':640})
        check(p,'admin',True)
        tap(p,HANDLE)
        check(p,'admin',False)
        p.set_viewport_size({'width':390,'height':844})
        check(p,'admin',False)
        assert not errors,errors
        print('PASS mobile drawer dismissal and 768px breakpoint',flush=True)
    finally:p.context.close()
    p,errors=setup(b,'guest',390,844)
    try:
        p.locator('input').first.wait_for()
        assert not p.locator(HANDLE).is_visible()
        assert not p.locator('#root.spm-view,.pv-edge-fx,.pv-spider-rest').count()
        assert not errors,errors
        print('PASS login',flush=True)
    finally:p.context.close()


def pinch_zoom(b):
    for w,h in [(390,844),(640,360),(320,568)]:
        p,errors=setup(b,'admin',w,h)
        try:
            open_menu(p)
            cdp=p.context.new_cdp_session(p)
            for factor in ((1.25,1.5,2,1) if h>=568 else (1.25,1.5,1)):
                cdp.send('Emulation.setPageScaleFactor',{'pageScaleFactor':factor})
                p.wait_for_function("""scale=>{
                  const r=document.querySelector('.pv-rail').getBoundingClientRect()
                  const v=visualViewport
                  return Math.abs(v.scale-scale)<.01 && Math.abs(r.width-Math.min(252,v.width-32))<=1 &&
                    r.left>=v.offsetLeft-1 && r.bottom<=v.offsetTop+v.height+1
                }""",arg=factor)
                # Scroll the last link into view without changing the underlying document.
                assert p.locator(RAIL).evaluate("""rail=>{
                  const nav=rail.querySelector('nav'), last=rail.querySelector('[data-menu="alamat"]')
                  nav.scrollTop=nav.scrollHeight
                  const a=last.getBoundingClientRect(),v=nav.getBoundingClientRect()
                  nav.scrollTop=0
                  return a.top>=v.top-1 && a.bottom<=v.bottom+1 && a.width>0 &&
                    getComputedStyle(last.querySelector('.pv-rail-name')).fontSize==='13px'
                }"""),(w,h,factor)
            tap(p,RAIL+' [data-menu="projects"]')
            p.wait_for_url('**/#/projects')
            check(p,'admin',False)
            assert not errors,errors
            print('PASS mobile zoom and drawer scrolling',w,h,flush=True)
        finally:p.context.close()


def timing(b):
    p,errors=setup(b,'admin',1366,760,'no-preference')
    try:
        check(p,'admin',True)
        p.clock.install()
        for expanded in (True,False):
            if not expanded:tap(p,HANDLE)
            p.clock.fast_forward(31000)
            check(p,'admin',expanded)
        assert not errors,errors
        print('PASS manual choice preserved beyond the old idle timeout',flush=True)
    finally:p.context.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        if 'time' in sys.argv:timing(b)
        elif 'overlay' in sys.argv:touch_desktop(b)
        elif 'zoom' in sys.argv:pinch_zoom(b)
        elif 'switch' in sys.argv:switches(b)
        else:
            for role,w,h in [('admin',390,844),('vendor',360,640),('procurement',375,667),('admin',320,568),
                             ('admin',740,360),('admin',1366,900),('vendor',1024,768),('procurement',1225,840)]:
                sweep(b,role,w,h)
            switches(b)
            touch_desktop(b)
            pinch_zoom(b)
            timing(b)
        b.close()
