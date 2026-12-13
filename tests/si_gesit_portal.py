"""Only used on the QA branch, using a clean loopback Worker and local D1. No external account."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
from urllib.request import urlopen
from subprocess import Popen,DEVNULL
from shutil import which
import secrets, time, os, signal, json

base='http://127.0.0.1:8787'
assert json.loads(Path('wrangler.json').read_text())['name']=='vendor-livechat-gesit-staging'
assert os.getenv('GITHUB_ACTIONS')=='true'
setup=secrets.token_hex(32)
env_file=Path('.dev.vars')
with env_file.open('x') as out: out.write('SETUP_SECRET='+setup+'\n')
server=Popen(['node_modules/.bin/wrangler','dev','--local','--ip','127.0.0.1','--port','8787'],start_new_session=True,stdout=DEVNULL)
try:
    for i in range(60):
        try:
            with urlopen(base+'/api/session',timeout=2) as r:
                assert json.load(r)['needsSetup']
                break
        except OSError:
            if server.poll() is not None: raise RuntimeError('Local worker stopped')
            time.sleep(1)
    else: raise RuntimeError('Local session not ready')
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=which('google-chrome'),headless=True)
        ctx=b.new_context(viewport={'width':1366,'height':720},service_workers='block')
        ctx.route('**/*',lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        p=ctx.new_page()
        p.set_default_timeout(8000)
        errors=[]
        p.on('pageerror',lambda err:errors.append(err.name))
        button=lambda name:p.get_by_role('button',name=name,exact=True)
        pet=p.locator('sicepat-pet')
        hit=pet.locator('.character')
        p.goto(base+'/#/dashboard')
        expect(p.get_by_role('heading',name='Selamat datang!')).to_be_visible()
        expect(pet).to_have_count(0)
        print('PASS dashboard requires authentication')
        p.goto(base+'/#/setup-staging')
        password=secrets.token_hex(16)
        for key,value in dict(secret=setup,name='Admin QA',username='qa_local',password=password,confirm=password).items():
            p.locator('input[name="'+key+'"]').fill(value)
        button('Buat admin staging').click()
        expect(p.get_by_role('region',name='Filter Periodik Dashboard')).to_be_visible(timeout=15000)
        expect(pet).to_have_count(0)
        print('PASS authenticated dashboard with empty D1 and no pet by default')
        show=button('Tampilkan Si Gesit')
        hide=button('Sembunyikan Si Gesit')
        expect(show).to_be_enabled()
        show.click()
        expect(hit).to_be_visible()
        expect(pet).to_have_count(1)
        hit.click()
        expect(hit).to_have_attribute('aria-expanded','false')
        hit.press('Shift+Enter')
        expect(button('Pantun')).to_be_visible()
        assert pet.evaluate('(e)=>e.info().context')=='procurement'
        button('Tutup menu Si Gesit').click()
        print('PASS correct context, reaction, keyboard menu and close')
        p.locator('#dash-start-date').focus()
        expect(pet).to_be_hidden()
        p.locator('#dash-start-date').blur()
        expect(hit).to_be_visible()
        p.set_viewport_size({'width':390,'height':844})
        expect(pet).to_be_hidden()
        p.set_viewport_size({'width':1366,'height':720})
        expect(hit).to_be_visible()
        print('PASS input focus protection and responsive guard')
        for i in range(4):
            hide.click()
            expect(pet).to_have_count(0)
            show.click()
            expect(hit).to_be_visible()
            expect(pet).to_have_count(1)
        print('PASS repeated mount and cleanup')
        p.get_by_title('Buka pengaturan').click()
        expect(pet).to_be_hidden()
        p.get_by_text('Keluar',exact=True).click()
        expect(pet).to_have_count(0)
        assert ctx.request.get(base+'/api/session').json()['user'] is None
        print('PASS settings and logout')
        p.goto(base+'/#/si-gesit')
        show.click()
        expect(hit).to_be_visible()
        assert pet.evaluate('(e)=>e.info().context')=='guest'
        hit.click(delay=730)
        expect(button('Bantuan login')).to_be_visible()
        button('Tutup menu Si Gesit').click()
        pos=hit.bounding_box()
        x=pos['x']+pos['width']/2
        y=pos['y']+pos['height']/2
        p.mouse.move(x,y)
        p.mouse.down()
        p.mouse.move(x-245,y-95,steps=10)
        p.mouse.up()
        assert hit.bounding_box()['x']<pos['x']-100
        p.get_by_role('link',name='Buka dashboard →').click()
        expect(pet).to_have_count(0)
        expect(p.get_by_role('heading',name='Selamat datang!')).to_be_visible()
        print('PASS guest role, deliberate hold, movement and navigation cleanup')
        assert not errors,errors
        b.close()
finally:
    if server.poll() is None: os.killpg(server.pid,signal.SIGTERM)
    env_file.unlink(missing_ok=True)
