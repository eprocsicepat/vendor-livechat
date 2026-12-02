import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

test('discussion revisions notify staff and the affected vendor without scanning questions', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const sql = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    db.exec(sql('docs/production-schema.sql'));
    db.exec(`
      DROP TRIGGER auction_discussion_revision_answer;
      DROP TRIGGER auction_discussion_revision_insert;
      DROP TABLE auction_discussion_revisions;
      INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
      VALUES ('p','p','P','h','s','procurement',1),('a','a','A','h','s','vendor',1),('b','b','B','h','s','vendor',1);
      INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
      VALUES ('r','01','A','Spec','p',1);
      INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at)
      VALUES ('auction','r','live','IDR',253402300799000,'p',1);
      INSERT INTO auction_assignments VALUES ('auction','a',1), ('auction','b',1);
      INSERT INTO auction_questions(id,auction_id,vendor_id,question,created_at) VALUES ('old','auction','a','A?',1);
    `);
    const migration = sql('migrations/8805-auction-discussion-revisions.sql');
    db.exec(migration);
    const query = db.prepare('SELECT revision FROM auction_discussion_revisions WHERE auction_id=? AND viewer_id=?');
    const revisions = () => ['', 'a', 'b'].map(viewer => query.get('auction', viewer)?.revision ?? 0);
    assert.deepEqual(revisions(), [0, 0, 0]);
    db.exec("UPDATE auction_questions SET answer='Yes',answered_by='p',answered_at=2 WHERE id='old'");
    assert.deepEqual(revisions(), [1, 1, 0]);
    db.exec("INSERT INTO auction_questions(id,auction_id,vendor_id,question,created_at) VALUES ('new','auction','b','B?',2)");
    assert.deepEqual(revisions(), [2, 1, 1]);
    db.exec(migration);
    db.exec("BEGIN; UPDATE auction_questions SET question='New?' WHERE id='new'; ROLLBACK");
    db.exec("UPDATE auction_questions SET answer=answer WHERE id='old'");
    assert.deepEqual(revisions(), [2, 1, 1]);
    assert.match(db.prepare('EXPLAIN QUERY PLAN ' + query.sourceSQL).all('auction','a')[0].detail, /USING PRIMARY KEY/);
  } finally {
    db.close();
  }
});
