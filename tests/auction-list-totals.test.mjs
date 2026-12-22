import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { rankedBidLines } from '../worker/auction-attachment-pdf.mjs';
import { rankedAuctionBids, countedBid } from '../worker/dashboard-query.mjs';
import { readLocalBidPdf } from '../worker/bid-document-storage.mjs';

test('staff auction totals follow bids and invitations, including historical data', () => {
  const db = new DatabaseSync(':memory:');
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const migration = read('migrations/8804-auction-list-totals.sql');
  db.exec(read('docs/production-schema.sql'));
  for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'auction_list_*'").all()) {
    db.exec('DROP TRIGGER ' + name);
  }
  db.exec('DROP TABLE auction_list_totals');

  db.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
      VALUES ('p','p','P','h','s','procurement',1), ('v','v','V','h','s','vendor',1),
             ('w','w','W','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
      VALUES ('r','01','A','Spec','p',1), ('s','02','B','Spec','p',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
      VALUES ('a','r','live','IDR',253402300799000,'p',1);
    INSERT INTO auction_assignments VALUES ('a','v',1), ('a','w',1);
    INSERT INTO auction_bids VALUES ('b','a','v',100,1);
    INSERT INTO auction_revoked_assignments VALUES ('a','w');
  `);

  function verify() {
    const old = db.prepare(`SELECT a.id,
      (SELECT count(*) FROM auction_bids b WHERE b.auction_id=a.id) AS bid_count,
      (SELECT count(*) FROM auction_current_assignments v WHERE v.auction_id=a.id) AS vendor_count
      FROM auctions a ORDER BY a.id`).all();
    const actual = db.prepare(`SELECT a.id,t.bid_count,t.vendor_count FROM auctions a
      JOIN auction_list_totals t ON t.auction_id=a.id ORDER BY a.id`).all();
    assert.deepEqual(actual, old);
  }

  db.exec(migration);
  verify();
  db.exec(migration);
  verify();

  function change(sql) {
    db.exec(sql);
    verify();
  }
  change(`INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
    VALUES ('b','s','draft','IDR',253402300799000,'p',1)`);
  change("INSERT INTO auction_assignments VALUES ('b','v',1)");
  change("INSERT INTO auction_bids VALUES ('c','a','v',90,2)");
  assert.throws(() => db.exec("INSERT INTO auction_bids VALUES ('bad','a','v',99,3)"));
  verify();
  change(`INSERT INTO auction_events VALUES ('remove','a','p','vendor_removed',3,'{"vendorId":"v"}')`);
  change(`INSERT INTO auction_events VALUES ('readd','a','p','vendor_added',4,'{"vendorId":"v"}')`);
  change("BEGIN; DELETE FROM auction_bids WHERE id='b'; ROLLBACK");
  change("UPDATE auction_bids SET auction_id='b' WHERE id='b'");
  change("DELETE FROM auction_bids WHERE id='c'");
  change("DELETE FROM auction_revoked_assignments WHERE vendor_id='w'");
  change("UPDATE auction_assignments SET auction_id='b' WHERE vendor_id='w'");
  change("INSERT INTO auction_revoked_assignments VALUES ('b','v')");
  change("UPDATE auction_revoked_assignments SET auction_id='a' WHERE vendor_id='v'");
  change("DELETE FROM auction_assignments WHERE vendor_id='w'");
  db.close();
});

test('an invited vendor sees staff card totals but only their own bids, invitations and documents', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync('docs/production-schema.sql', 'utf8'));
  sql.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES
      ('p','p','Procurement','h','s','procurement',1), ('v','v','Bidder','h','s','vendor',1),
      ('w','w','Invitee','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES
      ('r','01','Live RFQ','Spec','p',1), ('s','02','Draft RFQ','Spec','p',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES
      ('live','r','live','IDR',253402300799000,'p',1), ('draft','s','draft','IDR',253402300799000,'p',1);
    INSERT INTO auction_assignments VALUES ('live','v',1), ('live','w',NULL), ('draft','w',NULL);
    INSERT INTO auction_bids VALUES ('b1','live','v',100,1), ('b2','live','v',90,2);
    INSERT INTO auction_bid_documents VALUES ('b2','private.pdf',NULL,x'25504446');
  `);

  const worker = readFileSync('worker/index.js','utf8');
  const functionSource = name => worker.match(new RegExp('^async function ' + name + '\\([^]*?^}', 'm'))[0];
  const handler = Function('__name', 'countedBid', 'rankedBidLines', 'rankedAuctionBids', 'readLocalBidPdf',
    worker.slice(worker.indexOf('var reply ='), worker.indexOf('function captureAudit')) +
    functionSource('canCorrectBid') + '\n' + functionSource('bidItemSpecifications') + '\n' +
    functionSource('roomDetails') + '\n' + functionSource('roomRevision') + '\n' +
    worker.match(/^function bytesToB64\([^]*?^}/m)[0] + '\n' + functionSource('sha256') + '\n' +
    functionSource('auctionListVersion') + '\nreturn ' + functionSource('auctionApi')
  )(fn => fn, countedBid, rankedBidLines, rankedAuctionBids, readLocalBidPdf);
  const db = {
    prepare: query => ({ first: () => sql.prepare(query).get(), bind(...values) {
      const statement = sql.prepare(query);
      const args = /\?\d/.test(query) ? [Object.fromEntries(values.map((v,i) => [i+1,v]))] : values;
      return {
        all: () => ({ results: statement.all(...args) }),
        first: () => statement.get(...args),
        run: () => statement.run(...args),
      };
    } }),
    batch: statements => statements.map(statement => statement.all()),
  };
  const get = (id, route) => handler(new Request('https://portal/api/auctions' + route), { DB: db },
    { id, name: id, role: id === 'p' ? 'procurement' : 'vendor' });
  const list = async id => (await get(id, '?selected=live')).json();
  const staff = await list('p');
  const staffRow = staff.auctions.find(row => row.id === 'live');
  assert.deepEqual([staffRow.bid_count, staffRow.vendor_count], [2,2]);
  for (const [id,ownBids] of [['v',2],['w',0]]) {
    const { auctions, selectedDetail } = await list(id);
    assert.deepEqual(auctions.map(row => row.id), ['live']);
    const [row] = auctions;
    assert.deepEqual([row.list_bid_count,row.list_vendor_count], [staffRow.bid_count,staffRow.vendor_count]);
    assert.deepEqual([row.bid_count,row.vendor_count], [ownBids,1]);
    assert.deepEqual(selectedDetail.assignments.map(a => a.vendor_id), [id]);
    assert.deepEqual(selectedDetail.bids.map(b => b.vendor_id), ownBids ? [id] : []);
  }
  assert.equal((await get('w','/live/document?bid=b2')).status,404);
  assert.equal((await get('v','/live/document?bid=b2')).status,200);

  sql.exec("INSERT INTO auction_revoked_assignments VALUES ('live','w')");
  const revoked = await list('w');
  assert.deepEqual(revoked.auctions, []);
  assert.equal(revoked.selectedDetail,null);
  const [remaining] = (await list('v')).auctions;
  assert.deepEqual([remaining.list_bid_count,remaining.list_vendor_count], [2,1]);
});
