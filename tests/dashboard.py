"""Offline UI regression tests for Dashboard. Build the UI first, then run with Python Playwright."""
import os
import time
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright
from sidebar import setup, tap, open_menu, RAIL, HANDLE, check

CARDS = '.dash-cards>button'
PANEL = '#dash-detail'


def fixture(p):
    calls = []
    now = int(time.time()*1000)
    line = dict(po_item='0010',description='Perlengkapan kerja untuk pusat distribusi',
                uom='PCS',order_milli=3000,sap_delivery_date='2026-12-12',sap_open_milli=0,
                net_price=33585686600,net_value=100757060000,currency='IDR',invoice_qty=1000,
                item_text='Keterangan '+ 'X'*85)
    order = dict(po_no='3000001234',po_date='2026-12-01',item_count=1,
                 vendor_name='PT Mitra Kantor Indonesia',items=[line],totals=[['IDR',100757060000]])
    samples = [dict(po_no=order['po_no'],po_date=order['po_date'],item=str(i),description=line['description'],
                    target='2026-12-12',qty=3000,open_qty=0,uom='PCS',state=state,
                    completed='2026-12-12' if state=='PASS' else '2026-12-15',receipts=[])
               for i,state in enumerate(['PASS']*14+['FAIL']*31)]
    counts=dict(PASS=14,FAIL=31,PENDING=0,UNVERIFIED=0,EXCLUDED=0)
    summary=dict(count=24,values=[dict(po_no=order['po_no'],vendor_name=order['vendor_name'],
                 currency='IDR',minor='100757060000')],delivery=counts,mb51=dict(counts=counts,samples=samples))
    activity=[dict(id='qa-'+str(i),reference='RFQ-'+str(i),title='Pengadaan perlengkapan kantor '+str(i),
                   currency='IDR',rfq_version=1,pic_id='pic'+str(i%2),pic_name='PIC '+str(i%2),
                   vendor_id='v'+str(i%2),vendor_name='Vendor '+str(i%2),period_amount=100000,
                   period_rank=1,period_count=64 if i==0 else 1,last_in_period=now,rank=1,amount=21516750,
                   status='closed' if i<3 else 'live',closed_at=now if i<3 else None)
              for i in range(4)]

    def reply(route):
        q = parse_qs(urlsplit(route.request.url).query)
        calls.append(q)
        if 'mode' not in q:
            return route.fulfill(json={'activity':activity})
        if q['mode']==['summary']:
            return route.fulfill(json={'data':summary,'meta':{}})
        return route.fulfill(json={'data':[dict(order,po_no=str(3000001234+i)) for i in range(6)],'meta':{}})

    p.route('**/api/procurement/dashboard?*',reply)
    p.route('**/api/dashboard?*',reply)
    p.reload()
    p.locator('[data-card="po"]').get_by_text('Rp 1.007.570.600',exact=False).first.wait_for(state='attached')
    p.locator('[data-card="bids"] .dash-value').filter(has_text='67').wait_for()
    p.evaluate('document.fonts.ready')
    return calls


def geometry(p):
    return p.evaluate("""()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect()
      const box=rect('.dash-content'), f=rect('.dash-filters'), d=rect('#dash-detail')
      const cards=[...document.querySelectorAll('.dash-cards>button')].map(e=> {
        const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height]})
      const fail=[...document.querySelectorAll('.pv-dashboard main,.dash-filters,.dash-presets,.dash-presets button,.dash-reset,.dash-cards,.dash-cards>button,.dash-cards>button>span,#dash-detail,#dash-detail article,.dash-results')].filter(
        e=>(e.id!=='dash-detail'||box.width>=860) && e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.clientWidth,e.scrollWidth])
      return {cards,fail,width:document.documentElement.scrollWidth,container:box.width,
        filter:[f.left,f.right],filterBottom:f.bottom,detail:[d.left,d.right],detailTop:d.top,detailHeight:d.height}
    }""")


def layout(p):
    w, h = (p.viewport_size[k] for k in ('width', 'height'))
    g = geometry(p)
    assert g['width'] == w and not g['fail'] and g['detailHeight'] > 0, g
    assert len(g['cards']) == 4, g
    assert not p.locator('.dash-heading').count()
    left, right = g['filter']
    assert abs(left-g['detail'][0]) <= 1 and abs(right-g['detail'][1]) <= 1, g
    if w < 768 and h > 520:
        assert 0 < left <= 14 and abs(left-(w-right)) <= 1, g
    # The open sidebar changes the usable dashboard width without resizing the viewport.
    columns = 4 if g['container'] >= 860 else 2
    previous_bottom = g['filterBottom']
    for start in range(0, 4, columns):
        row = g['cards'][start:start+columns]
        assert abs(row[0][0]-left) <= 1 and abs(row[-1][0]+row[-1][2]-right) <= 1, g
        assert row[0][1] > previous_bottom, g
        for i, (x, y, width, height) in enumerate(row):
            assert width > 0 and height > 0 and abs(y-row[0][1]) <= 1, g
            assert abs(width-row[0][2]) <= 1 and abs(height-row[0][3]) <= 1, g
            if i:
                assert x > row[i-1][0]+row[i-1][2], g
        previous_bottom = max(y+height for _, y, _, height in row)
    assert g['detailTop'] > previous_bottom, g
    return g


