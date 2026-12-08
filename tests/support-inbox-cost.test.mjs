import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';

function captureInbox(source){
  const context=vm.createContext({});
  const functions=['latestSupportConversationFor','supportInboxRows'];
  if(source.includes('function latestInboxRowid('))functions.push('latestInboxRowid');
  for(const name of functions){
    const fn=source.match(new RegExp('^(?:async )?function '+name+'\\([^]*?^}','m'));
    vm.runInContext(fn[0],context);
  }
  context.latestSupportConversation=context.latestSupportConversationFor('c.vendor_id');
  return async(database,filter)=>{
    let result;
    const db={prepare(sql){return {bind(...args){return {async all(){result=await database.prepare(sql).bind(...args).all();return result;}};}};}};
    await context.supportInboxRows({DB:db},filter);
    return result;
  };
}

test('Procurement inbox chooses one active-first conversation per vendor and preserves historical message stats in every filter',async t=>{
  const runtime=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB'],compatibilityDate:'2026-11-12',cf:false}));
  t.after(()=>runtime.dispose());
  const db=await runtime.getD1Database('DB');
  const schema=readFileSync(new URL('../docs/production-schema.sql',import.meta.url),'utf8');
  await db.batch(unstable_splitSqlQuery(schema).map(s=>db.prepare(s)));
  const fixture=[
    `INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
       SELECT value,value,value,'h','s',CASE WHEN value='agent' THEN 'procurement' ELSE 'vendor' END,0
       FROM json_each('["agent","waiting","assigned","closed","none","archived","new"]')`,
    "UPDATE users SET removal_batch='removed' WHERE id='archived'",
    `INSERT INTO support_conversations(id,vendor_id,assigned_to,status,created_at,updated_at,last_message_at) VALUES
       ('archived-head','archived',NULL,'waiting',100,100,NULL),
       ('closed-tie-1','closed',NULL,'closed',100,200,200),
       ('closed-tie-2','closed','agent','closed',150,201,200),
       ('old','waiting','agent','closed',400,400,400),
       ('waiting-head','waiting',NULL,'waiting',50,50,NULL),
       ('assigned-head','assigned','agent','active',10,20,20),
       ('no-messages','none',NULL,'closed',20,20,NULL)`,
    `INSERT INTO support_messages(id,conversation_id,sender_id,sender_role,body,created_at) VALUES
      ('m1','closed-tie-1','closed','vendor','historical message',200),
      ('m2','old','waiting','vendor','unanswered older thread',400),
      ('m3','assigned-head','agent','procurement','answered',20)`,
    `WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<24)
      INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
      SELECT 'extra'||i,'extra'||i,'extra'||i,'h','s','vendor',0 FROM n`
  ];
  await db.batch(fixture.map(s=>db.prepare(s)));
  const oldest=process.env.INBOX_BASELINE_REF;
  const old=oldest?captureInbox(execFileSync('git',['show',oldest+':worker/index.js'],{cwd:new URL('../',import.meta.url),encoding:'utf8',maxBuffer:4e6})):null;
  const actual=captureInbox(readFileSync(new URL('../worker/index.js',import.meta.url),'utf8'));
  for(const depth of [0,1,30]){
    if(depth)await db.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<?)
        INSERT INTO support_conversations(id,vendor_id,status,created_at,updated_at,last_message_at)
        SELECT u.id||'-'||?||'-'||i,u.id,'closed',1,1,1 FROM users u,n WHERE u.id LIKE 'extra%'`)
      .bind(depth,depth).run();
    const summary=[];
    for(const filter of ['all','history','closed','unanswered','open','active','waiting']){
      const res=await actual(db,filter);
      assert.equal(res.meta.rows_written,0);
      if(old){
        const before=await old(db,filter);
        assert.deepEqual(res.results,before.results,filter);
        summary.push([filter,before.meta.rows_read,res.meta.rows_read]);
      }
      const head=res.results.find(c=>c.vendor_id==='waiting');
      assert.ok(res.results.every(c=>c.vendor_id!=='archived' && c.vendor_id!=='new'));
      if(['all','unanswered','open','waiting'].includes(filter)){
        assert.equal(head.id,'waiting-head');
        assert.equal(head.last_message,'unanswered older thread');
        assert.equal(head.message_count,1);
      }
      if(['all','closed','history','unanswered'].includes(filter)){
        const closed=res.results.find(c=>c.vendor_id==='closed');
        assert.equal(closed.id,'closed-tie-2');
        assert.equal(closed.can_reply_offline,1);
        assert.equal(closed.assigned_name,'agent');
      }
      if(['open','active','waiting'].includes(filter))assert.ok(res.results.every(c=>filter==='open'?c.status!=='closed':c.status===filter));
      if(filter==='all')assert.equal(res.results.find(c=>c.vendor_id==='none').message_count,0);
      if(filter==='unanswered')assert.deepEqual(res.results.map(c=>c.vendor_id),['closed','waiting']);
    }
    if(old)t.diagnostic(JSON.stringify({closedHistoryDepth:depth,reads:summary}));
  }
  await db.prepare("UPDATE support_conversations SET status='closed',closed_at=500 WHERE id='waiting-head'").run();
  const latest=(await actual(db,'history')).results.find(c=>c.vendor_id==='waiting');
  assert.equal(latest.id,'old');
  await db.prepare("UPDATE support_conversations SET status='active' WHERE id='waiting-head'").run();
  assert.equal((await actual(db,'active')).results.find(c=>c.vendor_id==='waiting').id,'waiting-head');
});
