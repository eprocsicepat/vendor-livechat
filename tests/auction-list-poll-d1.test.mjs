import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';

const root = path.resolve(import.meta.dirname, '..');
const baselineRef = process.env.RFQ_BASELINE_REF;
const count = 22;
const idlePolls = 6;

// Lives only in the test runtime. Report genuine D1 metadata even for first(),
// whose public return value omits the accounting fields.
function observe(db, counters) {
  const statement = (native, sql) => ({
    native,
    bind: (...args) => statement(native.bind(...args), sql),
    async all() {
      if (sql.includes('JOIN auction_list_totals totals')) counters.listReads++;
      return record(await native.all());
    },
    async first(column) {
      const row = (await this.all()).results[0];
      return row ? (column === undefined ? row : row[column]) : null;
    },
    async run() { return record(await native.run()); },
  });
  function record(result) {
    counters.read += result.meta.rows_read;
    counters.written += result.meta.rows_written;
    return result;
  }
  return {
    prepare: sql => statement(db.prepare(sql), sql),
    batch: async stmts => (await db.batch(stmts.map(s => s.native))).map(record),
  };
}

function read(file, ref) {
  return ref
    ? execFileSync('git', ['show', ref + ':' + file], {cwd:root, encoding:'utf8', maxBuffer:4_000_000})
    : readFileSync(path.join(root, file), 'utf8');
}

function runtimeOptions(ref) {
  const wrapper = `
    import app from './index.js';
    export { ChatRoom } from './index.js';
    ${observe}
    export default { async fetch(req, env, ctx) {
      const counters = {read:0, written:0, listReads:0};
      const result = await app.fetch(req, {...env, DB:observe(env.DB, counters)}, ctx);
      const response = new Response(result.body, result);
      response.headers.set('x-local-d1-usage', JSON.stringify(counters));
      return response;
    }}`;
  const module = (name, contents) => ({type:'ESModule', path:path.join(root,'worker',name), contents});
  const listed = ref
    ? execFileSync('git', ['ls-tree','--name-only',ref + ':worker'], {cwd:root,encoding:'utf8'}).trim().split(/\r?\n/)
    : readdirSync(path.join(root,'worker'));
  const files = listed.filter(file => file.endsWith('.mjs'));
  return {cf:false, host:'127.0.0.1', port:0, modulesRoot:root, compatibilityDate:'2026-11-12',
    modules:[module('test-wrapper.mjs',wrapper), module('index.js',read('worker/index.js',ref)),
      ...files.map(file => module(file,read('worker/'+file)))],
    d1Databases:{DB:'rfq-in-memory'}, durableObjects:{CHAT_ROOMS:{className:'ChatRoom',useSQLite:true}},
    outboundService:() => new Response(null,{status:503})};
}

async function setup(db, ref) {
  const schema = unstable_splitSqlQuery(read('docs/production-schema.sql', ref));
  await db.batch(schema.map(q => db.prepare(q)));
  const statements = [];
  const add = (sql, ...args) => statements.push(db.prepare(sql).bind(...args));
  for (const role of ['procurement','vendor']) {
    add('INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES(?,?,?,?,?,?,1)',
      role,role,role,'fixture','fixture',role);
    add('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,unixepoch()*1000,253402300799000)',
      createHash('sha256').update('local-'+role).digest('base64'),role);
  }
  for (let n=1; n<=count; n++) {
    add('INSERT INTO auction_rfqs VALUES(?,?,?,?,?,?)','rq'+n,'RFQ'+n,'Fixture '+n,'Fixture','procurement',n);
    add(`INSERT INTO auctions(id,rfq_id,currency,status,deadline,created_by,created_at)
      VALUES(?,?,'IDR','live',253402300799000,'procurement',?)`, 'a'+n,'rq'+n,n);
    add("INSERT INTO auction_assignments VALUES(?,'vendor',?)",'a'+n,n === 2 ? null : 1);
  }
  await db.batch(statements);
}

