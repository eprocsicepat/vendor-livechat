import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {formatAuctionMoney, parseBidPrice} from '../ui/src/auctionMoney.ts';
import { downloadDraft } from '../ui/src/auctionDraft.ts';

test('bid prices preserve exact whole amounts, including pasted spreadsheet values', () => {
  for (const [input, expected] of [
    ['0', 0], ['1234.00', 1234], ['1.234', 1234], ['1.234.567,00', 1234567], ['2000,00', 2000],
    ['1000e2', null], ['1.25', null], ['1,50', null], ['-100', null], ['', null],
    ['1..200', null], ['2.300,05', null], ['1.000.000.000.001', null],
  ]) assert.equal(parseBidPrice(input, 1e12), expected, input);
  assert.equal(formatAuctionMoney(1234.5, 'IDR'), 'Rp 1.234,5');
  assert.equal(formatAuctionMoney(1234.5, 'USD'), 'USD 1.234,5');
  assert.equal(formatAuctionMoney(1234.5, 'SGD'), 'SGD 1.234,5');
});

test('email draft uses the RFQ status and only the newest PDF for each vendor', async t => {
  const urls = [];
  let eml;
  t.mock.method(globalThis,'fetch',async path => { urls.push(path); return new Response('%PDF-test'); });
  t.mock.method(globalThis,'setTimeout',() => 1);
  t.mock.method(URL,'createObjectURL',blob => { eml = blob; return 'blob:draft'; });
  const original = globalThis.document;
  globalThis.document = {createElement: () => ({click() {}})};
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  const range = ['a.1','b.1','a.2'].map(id => ({id,actor_id:id[0],actor_name:id[0],type:'bid',filename:id+'.pdf'}));
  for (const [status,label] of Object.entries({
    draft:'masih berupa draf', live:'sedang berlangsung', paused:'sedang dijeda',
    closed:'telah selesai', cancelled:'telah dibatalkan',
  })) {
    urls.length = 0;
    await downloadDraft('a','10','Barang',range,status);
    assert.deepEqual(urls, ['/api/auctions/a/summary-pdf','/api/auctions/a/document?bid=a.2','/api/auctions/a/document?bid=b.1']);
    assert.ok((await eml.text()).includes('RFQ 10 ' + label + '.'));
  }
});

test('creating and retrying a Live RFQ preserves its reference, lifecycle and invitation exactly once', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync('docs/production-schema.sql','utf8'));
  sql.exec(`INSERT INTO users(id, username, name, role, password_hash, password_salt, created_at) VALUES
    ('staff','staff','Staff','procurement','h','s',1), ('staff2','staff2','Staff 2','procurement','h','s',1),
    ('vendor','vendor','Vendor','vendor','h','s',1)`);
  const source = readFileSync('worker/index.js','utf8');
  const create = Function('invalid','reply','activeVendors','__name','return ' + source.match(/^async function createAuction\([^]*?^}/m)[0])(
    (error, status = 400) => ({error, status}), (data, status = 200) => ({...data, status}), "role='vendor' AND status='active' AND removal_batch IS NULL", fn => fn
  );
  const db = {
    prepare: query => ({bind: (...params) => ({
      first: () => sql.prepare(query).get(...params),
      run: () => ({results: query.includes('?1')
        ? sql.prepare(query).all(Object.fromEntries(params.map((value,index) => [index+1,value])))
        : sql.prepare(query).all(...params)}),
    })}),
    batch: async statements => {
      sql.exec('BEGIN');
      try { const results = statements.map(statement => statement.run()); sql.exec('COMMIT'); return results; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const now = Date.now();
  const body = {title:'Test', specification:'Item', currency:'USD', deadline:now + 3600000, vendorIds:['vendor'], initialStatus:'live', requestId:crypto.randomUUID()};
  const staff = {id:'staff'};
  const record = await create(db,staff,body,now);
  assert.equal(record.status,201);
  assert.equal(record.reference,sql.prepare('SELECT reference FROM auction_rfqs').get().reference);
  assert.deepEqual(await create(db,staff,body,now+1), {...record, status:200});
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM auctions').get().n,1);
  assert.equal(sql.prepare('SELECT status FROM auctions').get().status,'live');
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM auction_events WHERE type='lifecycle'").get().n,1);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM auction_badge_events WHERE audience='vendor:vendor'").get().n,1);
  const legacy = await create(db,staff,{...body,initialStatus:undefined,requestId:undefined},now);
  assert.equal(legacy.status,201);
  assert.equal(sql.prepare('SELECT status FROM auctions WHERE id=?').get(legacy.id).status,'draft');
  const [another, same] = await Promise.all([
    create(db,{id:'staff2'},body,now),
    create(db,staff,body,now),
  ]);
  assert.equal(another.status,201);
  assert.notEqual(another.id,same.id);
  assert.equal(same.reference,record.reference);
  assert.equal(another.reference,record.reference+'-3');
  sql.exec("CREATE TRIGGER test_activation_error BEFORE UPDATE OF status ON auctions BEGIN SELECT RAISE(ABORT,'failed activation'); END;");
  await assert.rejects(() => create(db,staff,{...body,requestId:crypto.randomUUID()},now),/failed activation/);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM auction_rfqs').get().n,3);
  sql.close();
});
