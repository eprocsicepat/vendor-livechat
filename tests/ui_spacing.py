"""Inspect spacing and rendered text in the built portal with network-isolated fixture data."""
import argparse
import json
import os
import re
import time
from pathlib import Path
from playwright.sync_api import sync_playwright
from sidebar import MENUS, RAIL, open_menu, setup, tap
from glass import PANEL, FRAMES, fixtures
import modules
import dashboard

# Keep measurements in CSS pixels. Count document overflow, not an inner scrollable table.
MEASURE = """panel=>{
  const d=panel.ownerDocument, win=d.defaultView, root=d.documentElement;
  const visible=e=>e.getClientRects().length && !e.closest('[hidden],.sr-only') && win.getComputedStyle(e).visibility==='visible';
  const all=s=>Array.from(d.querySelectorAll(s)).filter(visible);
  const css=e=>win.getComputedStyle(e), round=x=>Math.round(x*10)/10;
  const short=e=>e.localName+(e.id?'#'+e.id:e.classList.length?'.'+e.classList[0]:'');
  const rect=e=>e.getBoundingClientRect();
  const parts=all('button,input:not([type=hidden]),select,textarea,summary').filter(e=>!e.closest('.pv-rail')&&!e.matches('input[type=checkbox],input[type=radio]'));
  const bad=parts.filter(e=>e.clientWidth>4 && e.scrollWidth>e.clientWidth+3 &&
    !e.matches('input,textarea,select') && ['clip','hidden'].includes(css(e).overflowX) && css(e).textOverflow!=='ellipsis');
  const sample=all('.dash-filters,.dash-cards,.topic-tools,.topic-list,.portal-chat aside>div.flex-wrap,.form-actions,.user-tools,.users-toolbar,.section-head,.timeline,.timeline .card,#stage-settings,.directory-filters,.crystal-stats,.crystal-project-grid,.settings-list,.settings-detail,.guide-actions,.pv-menu-group,#app .card,.support-admin-layout');
  const summary=e=>[short(e),css(e).columnGap,css(e).rowGap,css(e).padding];
  // Measure the element that actually draws the text, including generated table labels.
  const fonts={family:css(d.body).fontFamily,sizes:{},mismatches:[]};
  function measureText(el,pseudo=''){
    const s=win.getComputedStyle(el,pseudo||null);
    if(pseudo==='::before' && ['none','normal','""'].includes(s.content))return;
    fonts.sizes[s.fontSize]=(fonts.sizes[s.fontSize]||0)+1;
    if((s.fontSize!=='13px'||s.fontFamily!==fonts.family)&&fonts.mismatches.length<6)
      fonts.mismatches.push([short(el)+pseudo,s.fontSize,s.fontFamily]);
  }
  for(const el of d.querySelectorAll('body *')){
    if(el.closest('svg,script,style,.bi,.icon,template')||!visible(el))continue;
    if([...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||
       el.matches('input:not([type=hidden],[type=checkbox],[type=radio]),textarea,select'))measureText(el);
    if(el.matches('input[placeholder],textarea[placeholder]'))measureText(el,'::placeholder');
    if(el.matches('td[data-label],td[data-title]'))measureText(el,'::before');
  }
  return {typography:fonts,viewport:[win.innerWidth,win.innerHeight],overflow:Math.max(0,root.scrollWidth-root.clientWidth),
     controls:parts.length, clipped:bad.slice(0,8).map(short),cards:[...new Set([panel,...sample].map(e=>JSON.stringify(summary(e))))].map(s=>JSON.parse(s)).slice(0,28),
     heights:[...new Set(parts.filter(e=>e.innerText?.trim()&&rect(e).height>22&&rect(e).height<60).map(e=>round(rect(e).height)))].sort((a,b)=>a-b)};
}"""

def check_actions(actions, *, equal=False):
    buttons=actions.locator(':scope > button')
    assert buttons.count()==2
    first,second=buttons.evaluate_all('els=>els.map(e=>e.getBoundingClientRect().toJSON())')
    assert first['height']==second['height']>=38 and first['top']==second['top'],(first,second)
    assert abs(second['left']-first['right']-8)<1,(first,second)
    if equal:
        assert abs(first['width']-second['width'])<1,(first,second)


