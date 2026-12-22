"""Inspect spacing in the built portal with network-isolated fixture data."""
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
  return {viewport:[win.innerWidth,win.innerHeight],overflow:Math.max(0,root.scrollWidth-root.clientWidth),
     controls:parts.length, clipped:bad.slice(0,8).map(short),cards:[...new Set([panel,...sample].map(e=>JSON.stringify(summary(e))))].map(s=>JSON.parse(s)).slice(0,28),
     heights:[...new Set(parts.filter(e=>e.innerText?.trim()&&rect(e).height>22&&rect(e).height<60).map(e=>round(rect(e).height)))].sort((a,b)=>a-b)};
}"""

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
        open_menu(p)
        tap(p,RAIL+' .pv-rail-profile')
        dialog=p.locator('#portal-settings[open]')
        collect('settings',dialog.locator('.settings-list'))
        for label,key in [('Profil','profile'),('Akun','account'),('Privasi','privacy'),('Pintasan keyboard','keyboard'),('Bantuan dan masukan','help')]:
            dialog.get_by_role('button',name=re.compile('^'+re.escape(label))).click()
            assert dialog.locator('.settings-head strong').inner_text()==label
            collect(key,dialog.locator('.settings-detail'))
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
