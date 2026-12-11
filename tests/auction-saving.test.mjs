import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {readAuctionSaving} from '../worker/auction-saving.mjs';

test('saving compares surviving endpoints per vendor and item without allocating legacy totals', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE auction_rfqs(id TEXT PRIMARY KEY,reference TEXT,title TEXT,created_by TEXT);
    CREATE TABLE visible_auctions(id TEXT PRIMARY KEY,rfq_id TEXT,currency TEXT,created_at INTEGER);
    CREATE TABLE auction_bids(id TEXT PRIMARY KEY,auction_id TEXT,vendor_id TEXT,created_at INTEGER);
    CREATE TABLE auction_events(id TEXT PRIMARY KEY,type TEXT,detail TEXT);
    INSERT INTO users VALUES ('p','Procurement'),('v','Vendor A'),('w','Vendor B');
    INSERT INTO auction_rfqs VALUES ('r','RFQ123','Laptop','p');
    INSERT INTO visible_auctions VALUES ('a','r','IDR',1);
  `);
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        bind(...values) {
          const params = Object.fromEntries(values.map((value,i) => [i+1,value]));
          return {all: () => ({results: statement.all(params)})};
        }
      };
    }
  };
  function bid(id, vendor, at, items) {
    sqlite.prepare('INSERT INTO auction_bids VALUES (?,?,?,?)').run(id,'a',vendor,at);
    sqlite.prepare("INSERT INTO auction_events VALUES (?,'bid',?)").run(id,JSON.stringify({items}));
  }
  const line = (code,unitPrice,uom='PC') => ({code,name:code,unitPrice,uom,qty:2});
  bid('1','v',1,[line('B1',120),line('B2',0),line('B3',40),line('B4',80)]);
  bid('2','v',2,[line('B1',100)]);
  bid('3','v',2,[line('B4',8,'SET'),line('B2',10),line('B1',90)]);
  bid('withdrawn','v',3,[line('B1',1)]);
  sqlite.exec("DELETE FROM auction_bids WHERE id='withdrawn'");
  bid('legacy','w',1,undefined);
  const all = await readAuctionSaving(db,{},10,0);
  assert.equal(all.rows.length,5);
  assert.equal(all.hasMore,false);
  assert.deepEqual(all.rows.map(r=>[r.itemCode,r.initialPrice,r.finalPrice,r.unitSaving,r.percentSaving,r.totalSaving]),[
    ['B1',120,90,30,25,60],['B2',0,10,-10,null,-20],
    ['B3',40,null,null,null,null],['B4',80,8,null,null,null],[null,null,null,null,null,null]
  ]);
  assert.equal(all.rows[0].creator,'Procurement');
  const filters = {rfq:'lap',creator:'proc',item:'B',vendor:'A',q:'123'};
  const page = await readAuctionSaving(db,filters,1,1);
  assert.equal(page.hasMore,true);
  assert.equal(page.rows[0].itemCode,'B2');
  assert.equal((await readAuctionSaving(db,{q:'missing'},5,0)).rows.length,0);
  bid('later','w',4,[line('B1',100)]);
  const mixed = (await readAuctionSaving(db,{vendor:'Vendor B'},10,0)).rows;
  assert.deepEqual(mixed.map(r=>[r.itemCode,r.initialPrice,r.finalPrice,r.totalSaving]),[['B1',null,100,null]]);
  sqlite.exec("DELETE FROM auction_bids WHERE id='legacy'");
  const single = (await readAuctionSaving(db,{vendor:'Vendor B'},10,0)).rows;
  assert.deepEqual(single.map(r=>[r.initialPrice,r.finalPrice,r.totalSaving]),[[100,100,0]]);
});
