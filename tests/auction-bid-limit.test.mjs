import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {countedBid,rankedAuctionBids} from '../worker/dashboard-query.mjs';
import {appendBidDocument} from '../worker/bid-document-storage.mjs';
import {rankedBidLines} from '../worker/auction-attachment-pdf.mjs';

const source = readFileSync('worker/index.js', 'utf8');
const code = source.slice(source.indexOf('var reply ='), source.indexOf('__name(auctionApi,'));
const auctionApi = Function('countedBid','rankedAuctionBids','appendBidDocument','rankedBidLines',
  'const __name=x=>x;' + code + ';return auctionApi;')(countedBid,rankedAuctionBids,appendBidDocument,rankedBidLines);

function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync('docs/production-schema.sql', 'utf8'));
  sql.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES
      ('a','a','Admin','h','s','admin',1),('v','v','Vendor A','h','s','vendor',1),
      ('w','w','Vendor B','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES
      ('r','01','Test','Spec','a',1),('r2','02','Other','Spec','a',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES
      ('room','r','live','IDR',253402300799000,'a',1),('other','r2','live','IDR',253402300799000,'a',1);
    INSERT INTO auction_assignments VALUES ('room','v',1),('room','w',1),('other','v',1);
  `);
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {bind(...values) {
        const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((v,i) => [i+1,v]))] : values;
        return {
          first: () => stmt.get(...args),
          all: () => ({results:stmt.all(...args)}),
          run: () => ({meta:stmt.run(...args)}),
        };
      }};
    },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map(stmt => ({...stmt.all(),meta:sql.prepare('SELECT changes() AS changes').get()}));
        sql.exec('COMMIT');
        return results;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
  };
  async function post(actor, room, action, body) {
    const user = sql.prepare('SELECT id,role,name FROM users WHERE id=?').get(actor);
    const request = new Request('https://portal/api/auctions/'+room+'/'+action, {
      method:'POST',body:body instanceof FormData ? body : JSON.stringify(body),
    });
    const response = await auctionApi(request, {DB:db}, user);
    return {status:response.status, data:await response.json()};
  }
  function bid(amount, {actor='v',room='room',requestId,rfqVersion=1,taxMode,negotiation,extensionId,pdf}={}) {
    if (negotiation && extensionId === undefined) {
      extensionId = sql.prepare('SELECT event_id FROM auction_extensions WHERE auction_id=?').get(room)?.event_id;
    }
    if (pdf === undefined) return post(actor,room,'bid',{amount,rfqVersion,requestId,taxMode,negotiation,extensionId});
    const form = new FormData();
    form.set('amount', String(amount));
    form.set('rfqVersion', String(rfqVersion));
    form.set('requestId', requestId);
    if (taxMode !== undefined) form.set('taxMode',taxMode);
    if (negotiation !== undefined) form.set('negotiation',String(negotiation));
    if (extensionId !== undefined) form.set('extensionId',extensionId);
    form.set('document', new Blob([pdf], {type:'application/pdf'}), 'offer.pdf');
    return post(actor,room,'bid',form);
  }
  async function extend(vendorIds=['v']) {
    const closed = await post('a','room','status',{status:'closed'});
    assert.equal(closed.status,200,JSON.stringify(closed.data));
    const opened = await post('a','room','extend',{vendorIds,deadline:Date.now()+3600000});
    assert.equal(opened.status,200,JSON.stringify(opened.data));
    return sql.prepare("SELECT event_id FROM auction_extensions WHERE auction_id='room'").get().event_id;
  }
  async function vendorDetail() {
    const response = await auctionApi(new Request('https://portal/api/auctions/room'),{DB:db},{id:'v',role:'vendor'});
    assert.equal(response.status,200);
    return response.json();
  }
  const count = (table,where='1') => sql.prepare('SELECT count(*) AS n FROM '+table+' WHERE '+where).get().n;
  return {sql,bid,count,extend,vendorDetail};
}

function conflict({status,data},message) {
  assert.equal(status,409,JSON.stringify(data));
  if (message) assert.match(data.error,message);
}

test('two regular bids per vendor and RFQ, failed attempts and replays consume no slots', async t => {
  const {bid,count} = fixture(t);
  const first = await bid(300,{requestId:'request-01'});
  assert.equal(first.status,201);
  assert.equal((await bid(0)).status,400);
  conflict(await bid(400));
  conflict(await bid(250,{rfqVersion:2}));
  assert.equal((await bid(250,{pdf:'invalid',requestId:'invalid-pdf'})).status,400);
  assert.deepEqual(await bid(300,{requestId:'request-01'}),{status:200,data:first.data});
  conflict(await bid(250,{negotiation:true}));
  const second = await bid(200,{requestId:'request-02'});
  assert.equal(second.status,201);
  conflict(await bid(100),/2/);
  conflict(await bid(100,{requestId:'request-03'}),/2/);
  conflict(await bid(100,{negotiation:true}));
  conflict(await bid(90,{requestId:'request-02'}));
  conflict(await bid(200,{requestId:'request-02',taxMode:'non_ppn'}));
  assert.deepEqual(await bid(200,{requestId:'request-02'}),{status:200,data:second.data});
  assert.equal(count('auction_bids'),2);
  assert.equal(count('auction_audit',"action='bid'"),2);
  assert.equal(count('auction_events',"type='bid'"),2);
  assert.equal((await bid(300,{actor:'w',requestId:'request-01'})).status,201);
  assert.equal((await bid(300,{room:'other',requestId:'request-01'})).status,201);
});

test('one negotiation after either one or two regular bids, never renewed by another extension', async t => {
  const {bid,count,extend} = fixture(t);
  const first = await bid(300,{requestId:'request-01'});
  assert.equal(first.status,201);
  for (const amount of [300,200]) assert.equal((await bid(amount,{actor:'w'})).status,201);
  const extensionId = await extend(['v','w']);
  // An old request may arrive late. Never silently turn a regular bid into a negotiation.
  assert.deepEqual(await bid(300,{requestId:'request-01'}),{status:200,data:first.data});
  conflict(await bid(250));
  conflict(await bid(240,{negotiation:false}));
  conflict(await bid(310,{negotiation:true}));
  const offer = {negotiation:true,extensionId,requestId:'negotiation-01'};
  const accepted = await bid(200,offer);
  assert.equal(accepted.status,201);
  assert.deepEqual(await bid(200,offer),{status:200,data:accepted.data});
  conflict(await bid(190,offer));
  conflict(await bid(200,{...offer,taxMode:'non_ppn'}));
  conflict(await bid(180,{negotiation:true}));
  conflict(await bid(170));
  assert.equal((await bid(100,{...offer,actor:'w'})).status,201);
  conflict(await bid(90,{negotiation:true,actor:'w'}));
  await extend(['v','w']);
  assert.deepEqual(await bid(200,offer),{status:200,data:accepted.data});
  for (const actor of ['v','w']) conflict(await bid(80,{actor,negotiation:true}));
  assert.equal(count('auction_bids',"vendor_id='v'"),2);
  assert.equal(count('auction_bids',"vendor_id='w'"),3);
  assert.equal(count('auction_audit',"action='bid'"),5);
});

test('a negotiation needs a prior offer and a current restricted invitation', async t => {
  const {bid,count,extend} = fixture(t);
  assert.equal((await bid(300,{actor:'w'})).status,201);
  await extend(['v']);
  conflict(await bid(250,{negotiation:true}));
  conflict(await bid(240));
  assert.equal((await bid(200,{actor:'w',negotiation:true})).status,404);
  await extend(['w']);
  assert.equal((await bid(180,{actor:'w',negotiation:true})).status,201);
  assert.equal(count('auction_bids'),2);
});

test('a stale negotiation form cannot use a slot in a newly opened extension', async t => {
  const {bid,count,extend} = fixture(t);
  assert.equal((await bid(300)).status,201);
  const previous = await extend();
  const current = await extend();
  assert.notEqual(previous,current);
  conflict(await bid(240,{negotiation:true,extensionId:previous}));
  conflict(await bid(230,{negotiation:true,extensionId:''}));
  assert.equal(count('auction_bids'),1);
  assert.equal((await bid(200,{negotiation:true,extensionId:current})).status,201);
});

test('three or more historical bids block negotiation, including bids excluded from ranking', async t => {
  const {bid,sql,count,extend} = fixture(t);
  sql.exec(`INSERT INTO auction_bids VALUES
    ('old-1','room','v',400,2),('old-2','room','v',300,3),('old-3','room','v',200,4),
    ('old-4','room','w',400,2),('old-5','room','w',300,3),('old-6','room','w',200,4),('old-7','room','w',100,5);
    INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
    VALUES ('excluded-bid:old-1','room','a','bid_excluded',6,'{}')`);
  const history = () => sql.prepare('SELECT * FROM auction_bids ORDER BY id').all();
  const before = history();
  assert.equal(count('auction_bids b',countedBid),6);
  conflict(await bid(90));
  await extend(['v','w']);
  for (const actor of ['v','w']) conflict(await bid(80,{actor,negotiation:true}));
  assert.deepEqual(history(),before);
});

test('unmarked legacy bids retain their phase after reopening without exposing other invitees', async t => {
  const {bid,sql,count,extend,vendorDetail} = fixture(t);
  assert.equal((await bid(300)).status,201);
  await extend();
  // Simulate the old Worker. Only the schema trigger writes the bid event, with no phase flag.
  sql.exec(`INSERT INTO auction_bids
    SELECT 'legacy','room','v',200,started_at FROM auction_extensions WHERE auction_id='room'`);
  conflict(await bid(150,{negotiation:true}));
  const eventId = await extend(['v','w']);
  const detail = await vendorDetail();
  assert.equal(detail.auction.extension.eventId,eventId);
  assert.equal('vendorIds' in detail.auction.extension,false);
  assert.equal(detail.events.some(e=>e.type==='restricted_extension'),false);
  assert.deepEqual(detail.events.filter(e=>e.type==='bid').map(e=>e.negotiation),[0,1]);
  conflict(await bid(100,{negotiation:true}));
  assert.equal(count('auction_bids'),2);
  assert.equal(count('auction_events',"type='restricted_extension'"),2);
});

for (const negotiation of [false,true]) {
  test('two overlapping requests compete for one '+(negotiation?'negotiation':'regular')+' slot', async t => {
    const {bid,count,extend} = fixture(t);
    assert.equal((await bid(300)).status,201);
    if (negotiation) await extend();
    const results = await Promise.all([
      bid(200,{requestId:'parallel-1',negotiation}),
      bid(100,{requestId:'parallel-2',negotiation}),
    ]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.equal(count('auction_bids'),2);
    assert.equal(count('auction_audit',"action='bid'"),2);
  });
}

test('multipart PDF bids require the correct phase and retries create no additional documents', async t => {
  const {bid,count,extend,sql} = fixture(t);
  // Match the Worker binary API on Node versions without Uint8Array.toHex.
  if (!Uint8Array.prototype.toHex) {
    Object.defineProperty(Uint8Array.prototype,'toHex',{configurable:true,value(){return Buffer.from(this).toString('hex')}});
    t.after(() => { delete Uint8Array.prototype.toHex; });
  }
  const pdf = '%PDF-1.7\nFixture\n%%EOF';
  assert.equal((await bid(300)).status,201);
  conflict(await bid(250,{pdf,requestId:'pdf-early',negotiation:true}));
  assert.equal((await bid(200,{pdf,requestId:'pdf-bid-02'})).status,201);
  conflict(await bid(180,{pdf,requestId:'pdf-bid-03'}),/2/);
  await extend();
  conflict(await bid(150,{pdf,requestId:'pdf-no-flag'}));
  const offer = {pdf,requestId:'pdf-negotiation',negotiation:true,taxMode:'non_ppn'};
  const accepted = await bid(100,offer);
  assert.equal(accepted.status,201);
  assert.deepEqual(await bid(100,offer),{status:200,data:accepted.data});
  conflict(await bid(100,{...offer,taxMode:'ppn'}));
  conflict(await bid(90,{...offer,requestId:'pdf-extra'}));
  conflict(await bid(80,{negotiation:true}));
  const stored = sql.prepare("SELECT detail FROM auction_events WHERE id=?").get(accepted.data.id);
  assert.equal(JSON.parse(stored.detail).taxMode,'non_ppn');
  assert.equal(count('auction_bids'),3);
  assert.equal(count('auction_audit',"action='bid'"),3);
  assert.equal(count('auction_bid_documents'),2);
  assert.equal(count('vdp_integrations',"name LIKE 'google_drive_bid_pdf:%'"),2);
});
