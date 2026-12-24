import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {countedBid} from '../worker/dashboard-query.mjs';
import {appendBidDocument} from '../worker/bid-document-storage.mjs';

const source = readFileSync('worker/index.js', 'utf8');
const code = source.slice(source.indexOf('var reply ='), source.indexOf('__name(auctionApi,'));
const auctionApi = Function('countedBid', 'appendBidDocument',
  'const __name=x=>x;' + code + ';return auctionApi;')(countedBid, appendBidDocument);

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
  function bid(amount, {actor='v',room='room',requestId,rfqVersion=1,taxMode,pdf}={}) {
    if (pdf === undefined) return post(actor,room,'bid',{amount,rfqVersion,requestId,taxMode});
    const form = new FormData();
    form.set('amount', String(amount));
    form.set('rfqVersion', String(rfqVersion));
    form.set('requestId', requestId);
    form.set('document', new Blob([pdf], {type:'application/pdf'}), 'offer.pdf');
    return post(actor,room,'bid',form);
  }
  const count = (table,where='1') => sql.prepare('SELECT count(*) AS n FROM '+table+' WHERE '+where).get().n;
  return {sql,post,bid,count};
}

function limited({status,data}) {
  assert.equal(status,409,JSON.stringify(data));
  assert.match(data.error,/3/);
}

test('three saved bids per vendor and RFQ, failed attempts and replays consume no slots', async t => {
  const {bid,count} = fixture(t);
  const first = await bid(300,{requestId:'request-01'});
  assert.equal(first.status,201);
  assert.equal((await bid(0)).status,400);
  assert.equal((await bid(400)).status,409);
  assert.equal((await bid(250,{rfqVersion:2})).status,409);
  assert.equal((await bid(250,{pdf:'invalid',requestId:'invalid-pdf'})).status,400);
  assert.deepEqual(await bid(300,{requestId:'request-01'}),{status:200,data:first.data});
  assert.equal((await bid(200)).status,201);
  const third = await bid(100,{requestId:'request-03'});
  assert.equal(third.status,201);
  limited(await bid(80));
  limited(await bid(70,{requestId:'request-04'}));
  assert.deepEqual(await bid(100,{requestId:'request-03'}),{status:200,data:third.data});
  assert.equal((await bid(60,{requestId:'request-03'})).status,409);
  assert.equal((await bid(100,{requestId:'request-03',taxMode:'non_ppn'})).status,409);
  assert.deepEqual(await bid(100,{requestId:'request-03'}),{status:200,data:third.data});
  assert.equal(count('auction_bids'),3);
  assert.equal(count('auction_audit',"action='bid'"),3);
  assert.equal(count('auction_events',"type='bid'"),3);
  assert.equal((await bid(300,{actor:'w',requestId:'request-01'})).status,201);
  assert.equal((await bid(300,{room:'other',requestId:'request-01'})).status,201);
});

test('historical bids above the limit stay intact, but another bid is refused', async t => {
  const {bid,sql} = fixture(t);
  sql.exec(`INSERT INTO auction_bids VALUES
    ('old-1','room','v',400,2),('old-2','room','v',300,3),
    ('old-3','room','v',200,4),('old-4','room','v',100,5)`);
  const history = () => sql.prepare('SELECT * FROM auction_bids ORDER BY created_at').all();
  const before = history();
  limited(await bid(90));
  assert.deepEqual(history(),before);
});

test('two overlapping requests for the final slot cannot both insert', async t => {
  const {bid,count} = fixture(t);
  assert.equal((await bid(400)).status,201);
  assert.equal((await bid(300)).status,201);
  const results = await Promise.all([bid(200,{requestId:'parallel-1'}),bid(100,{requestId:'parallel-2'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  limited(results.find(r=>r.status===409));
  assert.equal(count('auction_bids'),3);
});

test('a restricted extension retains all saved bids, including bids excluded from ranking', async t => {
  const {bid,post,sql,count} = fixture(t);
  for (const amount of [300,200,100]) {
    assert.equal((await bid(amount,{requestId:'request-'+amount})).status,201);
    if (amount > 100) assert.equal((await bid(amount,{actor:'w'})).status,201);
  }
  assert.equal((await post('a','room','status',{status:'closed'})).status,200);
  sql.exec(`INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
    VALUES ('excluded-bid:room/v/request-300','room','a','bid_excluded',2,'{}')`);
  assert.equal((await post('a','room','extend',{vendorIds:['v','w'],deadline:Date.now()+3600000})).status,200);
  limited(await bid(90));
  assert.equal((await bid(90,{actor:'w'})).status,201);
  limited(await bid(80,{actor:'w'}));
  assert.equal(count('auction_bids'),6);
  assert.equal(count('auction_bids b',countedBid),5);
});

test('PDF bids share the same limit, retries and fourth attempts create no extra documents', async t => {
  const {bid,count} = fixture(t);
  // Match the Worker binary API on Node versions without Uint8Array.toHex.
  if (!Uint8Array.prototype.toHex) {
    Object.defineProperty(Uint8Array.prototype,'toHex',{configurable:true,value(){return Buffer.from(this).toString('hex')}});
    t.after(() => { delete Uint8Array.prototype.toHex; });
  }
  const pdf = '%PDF-1.7\nFixture\n%%EOF';
  assert.equal((await bid(300)).status,201);
  assert.equal((await bid(200,{pdf,requestId:'pdf-bid-02'})).status,201);
  const third = await bid(100,{pdf,requestId:'pdf-bid-03'});
  assert.equal(third.status,201);
  assert.deepEqual(await bid(100,{pdf,requestId:'pdf-bid-03'}),{status:200,data:third.data});
  limited(await bid(90,{pdf,requestId:'pdf-bid-04'}));
  limited(await bid(80));
  assert.equal(count('auction_bids'),3);
  assert.equal(count('auction_audit',"action='bid'"),3);
  assert.equal(count('auction_bid_documents'),2);
  assert.equal(count('vdp_integrations',"name LIKE 'google_drive_bid_pdf:%'"),2);
});
