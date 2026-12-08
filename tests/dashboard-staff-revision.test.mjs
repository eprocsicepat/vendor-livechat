import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {dashboardActivityQuery,readStaffDashboardActivity} from '../worker/dashboard-query.mjs';

const schema=readFileSync(new URL('../docs/production-schema.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
const migration=readFileSync(new URL('../migrations/8812-dashboard-ranking-revision.sql',import.meta.url),'utf8').replaceAll('\r\n','\n');
const existingSchema=schema.replace(migration.trim(), '');
const seed=[
  `INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES
   ('p','buyer','PIC','x','x','procurement',1),('v','v','Vendor V','x','x','vendor',1),('w','w','Vendor W','x','x','vendor',1)`,
  "INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','1','RFQ','Spec','p',1)",
  "INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','r','live','IDR',253402300799000,'p',1)",
  "INSERT INTO auction_assignments VALUES ('a','v',1),('a','w',1)",
  "INSERT INTO auction_bids VALUES ('bidv','a','v',105,10),('bidw','a','w',100,10)",
];

function fixture(t){
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec(schema);
  for(const s of seed)sql.exec(s);
  let queries=0;
  const params=values=>Object.fromEntries(values.map((value,i)=>[i+1,value]));
  const db={prepare(query){const s=sql.prepare(query);s.setAllowUnknownNamedParameters(true);return {bind(...values){return {
    first:async()=>s.get(params(values)),
    all:async()=>{queries++;return{results:s.all(params(values))}}
  }}}}};
  const reference=(from,end,filtered,at)=>{
    const p=filtered?{1:from,2:end,3:at}:{3:at};
    return sql.prepare(dashboardActivityQuery(true,filtered)).all(p);
  };
  async function check({start=0,end=100,filtered=false,at=50}={}){
    const actual=await readStaffDashboardActivity(db,start,end,filtered,at);
    assert.deepEqual(actual,reference(start,end,filtered,at));
    return actual;
  }
  return {sql,db,check,queries:()=>queries};
}

test('staff rankings reuse only the same period, revision and pre-deadline result',async t=>{
  const {sql,check,queries}=fixture(t);
  assert.equal((await check())[0].vendor_id,'w');
  await check();assert.equal(queries(),1);
  await check({filtered:true,start:10,end:11});
  await check({filtered:true,start:11,end:12});assert.equal(queries(),3);
  sql.exec("UPDATE auction_events SET detail=json_set(detail,'$.taxMode','non_ppn') WHERE id='bidv'");
  assert.equal((await check())[0].vendor_id,'v');
  sql.exec("UPDATE auction_events SET detail='legacy' WHERE id='bidv'");
  assert.equal((await check())[0].vendor_id,'w');
  sql.exec(`INSERT OR REPLACE INTO auction_events VALUES ('bidv','a','v','bid',10,'{"taxMode":"non_ppn"}')`);
  assert.equal((await check())[0].vendor_id,'v');
  sql.exec("DELETE FROM auction_events WHERE id='bidv'");await check();
  sql.exec("UPDATE auction_bids SET amount=100 WHERE id='bidv'");
  assert.equal((await check())[0].vendor_id,'v'); // tie settled by bid sequence
  sql.exec("UPDATE auction_bids SET rowid=50 WHERE id='bidv'");
  assert.equal((await check())[0].vendor_id,'w');
  sql.exec("UPDATE users SET name='New PIC' WHERE id='p'");
  assert.equal((await check())[0].pic_name,'New PIC');
  sql.exec("UPDATE users SET name='New supplier' WHERE id='w'");
  assert.equal((await check())[0].vendor_name,'New supplier');
  sql.exec("UPDATE auction_rfqs SET title='Revised' WHERE id='r'");
  assert.equal((await check())[0].title,'Revised');
  sql.exec("INSERT INTO auction_bids VALUES ('bidv2','a','v',95,20)");await check();
  sql.exec("UPDATE auctions SET deadline=70 WHERE id='a'");
  assert.equal((await check({at:69}))[0].status,'live');
  assert.equal((await check({at:70}))[0].status,'closed');
  sql.exec("UPDATE auctions SET status='closed' WHERE id='a'");
  sql.exec("UPDATE auction_report_results SET amount=88 WHERE auction_id='a' AND vendor_id='v'");
  assert.equal((await check())[0].amount,88);
  sql.exec("UPDATE auction_reports SET closed_at=49 WHERE auction_id='a'");
  assert.equal((await check())[0].closed_at,49);
  sql.exec("DELETE FROM auction_report_results WHERE auction_id='a' AND vendor_id='v'");await check();
  sql.exec("INSERT INTO auction_report_results VALUES ('a','v','Vendor V',1,87,2,1)");await check();
  sql.exec("INSERT INTO auction_deletions VALUES ('a','p',51)");
  assert.equal((await check()).length,0);
  sql.exec("DELETE FROM auction_deletions WHERE auction_id='a'");await check();
});

test('a write after the marker read cannot make the next request reuse the previous result',async t=>{
  const {db,sql,check}=fixture(t);
  let observed,release;
  const ready=new Promise(r=>{observed=r});
  const resume=new Promise(r=>{release=r});
  const delayed={prepare(query){const statement=db.prepare(query);return {bind(...params){
    const bound=statement.bind(...params);
    return {...bound,all:async()=>{const old=await bound.all();observed();await resume;return old}};
  }}}};
  const initial=readStaffDashboardActivity(delayed,0,100,false,50);
  await ready;
  sql.exec("UPDATE auction_bids SET amount=90 WHERE id='bidv'");
  assert.equal((await check())[0].vendor_id,'v');
  release();
  assert.equal((await initial)[0].vendor_id,'w');
  assert.equal((await check())[0].vendor_id,'v');
});

test('D1 usage of an unchanged staff ranking and its contributing writes',async t=>{
  assert.notEqual(existingSchema,schema,'baseline excludes migration 8812');
  const runtime=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',
    d1Databases:['OLD','NEW'],compatibilityDate:'2026-11-12',cf:false}));
  t.after(()=>runtime.dispose());
  const old=await runtime.getD1Database('OLD'),next=await runtime.getD1Database('NEW');
  const since=0,end=100,at=50;
  async function setup(db,sql){
    await db.batch(unstable_splitSqlQuery(sql).map(s=>db.prepare(s)));
    await db.batch(seed.map(s=>db.prepare(s)));
  }
  await Promise.all([setup(old,existingSchema),setup(next,schema)]);
  const direct=()=>old.prepare(dashboardActivityQuery(true,false)).bind(since,end,at).all();
  const base=await direct();const metrics=[];
  const observe={prepare(q){return {bind(...params){const st=next.prepare(q).bind(...params);return {
    first:async()=>{const r=await st.all();metrics.push(r.meta);return r.results[0]},
    all:async()=>{const r=await st.all();metrics.push(r.meta);return r}
  }}}}};
  async function measure(){
    metrics.length=0;
    const rows=await readStaffDashboardActivity(observe,since,end,false,at);
    assert.deepEqual(rows,base.results);
    return {reads:metrics.reduce((sum,m)=>sum+m.rows_read,0),writes:metrics.reduce((sum,m)=>sum+m.rows_written,0)};
  }
  const cold=await measure(),warm=await measure();
  assert.equal(warm.writes,0);assert.ok(warm.reads<=4 && warm.reads<base.meta.rows_read);
  const write="INSERT INTO auction_bids VALUES ('fresh','a','v',90,20)";
  const [oldWrite,newWrite]=await Promise.all([old.prepare(write).run(),next.prepare(write).run()]);
  t.diagnostic(JSON.stringify({baseline:{reads:base.meta.rows_read,writes:base.meta.rows_written},cold,warm,bid:{
    old:{reads:oldWrite.meta.rows_read,writes:oldWrite.meta.rows_written},
    current:{reads:newWrite.meta.rows_read,writes:newWrite.meta.rows_written}}}));
});
