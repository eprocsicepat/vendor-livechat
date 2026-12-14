import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {getVendorAliasForAuction} from '../worker/auction-alias.mjs';

test('RFQ discussion shares historical questions only with current invitees and masks vendor identity',async()=>{
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync('docs/production-schema.sql','utf8'));
  const worker=readFileSync('worker/index.js','utf8');
  const scopes=worker.slice(worker.indexOf('var participantScope ='),worker.indexOf('var completionField ='));
  const handler=Function('getVendorAliasForAuction','respond','problem',scopes+'\nreturn '+worker.match(/^async function auctionOperations\([^]*?^}/m)[0])(getVendorAliasForAuction,data=>data,(message,status)=>({status}));
  for(const [id,role] of [['p','procurement'],['admin','admin'],['author','vendor'],['reader','vendor'],['outsider','vendor']]){
    sql.prepare("INSERT INTO users(id,username,name,role,password_hash,password_salt,created_at) VALUES (?,?,?,?,'h','s',1)").run(id,id,id+' company',role);
  }
  sql.exec("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','01','T','S','p',1); INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','r','live','IDR',253402300799000,'p',1); INSERT INTO auction_assignments VALUES ('a','author',1); INSERT INTO auction_questions(id,auction_id,vendor_id,question,created_at,answer,answered_at) VALUES ('q','a','author','Question?',1,'Answer',2); INSERT INTO auction_assignments VALUES ('a','reader',3)");
  const db={prepare:s=>({bind:(...v)=>Object.assign(()=>({results:sql.prepare(s).all(...v)}),{first:()=>sql.prepare(s).get(...v)})}),batch:qs=>qs.map(q=>q())};
  const get=(id,role='vendor')=>handler({method:'GET'},db,{id,role},'a','operations');
  sql.prepare("INSERT INTO auction_events VALUES ('chat','a','author','discussion',4,?)")
    .run(JSON.stringify({text:'Discussion message',role:'vendor',name:'author company'}));
  const row=(await get('reader')).questions[0];
  assert.equal(row.answer,'Answer');
  assert.equal(row.vendor_name,getVendorAliasForAuction('01','author'));
  assert.ok(!JSON.stringify(row).includes('author'));
  const [message]=(await get('reader')).discussion;
  assert.deepEqual(JSON.parse(message.detail),{role:'vendor',text:'Discussion message'});
  assert.ok(!JSON.stringify(message).includes('author'));
  assert.equal((await get('author')).questions[0].vendor_id,'author');
  for(const [id,role] of [['p','procurement'],['admin','admin']])assert.equal((await get(id,role)).questions[0].vendor_name,'author company');
  assert.equal((await get('outsider')).status,404);
  sql.exec("INSERT INTO auction_revoked_assignments VALUES ('a','reader')");
  assert.equal((await get('reader')).status,404);
  sql.close();
});
