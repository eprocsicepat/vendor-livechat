import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

test('only admin can remove a session, keeping bid history and Drive references', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync('docs/production-schema.sql','utf8'));
  sql.exec(readFileSync('migrations/8807-auction-deletions.sql','utf8'));
  for (const role of ['admin','procurement','vendor']) {
    sql.prepare("INSERT INTO users(id,username,name,role,password_hash,password_salt,created_at) VALUES (?,?,?,?,'h','s',1)").run(role,role,role,role);
  }
  sql.exec(`
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','01','Test','Spec','procurement',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','r','live','IDR',253402300799000,'procurement',1);
    INSERT INTO auction_assignments VALUES ('a','vendor',1);
    INSERT INTO auction_bids VALUES ('b','a','vendor',100,2);
    INSERT INTO auction_bid_documents VALUES ('b','offer.pdf','drive-file',NULL);
  `);
  const worker = readFileSync('worker/index.js','utf8');
  const handler = Function('deny','missing','invalid','reply',
    worker.match(/var participantScope = [^]*?function captureAudit/)[0].replace('function captureAudit','') +
    'return ' + worker.match(/^async function auctionApi\([^]*?^}/m)[0]
  )(()=>403,()=>404,(_,status)=>status,()=>200);
  const db = {prepare:query=>({bind:(...args)=>({
    first:()=>sql.prepare(query).get(...args), run:()=>sql.prepare(query).run(...args)
  })})};
  const remove = (role,reference='01') => handler(new Request('https://portal/api/auctions/a/delete',{
    method:'POST',body:JSON.stringify({reference})
  }),{DB:db},{id:role,role});
  assert.equal(await remove('vendor'),403);
  assert.equal(await remove('procurement'),403);
  assert.equal(await remove('admin','wrong'),409);
  const badge = sql.prepare(worker.match(/const badge = \(\) => db.prepare\(`([^`]+)`/)[1]);
  assert.equal(badge.get({1:'staff',2:'admin'}).unread,1);
  assert.equal(await remove('admin'),200);
  assert.equal(await remove('admin'),404);
  assert.equal(badge.get({1:'staff',2:'admin'}).unread,0);
  assert.equal(sql.prepare('SELECT id FROM visible_auctions').get(),undefined);
  assert.equal(sql.prepare('SELECT deleted_by FROM auction_deletions').get().deleted_by,'admin');
  assert.equal(sql.prepare('SELECT amount FROM auction_bids').get().amount,100);
  assert.equal(sql.prepare('SELECT drive_id FROM auction_bid_documents').get().drive_id,'drive-file');
  sql.close();
});
