"""UI tests for the two spider controls. No accounts or live API calls."""
import os
import sys
from playwright.sync_api import sync_playwright
from sidebar import HANDLE, RAIL, setup, check, tap

PET = 'sicepat-pet'
ICON = PET+' .launcher'
MOVING = '[data-edge-motion]'
FX = '.pv-edge-fx'


def point(p,selector):
    a=p.locator(selector).bounding_box()
    assert a, selector
    return a['x']+a['width']/2, a['y']+a['height']/2


def press(p,selector):
    x,y=point(p,selector)
    if p.viewport_size['width']<993:
        p.touchscreen.tap(x,y)
    else:
        p.mouse.click(x,y)


def wait_moving(p):
    for selector in (HANDLE,ICON):
        p.locator(selector+MOVING).wait_for(timeout=1500)
    assert p.locator(FX).count()==2


def still(p):
    assert not p.locator(FX).count()
    assert not p.locator(MOVING).count()

def resting_spider(p,selector):
    button=p.locator(selector)
    # Let the direct handoff finish before measuring the final resting spider.
    button.evaluate("""b=>Promise.allSettled(b.getAnimations().filter(a=>
        a.effect.getTiming().iterations!==Infinity).map(a=>a.finished))""")
    assert button.locator('.pv-spider-rest').is_visible()
    assert button.evaluate("""b=>{
        const r=b.getBoundingClientRect()
        return r.left>=0 && r.right<=innerWidth && r.width<=24 && r.height<40 &&
               b.contains(b.getRootNode().elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }"""),selector


def exercise(b,w,h):
    p,errors=setup(b,'admin',w,h,'no-preference')
    try:
        before=check(p,'admin',False)
        avatar=p.locator(ICON+' img').get_attribute('src')
        wait_moving(p)
        for selector in (HANDLE,ICON):
            a=point(p,selector)
            p.wait_for_timeout(570)
            assert point(p,selector)[1]<a[1], (selector,point(p,selector),a)
        assert check(p,'admin',False)==before
        press(p,HANDLE)
        p.locator(RAIL+'[data-pv-menu="open"]').wait_for()
        p.wait_for_timeout(1520)
        check(p,'admin',True)
        still(p)
        resting_spider(p,ICON)
        tap(p,ICON)
        p.locator(PET+'[data-mode="expanded"]').wait_for()
        p.locator(PET+' .character').wait_for()
        assert p.locator(PET+' .reduce').is_visible()
        check(p,'admin',False)
        still(p)
        resting_spider(p,HANDLE)
        tap(p,PET+' .reduce')
        p.locator(PET+'[data-spm-edge]').wait_for()
        wait_moving(p)
        press(p,ICON)
        p.locator(PET+'[data-mode="expanded"]').wait_for()
        check(p,'admin',False)
        still(p)
        resting_spider(p,HANDLE)
        tap(p,HANDLE)
        p.locator(PET+'[data-spm-edge]').wait_for()
        assert p.locator(ICON+' img').get_attribute('src')==avatar
        p.keyboard.press('Escape')
        p.emulate_media(reduced_motion='reduce')
        p.wait_for_timeout(330)
        check(p,'admin',False)
        still(p)
        resting_spider(p,ICON)
        assert not errors, errors
        print('PASS motion, switch, original SiGesit, reduced motion',w,h,flush=True)
    finally:
        p.context.close()


def moving_taps(b):
    # Use raw touch coordinates. Locator.tap would wait for the target to stop.
    cases=[(HANDLE,'dashboard',360),(ICON,'dashboard',568),(HANDLE,'projects',375)]
    for selector,page,y in cases:
        p,errors=setup(b,'admin',390,844,'no-preference')
        try:
            if page=='projects':
                p.evaluate("location.hash='/projects'")
                p.frame_locator('#root main iframe').get_by_text('Simpan tampilan',exact=True).first.wait_for()
            wait_moving(p)
            p.evaluate("""()=>{
              window.leaks=[]
              for(const doc of [document,document.querySelector('#root main iframe')?.contentDocument]){
                if(!doc)continue
                for(const type of ['mousedown','click'])doc.addEventListener(type,e=>{
                  if(!e.target.closest('.pv-rail,sicepat-pet'))leaks.push([type,e.target.localName])
                },true)
              }
            }""")
            target=p.locator(selector)
            p.wait_for_function("""([b,y])=>{
              const r=b.getBoundingClientRect()
              return b.dataset.edgeMotion==='climb'&&r.top+r.height/2<=y
            }""",arg=[target.element_handle(),y],timeout=14000)
            x,y=point(p,selector)
            behind=p.evaluate("""([x,y])=>{
              const doc=document.querySelector('#root main iframe')?.contentDocument||document
              const btn=doc.elementsFromPoint(x,y).find(n=>n.matches('button:not(.pv-rail-brand)'))
              return btn?.dataset.card||btn?.innerText.trim()
            }""",[x,y])
            assert behind in ('sla','wins','Simpan tampilan'),(page,x,y,behind)
            p.touchscreen.tap(x,y)
            p.wait_for_timeout(520)
            assert p.evaluate('leaks')==[],(page,p.evaluate('leaks'))
            assert p.locator(HANDLE).get_attribute('aria-expanded')==('true' if selector==HANDLE else 'false')
            assert p.locator(PET).get_attribute('data-mode')==('expanded' if selector==ICON else 'minimized')
            if page=='dashboard':assert p.locator('#dash-detail').get_attribute('data-kpi')=='po'
            assert not errors,errors
            print('PASS moving tap over',behind,flush=True)
        finally:
            p.context.close()


