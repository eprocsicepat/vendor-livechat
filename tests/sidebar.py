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
        p.locator('sicepat-pet[data-spm-edge]').wait_for()
        p.evaluate('document.fonts.ready')
    return p,errors

def tap(p,sel):
    if p.viewport_size['width']<993: p.locator(sel).tap()
    else:p.locator(sel).click()
def check(p,role,opened):
    p.wait_for_function("""() => !!document.querySelector('#root .portal-settings + *')""")
    status=p.evaluate("""() => {
      const rail=document.querySelector('.pv-rail:not([aria-hidden])')
      const main=document.querySelector('#root .portal-settings + *'), pet=document.querySelector('sicepat-pet')
      const m=main.getBoundingClientRect(), r=rail.getBoundingClientRect(), t=pet.getBoundingClientRect()
      const opened=rail.dataset.pvMenu==='open'
      const labels=[...rail.querySelectorAll('nav button:not([hidden])')].filter(b=>{
        const l=b.querySelector('.pv-rail-name'),a=l.getBoundingClientRect(),c=b.getBoundingClientRect()
        return !a.width||!a.height||a.left<c.left-1||a.right>c.right+1||a.bottom>c.bottom+1||a.top<c.top-1||l.scrollWidth>l.clientWidth+1
      }).map(b=>b.innerText)
      return {opened, main:[m.x,m.y,m.width,m.height],w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,
        fit:r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
        overlap:r.left<t.right&&t.left<r.right&&r.top<t.bottom&&t.top<r.bottom,pet:t.width,rail:r.width,
        inert:document.querySelector('#root').inert,labels:opened?labels:[],
        keys:[...rail.querySelectorAll('[data-menu]:not([hidden])')].map(t=>t.dataset.menu),
        frame:main.querySelector('iframe')?.getBoundingClientRect().height}
    }""")
    assert status['opened']==opened,status
    assert status['fit'] and not status['overlap'] and status['rail']>0,status
    assert not status['labels'],status
    assert set(status['keys'])==set(MENUS[role]),status
    x,y,w,h=status['main']
    assert abs(x)<=1 and abs(y)<=1 and abs(w-status['w'])<=1 and h>=status['h']-1,status
    assert status['inert']==opened,status
    if opened:
        style=p.locator(RAIL).evaluate("""r=>{
          const group=r.querySelector('.pv-menu-group'), head=r.querySelector('.pv-section')
          const row=group.querySelector('button:not([hidden])')
          const active=group.querySelector('[aria-current=page]')
          return [r.offsetWidth,head.innerText.trim(),getComputedStyle(head).fontSize,
                  getComputedStyle(row.querySelector('.pv-rail-name')).fontSize,
                  row.querySelector('svg').getBoundingClientRect().width,
                  getComputedStyle(group.querySelector('.pv-rail-badge')).fontSize,
                  getComputedStyle(group).rowGap,getComputedStyle(group).borderRadius,
                  getComputedStyle(r).backgroundImage.includes('linear-gradient'),
                  !!active && getComputedStyle(active).backgroundColor!=='rgba(0, 0, 0, 0)']
        }""")
        assert style==[228,'Vendor Livechat','13px','13px',16,'10px','2px','16px',True,True],style
    assert status['sw']<=status['w']+1,status
    if status.get('frame'):assert abs(status['frame']-status['h'])<=1,status
    return status['main']

