import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';

const root = path.resolve(import.meta.dirname, '..');

async function setup(t) {
  // Advance the HTTP clock deterministically to exercise the exact deadline.
  const clock = `
      import app from './worker/index.js';
      export { ChatRoom } from './worker/index.js';
      export default {async fetch(request, env, ctx) {
        const realNow = Date.now;
        const at = request.headers.get('x-test-time');
        if (at) Date.now = () => Number(at);
        try { return await app.fetch(request, env, ctx); }
        finally { Date.now = realNow; }
      }};
    `;
  const files = readdirSync(path.join(root,'worker')).filter(file=>file==='index.js' || file.endsWith('.mjs'));
  const modules = files.map(file=>({type:'ESModule',path:path.join(root,'worker',file)}));
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modulesRoot:root,
    modules:[{type:'ESModule',path:path.join(root,'rfq-clock.mjs'),contents:clock},...modules],
    compatibilityDate: '2026-11-12', cf: false, host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], durableObjects: {CHAT_ROOMS:{className:'ChatRoom', useSQLite:true}},
    bindings: {LOCAL_AUCTION_EMBED:'true'},
    outboundService: () => new Response(null, {status:503}),
  }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  const worker = await runtime.getWorker();
  const schema = readFileSync(path.join(root, 'docs/production-schema.sql'), 'utf8');
  await db.batch(unstable_splitSqlQuery(schema).map(sql => db.prepare(sql)));
  const seed = [];
  for (const id of ['admin','procurement','chosen','other','second','revoked','outsider']) {
    const role = ['admin','procurement'].includes(id) ? id : 'vendor';
    const token = createHash('sha256').update('local-'+id).digest('base64');
    seed.push(
      db.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES(?,?,?,'x','x',?,1)").bind(id,id,id,role),
      db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,unixepoch()*1000,253402300799000)').bind(token,id),
    );
  }
  seed.push(
    db.prepare("INSERT INTO auction_rfqs VALUES('r','RFQ-1','Test','Spec','procurement',1)"),
    db.prepare(`INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at,close_method)
      VALUES('a','r','live','IDR',253402300799000,'procurement',1,'auto')`),
    db.prepare("INSERT INTO auction_assignments VALUES ('a','chosen',1),('a','other',1),('a','second',NULL),('a','revoked',1)"),
    db.prepare("INSERT INTO auction_revoked_assignments VALUES ('a','revoked')"),
  );
  await db.batch(seed);
  async function request(id, route, body, expected = 200, at) {
    const headers = {origin:'http://localhost', cookie:'vdp_session=local-'+id};
    if (at) headers['x-test-time'] = String(at);
    const form = body instanceof FormData;
    const payload = form ? new Response(body) : null;
    headers['content-type'] = form ? payload.headers.get('content-type') : 'application/json';
    const response = await worker.fetch('http://localhost/api/'+route, {
      headers, method:body ? 'POST' : 'GET', body:form ? await payload.arrayBuffer() : JSON.stringify(body),
    });
    const data = await response.json();
    assert.ok([expected].flat().includes(response.status),
      `${id} ${route} returned ${response.status}, expected ${expected}: ${JSON.stringify(data)}`);
    return data;
  }
  const bid = (id, amount, expected = 201, at) =>
    request(id,'auctions/a/bid',{amount,rfqVersion:1},expected,at);
  const poll = (id, previous) => {
    const params = new URLSearchParams({selected:'a'});
    if (previous) {
      params.set('listRevision',previous.listRevision);
      params.set('revision',previous.selectedDetail?.revision ?? '');
    }
    return request(id,'auctions?'+params);
  };
  return {db,request,bid,poll};
}

test('a followed RFQ stays in vendor history after close and is read-only', async t => {
  const {db,request,bid,poll} = await setup(t);
  const first = await bid('chosen',200);
  const last = await bid('chosen',150);
  // A recorded bid still establishes participation when an old acknowledgment is missing.
  await db.prepare("UPDATE auction_assignments SET acknowledged_at=NULL WHERE auction_id='a' AND vendor_id='chosen'").run();
  const live = await poll('chosen');
  await request('procurement','auctions/a/status',{status:'closed'});
  const closed = await poll('chosen',live);
  assert.equal(closed.auctions[0].status,'closed');
  assert.equal((await poll('procurement')).auctions[0].was_extended,0);
  assert.equal('was_extended' in closed.auctions[0],false);
  assert.equal(closed.selectedDetail.auction.status,'closed');
  assert.equal((await poll('chosen',closed)).listUnchanged,true);
  const detail = await request('chosen','auctions/a');
  assert.deepEqual(detail.bids.map(row => [row.vendor_id,row.amount,row.bid_count]),[['chosen',150,2]]);
  assert.deepEqual(detail.events.filter(e => e.type==='bid').map(e => e.id),[first.id,last.id]);
  assert.deepEqual((await request('chosen','auctions/a/report')).results.map(row => row.vendor_id),['chosen']);
  assert.equal((await poll('other')).selectedDetail.auction.status,'closed'); // confirmed without a bid
  for (const id of ['second','revoked','outsider']) {
    const result = await poll(id);
    assert.deepEqual(result.auctions,[]);
    assert.equal(result.selectedDetail,null);
    await request(id,'auctions/a',undefined,404);
    await request(id,'auctions/a/report',undefined,404);
  }
  for (const [operation,body] of [
    ['bid',{amount:90,rfqVersion:1}],['ack',{rfqVersion:1}],
    ['questions',{question:'Closed RFQ question'}],['discussion',{text:'Closed RFQ note'}],
  ]) {
    await request('chosen','auctions/a/'+operation,body,[403,404,409]);
  }
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM auction_bids WHERE auction_id='a'").first('n'),2);
  await db.prepare("INSERT INTO auction_revoked_assignments VALUES('a','chosen')").run();
  const revoked = await poll('chosen',closed);
  assert.deepEqual(revoked.auctions,[]);
  assert.equal(revoked.selectedDetail,null);
  await request('chosen','auctions/a/report',undefined,404);
});