async function exercise(ref, t) {
  const runtime = new Miniflare(convertV4MiniflareOptions(runtimeOptions(ref)));
  try {
    await setup(await runtime.getD1Database('DB'), ref);
    const worker = await runtime.getWorker();
    const req = async (role, route, body) => {
      const response = await worker.fetch('http://localhost/api/auctions'+route,{
        method: body ? 'POST':'GET',
        headers:{cookie:'vdp_session=local-'+role,origin:'http://localhost','content-type':'application/json'},
        body:body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json();
      assert.ok(response.ok,JSON.stringify(data));
      return {data,usage:JSON.parse(response.headers.get('x-local-d1-usage'))};
    };
    const views = {procurement:{},vendor:{}};
    async function poll(role) {
      const view = views[role];
      const params = new URLSearchParams({selected:'a1',badge:'1'});
      if (view.token) params.set('listRevision',view.token);
      if (view.detail) params.set('revision',view.detail);
      const {data,usage} = await req(role,'?'+params);
      if (data.auctions !== null) view.rows = data.auctions;
      view.token = data.listRevision;
      view.detail = data.selectedDetail?.revision;
      return {data,usage};
    }
    const metrics = {};
    for (const role of Object.keys(views)) {
      const initial = await poll(role);
      assert.equal(initial.data.auctions.length,count);
      if (!ref) assert.ok(initial.data.listRevision);
      if (initial.data.badge.cursor) await req(role,'/badge',{cursor:initial.data.badge.cursor});
      metrics[role] = {read:0,written:0,listReads:0};
      for (let n=0;n<idlePolls;n++) {
        const {data,usage} = await poll(role);
        assert.equal(data.selectedDetail.unchanged,true);
        assert.equal(Boolean(data.badge.unread),false);
        if (!ref) {
          assert.equal(data.auctions,null);
          assert.equal(data.listUnchanged,true);
        }
        for (const key of Object.keys(usage)) metrics[role][key] += usage[key];
      }
      assert.equal(metrics[role].written,0);
      assert.equal(metrics[role].listReads,ref ? idlePolls : 0);
    }
    metrics.bid = (await req('vendor','/a1/bid',{amount:100,rfqVersion:1})).usage;
    for (const role of Object.keys(views)) {
      const {data} = await poll(role);
      const row = data.auctions.find(r => r.id==='a1');
      assert.equal(role==='vendor' ? row.list_bid_count : row.bid_count,1);
      assert.equal(data.selectedDetail.bids.length,1);
      if (role==='procurement') assert.equal(data.badge.unread,1);
    }
    metrics.revoke = (await req('procurement','/a1/vendors',{add:[],remove:['vendor']})).usage;
    const removed = (await poll('vendor')).data;
    assert.equal(removed.auctions.length,count-1);
    assert.equal(removed.auctions.some(row => row.id==='a1'),false);
    assert.equal(removed.selectedDetail,null);
    const remaining = (await poll('procurement')).data;
    assert.equal(remaining.auctions.find(row => row.id==='a1').vendor_count,0);
    if (!ref) {
      const db = await runtime.getD1Database('DB');
      const denied = await worker.fetch('http://localhost/api/auctions/a1', {
        headers:{cookie:'vdp_session=local-vendor'},
      });
      assert.equal(denied.status,404);
      await db.prepare("UPDATE auction_rfqs SET title='Private edit' WHERE id='rq1'").run();
      const unrelated = await poll('vendor');
      assert.equal(unrelated.data.listUnchanged,true);
      assert.equal(unrelated.usage.listReads,0);
      assert.equal(unrelated.data.selectedDetail,null);
      await req('procurement','/a1/vendors',{add:['vendor'],remove:[]});
      const invited = (await poll('vendor')).data;
      assert.equal(invited.auctions.find(row => row.id==='a1').title,'Private edit');
      assert.equal(invited.selectedDetail.bids.length,1);
      assert.equal(invited.badge.unread,1);
      const otherUser = await req('vendor','?listRevision='+encodeURIComponent(views.procurement.token));
      assert.equal(otherUser.data.auctions.length,count);
      assert.ok(otherUser.data.auctions.every(row => !('room_revision' in row)));
      await db.prepare("UPDATE auctions SET deadline=1 WHERE id='a2'").run();
      const expired = (await poll('vendor')).data;
      assert.equal(expired.auctions.some(row => row.id==='a2'),false);
      await db.prepare("INSERT INTO auction_deletions VALUES ('a3','procurement',1)").run();
      assert.equal((await poll('vendor')).data.auctions.some(row => row.id==='a3'),false);
      assert.equal((await poll('vendor')).data.listUnchanged,true);
    }
    t.diagnostic(JSON.stringify({version:ref || 'current',rfqs:count,idlePolls,metrics}));
    return metrics;
  } finally {
    await runtime.dispose();
  }
}

test('idle RFQ polling skips the full list, next poll reflects bids and invitation removal', async t => {
  // Use RFQ_BASELINE_REF to compare the same fixtures against an earlier production commit.
  const before = baselineRef ? await exercise(baselineRef,t) : null;
  const after = await exercise(null,t);
  if (before) {
    for (const role of ['procurement','vendor']) assert.ok(after[role].read < before[role].read);
  }
});

async function browserFixture(t) {
  const require = createRequire(import.meta.url);
  const paths = [...require.resolve.paths('playwright'),path.join(path.dirname(process.execPath),'../node_modules')];
  const {chromium} = require(require.resolve('playwright',{paths}));
  const runtime = new Miniflare(convertV4MiniflareOptions(runtimeOptions()));
  t.after(() => runtime.dispose());
  await setup(await runtime.getD1Database('DB'));
  const origin = (await runtime.ready).origin;
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  t.after(() => browser.close());
  const assets = path.join(root,'assets');
  const build = path.join(root,'ui','dist');
  const errors = [];
  async function open(role) {
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.routeWebSocket('**/*', () => {});
    await context.addCookies([{name:'vdp_session',value:'local-'+role,url:origin}]);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) return route.continue();
      const name = url.pathname === '/' ? 'index.html' : url.pathname;
      const file = existsSync(path.join(build,name)) ? path.join(build,name) : path.join(assets,name);
      return route.fulfill({path:file}).catch(() => route.abort());
    });
    await page.goto(origin+'/?selected=a1#/reverse-auction');
    const row = page.getByRole('button').filter({has:page.getByText('RFQ1',{exact:true})});
    await row.waitFor({timeout:10000}).catch(async error => {
      t.diagnostic(JSON.stringify({role,errors,screen:(await page.locator('body').innerText()).slice(0,250)}));
      throw error;
    });
    await row.click();
    return {page,row,context};
  }
  return {runtime,origin,open,errors};
}

