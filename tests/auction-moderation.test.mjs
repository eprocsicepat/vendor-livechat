import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rankedAuctionBids, countedBid, dashboardActivityQuery} from '../worker/dashboard-query.mjs';
import {rankedBidLines} from '../worker/auction-attachment-pdf.mjs';
import {readAuctionSaving} from '../worker/auction-saving.mjs';
import {getVendorAliasForAuction} from '../worker/auction-alias.mjs';

function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec(readFileSync('docs/production-schema.sql','utf8'));
  sql.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES
      ('p','p','Procurement','h','s','procurement',1), ('a','a','Admin','h','s','admin',1),
      ('v','v','Vendor A','h','s','vendor',1), ('w','w','Vendor B','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
      VALUES ('r','01','Test','Spec','p',1),('r2','02','Other','Spec','p',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
      VALUES ('room','r','live','IDR',253402300799000,'p',1),('other','r2','live','IDR',253402300799000,'p',1);
    INSERT INTO auction_assignments VALUES ('room','v',1),('room','w',1),('other','v',1);
    INSERT INTO auction_bids VALUES ('first','room','v',100,2), ('second','room','w',150,3),('untouched','other','v',100,2);
    INSERT INTO auction_bid_documents VALUES ('first','offer.pdf','drive-file',NULL);
    INSERT INTO auction_questions(id,auction_id,vendor_id,question,created_at) VALUES ('q','room','v','secret-question',2),('q2','room','v','unanswered',3);
    UPDATE auction_questions SET answer='retained',answered_by='p',answered_at=5 WHERE id='q';
    INSERT INTO auction_events VALUES ('e','room','w','discussion',4,'{"role":"vendor","text":"secret-post"}'),
      ('s','room','p','discussion',5,'{"role":"procurement","text":"staff reply"}');
    UPDATE auctions SET status='closed' WHERE id='room';
  `);
  const db = {
    prepare(query) {
      const statement=sql.prepare(query);
      return {first:()=>statement.get(),bind(...values) {
        const args=/\?\d/.test(query) ? [Object.fromEntries(values.map((v,i)=>[i+1,v]))] : values;
        return {first:()=>statement.get(...args),all:()=>({results:statement.all(...args)}),run:()=>({meta:statement.run(...args)})};
      }};
    },
    batch(stmts) {
      sql.exec('BEGIN');
      try {
        const results=stmts.map(s=>({results:s.all().results,meta:sql.prepare('SELECT changes() AS changes').get()}));
        sql.exec('COMMIT');
        return results;
      } catch(e){sql.exec('ROLLBACK');throw e}
    }
  };
  const worker=readFileSync('worker/index.js','utf8');
  const sha256=value=>createHash('sha256').update(value).digest('base64');
  const code=worker.slice(worker.indexOf('var reply ='),worker.indexOf('__name(auctionOperations,'));
  // Substitute a synthetic approval in this isolated test process only.
  const {auctionApi,auctionOperations}=Function('rankedAuctionBids','countedBid','rankedBidLines','readAuctionSaving','getVendorAliasForAuction','sha256',
    'const __name=x=>x;'+code.replace(/const approvedCorrection = "[^"]+";/,
    'const approvedCorrection = "'+sha256('room|01|first|100')+'";')+';return {auctionApi,auctionOperations}'
  )(rankedAuctionBids,countedBid,rankedBidLines,readAuctionSaving,getVendorAliasForAuction,sha256);
  async function call(actor,action,body,room='room') {
    const user=sql.prepare('SELECT id,role,name FROM users WHERE id=?').get(actor);
    const path=action.startsWith('?')?action:'/'+room+(action?'/'+action:'');
    const req=new Request('https://portal/api/auctions'+path,body?{method:'POST',body:JSON.stringify(body)}:{});
    return ['operations','remove-post','answer'].includes(action) ? auctionOperations(req,db,user,room,action) : auctionApi(req,{DB:db},user);
  }
  return {call,sql,db};
}

test('remove only vendor questions and posts from the right room, retaining replies and audit',async t=>{
  const {call,sql}=fixture(t);
  const post=(user,source,messageId,room)=>call(user,'remove-post',{source,messageId},room);
  const before=await (await call('p','')).json();
  assert.equal((await post('v','question','q')).status,403);
  assert.equal((await post('p','event','s')).status,404);
  assert.equal((await post('a','event','first')).status,404);
  assert.equal((await post('a','question','q','other')).status,404);
  assert.equal((await post('p','question','q')).status,200);
  assert.equal((await post('p','question','q2')).status,200);
  assert.equal((await post('a','event','e')).status,200);
  assert.equal((await post('p','event','e')).status,404);
  assert.equal((await call('p','answer',{questionId:'q2',answer:'late'})).status,409);
  for(const viewer of ['v','w','p','a']) {
    const ops=await (await call(viewer,'operations')).json();
    assert.deepEqual(ops.questions.map(q=>q.answer),['retained']);
    assert.deepEqual(ops.discussion.map(d=>d.id),['s']);
    const room=await (await call(viewer,'')).json();
    assert.doesNotMatch(JSON.stringify([ops,room]),/secret-question|secret-post|unanswered/);
    assert.notEqual(room.revision,before.revision);
  }
  assert.equal(sql.prepare("SELECT count(*) n FROM auction_events WHERE type='vendor_post_removed'").get().n,3);
});

test('only the reviewed closed bid can be excluded, and history and the document survive',async t=>{
  const {call,sql,db}=fixture(t);
  const correct=(user,bidId,reference='01',room)=>call(user,'correct-bid',{bidId,reference},room);
  assert.equal((await correct('v','first')).status,403);
  assert.equal((await correct('p','second')).status,409);
  assert.equal((await correct('p','first','wrong')).status,409);
  assert.equal((await correct('p','untouched','02','other')).status,409);
  const before=await (await call('p','?selected=room')).json();
  assert.equal(before.selectedDetail.bids[0].canCorrect,true);
  assert.equal((await correct('p','first')).status,200);
  assert.equal((await correct('a','first')).status,409);
  const after=await (await call('p','?selected=room&listRevision='+encodeURIComponent(before.listRevision))).json();
  assert.equal(after.auctions.find(r=>r.id==='room').bid_count,1);
  assert.equal(after.auctions.find(r=>r.id==='other').bid_count,1);
  assert.deepEqual(after.selectedDetail.bids.map(b=>[b.bid_id,b.rank]),[['second',1]]);
  assert.equal(after.selectedDetail.events.find(e=>e.id==='first').filename,'offer.pdf');
  assert.equal(after.selectedDetail.events.find(e=>e.id==='first').excluded,1);
  const vendor=await (await call('v','?selected=room')).json();
  assert.equal(vendor.auctions.find(a=>a.id==='room').bid_count,0);
  assert.equal(vendor.selectedDetail.bids.length,0);
  const report=await (await call('p','report')).json();
  assert.deepEqual(report.results.map(b=>[b.rank,b.amount,b.bid_count]),[[1,150,1],[null,null,0]]);
  assert.equal(sql.prepare("SELECT count(*) n FROM auction_bids").get().n,3);
  assert.equal(sql.prepare("SELECT drive_id FROM auction_bid_documents WHERE bid_id='first'").get().drive_id,'drive-file');
  assert.equal(sql.prepare("SELECT count(*) n FROM auction_events WHERE type='bid_excluded'").get().n,1);
  for(const filtered of [false,true]){
    const rows=sql.prepare(dashboardActivityQuery(true,filtered)).all(filtered?{1:0,2:Date.now(),3:Date.now()}:{3:Date.now()});
    assert.deepEqual(rows.filter(r=>r.id==='room').map(r=>[r.vendor_id,r.rank]),[['w',1]]);
  }
});
