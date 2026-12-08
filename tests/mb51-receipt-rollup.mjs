import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {readDashboard} from '../procurement-service/src/dashboard.mjs';

const service=new URL('../procurement-service/',import.meta.url);
const migration=name=>unstable_splitSqlQuery(readFileSync(new URL('migrations/'+name,service),'utf8'));
const initial=['0001_dashboard.sql','0002_procurement_dashboard_source.sql'];
const rollup='0003_mb51_receipt_rollup.sql';

test('snapshot MB51 evidence matches live receipts across scope, dates, corrections and publication',async t=>{
  const runtime=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:'export default {fetch(){return new Response("ok")}}',
    d1Databases:['DB'],compatibilityDate:'2026-11-01',cf:false,
  }));
  t.after(()=>runtime.dispose());
  const db=await runtime.getD1Database('DB');
  const batch=sql=>db.batch(sql.map(statement=>db.prepare(statement)));
  const exec=sql=>db.prepare(sql).run();
  const count=(sql,...params)=>db.prepare(sql).bind(...params).first('n');
  await batch(initial.flatMap(migration));
  await batch([
    "INSERT INTO snapshot VALUES('s','{}','2026-01-01','2026-11-30','2026-12-01',1)",
    "INSERT INTO procurement_dashboard_source(id,snapshot_id) VALUES(1,'s')",
    "INSERT INTO sap_vendor VALUES('s','01','Supplier One'),('s','02','Supplier Two')",
    `WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<200)
      INSERT INTO sap_po(version,po_no,po_item,vendor_id,po_date,sap_delivery_date,description,order_milli,uom,sap_open_milli,net_value,currency)
      SELECT 's',printf('%08d',x),'10',CASE x%2 WHEN 0 THEN '02' ELSE '01' END,'2026-11-01',
      '2026-11-08','Goods',2000,'PC',CASE x%5 WHEN 0 THEN 2000 ELSE 0 END,1000,'IDR' FROM n`,
    `INSERT INTO sap_gr SELECT version,po_no,po_item,id,'2026-11-'||CASE id WHEN 1 THEN '07' WHEN 2 THEN '08' ELSE '13' END,
      CASE id WHEN 3 THEN '102' ELSE '101' END,1000,'PC',1000,'PC'
      FROM sap_po CROSS JOIN (SELECT 1 id UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4)
      WHERE CAST(po_no AS INTEGER)%5<>0 AND (id<3 OR CAST(po_no AS INTEGER)%3=0)`,
    "INSERT INTO sap_gr VALUES('s','00000007','10',6,NULL,'999',1,'ZZ',NULL,'ZZ')",
  ]);
  let original;
  if(process.env.MB51_BASELINE_REF){
    const url=new URL('src/dashboard.mjs',service);
    const text=execFileSync('git',['show',process.env.MB51_BASELINE_REF+':procurement-service/src/dashboard.mjs'],{cwd:new URL('../',import.meta.url),encoding:'utf8'})
      .replace(/from '([^']+)'/g,(_,s)=>'from '+JSON.stringify(new URL(s,url).href));
    original=(await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'))).readDashboard;
  }
  const staff={role:'internal'},vendor={role:'vendor',vendor_id:'01'};
  const run=async(fn,scope,asOf,filters={})=>{
    let read=0,written=0;
    const meter=result=>{read+=result.meta.rows_read;written+=result.meta.rows_written;return result};
    const tracked={prepare(sql){const stmt=db.prepare(sql);return {
      first:async key=>meter(await stmt.all()).results[0]?.[key],
      bind:(...args)=>({all:async()=>meter(await stmt.bind(...args).all())}),
    }}};
    const out=await fn(tracked,scope,new URLSearchParams({mode:'summary',...filters}),asOf);
    return {out,read,written};
  };
  const checks=[
    [staff,'2026-11-08'],[staff,'2026-11-09'],[staff,'2026-11-13'],[staff,'2026-11-13',{search:'Supplier One'}],
    [vendor,'2026-11-13'],[vendor,'2026-11-13',{shipping:'none',from:'2026-11-01'}],
    [vendor,'2026-11-13',{search:'Supplier Two'}],
  ];
  const before=original?await Promise.all(checks.map(args=>run(original,...args))):null;
  await batch(migration(rollup));
  assert.equal(await count('SELECT count(*) AS n FROM mb51_receipt_rollup'),160);
  const cached=await Promise.all(checks.map(args=>run(readDashboard,...args)));
  assert.deepEqual(cached[3].out.data.mb51,cached[4].out.data.mb51);
  assert.equal(cached.at(-1).out.data.count,0);
  const state=(i,po)=>cached[i].out.data.mb51.samples.find(l=>l.po_no===po).state;
  assert.equal(state(0,'00000005'),'PASS');
  assert.equal(state(1,'00000005'),'FAIL');
  assert.equal(state(2,'00000007'),'UNVERIFIED');
  if(before){
    for(const [i,b] of before.entries()){
      assert.deepEqual(cached[i].out,b.out);
      assert.equal(cached[i].written,0);
      t.diagnostic(JSON.stringify({scope:checks[i][0].role,asOf:checks[i][1],filters:checks[i][2],before:b.read,after:cached[i].read,writes:cached[i].written}));
    }
    assert.ok(cached[0].read<before[0].read);
  }
  await exec('DELETE FROM mb51_receipt_rollup');
  for(const [i,args] of checks.entries()){
    assert.deepEqual((await run(readDashboard,...args)).out,cached[i].out);
  }
  await exec("INSERT INTO published VALUES(1,'s')");
  const cacheCount=()=>count("SELECT count(*) AS n FROM mb51_receipt_rollup WHERE version='s'");
  assert.equal(await cacheCount(),160);
  const late=await exec("INSERT INTO sap_gr VALUES('s','00000001','10',5,'2026-11-14','102',1000,'PC',1000,'PC')");
  assert.equal(await cacheCount(),159);
  const repeat=await exec("INSERT INTO sap_gr VALUES('s','00000001','10',6,'2026-11-15','101',1000,'PC',1000,'PC')");
  assert.ok(late.meta.rows_written>repeat.meta.rows_written);
  const corrected=await run(readDashboard,vendor,'2026-11-16',{search:'00000001'});
  assert.equal(corrected.out.data.mb51.samples[0].completed,'2026-11-15');
  await exec("UPDATE published SET snapshot_id='s' WHERE id=1");
  assert.equal(await cacheCount(),160);
  await exec("UPDATE sap_gr SET po_no='00000002',source_row=99 WHERE version='s' AND po_no='00000001' AND source_row=6");
  assert.equal(await cacheCount(),158);
  await exec("DELETE FROM sap_gr WHERE version='s' AND po_no='00000003' AND source_row=1");
  assert.equal(await cacheCount(),157);
  await exec("INSERT INTO snapshot VALUES('s2','{}',NULL,NULL,NULL,0)");
  await exec("INSERT INTO sap_vendor VALUES('s2','01','Supplier One')");
  await exec("INSERT INTO sap_po SELECT 's2',po_no,po_item,vendor_id,po_date,sap_delivery_date,description,item_text,order_milli,uom,sap_open_milli,invoice_qty,net_price,net_value,currency FROM sap_po WHERE version='s' AND po_no='00000001'");
  await exec("INSERT INTO sap_gr VALUES('s2','00000001','10',1,'2026-11-07','101',2000,'PC',2000,'PC')");
  assert.equal(await count("SELECT count(*) AS n FROM mb51_receipt_rollup WHERE version='s2'"),0);
  await exec("UPDATE procurement_dashboard_source SET snapshot_id='s2' WHERE id=1");
  assert.equal(await count("SELECT count(*) AS n FROM mb51_receipt_rollup WHERE version='s2'"),1);
  await exec("DELETE FROM published WHERE id=1");
  const switched=await run(readDashboard,vendor,'2026-11-16');
  assert.equal(switched.out.meta.version,'s2');
  assert.equal(switched.out.data.mb51.samples[0].completed,'2026-11-07');
  // A malformed SAP field repeated across receipts can exceed D1's row limit
  // when grouped. Publication must still succeed and cache other items normally.
  await exec("INSERT INTO sap_po SELECT 's2',po_no,po_item,vendor_id,po_date,sap_delivery_date,description,item_text,order_milli,uom,sap_open_milli,invoice_qty,net_price,net_value,currency FROM sap_po WHERE version='s' AND po_no='00000003'");
  await exec(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<600)
    INSERT INTO sap_gr SELECT 's2','00000003','10',x,'2026-11-08','101',1,hex(zeroblob(2048)),1,'PC' FROM n`);
  assert.ok(await count("SELECT sum(length(order_uom)) AS n FROM sap_gr WHERE version='s2' AND po_no='00000003'")>2097152);
  await exec("UPDATE snapshot SET complete=1,coverage_from='2026-01-01',coverage_to='2026-11-30',extracted_on='2026-12-01' WHERE id='s2'");
  await exec("INSERT INTO published VALUES(1,'s2')");
  assert.equal(await count("SELECT count(*) AS n FROM mb51_receipt_rollup WHERE version='s2' AND po_no='00000003'"),0);
  assert.equal(await count("SELECT count(*) AS n FROM mb51_receipt_rollup WHERE version='s2' AND po_no='00000001'"),1);
});