def check_recovery(browser):
    p,errors=setup(browser,'guest',320,568,start_logged_out=True)
    try:
        p.locator('.partner-form > button.login-secondary').click()
        dialog=p.locator('.login-dialog[open]')
        actions=dialog.locator('.login-dialog-actions')
        actions.wait_for()
        check_actions(actions)
        assert actions.evaluate('e=>e.getBoundingClientRect().bottom<=Math.min(innerHeight,e.closest("dialog").getBoundingClientRect().bottom)')
        actions.locator('.login-secondary').click()
        assert not errors,errors
    finally:
        p.context.close()


def check_last_row(p,selector):
    # Scroll to the real end of the list, including any nested scroll region.
    p.locator(selector).last.evaluate("""el=>{
      for(let box=el.parentElement;box;box=box.parentElement)
        if(['auto','scroll'].includes(getComputedStyle(box).overflowY))box.scrollTop=box.scrollHeight;
      document.scrollingElement.scrollTop=document.scrollingElement.scrollHeight;
    }""")
    # A virtual contact list replaces its rows after scrolling.
    p.wait_for_timeout(250)
    assert p.locator(selector).last.evaluate("""el=>{
      const r=el.getBoundingClientRect();
      const menu=document.querySelector('.pv-rail[data-pv-menu=closed] .pv-rail-brand');
      const pet=document.querySelector('sicepat-pet')?.shadowRoot?.querySelector('.launcher');
      return r.height>0 && r.bottom<=innerHeight+1 && [menu,pet].every(btn=>{
        if(!btn?.getClientRects().length)return true;
        const b=btn.getBoundingClientRect();
        return r.right<=b.left || b.right<=r.left || r.bottom<=b.top || b.bottom<=r.top;
      });
    }"""),selector


