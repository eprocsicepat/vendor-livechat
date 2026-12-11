import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {readAuctionSaving,savingPeriod} from '../worker/auction-saving.mjs';

function savingFixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,username TEXT NOT NULL UNIQUE COLLATE NOCASE);
    CREATE TABLE auction_rfqs(id TEXT PRIMARY KEY,reference TEXT,title TEXT,created_by TEXT,created_at INTEGER);
    CREATE TABLE visible_auctions(id TEXT PRIMARY KEY,rfq_id TEXT,currency TEXT,created_at INTEGER);
    CREATE TABLE auction_bids(id TEXT PRIMARY KEY,auction_id TEXT,vendor_id TEXT,created_at INTEGER,amount INTEGER);
    CREATE TABLE auction_events(id TEXT PRIMARY KEY,type TEXT,detail TEXT);
    INSERT INTO users VALUES ('p','Procurement','proc_a'),('v','Vendor A','vendor_a'),('w','Vendor B','vendor_b');
    INSERT INTO auction_rfqs VALUES ('r','RFQ123','Laptop','p',1);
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
  function bid(id, vendor, at, items, taxMode='ppn', auction='a') {
    const amount = items?.reduce((sum,line)=>sum+line.unitPrice*line.qty,0) ?? 1000;
    sqlite.prepare('INSERT INTO auction_bids VALUES (?,?,?,?,?)').run(id,auction,vendor,at,amount);
    sqlite.prepare("INSERT INTO auction_events VALUES (?,'bid',?)").run(id,JSON.stringify({items,taxMode}));
  }
  return {sqlite,db,bid};
}
const line = (code,unitPrice,uom='PC') => ({code,name:code,unitPrice,uom,qty:2});