def sweep(browser,role,w,h):
    p,errors=setup(browser,role,w,h)
    try:
        assert not p.locator(RAIL+'[data-floating]').count()
        for key in MENUS[role]:
            before=check(p,role,False)
            tap(p,HANDLE)
            after=check(p,role,True)
            assert before==after,(before,after)
            opened=p.locator(RAIL).bounding_box()
            assert 0<=opened['x']<=32 and 0<=opened['y']<=32,opened
            tap(p,RAIL+' [data-menu="'+key+'"]')
            p.wait_for_function("key=>location.hash==='#/'+key",arg=key)
            p.locator(RAIL+' [data-menu="'+key+'"][aria-current=page]').wait_for(state='attached')
            if key in ['timeline','projects','notifications','announcement','users','categories']:
                p.locator('#root main iframe').wait_for()
            p.wait_for_function("()=>document.querySelector('#root .portal-settings + *')?.tagName!=='P'")
            p.wait_for_timeout(130)
            check(p,role,False)
            closed=p.locator(RAIL+':not([data-floating])').bounding_box()
            assert 0<=closed['x']<=32 and 0<=closed['y']<=32,closed
            assert not errors,(key,errors[:3])
        tap(p,HANDLE)
        tap(p,RAIL+' .pv-rail-profile')
        drawer=p.locator('#portal-settings[open]')
        drawer.wait_for()
        drawer.get_by_role('button',name='Notifikasi',exact=False).filter(has_text='perangkat').wait_for()
        assert drawer.evaluate("""d=>{
          const row=getComputedStyle(d.querySelector('.settings-tile'))
          const panel=getComputedStyle(d)
          return panel.backgroundImage==='none' && panel.backgroundColor==='rgba(0, 0, 0, 0)' &&
            panel.boxShadow==='none' && d.matches(':modal') && row.backgroundImage.includes('gradient') &&
            row.boxShadow!=='none' && d.scrollWidth<=d.clientWidth+1
        }""")
        p.keyboard.press('Escape')
        p.locator('dialog[open]').wait_for(state='hidden')
        check(p,role,False)
        print('PASS',role,w,h,len(MENUS[role]),'routes + profile',flush=True)
    except Exception:
        print('FAIL',role,w,p.url,errors[:3],flush=True)
        raise
    finally:p.context.close()

def touch_desktop(b):
    # A 980 CSS-pixel desktop layout at 80% zoom has 1225 CSS pixels available.
    p,errors=setup(b,'admin',1225,2240,'no-preference',touch_desktop=True)
    rows=[dict(name='Vendor percobaan '+str(i),id='u'+str(i),username='vendor'+str(i),
               role='vendor',status='active',created_at=1797553120000) for i in range(135)]
    p.route('**/api/admin/users*',lambda r:r.fulfill(json=dict(users=rows,vendorTotal=len(rows))))
    frame=p.frame_locator('iframe[title="Fitur portal"]')
    def center(locator):
        r=locator.bounding_box()
        return r['x']+r['width']/2,r['y']+r['height']/2

    def check_open():
        check(p,'admin',True)

    def reading():
        return p.evaluate("""()=>{
          const frame=document.querySelector('iframe[title="Fitur portal"]')
          const d=frame.contentDocument, t=d.querySelector('.user-table')
          const rows=[...t.querySelectorAll('tbody tr')]
          return [frame.getBoundingClientRect().x,frame.clientWidth,d.scrollingElement.scrollTop,
                  t.scrollLeft,rows.findIndex(row=>row.getBoundingClientRect().bottom>0),
                  d.defaultView.getComputedStyle(rows[0]).display]
        }""")

    try:
        p.evaluate("location.hash='/users'")
        table=frame.locator('.user-table')
        table.locator('tbody tr').first.wait_for()
        table.evaluate("el=>el.ownerDocument.fonts.ready")
        field=frame.locator('#user-search')
        handle=p.locator(HANDLE)
        p.touchscreen.tap(*center(handle))
        check_open()
        # Tap over the portion of the search field outside the 228px panel.
        rect=field.bounding_box()
        x=rect['x']+rect['width']-12
        assert x>p.locator(RAIL).bounding_box()['width']
        p.touchscreen.tap(x,center(field)[1])
        check(p,'admin',False)
        assert not field.evaluate('el=>el.ownerDocument.activeElement===el')
        table.evaluate("el=>{el.ownerDocument.scrollingElement.scrollTop=2500; el.scrollLeft=290}")
        before=reading()
        assert before[0:2]==[0,1225] and before[2]>0 and before[3]>0 and before[5]=='table-row',before
        for x in [586,850]:
            p.mouse.move(*center(handle))
            p.mouse.down()
            p.mouse.move(x,1031,steps=6)
            p.mouse.up()
            assert reading()==before
            p.touchscreen.tap(*center(handle))
            p.wait_for_timeout(430)
            assert reading()==before,(before,reading())
            check_open()
            assert reading()==before,(before,reading())
            # Both left and right drawers leave the centre of the page shaded.
            p.touchscreen.tap(610,520)
            p.wait_for_timeout(380)
            check(p,'admin',False)
            assert reading()==before,(before,reading())
        # Desktop zoom 80% -> 100% -> 80% switches between table and cards.
        p.set_viewport_size({'width':980,'height':1792})
        p.wait_for_timeout(300)
        cards=reading()
        assert cards[5]=='grid' and cards[4]==before[4],(before,cards)
        p.set_viewport_size({'width':1225,'height':2240})
        p.wait_for_timeout(300)
        restored=reading()
        assert abs(restored[2]-before[2])<=1 and restored[3:]==before[3:],(before,restored)
        # A second tap after dismissal can use the page normally.
        table.evaluate("el=>{el.ownerDocument.scrollingElement.scrollTop=0}")
        p.touchscreen.tap(*center(field))
        assert field.evaluate('el=>el.ownerDocument.activeElement===el')
        assert not errors,errors
        print('PASS desktop touch overlay, outside tap, unchanged table and scroll',before,flush=True)
    finally:p.context.close()