def pet_idle(b):
    p,errors=setup(b,'admin',390,844,'no-preference')
    try:
        # Project has no automatic story to postpone the 10s timeout.
        p.evaluate("location.hash='/projects'")
        p.locator('#root main iframe').wait_for()
        wait_moving(p)
        press(p,ICON)
        p.locator(PET+'[data-mode="expanded"]').wait_for()
        resting_spider(p,HANDLE)
        p.wait_for_timeout(9000)
        assert p.locator(PET+'[data-mode="expanded"]').is_visible()
        p.locator(PET+'[data-spm-edge]').wait_for(timeout=2300)
        wait_moving(p)
        assert not errors,errors
        print('PASS SiGesit idle to spider and no slide',flush=True)
    finally:
        p.context.close()

def dragging(b):
    for selector in (ICON,HANDLE):
        p,errors=setup(b,'vendor',390,844,'no-preference')
        try:
            wait_moving(p)
            x,y=point(p,selector)
            p.mouse.move(x,y)
            p.mouse.down()
            p.mouse.move(177,344,steps=7)
            still(p)
            px,py=point(p,selector)
            assert abs(px-177)<32 and abs(py-344)<32,(selector,px,py)
            p.mouse.up()
            p.set_viewport_size({'width':844,'height':390})
            p.wait_for_timeout(490)
            check(p,'vendor',False)
            assert not errors,errors
            print('PASS drag and rotate',selector,flush=True)
        finally:
            p.context.close()



def cycle(b):
    # The real clock on a short screen covers both falls in under a minute.
    p,errors=setup(b,'procurement',740,360,'no-preference')
    try:
        wait_moving(p)
        p.wait_for_function("""()=>{
            const menu=document.querySelector('.pv-rail-brand')
            const pet=document.querySelector('sicepat-pet')
            const icons=[menu,pet.shadowRoot.querySelector('.launcher')]
            const steps=window.steps??=[[],[]]
            const faults=window.faults??=[]
            const rects=icons.map(i=>i.getBoundingClientRect())
            for(const [i,e] of icons.entries()){
              const r=rects[i],phase=e.dataset.edgeMotion
              if(phase&&steps[i].at(-1)!==phase)steps[i].push(phase)
              if(!['drop','bounce','roll'].includes(phase))continue
              const x=r.left+r.width/2,y=r.top+r.height/2
              const target=document.elementFromPoint(x,y)
              if(r.width>24.1||r.height>24.1||r.width<17.9||
                 !(i?target===pet:menu.contains(target)))
                 faults.push([i,phase,r.width,r.height,x,y])
            }
            const [a,c]=rects
            if(a.right>c.left&&a.left<c.right&&a.bottom>c.top&&a.top<c.bottom)faults.push('overlap')
            return faults.length||steps.every(s=>s.includes('settle'))
        }""",timeout=70000)
        assert not p.evaluate('faults'),p.evaluate('faults.slice(0,3)')
        for steps in p.evaluate('steps'):
            assert steps[:7]==['climb','top','release','drop','bounce','roll','settle'],steps
        assert not errors,errors
        print('PASS two complete paths, tap targets and 24px cap',flush=True)
    finally:
        p.context.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        if 'cycle' in sys.argv:
            cycle(browser)
        elif 'taps' in sys.argv:
            moving_taps(browser)
        elif 'idle' in sys.argv:
            pet_idle(browser)
        else:
            for w,h in [(390,844),(320,568),(740,360),(1366,900)]:
                exercise(browser,w,h)
            dragging(browser)
        browser.close()