def exercise(browser, role, w, h):
    p, errors = setup(browser, role, w, h)
    try:
        calls = fixture(p)
        staff = role != 'vendor'
        def open_card(key):
            card = '[data-card="'+key+'"]'
            if p.locator(card).get_attribute('aria-expanded') != 'true':
                tap(p,card)
            p.locator(PANEL+'[data-kpi="'+key+'"]').wait_for()
            p.locator(PANEL+(' article' if key in ('po','sla') else ' tbody tr')).first.wait_for()
            layout(p)

        def sla(value):
            p.locator('[data-card="sla"] .dash-value').filter(has_text=value).wait_for()

        assert p.locator(CARDS).count() == 4
        assert p.locator(PANEL).get_attribute('data-kpi') == ('po' if staff else 'empty')
        sla('31,1%')
        assert '64.550.250' in p.locator('[data-card="wins"]').inner_text()
        assert p.locator('[data-card="wins"] .dash-note').get_attribute('title') == 'Nilai pemenang sebelum PPN'
        assert p.locator(CARDS+' > .dash-value > .dash-note').count() == 4
        assert p.locator(CARDS+' .dash-separator').all_text_contents() == ['-'] * 4
        open_card('po')
        before = layout(p)
        # The legacy MB51 caption may wrap. The shorter totals should fit beside their counts.
        if before['cards'][0][2] >= 260:
            for key in ('po', 'bids', 'wins'):
                card = p.locator('[data-card="'+key+'"]')
                count = card.locator('.dash-primary').bounding_box()
                note = card.locator('.dash-note').bounding_box()
                assert abs(count['y'] - note['y']) <= 1 and note['x'] > count['x']+count['width'], key
        open_menu(p)
        check(p,role,True)
        opened = layout(p)
        tap(p,RAIL+' [data-menu="dashboard"]')
        check(p,role,w>=768)
        if w < 768:
            assert before['cards'] == opened['cards'] == layout(p)['cards']
        else:
            tap(p,HANDLE)
            check(p,role,False)
            compact = layout(p)
            assert compact['container'] > opened['container'], compact
            open_menu(p)
            check(p,role,True)
            layout(p)
        open_card('po')
        assert p.locator('.dash-presets button').count() == 5
        tap(p,'.dash-presets button:nth-child(2)')
        assert p.evaluate("""() => {
            const day = s => document.getElementById(s).valueAsNumber
            return day('dash-end-date') - day('dash-start-date') === 6*86400000
        }""")
        with p.expect_request(lambda r: 'mode=orders' in r.url and 'search=3000' in r.url
                              and 'shipping=partial' in r.url):
            p.select_option('#dash-shipping','partial')
            p.fill('#dash-po-search','3000')
        p.locator(PANEL+' article').first.wait_for()
        assert any(q.get('mode')==['summary'] and q.get('search')==['3000'] and
                   q.get('shipping')==['partial'] and q.get('from') and q.get('to') for q in calls)
        # Reset must clear the debounced search before either PO request is sent.
        calls.clear()
        with p.expect_request(lambda r: 'mode=orders' in r.url and 'search=' not in r.url):
            tap(p,'.dash-reset')
        p.locator(PANEL+' article').first.wait_for()
        assert not any('search' in q or 'shipping' in q for q in calls), calls
        assert not any(p.input_value('#dash-'+key) for key in ('start-date','end-date','po-search','shipping'))
        open_card('sla')
        p.select_option('#dash-sla','PASS')
        sla('100%')
        p.select_option('#dash-sla','FAIL')
        p.locator('[data-card="sla"] .dash-value').get_by_text('0%',exact=True).wait_for()
        tap(p,'.dash-reset')
        sla('31,1%')
        open_card('bids')
        rows = p.locator('.dash-results tbody tr')
        assert rows.count() == 4
        p.get_by_role('button', name='Live (1)', exact=True).click()
        assert rows.count() == 1
        open_card('wins')
        assert rows.count() == 3
        assert rows.first.locator('a').get_attribute('href') == '/?selected=qa-0#/reverse-auction'
        if staff:
            p.select_option('#dash-pic-filter','pic0')
            assert rows.count() == 2
            p.select_option('#dash-vendor-filter','v1')
            assert rows.count() == 0
            tap(p,'.dash-reset')
            assert rows.count() == 3
        else:
            assert not p.locator('#dash-pic-filter,#dash-vendor-filter').count()
            assert '100%' in p.locator('.dash-win').inner_text()
        tap(p,'[data-card="wins"]')
        p.locator(PANEL+'[data-kpi="empty"]').wait_for()
        layout(p)
        assert not errors, errors
        print('PASS Dashboard',role,w,h,flush=True)
    finally:
        p.context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        for role, w, h in [('admin',390,844),('admin',320,568),('vendor',360,800),
                           ('procurement',740,360),('admin',768,1024),('admin',1024,768),('procurement',1366,900)]:
            exercise(browser,role,w,h)
        browser.close()
