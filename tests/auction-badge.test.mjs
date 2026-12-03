import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

test('new invitations and bids are scoped and acknowledged per user',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync('docs/production-schema.sql','utf8'));
 const worker=readFileSync('worker/index.js','utf8');
 const badge=db.prepare(worker.match(/const badge = \(\) => db.prepare\(`([^`]+)`/)[1]);
 const clear=db.prepare(worker.match(/prepare\(`(INSERT INTO auction_badge_reads[^`]+)`/)[1]);
 const state=(aud,id)=>badge.get({1:aud,2:id});
 for(const [id,role] of [['p','procurement'],['s','admin'],['v','vendor'],['w','vendor']]){
 db.prepare("INSERT INTO users(id,username,name,role,password_hash,password_salt,created_at) VALUES (?,?,?,?,'h','s',1)").run(id,id,id,role);
 }
 db.exec("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','R','T','S','p',1); INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','r','draft','IDR',253402300799000,'p',1); INSERT INTO auction_assignments VALUES ('a','v',1)");
 assert.equal(state('vendor:v','v').unread,0);
 db.exec("UPDATE auctions SET status='live' WHERE id='a'");
 assert.equal(state('vendor:v','v').unread,1);
 assert.equal(state('vendor:w','w').unread,0);
 clear.run({1:'v',2:'vendor:v',3:state('vendor:v','v').cursor});
 assert.equal(state('vendor:v','v').unread,0);
 db.exec("INSERT INTO auction_bids VALUES ('b','a','v',100,2)");
 const seen=state('staff','p').cursor;
 db.exec("INSERT INTO auction_bids VALUES ('c','a','v',90,3)");
 clear.run({1:'p',2:'staff',3:seen});
 assert.equal(state('staff','p').unread,1);
 assert.equal(state('staff','s').unread,2);
 assert.equal(state('vendor:v','v').unread,0);
 db.close();
});
