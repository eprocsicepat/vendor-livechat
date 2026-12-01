import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

test('staff auction totals follow bids and invitations, including historical data', () => {
  const db = new DatabaseSync(':memory:');
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const migration = read('migrations/8804-auction-list-totals.sql');
  db.exec(read('docs/production-schema.sql'));
  for (const { name } of db.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'auction_list_*'").all()) {
    db.exec('DROP TRIGGER ' + name);
  }
  db.exec('DROP TABLE auction_list_totals');

  db.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
      VALUES ('p','p','P','h','s','procurement',1), ('v','v','V','h','s','vendor',1),
             ('w','w','W','h','s','vendor',1);
    INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
      VALUES ('r','01','A','Spec','p',1), ('s','02','B','Spec','p',1);
    INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
      VALUES ('a','r','live','IDR',253402300799000,'p',1);
    INSERT INTO auction_assignments VALUES ('a','v',1), ('a','w',1);
    INSERT INTO auction_bids VALUES ('b','a','v',100,1);
    INSERT INTO auction_revoked_assignments VALUES ('a','w');
  `);

  function verify() {
    const old = db.prepare(`SELECT a.id,
      (SELECT count(*) FROM auction_bids b WHERE b.auction_id=a.id) AS bid_count,
      (SELECT count(*) FROM auction_current_assignments v WHERE v.auction_id=a.id) AS vendor_count
      FROM auctions a ORDER BY a.id`).all();
    const actual = db.prepare(`SELECT a.id,t.bid_count,t.vendor_count FROM auctions a
      JOIN auction_list_totals t ON t.auction_id=a.id ORDER BY a.id`).all();
    assert.deepEqual(actual, old);
  }

  db.exec(migration);
  verify();
  db.exec(migration);
  verify();

  function change(sql) {
    db.exec(sql);
    verify();
  }
  change(`INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
    VALUES ('b','s','draft','IDR',253402300799000,'p',1)`);
  change("INSERT INTO auction_assignments VALUES ('b','v',1)");
  change("INSERT INTO auction_bids VALUES ('c','a','v',90,2)");
  assert.throws(() => db.exec("INSERT INTO auction_bids VALUES ('bad','a','v',99,3)"));
  verify();
  change(`INSERT INTO auction_events VALUES ('remove','a','p','vendor_removed',3,'{"vendorId":"v"}')`);
  change(`INSERT INTO auction_events VALUES ('readd','a','p','vendor_added',4,'{"vendorId":"v"}')`);
  change("BEGIN; DELETE FROM auction_bids WHERE id='b'; ROLLBACK");
  change("UPDATE auction_bids SET auction_id='b' WHERE id='b'");
  change("DELETE FROM auction_bids WHERE id='c'");
  change("DELETE FROM auction_revoked_assignments WHERE vendor_id='w'");
  change("UPDATE auction_assignments SET auction_id='b' WHERE vendor_id='w'");
  change("INSERT INTO auction_revoked_assignments VALUES ('b','v')");
  change("UPDATE auction_revoked_assignments SET auction_id='a' WHERE vendor_id='v'");
  change("DELETE FROM auction_assignments WHERE vendor_id='w'");
  db.close();
});
