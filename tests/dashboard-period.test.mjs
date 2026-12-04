import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { dashboardActivityQuery } from '../worker/dashboard-query.mjs';

test('Dashboard keeps period bids and ranks separate from the final winner and enforces vendor scope', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  db.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES
      ('p','p','Procurement','h','s','procurement',1),('v','v','Vendor','h','s','vendor',1),
      ('w','w','Second','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','01','A','Spec','p',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
      VALUES ('a','r','live','IDR',253402300799000,'p',1);
    INSERT INTO auction_assignments VALUES ('a','v',1), ('a','w',1);
    INSERT INTO auction_bids VALUES ('one','a','v',100000,10), ('two','a','w',90000,11), ('three','a','v',80000,20);
    UPDATE auctions SET status='closed' WHERE id='a';
  `);
  const select = (filtered, start, end, vendor) => {
    const sql = db.prepare(dashboardActivityQuery(!vendor, filtered));
    const params = {3: 1000};
    if (filtered) { params[1] = start; params[2] = end; }
    if (vendor) params[4] = vendor;
    return sql.all(params);
  };
  const [row] = select(true, 10, 20, 'v');
  assert.deepEqual([row.period_count, row.period_amount, row.period_rank, row.amount, row.rank], [1,100000,2,80000,1]);
  assert.equal(select(true,10,20,'v').length,1);
  assert.equal(select(true,20,30).find(r=>r.vendor_id==='w').period_rank,null);
  const all = select(false,0,1000,'v')[0];
  assert.deepEqual([all.period_count,all.period_amount,all.period_rank],[2,80000,1]);
  db.prepare("INSERT INTO auction_revoked_assignments VALUES ('a','v')").run();
  assert.equal(select(true,10,20,'v').length,0);
  assert.equal(select(true,10,20).length,2);
  db.close();
});