test('saving compares surviving endpoints per vendor and item without allocating legacy totals', async t => {
  const {sqlite,db,bid}=savingFixture(t);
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

test('rank-one uses the RFQ ranking across competing vendors before applying vendor or item filters', async t => {
  const {sqlite,db,bid}=savingFixture(t);
  bid('a1','v',1,[line('FIRST-ONLY',100)]);
  bid('a2','w',2,[line('WIN',120)],'non_ppn');
  bid('a3','w',3,[line('WIN',110)],'non_ppn');
  // Vendor B's 220 incl. tax beats A's 222 despite A's lower pre-tax offer.
  const filtered=filters=>readAuctionSaving(db,{rank1:true,...filters},10,0);
  let result=await filtered({});
  assert.deepEqual(result.rows.map(r=>[r.vendor,r.initialPrice,r.finalPrice,r.totalSaving]),[['Vendor B',120,110,20]]);
  for (const text of [{vendor:'Vendor A'},{item:'FIRST-ONLY'},{q:'Vendor A'}]) {
    assert.equal((await filtered(text)).rows.length,0);
  }
  sqlite.exec("INSERT INTO auction_rfqs VALUES ('r2','RFQ456','Printer','p',2); INSERT INTO visible_auctions VALUES ('b','r2','IDR',2)");
  // Equal tax-inclusive prices and times use submission order.
  bid('tie-first','v',5,[line('TIE',100)],'ppn','b');
  bid('tie-second','w',5,[line('TIE',111)],'non_ppn','b');
  result=await filtered({});
  assert.deepEqual(result.rows.map(r=>[r.reference,r.vendor]),[['RFQ456','Vendor A'],['RFQ123','Vendor B']]);
});

test('grouped saving pages whole RFQs; header uses all winning lines despite row filters', async t => {
  const {sqlite,db,bid}=savingFixture(t);
  const item=(code,unitPrice,qty)=>({...line(code,unitPrice),qty});
  bid('v0','v',1,[item('A',100,2),item('B',1000,3)]);
  bid('v1','v',2,[item('A',50,2),item('B',800,3)]);
  bid('w0','w',1,[item('A',5000,1)]);
  bid('w1','w',2,[item('A',4000,1)]);
  sqlite.exec("INSERT INTO auction_rfqs VALUES ('r2','RFQ456','Printer','p',2); INSERT INTO visible_auctions VALUES ('b','r2','IDR',2)");
  bid('legacy','v',1,undefined,'ppn','b');
  const grouped=(filters={},offset=0)=>readAuctionSaving(db,{grouped:true,...filters},1,offset);
  const page=await grouped();
  assert.equal(page.hasMore,true);
  assert.equal(page.groups[0].reference,'RFQ456');
  assert.equal(page.groups[0].totalSaving,null);
  assert.equal(page.groups[0].percentSaving,null);
  const second=await grouped({},1);
  assert.equal(second.hasMore,false);
  assert.equal(second.groups[0].rows.length,3);
  const combined=[{creatorId:'p',creator:'Procurement',totalRfq:2,totalSaving:700,missingRfq:1}];
  assert.deepEqual(page.summary,combined);
  assert.deepEqual(second.summary,combined);
  assert.deepEqual((await grouped({rank1:true})).summary,combined);
  const filtered=await grouped({vendor:'Vendor B',item:'A'});
  const group=filtered.groups[0];
  assert.deepEqual(group.rows.map(r=>[r.vendor,r.itemCode]),[['Vendor B','A']]);
  assert.equal(group.winnerVendor,'Vendor A');
  assert.equal(group.totalSaving,700);
  assert.equal(group.percentSaving,100*700/3200);
  assert.deepEqual(filtered.summary,[{...combined[0],totalRfq:1,missingRfq:0}]);
  assert.equal(filtered.hasMore,false);
  const winningItems=await grouped({rank1:true,item:'B'});
  assert.equal(winningItems.groups[0].totalSaving,group.totalSaving);
  assert.equal(winningItems.groups[0].rows.length,1);
  bid('v2','v',3,[item('A',40,2)]);
  const incomplete=await grouped({item:'A'});
  assert.equal(incomplete.groups[0].totalSaving,null);
  assert.equal(incomplete.groups[0].percentSaving,null);
  assert.deepEqual(incomplete.summary,[{...combined[0],totalRfq:1,totalSaving:null}]);
  assert.deepEqual(await grouped({q:'no match'}),{groups:[],hasMore:false,summary:[],creatorOptions:[{id:'p',name:'Procurement'}]});
});

test('creator/date filters and PIC summary cover all matching RFQs independent of page and item count', async t => {
  const {sqlite,db,bid}=savingFixture(t);
  sqlite.exec(`INSERT INTO users VALUES
    ('p2','  procurement  ','proc_b'),('p3','Other','other'),
    ('p4','Other','other_no_bids'),('p5','Other','other_usd')`);
  const from=Date.parse('2026-12-10T17:00:00Z'), end=Date.parse('2026-12-11T17:00:00Z');
  assert.deepEqual(savingPeriod('2026-12-11','2026-12-11'),{start:from,end});
  assert.deepEqual(savingPeriod(null,'2026-12-11'),{start:null,end});
  assert.deepEqual(savingPeriod('2026-12-11',null),{start:from,end:null});
  for (const [lo,hi] of [['2026-02-29',null],['2026-12-11','2026-12-10'],[null,'2026-13-01'],['11/12/2026',null],['',null]]) {
    assert.equal(savingPeriod(lo,hi),null);
  }
  function room(id,owner,at,price) {
    sqlite.prepare('INSERT INTO auction_rfqs VALUES (?,?,?,?,?)').run(id,id,'Laptop',owner,at);
    sqlite.prepare("INSERT INTO visible_auctions VALUES (?,?,'IDR',0)").run(id,id);
    bid(id+'1','v',1,[line('A',100),line('B',100)],'ppn',id);
    bid(id+'2','v',2,[line('A',price),line('B',100)],'ppn',id);
  }
  room('early','p',from-1,90);
  room('first','p',from,90);
  room('last','p2',end-1,60);
  room('late','p2',end,0);
  room('middle','p',from+10000,80);
  room('other','p3',from+1,5);
  sqlite.exec("INSERT INTO auction_rfqs VALUES ('unused','unused','No bids','p4',0); INSERT INTO visible_auctions VALUES ('unused','unused','IDR',0)");
  room('usd','p5',from+1,10);
  sqlite.exec("UPDATE visible_auctions SET currency='USD' WHERE id='usd'");
  const filters={grouped:true,start:from,end,creatorIds:['p','p2'],item:'B'};
  const expected=[{creatorId:'p2',creator:'procurement (@proc_b)',totalRfq:1,totalSaving:80,missingRfq:0},
    {creatorId:'p',creator:'Procurement (@proc_a)',totalRfq:2,totalSaving:60,missingRfq:0}];
  const options={p:expected[1].creator,p2:expected[0].creator,p3:'Other'};
  for (const offset of [0,1,2,3]) {
    const result=await readAuctionSaving(db,filters,1,offset);
    assert.deepEqual(result.summary,expected);
    assert.equal(result.hasMore,offset<2);
    assert.equal(result.groups.length,offset<3?1:0);
    assert.deepEqual(Object.fromEntries(result.creatorOptions.map(c=>[c.id,c.name])),options);
    for (const group of result.groups) {
      assert.equal(group.creator,group.reference==='last'?options.p2:options.p);
    }
  }
  const single=await readAuctionSaving(db,{...filters,creatorIds:['p2']},1,0);
  assert.deepEqual(single.summary,[expected[0]]);
  assert.equal(single.groups[0].reference,'last');
  assert.equal(single.groups[0].creator,options.p2);
  sqlite.exec("UPDATE auction_events SET detail='{}' WHERE id='middle2'");
  const incomplete=await readAuctionSaving(db,{...filters,item:''},1,0);
  assert.deepEqual(incomplete.summary,[expected[0],{...expected[1],totalSaving:20,missingRfq:1}]);
  sqlite.exec("DELETE FROM auction_bids WHERE id='first2'");
  const zero=await readAuctionSaving(db,{...filters,item:''},1,0);
  assert.deepEqual(zero.summary,[expected[0],{...expected[1],totalSaving:0,missingRfq:1}]);
});