def audit(browser,role,w,h,out,baseline):
    p,errors=setup(browser,role,w,h)
    p.set_default_timeout(14000)
    fixtures(p)
    modules.fixture(p,role)
    now=int(time.time()*1000)
    lots=[dict(id=f'qa{i}',reference=f'RFQ-{i:03d}',title=f'Pengadaan alat kantor {i}',status='live',
               deadline=now+3600000,rfq_version=1,currency='IDR',bid_count=0,vendor_count=2,specification='QA')
          for i in range(1,7)]
    p.route('**/api/auctions*',lambda r:r.fulfill(json=dict(user=dict(id='qa-'+role,role=role),
            vendors=[],auctions=lots,serverTime=now,selectedDetail=None)))
    p.route('**/api/vendor/profile',lambda r:r.fulfill(json=dict(name='Vendor QA',username='vendor.qa',
            phone='-',email='qa@example.invalid',supplier_code='00000001',status='active',created_at=1798000000000)))
    records={}
    def collect(key,target):
        target.first.wait_for()
        p.wait_for_timeout(150)
        record=target.first.evaluate(MEASURE)
        if not baseline:
            fonts=record['typography']
            assert fonts['family']==sidebar_family and not fonts['mismatches'],(role,w,key,fonts)
        selectors={
            'dashboard':('.dash-filters',12),
            'reverse-auction':('section.no-print:has(+main)>div:first-child>div:last-child',8),
            'saving':('section[aria-labelledby="saving-title"]>div.bg-white',12),
            'workspace':('.topic-tools>div:last-child',8),
            'live-chat':('.portal-chat aside>div.flex-wrap',8),
            'barang':('section:has(#fltItemSearch) .grid',12),
            'alamat':('section:has(#fltAddrSearch) .grid',12),
            'users':('.users-toolbar',12),
            'projects':('.crystal-stats',12),
            'guide':('.guide-actions',8),
            'settings':('.settings-tile',8),
        }
        if key in selectors:
            selector,expected=selectors[key]
            gap=target.first.evaluate("""(el,selector)=>{
              const node=el.ownerDocument.querySelector(selector)
              return node?getComputedStyle(node).columnGap:null
            }""",selector)
            record['gap']=gap
            if not baseline and w>=1200:
                assert gap==f'{expected}px',(role,w,key,selector,gap)
        record['outer']=p.evaluate('Math.max(0,document.documentElement.scrollWidth-innerWidth)')
        records[key]=record
        if out:
            p.screenshot(path=str(out/f'{role}-{w}-{key}.png'),animations='disabled')
        assert not errors,(role,key,w,errors[:2])
    try:
        dashboard.fixture(p)
        sidebar_family=p.locator(RAIL+' [data-menu] .pv-rail-name').first.evaluate('e=>getComputedStyle(e).fontFamily')
        keys=p.locator(RAIL+' [data-menu]:not([hidden])').evaluate_all('els=>els.map(e=>e.dataset.menu)')
        assert sorted(keys)==sorted(MENUS[role]),(role,keys)
        for key in keys:
            open_menu(p)
            tap(p,RAIL+' [data-menu="'+key+'"]')
            p.wait_for_function("v=>location.hash==='#/'+v",arg=key)
            target=p.frame_locator('#root main iframe') if key in FRAMES else p
            if key=='dashboard':
                card=p.locator('[data-card=po]')
                if card.get_attribute('aria-expanded')!='true':
                    card.click()
                p.locator('#dash-detail article').first.wait_for()
            elif key=='reverse-auction':
                p.locator('section.no-print').get_by_text('Pengadaan alat kantor 1',exact=True).first.wait_for()
            collect(key,target.locator(PANEL[key]))
            if not baseline and w<768:
                last={'dashboard':'#dash-detail article','workspace':modules.CARD,
                      'reverse-auction':'section.no-print>div:last-child>button',
                      'live-chat':modules.CONTACT}.get(key)
                if last:
                    check_last_row(p,last)
                if key=='live-chat' and role=='admin':
                    p.set_viewport_size(dict(width=740,height=360))
                    check_last_row(p,modules.CONTACT)
                    assert p.locator(modules.CONTACT).last.bounding_box()['height']==56
                    p.set_viewport_size(dict(width=w,height=h))
        open_menu(p)
        tap(p,RAIL+' .pv-rail-profile')
        dialog=p.locator('#portal-settings[open]')
        collect('settings',dialog.locator('.settings-list'))
        for label,key in [('Profil','profile'),('Akun','account'),('Privasi','privacy'),('Pintasan keyboard','keyboard'),('Bantuan dan masukan','help')]:
            dialog.get_by_role('button',name=re.compile('^'+re.escape(label))).click()
            assert dialog.locator('.settings-head strong').inner_text()==label
            collect(key,dialog.locator('.settings-detail'))
            if not baseline and role=='vendor' and key=='profile':
                dialog.get_by_text('Edit profil',exact=True).click()
                dialog.locator('input[type=checkbox]').check()
                check_actions(dialog.locator('.settings-detail form'),equal=True)
                dialog.get_by_text('Batal',exact=True).click()
            p.keyboard.press('Escape')
        dialog.get_by_role('button',name='Panduan menu').click()
        collect('guide',p.locator('#spm-menu-guide[open] .guide-actions'))
        p.locator('#guide-confirm').click()
        return records
    finally:
        p.context.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path)
    parser.add_argument('--baseline',action='store_true',help='Record the original gaps before changes')
    parser.add_argument('--roles',nargs='+',default=list(MENUS),choices=list(MENUS))
    parser.add_argument('--widths',nargs='+',type=int,default=[1366,768,360])
    args=parser.parse_args()
    if args.out:args.out.mkdir(parents=True,exist_ok=True)
    failed=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        if not args.baseline:
            check_recovery(browser)
        for w in args.widths:
            h=634 if w>=1200 else 900 if w>=768 else 740
            for role in args.roles:
                data=audit(browser,role,w,h,args.out,args.baseline)
                if args.out:(args.out/f'{role}-{w}.json').write_text(json.dumps(data,indent=2),encoding='utf8')
                issues={key:r for key,r in data.items() if max(r['outer'],r['overflow'])>1}
                flagged={key:r['clipped'] for key,r in data.items() if r['clipped']}
                print(role,w,len(MENUS[role]),'menus + settings, overflow',list(issues),'inspect',flagged,flush=True)
                if issues:failed.append((role,w,list(issues)))
        browser.close()
    assert not failed,failed
