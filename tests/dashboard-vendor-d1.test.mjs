import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {dashboardActivityQuery} from '../worker/dashboard-query.mjs';

// Set DASHBOARD_BASELINE_REF to the previous production revision to compare every
// result column and D1 row metrics for both implementations on the same fixture.
test('vendor KPI ranking includes competitors only in eligible RFQs and preserves historical and period rankings', async t => {
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules:true, script:'export default {fetch(){return new Response("ok")}}',
    d1Databases:['DB'], compatibilityDate:'2026-11-12', cf:false,
  }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  const schema = readFileSync(new URL('../docs/production-schema.sql',import.meta.url),'utf8');
  await db.batch(unstable_splitSqlQuery(schema).map(sql=>db.prepare(sql)));
  const statements = [
    `INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
      SELECT value,value,value,'x','x',CASE value WHEN 'p' THEN 'procurement' ELSE 'vendor' END,1
      FROM json_each('["p","empty","sparse","dense","other1","other2","other3","other4"]')`,
    `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<48)
      INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
      SELECT 'r'||n,'ref'||n,'Title'||n,'spec','p',n FROM seq`,
    `INSERT INTO auctions(id,rfq_id,currency,status,deadline,created_by,created_at)
      SELECT 'a'||created_at,id,'IDR','live',253402300799000,'p',created_at FROM auction_rfqs`,
    `INSERT INTO auction_assignments SELECT a.id,u.id,1 FROM auctions a CROSS JOIN users u WHERE u.role='vendor'`,
    ...[10,20].map(at=>`INSERT INTO auction_bids
      SELECT a.id||u.id||${at},a.id,u.id,1000-${at}+CASE u.id WHEN 'sparse' THEN 7 WHEN 'dense' THEN 5 ELSE 0 END,${at}
      FROM auctions a CROSS JOIN users u
      WHERE u.role='vendor' AND u.id<>'empty' AND (u.id<>'sparse' OR a.created_at<=5)
        AND (${at}=10 OR a.id<>'a1' OR u.id<>'sparse')`),
    "UPDATE auctions SET status='closed' WHERE id='a1'",
    `UPDATE auction_events SET detail=json_set(detail,'$.taxMode','non_ppn') WHERE id='a2sparse20'`,
    "UPDATE auctions SET status='draft' WHERE id='a3'",
    "INSERT INTO auction_revoked_assignments VALUES ('a4','sparse')",
    "INSERT INTO auction_deletions VALUES ('a5','p',123)",
  ];
  await db.batch(statements.map(sql=>db.prepare(sql)));
  const baseline = process.env.DASHBOARD_BASELINE_REF;
  let before;
  if (baseline) {
    const source=execFileSync('git',['show',baseline+':worker/dashboard-query.mjs'],{
      cwd:new URL('../',import.meta.url), encoding:'utf8',
    });
    before=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).dashboardActivityQuery;
  }
  for (const vendor of ['sparse','empty','dense',null]) {
    for (const filtered of [false,true]) {
      const params=vendor ? [20,21,100,vendor] : [20,21,100];
      const run=query=>db.prepare(query(!vendor,filtered)).bind(...params).all();
      const after=await run(dashboardActivityQuery);
      if (vendor==='sparse') {
        assert.deepEqual(after.results.map(row=>row.id),['a2','a1']);
        assert.ok(after.results.every(row=>row.vendor_id===vendor));
        // Higher net price wins here because competitors pay 11% PPN.
        assert.equal(after.results[0].rank,1);
        assert.equal(after.results[0].period_rank,1);
        const closed=after.results[1];
        assert.ok(closed.rank>1);
        assert.equal(closed.status,'closed');
        assert.equal(closed.period_count,filtered ? 0 : 1);
        assert.equal(closed.period_rank,filtered ? null : closed.rank);
      } else if (vendor==='empty') assert.equal(after.results.length,0);
      if (before) {
        const old=await run(before);
        assert.deepEqual(after.results,old.results);
        if (vendor==='sparse'||vendor==='empty') assert.ok(after.meta.rows_read < old.meta.rows_read);
        if (!vendor) assert.equal(after.meta.rows_read,old.meta.rows_read);
        t.diagnostic(JSON.stringify({scope:vendor??'staff',filtered,before:old.meta.rows_read,after:after.meta.rows_read,
          writes:after.meta.rows_written,rows:after.results.length}));
      }
    }
  }
});
