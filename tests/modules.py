"""Chromium, with offline HTTP and WebSocket fixtures shared with tests/sidebar.py."""
import os
import time
from playwright.sync_api import sync_playwright
from sidebar import setup

CONTACT = '.portal-chat aside button.text-inherit'
MESSAGE = '.portal-chat section .flex>.whitespace-pre-wrap'
CARD = '.topic-list>button'


def fixture(page,role):
    now = int(time.time()*1000)
    inbox = [dict(id=f'c{i}',vendor_id=f'v{i}',vendor_name=f'Vendor {i:03d} Nusantara',
                  vendor_username='PT Mitra Pengiriman Indonesia',created_at=now-i*1000,updated_at=now-i*1000,
                  last_message='Apakah jadwal pengiriman sudah tersedia?',last_message_at=now-i*1000,
                  status='active',assigned_to='qa-'+role,assigned_name='QA',awaiting_reply=i%2,
                  message_count=2,vendor_online=1) for i in range(90)]
    def message(i,body,sender):
        return dict(id=str(i),conversation_id='c0',sender_id='u'+str(i),sender_role=sender,
                    body=body,created_at=now+i,sender_name='QA '+sender,is_automatic=0)
    messages = [message(1,'Jadwal pengiriman tersedia.','procurement'),
                message(2,'Mohon cek dokumen '+('A'*120),'vendor')]
    topics = [dict(topic_id=f't{i}',topic_title=f'Jadwal {i} pengadaan peralatan kantor',
               topic_description='Pengadaan',topic_status='closed' if i%3==2 else 'open',
               project_name='Kantor' if i%2==0 else 'Logistik',project_id='p'+str(i%2),project_status='open',
               last_activity=now,created_at=now,can_read=i!=3,is_private=i==3,is_pinned=i==0,
               message_count=17,last_message='privat-terkunci' if i==3 else 'Cek spesifikasi dan lokasi pengiriman.') for i in range(12)]
    topics[1].update(last_activity=None,last_message=None,message_count=0)
    topics[4].update(unread_count=12,last_message='A'*150)
    sent = []
    def chat(r):
        if r.request.method=='POST':
            body=r.request.post_data_json['body']
            sent.append(body)
            messages.append(message(3,body,'vendor' if role=='vendor' else 'procurement'))
            return r.fulfill(json=dict(message=messages[-1]))
        return r.fulfill(json=dict(conversation=inbox[0],messages=messages))
    history=[dict(id='1',body='Informasi topik tersedia',createdAt=now,senderLabel='Admin',senderRole='procurement')]
    def discussion(r):
        if r.request.method=='POST':
            sent.append('topic')
            history.append(dict(history[0],id='2',body='Balasan uji',createdAt=now+1))
            return r.fulfill(json=dict(message=history[-1]))
        return r.fulfill(json=dict(context=dict(projectStatus='open',topicStatus='open'),messages=history))
    page.route('**/api/admin/live-chat/conversations?*',lambda r:r.fulfill(json=dict(conversations=inbox)))
    page.route('**/api/live-chat/current?*',chat)
    page.route('**/api/live-chat/conversations/**',chat)
    page.route('**/api/workspace/topics*',lambda r:r.fulfill(json=dict(topics=topics,total_unread=0)))
    page.route('**/api/topics/*/messages*',discussion)
    return sent


def fits(p,*selectors):
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),p.url
    for sel in selectors:
        el = p.locator(sel).first
        el.wait_for()
        assert el.evaluate("""e=>{
          const r=e.getBoundingClientRect()
          return r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1
            && e.scrollWidth<=e.clientWidth+2
        }"""),(sel,el.bounding_box(),p.viewport_size)


def keyboard(p,label):
    if p.viewport_size['width']>=768:
        return
    p.get_by_label(label).focus()
    p.evaluate("""()=>{
      const v=window.visualViewport
      Object.defineProperty(v,'height',{configurable:true,value:Math.max(230,innerHeight-340)})
      v.dispatchEvent(new Event('resize'))
    }""")
    try:
        assert p.get_by_label(label).evaluate('e=>e.getBoundingClientRect().bottom <= visualViewport.height+1')
        assert p.get_by_label('Kirim pesan',exact=True).evaluate('e=>e.getBoundingClientRect().bottom <= visualViewport.height+1')
    finally:
        p.evaluate("""()=>{
          delete window.visualViewport.height
          window.visualViewport.dispatchEvent(new Event('resize'))
        }""")