test('vendor confirms the first bid and the invited negotiation, cancellation and HTML do not consume a slot', {
  skip: process.env.RFQ_BROWSER_TEST !== '1',
}, async t => {
  const {runtime,origin,open,errors} = await browserFixture(t);
  const db = await runtime.getD1Database('DB');
  await db.prepare("UPDATE auction_assignments SET acknowledged_at=NULL WHERE auction_id='a1'").run();
  await db.prepare("UPDATE users SET role='admin' WHERE id='procurement'").run();
  const {page,context} = await open('vendor');
  const admin = async (action,data) => {
    const response = await context.request.post(origin+'/api/auctions/a1/'+action,{
      headers:{origin,cookie:'vdp_session=local-procurement'},data
    });
    assert.equal(response.status(),200,await response.text());
  };
  const start = page.getByRole('button',{name:/Ajukan Penawaran/});
  const send = page.getByRole('button',{name:'Kirim Penawaran',exact:true});
  const dialog = page.getByRole('dialog',{name:'Kirim penawaran pertama?'});
  const confirm = dialog.getByRole('button',{name:'Ya, kirim penawaran'});
  const count = () => db.prepare("SELECT count(*) AS n FROM auction_bids WHERE auction_id='a1'").first('n');
  const nego = page.getByRole('button',{name:/Ajukan Nego/});
  const sendNego = page.getByRole('button',{name:'Kirim Nego',exact:true});
  async function fill(amount,negotiation=false) {
    await (negotiation ? nego : start).click();
    await page.locator('#bid-amount-input').fill(String(amount));
    await page.locator('#bid-doc-input').setInputFiles({name:'dummy.pdf',mimeType:'application/pdf',
      buffer:Buffer.from('%PDF-1.7\n% Test only\n%%EOF\n')});
    await (negotiation ? sendNego : send).click();
  }
  let posts = 0;
  page.on('request',r => {if(r.method()==='POST' && /\/a1\/(ack|bid)$/.test(r.url())) posts++;});
  await page.getByText('Sisa 2 dari 2 penawaran').waitFor();
  await fill(1500000);
  await dialog.getByText('2 penawaran per RFQ').waitFor();
  await dialog.getByText('nego 1 kali').waitFor();
  await dialog.getByText('dummy.pdf').waitFor();
  await dialog.getByText(/1\.500\.000/).waitFor();
  await dialog.getByRole('button',{name:'Batal'}).click();
  await send.click();
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(posts,0);
  await page.getByText(/Terpilih: dummy.pdf/).waitFor();
  await page.route('**/api/auctions/a1/bid',route => route.fulfill({
    status:200,contentType:'text/html',body:'<!DOCTYPE html><title>Login</title>'
  }),{times:1});
  await send.click();
  await confirm.click();
  await page.getByText(/Pengiriman belum terkonfirmasi/).waitFor();
  assert.equal(await count(),0);
  await page.getByText(/Terpilih: dummy.pdf/).waitFor();
  // The Worker can commit a PDF before a gateway loses the response. A
  // deliberate retry of the untouched draft must return the same receipt.
  let savedId;
  await page.route('**/api/auctions/a1/bid',async route => {
    const accepted = await route.fetch({maxRedirects:0});
    savedId = (await accepted.json()).id;
    await route.fulfill({status:502,contentType:'text/html',body:'<html>Bad gateway</html>'});
  },{times:1});
  await send.click();
  await confirm.click();
  await page.getByText('Penawaran ke-2 dari 2').waitFor();
  await page.getByText(/Pengiriman belum terkonfirmasi/).waitFor();
  assert.equal(await count(),1);
  assert.ok(savedId);
  const replay = page.waitForResponse(r => r.url().endsWith('/api/auctions/a1/bid'));
  await send.click();
  const receipt = await replay;
  assert.equal(receipt.status(),200);
  assert.equal((await receipt.json()).id,savedId);
  await page.getByText('Sisa 1 dari 2 penawaran').waitFor();
  assert.equal(await count(),1);
  await fill(1300000);
  await page.getByText('Batas 2 penawaran tercapai').waitFor();
  assert.equal(await count(),2);
  assert.ok(await start.isDisabled());
  await page.reload();
  await page.getByText('Batas 2 penawaran tercapai').waitFor();
  assert.ok(await start.isDisabled());
  await admin('status',{status:'closed'});
  await admin('extend',{vendorIds:['vendor'],deadline:Date.now()+3600000});
  await page.reload();
  await page.getByText('Kesempatan nego 1 kali').waitFor();
  assert.equal(await start.count(),0);
  await fill(1200000,true);
  const approval = page.getByRole('dialog',{name:'Kirim harga nego?'});
  await approval.getByText('dummy.pdf').waitFor();
  await approval.getByRole('button',{name:'Batal'}).click();
  assert.equal(await count(),2);
  await sendNego.click();
  await approval.getByRole('button',{name:'Ya, kirim nego'}).click();
  await page.getByText('Jatah nego habis').waitFor();
  assert.equal(await count(),3);
  assert.ok(await nego.isDisabled());
  await page.reload();
  await page.getByText('Jatah nego habis').waitFor();
  await page.getByText('2 Bid + 1 Nego',{exact:true}).first().waitFor();
  assert.ok(await nego.isDisabled());
  await page.getByRole('button').filter({has:page.getByText('RFQ2',{exact:true})}).click();
  await page.getByText('Sisa 2 dari 2 penawaran').waitFor();
  await fill(2000000);
  await dialog.waitFor();
  assert.deepEqual(errors,[]);
});