test('only Superadmin can reopen a closed RFQ for current invitees and control the restricted window', async t => {
  const {db,request,bid,poll} = await setup(t);
  const deadline = Date.now() + 3_600_000;
  const extension = {vendorIds:['chosen','second'], deadline};
  const extend = (id, body = extension, expected = 200) => request(id,'auctions/a/extend',body,expected);
  await extend('admin',extension,409);
  // The original winner changes during the extension. The previous report
  // must still rank the original bids after tax for an unselected vendor.
  await bid('chosen',149);
  await request('other','auctions/a/bid',{amount:150,rfqVersion:1,taxMode:'non_ppn'},201);
  await request('procurement','auctions/a/status',{status:'closed'});
  const before = await poll('chosen');
  const original = await request('admin','auctions/a/report');
  assert.equal(original.results[0].rank,1);
  for (const id of ['chosen','other']) {
    const {cursor} = await request(id,'auctions/badge');
    await request(id,'auctions/badge',{cursor});
  }
  await extend('admin', {...extension,deadline:1},[400,409]);
  await extend('admin', {...extension,deadline:'tomorrow'},[400,409]);
  for (const vendorIds of [[],['chosen','revoked'],['chosen','chosen'],['outsider'],['procurement']]) {
    await extend('admin',{...extension,vendorIds},[400,409]);
  }
  await extend('procurement',extension,403);
  await extend('chosen',extension,403);
  assert.equal((await poll('chosen')).auctions[0].status,'closed');
  await extend('admin');
  await extend('admin',{...extension,vendorIds:['other']},409);
  assert.equal((await request('chosen','auctions/badge')).unread,1);
  assert.equal((await request('other','auctions/badge')).unread,0);
  const updated = await poll('chosen',before);
  assert.notEqual(updated.listRevision,before.listRevision);
  assert.equal(updated.auctions[0].status,'live');
  assert.equal(updated.selectedDetail.auction.deadline,deadline);
  assert.equal(updated.selectedDetail.auction.extension?.vendorIds,undefined);
  const extensionId = updated.selectedDetail.auction.extension.eventId;
  assert.ok(extensionId);
  assert.equal(updated.auctions[0].extension.eventId,extensionId);
  const negotiation = {rfqVersion:1,negotiation:true,extensionId};
  assert.equal((await poll('chosen',updated)).selectedDetail.unchanged,true);
  const admin = await request('admin','auctions/a');
  assert.deepEqual([...admin.auction.extension.vendorIds].sort(),extension.vendorIds);
  const extendedList = await poll('procurement');
  assert.equal(extendedList.auctions[0].status,'live');
  assert.equal(extendedList.auctions[0].was_extended,1);
  assert.equal('was_extended' in updated.auctions[0],false);
  assert.deepEqual((await poll('other')).auctions,[]);
  assert.deepEqual((await poll('outsider')).auctions,[]);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM auction_assignments WHERE auction_id='a' AND vendor_id='outsider'").first('n'),0);
  await request('other','auctions/a',undefined,404);
  await request('chosen','auctions/a/report',undefined,409);
  await request('admin','auctions/a/report',undefined,409);
  assert.equal((await request('anonymous','public/auctions')).auctions.length,0);
  await bid('other',100,404);
  await request('other','auctions/a/discussion',{text:'outside'},[403,404,409]);
  await request('other','auctions/a/questions',{question:'outside'},[403,404,409]);
  await assert.rejects(db.prepare("INSERT INTO auction_bids VALUES('late','a','other',100,?)").bind(Date.now()).run(),/Auction tidak aktif/);
  await request('procurement','auctions/a/status',{status:'closed'},[403,409]);
  await request('procurement','auctions/a/vendors',{add:[],remove:['chosen']},[403,409]);
  await request('admin','auctions/a/vendors',{add:['outsider'],remove:[]},[403,409]);
  await request('second','auctions/a/ack',{rfqVersion:1});
  // An invitation and acknowledgment alone cannot replace an initial offer.
  await request('second','auctions/a/bid',{...negotiation,amount:95},409);
  await request('admin','auctions/a/vendors',{add:[],remove:['second']});
  await bid('second',95,404);
  await request('chosen','auctions/a/bid',{...negotiation,amount:201},409);
  const form = new FormData();
  form.set('rfqVersion','1');
  form.set('amount','120');
  form.set('requestId','selected-vendor-test');
  form.set('taxMode','non_ppn');
  form.set('document',new File(['%PDF-1.4\n%%EOF'],'bid.pdf',{type:'application/pdf'}));
  form.set('extensionId',extensionId);
  // An ordinary submission cannot silently use the vendor's only negotiation.
  await request('chosen','auctions/a/bid',form,409);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM auction_bid_documents").first('n'),0);
  form.set('negotiation','true');
  const receipt = await request('chosen','auctions/a/bid',form,201);
  assert.equal((await request('chosen','auctions/a/bid',form)).id,receipt.id);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM auction_bid_documents").first('n'),1);
  const negotiated = await request('chosen','auctions/a');
  assert.deepEqual(negotiated.events.filter(e=>e.type==='bid').map(e=>e.negotiation),[0,1]);
  await request('chosen','auctions/a/bid',{...negotiation,amount:110},409);
  await request('other','auctions/a/document?bid='+encodeURIComponent(receipt.id),undefined,404);
  await request('other','auctions/a/report',undefined,404);
  assert.equal((await request('other','dashboard')).activity[0].status,'closed');
  assert.equal((await request('chosen','dashboard')).activity[0].status,'live');
  await request('admin','auctions/a/status',{status:'closed'});
  const closedList = await poll('procurement',extendedList);
  assert.equal(closedList.auctions[0].status,'closed');
  assert.equal(closedList.auctions[0].extension,undefined);
  assert.equal(closedList.auctions[0].was_extended,1);
  assert.equal((await poll('procurement',closedList)).listUnchanged,true);
  const final = await request('procurement','auctions/a/report');
  assert.deepEqual(final.results.filter(row=>row.bid_count).map(row=>[row.vendor_id,row.rank,row.amount,row.bid_count]),
    [['chosen',1,120,2],['other',2,150,1]]);
  await bid('chosen',90,[403,404,409]);
  await extend('admin',{vendorIds:['other'],deadline:deadline+60_000});
  assert.deepEqual((await poll('chosen')).auctions,[]);
  await bid('chosen',90,404);
  const nextId = (await request('other','auctions/a')).auction.extension.eventId;
  assert.ok(nextId);
  assert.notEqual(nextId,extensionId);
  await request('other','auctions/a/bid',{...negotiation,amount:100},409);
  await request('other','auctions/a/bid',{...negotiation,extensionId:nextId,amount:100},201);
  const repeated = await poll('procurement');
  assert.equal(repeated.auctions.length,1);
  assert.equal(repeated.auctions[0].was_extended,1);
  // Reinviting either vendor must not grant a fresh negotiation slot.
  await request('admin','auctions/a/status',{status:'closed'});
  await extend('admin',{vendorIds:['other','chosen'],deadline:deadline+120_000});
  for (const vendor of ['chosen','other']) {
    const reopened = await request(vendor,'auctions/a');
    assert.deepEqual(reopened.events.filter(e=>e.type==='bid').map(e=>e.negotiation),[0,1]);
    await request(vendor,'auctions/a/bid',{...negotiation,extensionId:reopened.auction.extension.eventId,amount:90},409);
  }
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM auction_bids WHERE auction_id='a'").first('n'),4);
});