def chat(p,role,sent):
    p.evaluate("location.hash='/live-chat'")
    p.locator(CONTACT).first.wait_for()
    fits(p,'.portal-chat aside','[aria-label="Cari kontak"]')
    if role!='vendor':
        assert p.locator(CONTACT).first.bounding_box()['height']==56
        box = p.locator('.portal-chat aside>div.flex-1.overflow-y-auto')
        box.evaluate('e=>e.scrollTop=e.scrollHeight')
        p.locator(CONTACT).filter(has_text='Vendor 089').wait_for()
        p.get_by_label('Cari kontak').fill('Vendor 000')
        p.locator(CONTACT).filter(has_text='Vendor 000').wait_for()
    p.locator(CONTACT).first.click()
    p.locator(MESSAGE).nth(1).wait_for()
    assert p.locator('.portal-chat section [aria-label="Terkirim"]').count()
    assert not p.locator('.portal-chat section .bi-check2-all').count()
    fits(p,'.portal-chat section',MESSAGE,MESSAGE+'>> nth=1','[aria-label="Kirim pesan"]')
    p.get_by_label('Cari pesan',exact=True).click()
    p.locator('input[aria-label="Cari dalam obrolan"]').fill('jadwal')
    assert p.locator(MESSAGE).count()==1
    p.get_by_label('Tutup pencarian pesan').click()
    p.get_by_label('Buka info kontak').click()
    p.locator('[aria-label="Tutup info kontak"]').click(trial=True)
    fits(p,'[aria-label="Tutup info kontak"]')
    p.get_by_label('Tutup info kontak').click()
    p.get_by_label('Pilih emoji').click()
    p.get_by_label('Pilih emoji').click()
    keyboard(p,'Ketik pesan')
    p.get_by_label('Ketik pesan').fill('Balasan uji')
    p.get_by_label('Kirim pesan',exact=True).click()
    p.locator(".portal-chat section").get_by_text('Balasan uji',exact=True).first.wait_for()
    assert sent==['Balasan uji'],sent
    if p.get_by_label('Kembali ke daftar kontak').is_visible():
        p.get_by_label('Kembali ke daftar kontak').click()
        p.locator(CONTACT).first.wait_for()


def topics(p,sent):
    p.evaluate("location.hash='/workspace'")
    p.locator(CARD).first.wait_for()
    fits(p,'.topic-tools','.topic-view','select[aria-label="Filter project"]',CARD)
    assert p.locator(CARD).count()==12
    assert 'privat-terkunci' not in p.locator('.topic-list').inner_text()
    assert p.locator(CARD).nth(3).locator('.topic-count').count()==0
    assert p.locator('.topic-count').first.evaluate('e=>getComputedStyle(e).fontSize')=='13px'
    p.get_by_label('Filter project').select_option('p0')
    assert p.locator(CARD).count()==6
    p.get_by_role('button',name='Closed',exact=True).click()
    assert p.locator(CARD).count()==2
    p.get_by_role('button',name='Open',exact=True).click()
    p.get_by_label('Cari topik').fill('Jadwal 0')
    assert p.locator(CARD).count()==1
    p.locator(CARD).first.click()
    p.get_by_text('Informasi topik tersedia',exact=True).wait_for()
    fits(p,'.portal-topics main','[aria-label="Kirim pesan"]')
    keyboard(p,'Tulis pesan topik')
    p.get_by_label('Tulis pesan topik').fill('Balasan uji')
    with p.expect_response(lambda r: r.request.method=='POST' and '/api/topics/t0/messages' in r.url):
        p.get_by_label('Kirim pesan',exact=True).click()
    p.locator('.portal-topics [data-message-id="2"]').get_by_text('Balasan uji',exact=True).wait_for()
    assert sent==['Balasan uji','topic'],sent
    p.get_by_label('Buka info topik').click()
    p.get_by_label('Tutup info topik').wait_for()
    p.keyboard.press('Escape')
    p.get_by_label('Tutup info topik').wait_for(state='hidden')
    back='Kembali ke daftar topik' if p.get_by_label('Kembali ke daftar topik').is_visible() else 'Tutup percakapan'
    p.get_by_label(back,exact=True).click()
    p.locator('.portal-topics[data-view=cards]').wait_for()
    assert p.get_by_label('Filter project').input_value()=='p0'
    p.get_by_role('button',name='Daftar',exact=True).click()
    p.reload()
    p.locator('.portal-topics[data-view=list]').wait_for()
    items=p.locator(CARD)
    items.first.wait_for()
    assert items.first.locator(':scope > span:first-child .topic-status').inner_text()=='Open'
    assert items.first.locator('.bi-pin-angle-fill').count()==1
    assert items.nth(2).locator('.topic-status').inner_text()=='Closed'
    assert items.first.locator('.topic-summary .topic-project').inner_text()=='Kantor'
    assert items.first.locator('.topic-summary .topic-separator').inner_text()=='-'
    assert '0 pesan' in items.nth(1).inner_text()
    assert 'Topik privat / terkunci' in items.nth(3).inner_text()
    assert 'privat-terkunci' not in items.nth(3).inner_html()
    assert '12' in items.nth(4).locator('.topic-summary').inner_text()
    assert items.evaluate_all("""cards=>cards.every(c=>c.children.length===2 &&
        c.offsetHeight<=70 && c.scrollWidth<=c.clientWidth+1 &&
        [...c.children].every(row=>row.scrollWidth<=row.clientWidth+1))""")
    items.first.press('Enter')
    p.locator('[data-active-topic="t0"]').wait_for()
    p.get_by_label(back,exact=True).click()
    items.first.wait_for()
    p.get_by_role('button',name='Kartu',exact=True).click()
    p.locator('.portal-topics[data-view=cards]').wait_for()
    assert items.first.locator('.topic-count').inner_text()=='17 pesan'


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        for role,w,h in [('admin',360,740),('vendor',390,844),('admin',740,360),('vendor',768,1024),('procurement',1366,900)]:
            print("Testing",role,w,flush=True)
            page,errors=setup(browser,role,w,h)
            try:
                sent=fixture(page,role)
                chat(page,role,sent)
                print('PASS chat',role,w,flush=True)
                topics(page,sent)
                print('PASS topics',role,w,flush=True)
                assert not errors,errors
            except Exception:
                print('FAIL',role,w,page.url,errors[:2],flush=True)
                raise
            finally:
                page.context.close()
        browser.close()
