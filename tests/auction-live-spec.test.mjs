import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {inflateSync} from 'node:zlib';

// Only the unused Durable Object base class is platform-specific in these HTTP tests.
const hooks = registerHooks({resolve(name, context, next) {
  return name === 'cloudflare:workers'
    ? {url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true}
    : next(name, context);
}});
const {default: worker} = await import('../worker/index.js');
hooks.deregister();

function localD1(sql) {
  function prepare(query, values = []) {
    const statement = sql.prepare(query);
    const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((value, i) => [i + 1, value]))] : values;
    function execute() {
      const results = statement.all(...args);
      return {results, meta: {changes: sql.prepare('SELECT changes() AS n').get().n}};
    }
    return {
      bind: (...v) => prepare(query, v),
      first: () => statement.get(...args) ?? null, all: execute, run: execute,
    };
  }
  return {prepare, batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.run());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  }};
}

test('live RFQ specifications follow Barang while past bids and closed RFQs retain their descriptions', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  sql.exec(read('docs/production-schema.sql'));
  const migration = read('migrations/8809-live-item-specs.sql');
  // Seed existing production data before running the synchronization triggers and backfill.
  for (const [,name] of migration.matchAll(/CREATE TRIGGER\s+(?:IF NOT EXISTS\s+)?(\w+)/gi)) {
    sql.exec('DROP TRIGGER IF EXISTS ' + name);
  }
  const env = {DB: localD1(sql)};
  const now = Date.now();
  const marker = '\n%%RA-DATA%%';
  const oldSpec = 'https://example.test/product/207';
  const currentSpec = 'APAR Mobil Powder 3Kg';
  const record = {id:'master-207', itemCode:'B00000207', itemName:'APAR', specification:currentSpec};
  const item = {code:record.itemCode, name:'APAR', qty:8, uom:'PC', spec:oldSpec};
  const missingItem = {code:'missing', name:'Other', qty:1, uom:'PC', spec:'RFQ description only'};
  const original = 'Notes' + marker + JSON.stringify({items:[item, missingItem], notes:'Original RFQ notes'});
  for (const [id, role] of [['staff','procurement'],['admin','admin'],['vendor','vendor'],['waiting','vendor']]) {
    sql.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES (?,?,?,'h','s',?,?)").run(id,id,id,role,now);
    const hash = createHash('sha256').update(id).digest('base64');
    sql.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)').run(hash,id,now,now+3600000);
  }
  sql.prepare("INSERT INTO portal_catalog(kind,id,record) VALUES ('barang',?,?)").run(record.id,JSON.stringify(record));
  for (const [id,status,spec] of [['a','live',original], ['archive','closed',original], ['free','live','Freeform instructions']]) {
    sql.prepare("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES (?,?,?,?,'staff',?)").run(id,id,id,spec,now);
    sql.prepare("INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES (?,?,?,'IDR',?,'staff',?)").run(id,id,status,now+3600000,now);
    sql.prepare("INSERT INTO auction_assignments VALUES (?, 'vendor', ?)").run(id,now);
  }
  sql.exec(migration);

  async function request(id, path, body, expected = 200) {
    const origin = 'https://portal.test';
    const response = await worker.fetch(new Request(origin+'/api/'+path, {
      method: body ? 'POST' : 'GET',
      headers: {origin, cookie:'vdp_session='+id, 'content-type':'application/json'},
      body: body ? JSON.stringify(body) : undefined,
    }), env);
    const content = await response.json();
    assert.equal(response.status, expected, JSON.stringify(content));
    return content;
  }
  const lines = detail => JSON.parse(detail.auction.specification.split(marker)[1]).items;
  const get = (id, query = '') => request('vendor','auctions/'+id+query);
  const selected = async revision => (await request('vendor','auctions?selected=a' +
    (revision ? '&revision='+encodeURIComponent(revision) : ''))).selectedDetail;
  const update = specification => request('staff','catalog/barang',{create:false, record:{...record,specification}});
  const submit = (spec, price, expected, requestId, taxMode) => request('vendor','auctions/a/bid',{
    rfqVersion:1, amount:price * item.qty + 10, requestId, taxMode,
    items:[{...item,spec,unitPrice:price}, {...missingItem,unitPrice:10}],
  },expected);
  const room = await selected();
  assert.deepEqual(lines(room), [{...item,spec:currentSpec}, missingItem]);
  assert.equal((await get('archive')).auction.specification, original);
  assert.equal((await get('free')).auction.specification, 'Freeform instructions');
  assert.equal((await selected(room.revision)).unchanged, true);
  await submit(oldSpec,100,409);
  const firstBid = await submit(currentSpec,100,201,'test-bid-one');
  const beforeEdit = await selected();
  const secondSpec = 'https://shopee.co.id/product/207';
  await update(secondSpec);
  const refreshed = await selected(beforeEdit.revision);
  assert.deepEqual(lines(refreshed), [{...item,spec:secondSpec}, missingItem]);
  assert.equal(refreshed.auction.status,'live');
  assert.equal(refreshed.auction.rfq_version,1);
  assert.equal(refreshed.assignment.acknowledged_at,now);
  const firstEvent = refreshed.events.find(e => e.id === firstBid.id);
  assert.equal(JSON.parse(firstEvent.detail).items[0].spec,currentSpec);
  assert.equal((await submit(currentSpec,100,200,'test-bid-one')).id, firstBid.id);
  await submit(currentSpec,90,409);
  await submit(undefined,90,400,undefined,'invalid');
  const legacyBid = await submit(undefined,90,201,undefined,'non_ppn');
  const legacyEvent = (await get('a')).events.find(e => e.id === legacyBid.id);
  assert.equal(JSON.parse(legacyEvent.detail).taxMode, "non_ppn");
  assert.equal(JSON.parse(legacyEvent.detail).items[0].spec, secondSpec);
  // A master edit can also complete after a bid is validated, before its batch is committed.
  const originalBatch = env.DB.batch;
  env.DB.batch = statements => {
    env.DB.batch = originalBatch;
    sql.prepare("UPDATE portal_catalog SET record=json_set(record,'$.specification','') WHERE kind='barang' AND id=?").run(record.id);
    return originalBatch(statements);
  };
  await submit(secondSpec,80,409);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM auction_bids').get().n, 2);
  assert.equal(lines(await get('a'))[0].spec ?? '', '');
  await request('staff','auctions/a/status',{status:'closed'});
  await update('Next procurement specification');
  assert.equal(lines(await get('a'))[0].spec ?? '', '');
  assert.equal((await get('archive')).auction.specification, original);
  // A catalog update may expand a previously editable structured RFQ past 4000 characters.
  sql.prepare("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('oversize','large','large',?,'staff',?)").run(original,now);
  sql.prepare("INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('oversize','oversize','live','IDR',?,'staff',?)").run(now+3600000,now);
  const edit = (id, specification, status) => request('staff','auctions/'+id+'/edit',{
    title:'Updated title', currency:'IDR', deadline:now+3600000, rfqVersion:1, specification,
  },status);
  const longText = 'Bracket and cylinder details. '.repeat(170);
  await update(longText);
  const expanded = sql.prepare("SELECT specification FROM auction_rfqs WHERE id='oversize'").get().specification;
  assert.ok(expanded.length > 4000);
  await edit('free',expanded,400);
  await edit('oversize','X'.repeat(4001),400);
  await edit('oversize',expanded.replace(longText,'X'.repeat(4100)),400);
  await edit('oversize','X'.repeat(4000)+expanded,400);
  await edit('oversize',expanded.replace('Original RFQ notes','Updated RFQ notes'),200);
  const revised = sql.prepare("SELECT specification FROM auction_revisions WHERE auction_id='oversize' AND version=2").get();
  assert.equal(JSON.parse(revised.specification.split(marker)[1]).items[0].spec, longText);

  await t.test('print and email PDFs use current master descriptions and the original bid quantities and prices', async () => {
    const currentDescription = 'APAR Mobil Powder 3Kg with bracket';
    await update(currentDescription);
    const bidEvent = () => sql.prepare('SELECT detail FROM auction_events WHERE id=?').get(legacyBid.id).detail;
    const stored = bidEvent();
    assert.equal(JSON.parse(stored).items[0].spec, secondSpec);
    const letterhead = readFileSync(new URL('../assets/kop-surat-sei.png', import.meta.url));
    env.ASSETS = {fetch: () => new Response(letterhead, {headers: {'content-type':'image/png'}})};
    for (const [query, disposition] of [['?inline=1', 'inline'], ['', 'attachment']]) {
      const response = await worker.fetch(new Request('https://portal.test/api/auctions/a/summary-pdf'+query, {
        headers: {cookie:'vdp_session=staff'},
      }), env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      assert.equal(response.headers.get('content-disposition').split(';')[0], disposition);
      const pdf = Buffer.from(await response.arrayBuffer()).toString('latin1');
      const streams = Array.from(pdf.matchAll(/\/Length\s+(\d+)\s*>>\s*stream\r?\n/g),
        match => inflateSync(Buffer.from(match.input.slice(match.index + match[0].length, match.index + match[0].length + Number(match[1])), 'latin1')).toString('latin1')).join('\n');
      const text = Array.from(streams.matchAll(/<([\da-f]+)> Tj/gi),
        match => Buffer.from(match[1], 'hex').toString('latin1')).join('\n').replaceAll('\u00a0',' ');
      const details = text.match(/Detail penawaran per barang([\s\S]*?)Riwayat Submit Penawaran/);
      assert.ok(details, 'the printed details appear between sections 2 and 3');
      assert.match(details[1], /APAR \(B00000207\)[\s\S]*8 PC\s+Rp\s*90\s+Rp\s*720/);
      assert.match(details[1], /Other \(missing\)[\s\S]*1 PC\s+Rp\s*10\s+Rp\s*10/);
      assert.match(details[1], /Subtotal \(Excl\. PPN\): Rp\s*730/);
      assert.doesNotMatch(text, /PPN 11%/);
      assert.match(text, /Non PPN\s*·\s*Rp\s*0/);
      assert.match(details[1], /Non PPN: Rp\s*0\s*·\s*Incl\. PPN: Rp\s*730/);
      assert.ok(details[1].includes(currentDescription));
      assert.doesNotMatch(details[1], /shopee\.co\.id|RFQ description only/);
      const linkTargets = Array.from(streams.matchAll(/\/URI\s+<([\da-f]+)>/gi),
        match => Buffer.from(match[1], 'hex').toString('utf8'));
      assert.ok(!linkTargets.includes(secondSpec));
    }
    assert.equal(bidEvent(), stored);
  });

  await t.test('web bid details expose current master specifications only for visible bid lines', async () => {
    const latest = 'Current APAR specification for the web';
    await update(latest);
    sql.prepare("INSERT INTO auction_assignments VALUES ('a','waiting',?)").run(now);
    for (const role of ['staff','admin','vendor']) {
      const detail = await request(role,'auctions/a');
      assert.deepEqual(detail.bidItemSpecifications, [{code:record.itemCode, spec:latest}]);
      const bid = detail.bids.find(b => b.bid_id === legacyBid.id);
      assert.equal(bid.amount,730);
      const storedLines = JSON.parse(detail.events.find(e => e.id === bid.bid_id).detail).items;
      assert.deepEqual(storedLines.map(i => [i.code,i.spec,i.qty,i.unitPrice]), [
        [record.itemCode,secondSpec,8,90],
        [missingItem.code,missingItem.spec,1,10],
      ]);
    }
    const waiting = (await request('waiting','auctions?selected=a')).selectedDetail;
    assert.deepEqual(waiting.bids,[]);
    assert.deepEqual(waiting.bidItemSpecifications,[]);
    assert.deepEqual((await selected()).bidItemSpecifications, [{code:record.itemCode, spec:latest}]);
    const duplicate = {...record,id:'another-master-record',specification:'Ambiguous match'};
    sql.prepare("INSERT INTO portal_catalog(kind,id,record) VALUES ('barang',?,?)").run(duplicate.id,JSON.stringify(duplicate));
    assert.deepEqual((await get('a')).bidItemSpecifications,[]);
  });

  await t.test('ranks current offers by gross total before vendor filtering, including closed reports', async () => {
    sql.prepare("INSERT INTO auction_assignments VALUES ('free','waiting',?)").run(now);
    const bid = (user,amount,taxMode) => request(user,'auctions/free/bid',{rfqVersion:1,amount,taxMode},201);
    const ranks = rows => rows.map(r => [r.vendor_id,r.rank]);
    const roomFor = async user => ranks((await request(user,'auctions/free')).bids);
    await bid('vendor',100000); // Legacy default PPN. Both totals are 111,000.
    await bid('waiting',111000,'non_ppn');
    assert.deepEqual(await roomFor('staff'), [['vendor',1],['waiting',2]]);
    await bid('waiting',99000,'non_ppn');
    await bid('vendor',90123,'ppn');
    const expected = [['waiting',1],['vendor',2]];
    assert.deepEqual(await roomFor('staff'), expected);
    assert.deepEqual(await roomFor('vendor'), [['vendor',2]]);
    await request('staff','auctions/free/status',{status:'closed'});
    assert.deepEqual(await roomFor('staff'), expected);
    assert.deepEqual(ranks((await request('staff','auctions/free/report')).results), expected);
    assert.deepEqual(ranks((await request('vendor','auctions/free/report')).results), [['vendor',2]]);
  });
});