test('admin can invite a vendor after one bid, with no fresh slot for exhausted vendors', {
  skip: process.env.RFQ_BROWSER_TEST !== '1',
}, async t => {
  const {runtime,origin,open,errors} = await browserFixture(t);
  const db = await runtime.getD1Database('DB');
  await db.prepare("UPDATE users SET role='admin' WHERE id='procurement'").run();
  await db.prepare("INSERT INTO auction_bids VALUES ('prior','a1','vendor',2500000,10)").run();
  for (const id of ['none','exhausted']) {
    await db.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES(?,?,?,'fixture','fixture','vendor',1)").bind(id,id,id).run();
    await db.prepare("INSERT INTO auction_assignments VALUES('a1',?,1)").bind(id).run();
  }
  for (let i=1; i<=3; i++) {
    await db.prepare("INSERT INTO auction_bids VALUES (?,'a1','exhausted',?,?)").bind('old'+i,3000000-i,i).run();
  }
  const {page,context} = await open('procurement');
  const closed = await context.request.post(origin+'/api/auctions/a1/status',{headers:{origin},data:{status:'closed'}});
  assert.equal(closed.status(),200);
  await page.reload();
  await page.getByRole('button',{name:/Semua/}).first().click();
  await page.getByRole('button').filter({has:page.getByText('RFQ1',{exact:true})}).click();
  await page.getByRole('button',{name:/Perpanjang RFQ/}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox',{name:'vendor',exact:true}).check();
  assert.equal(await dialog.getByRole('checkbox').count(),1);
  // The input is in WIB, seven hours ahead of UTC. Set it to an hour from now.
  await dialog.locator('input[type=datetime-local]').fill(new Date(Date.now()+8*3600000).toISOString().slice(0,16));
  await dialog.getByRole('button',{name:'Lanjutkan'}).click();
  await page.route('**/api/auctions/a1/extend',route => route.fulfill({
    status:200,contentType:'text/html',body:'<!DOCTYPE html><title>Login</title>'
  }),{times:1});
  await dialog.getByRole('button',{name:'Perpanjang sekarang'}).click();
  await dialog.getByText(/Perpanjangan belum terkonfirmasi/).waitFor();
  await dialog.getByRole('button',{name:'Lanjutkan'}).click();
  await dialog.getByRole('button',{name:'Perpanjang sekarang'}).click();
  await dialog.waitFor({state:'hidden'});
  const {page:vendor} = await open('vendor');
  await vendor.getByText('Kesempatan nego 1 kali').waitFor();
  assert.ok(await vendor.getByRole('button',{name:/Ajukan Nego/}).isEnabled());
  assert.deepEqual(errors,[]);
});

test('two active browser tabs update on the next scheduled RFQ poll', {
  skip: process.env.RFQ_BROWSER_TEST !== '1',
}, async t => {
  const {origin,open,errors} = await browserFixture(t);
  const [staff,vendor] = await Promise.all(['procurement','vendor'].map(open));
  const nextPoll = view => view.page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === '/api/auctions' && url.searchParams.get('selected') === 'a1'
      && url.searchParams.has('listRevision') && url.searchParams.has('revision');
  },{timeout:13000}).then(response => response.json());
  const views = [staff,vendor];
  for (const result of await Promise.all(views.map(nextPoll))) assert.equal(result.listUnchanged,true);
  async function change(actor,action,data) {
    const responses = Promise.all(views.map(nextPoll));
    const start = Date.now();
    const result = await actor.context.request.post(origin+'/api/auctions/a1/'+action,{data,headers:{origin}});
    assert.ok(result.ok(),await result.text());
    const updated = await responses;
    t.diagnostic(action+' reached both tabs in '+(Date.now()-start)+' ms');
    return updated;
  }
  const bids = await change(vendor,'bid',{amount:100,rfqVersion:1});
  assert.equal(bids[0].selectedDetail.bids.length,1);
  for (const view of views) await view.row.getByText('1 Penawaran · 1 Vendor').waitFor({timeout:3000});
  const removed = await change(staff,'vendors',{add:[],remove:['vendor']});
  assert.equal(removed[1].selectedDetail,null);
  await vendor.row.waitFor({state:'detached',timeout:3000});
  await staff.row.getByText('1 Penawaran · 0 Vendor').waitFor({timeout:3000});
  const add = await staff.context.request.post(origin+'/api/auctions/a1/vendors',{
    data:{add:['vendor'],remove:[]},headers:{origin},
  });
  assert.ok(add.ok(),await add.text());
  await vendor.row.click({timeout:14000});
  const close = await staff.context.request.post(origin+'/api/auctions/a1/status',{
    data:{status:'closed'},headers:{origin},
  });
  assert.ok(close.ok(),await close.text());
  await vendor.page.getByText('Peringkat akhir saya',{exact:true}).waitFor({timeout:14000});
  await vendor.row.getByText('Ditutup',{exact:true}).waitFor();
  // Load the saved link directly, just as a returning vendor would.
  await vendor.page.goto('about:blank');
  await vendor.page.goto(origin+'/?selected=a1#/reverse-auction');
  await vendor.page.getByText('Peringkat akhir saya',{exact:true}).waitFor();
  await vendor.row.waitFor();
  assert.equal(await vendor.page.getByRole('button',{name:/Ajukan Penawaran|Kirim Penawaran/i}).count(),0);
  await vendor.page.getByRole('button',{name:/^Riwayat \(/}).click();
  await vendor.page.getByText('Penawaran Rp 100',{exact:true}).waitFor();
  await vendor.page.getByRole('button',{name:/^Live \d/}).click();
  await vendor.row.waitFor({state:'detached'});
  await vendor.page.getByRole('button',{name:/^Di Ikuti \d/}).click();
  await vendor.row.waitFor();
  assert.deepEqual(errors,[]);
});