def pinch_zoom(b):
    for w,h in [(390,844),(844,390),(320,568)]:
        p,errors=setup(b,'admin',w,h)
        cdp=p.context.new_cdp_session(p)
        def scale(value):
            cdp.send('Emulation.setPageScaleFactor',{'pageScaleFactor':value})
            p.wait_for_function('s=>Math.abs(visualViewport.scale-s)<.01',arg=value)
            p.wait_for_timeout(100)
        def page():
            data=p.locator(RAIL).evaluate("""r=>{
              const v=visualViewport, pet=document.querySelector('sicepat-pet').getBoundingClientRect()
              const inside=b=>b.left>=v.offsetLeft-1&&b.top>=v.offsetTop-1&&
                b.right<=v.offsetLeft+v.width+1&&b.bottom<=v.offsetTop+v.height+1
              const nav=r.querySelector('nav'), frame=nav.getBoundingClientRect()
              const buttons=[...r.querySelectorAll('button')].filter(b=>b.getClientRects().length)
              const bad=buttons.filter(b=>{
                if(nav.contains(b))nav.scrollTop+=b.getBoundingClientRect().top-frame.top
                const a=b.getBoundingClientRect(), l=b.querySelector('.pv-rail-name')?.getBoundingClientRect()
                return !inside(a)||(a.left<pet.right&&a.right>pet.left&&a.top<pet.bottom&&a.bottom>pet.top)||
                  (l&&(a.top<frame.top-1||a.bottom>frame.bottom+1||l.top<a.top-1||l.bottom>a.bottom+1||
                    l.left<a.left-1||l.right>a.right+1||getComputedStyle(b).fontSize!=='13px'))
              })
              nav.scrollTop=0
              return {bad:bad.map(b=>b.innerText),pet:inside(pet),keys:buttons.map(b=>b.dataset.menu).filter(Boolean),
                profile:buttons.some(b=>b.classList.contains('pv-rail-profile'))}
            }""")
            assert data['pet'] and data['profile'] and not data['bad'],(w,h,data)
            return set(data['keys'])
        try:
            scale(1.25)
            tap(p,HANDLE)
            for factor in (1.25,1.5,2,3,1.5):
                scale(factor)
                seen=page()
                assert seen==set(MENUS['admin']),(factor,w,h,seen)
            if w==390:
                box=p.locator(RAIL+' [data-menu="projects"]').bounding_box()
                p.touchscreen.tap(box['x']+box['width']-3,box['y']+box['height']/2)
                p.wait_for_function("()=>location.hash==='#/projects'")
                assert p.locator('sicepat-pet[data-spm-edge]').count()==1
            assert not errors,errors
            print('PASS pinch zoom, scrollable menu and separate targets',w,h,flush=True)
        finally:p.context.close()