test('timeout permits a restricted extension, fixes its deadline and regenerates the final report at expiry', async t => {
  const {db,request,bid,poll} = await setup(t);
  await bid('other',200);
  await bid('chosen',220);
  await db.prepare("UPDATE auctions SET deadline=1 WHERE id='a'").run();
  const deadline = Date.now() + 90_000;
  await request('admin','auctions/a/extend',{vendorIds:['chosen'],deadline});
  const extensionId = (await request('chosen','auctions/a')).auction.extension.eventId;
  const negotiation = {rfqVersion:1,negotiation:true,extensionId};
  await request('chosen','auctions/a/bid',{...negotiation,amount:100},201);
  const active = await poll('chosen');
  assert.equal(active.auctions[0].deadline,deadline,'normal automatic extensions cannot move the Superadmin deadline');
  await request('chosen','auctions/a/bid',{...negotiation,amount:99},[403,404,409],deadline);
  const end = await poll('chosen',active);
  assert.equal(end.auctions[0].status,'closed');
  assert.equal((await poll('admin')).auctions[0].was_extended,1);
  assert.equal('was_extended' in end.auctions[0],false);
  assert.equal(end.selectedDetail.auction.status,'closed');
  assert.deepEqual(end.selectedDetail.bids.map(row => row.vendor_id),['chosen']);
  const final = await request('admin','auctions/a/report');
  assert.equal(final.report.closed_at,deadline);
  assert.equal(final.results[0].vendor_id,'chosen');
  assert.equal(final.results[0].amount,100);
  assert.equal((await request('admin','dashboard')).activity.find(row=>row.vendor_id==='chosen').closed_at,deadline);
});