def timing(b):
    p,errors=setup(b,'admin',390,844,'no-preference')
    handle=p.locator(HANDLE)
    start=handle.bounding_box()
    p.mouse.move(9,start['y']+24)
    p.mouse.down()
    p.mouse.move(160,390,steps=6)
    p.mouse.up()
    assert p.locator(RAIL+'[data-floating]').count()==1
    tap(p,HANDLE)
    p.evaluate("""() => {
      const rail=document.querySelector('.pv-rail:not([aria-hidden])')
      const start=performance.now()
      window.elapsed={}
      new MutationObserver(()=>{
        if(rail.dataset.pvMenu==='icon')elapsed.close??=(performance.now()-start)/1000
        if(!rail.hasAttribute('data-floating') && !elapsed.dock){
          elapsed.dock=(performance.now()-start)/1000
          const handle=rail.querySelector('.pv-rail-brand')
          elapsed.spider=!!(handle.dataset.edgeMotion||handle.querySelector('.pv-spider-rest')?.getClientRects().length)
        }
      }).observe(rail,{attributes:true,attributeFilter:['data-pv-menu','data-floating']})
    }""")
    p.wait_for_function('()=>elapsed.dock',timeout=33000)
    t=p.evaluate('elapsed')
    print('timers',t,errors,flush=True)
    assert 14.6<t['close']<16.2 and 29.6<t['dock']<31.2,t
    assert t['spider'],t
    home=p.locator(RAIL).bounding_box()
    assert abs(home['x'])<=10 and 0<=home['y']<=32,home
    p.locator(HANDLE+'[data-edge-motion]').wait_for(timeout=1500)
    assert not errors,errors
    p.context.close()

def switches(b):
    p,errors=setup(b,'admin',360,640)
    tap(p,HANDLE)
    check(p,'admin',True)
    tap(p,'sicepat-pet .launcher')
    p.locator('sicepat-pet[data-mode=expanded]').wait_for()
    check(p,'admin',False)
    tap(p,HANDLE)
    p.locator('sicepat-pet[data-spm-edge]').wait_for()
    check(p,'admin',True)
    p.keyboard.press('Escape')
    check(p,'admin',False)
    # After the handle receives focus, dragging SiGesit must still follow the pointer.
    p.locator(HANDLE).focus()
    rect=p.locator('sicepat-pet').bounding_box()
    p.mouse.move(rect['x']+12,rect['y']+22)
    p.mouse.down()
    p.mouse.move(165,240,steps=7)
    assert abs(p.locator('sicepat-pet').bounding_box()['x']-153)<4
    p.mouse.up()
    tap(p,HANDLE)
    check(p,'admin',True)
    assert not errors,errors
    print('PASS pivot sidebar / SiGesit',flush=True)
    p.context.close()
    p,errors=setup(b,'guest',390,844)
    p.locator('input').first.wait_for()
    assert not p.locator(HANDLE).is_visible() and not p.locator('sicepat-pet[data-spm-edge]').count()
    assert not errors,errors
    p.context.close()
    print('PASS login',flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
        if 'time' in sys.argv:timing(b)
        elif 'overlay' in sys.argv:touch_desktop(b)
        elif 'zoom' in sys.argv:pinch_zoom(b)
        elif 'switch' in sys.argv:switches(b)
        else:
            for role,w,h in [('admin',390,844),('vendor',360,640),('procurement',375,667),('admin',320,568),('admin',740,360),('admin',1225,2240),('admin',1366,900)]:
                sweep(b,role,w,h)
            switches(b)
            touch_desktop(b)
            pinch_zoom(b)
        b.close()
