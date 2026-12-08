import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import vm from 'node:vm';

// Run the actual D1 query builders against SQLite, without Cloudflare bindings.
const worker = readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8');
const functions = vm.createContext({ __name() {} });
for (const name of ['latestSupportConversationFor', 'latestInboxRowid', 'getSupportMessages', 'supportVendorUnreadCount', 'supportUnreadTimestamps', 'supportInboxRows', 'countSupportAwaiting']) {
  const fn = worker.match(new RegExp('^(?:async )?function ' + name + '\\([^]*?^}', 'm'));
  vm.runInContext(fn[0], functions);
}
functions.latestSupportConversation = functions.latestSupportConversationFor('c.vendor_id');

test('compact support badges match the full inbox and vendor thread, including legacy and automatic messages', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  sqlite.exec(`
    INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at)
    VALUES('v','v','V','h','s','vendor',0),('w','w','W','h','s','vendor',0),('p','p','P','h','s','procurement',0);
    INSERT INTO support_conversations(id,vendor_id,status,created_at,updated_at,last_message_at,greeting_text)
    VALUES('old','v','closed',10,10,500,'auto'),('current','v','waiting',11,11,30,'auto2'),
          ('older-tie','w','closed',10,10,40,NULL),('newer-tie','w','closed',11,11,40,NULL);
    INSERT INTO support_messages(id,conversation_id,sender_id,sender_role,body,created_at)
    VALUES('a','old','p','procurement','reply',500),('b','current','p','procurement','reply',30),
          ('c','current','v','vendor','q',510),('d','newer-tie','w','vendor','q',40);
  `);
  function prepare(sql) {
    const statement = sqlite.prepare(sql);
    function bound(...values) {
      const args = /\?1/.test(sql) ? [Object.fromEntries(values.map((v,i) => [String(i+1),v]))] : values;
      return { all: () => ({ results: statement.all(...args) }), first: () => statement.get(...args) };
    }
    return { ...bound(), bind: bound };
  }
  const db = { prepare };
  for (const since of [0, 10, 11, 30, 500, 600]) {
    const full = await functions.getSupportMessages({DB: db}, 'v');
    const expected = full.filter(m => m.sender_role !== 'vendor' && m.created_at > since).length;
    assert.equal(await functions.supportVendorUnreadCount(db, 'v', since), expected);
  }
  async function checkInbox() {
    const full = await functions.supportInboxRows({DB: db}, 'unanswered');
    const compact = await functions.supportUnreadTimestamps(db);
    const projection = rows => Array.from(rows, r => [r.vendor_id, r.created_at, r.last_message_at]).sort();
    assert.deepEqual(projection(compact), projection(full));
    const all = await functions.supportInboxRows({DB: db}, 'all');
    assert.equal(all.filter(row => row.awaiting_reply).length, await functions.countSupportAwaiting({DB: db}));
  }
  await checkInbox();
  sqlite.exec("UPDATE users SET removal_batch='archived' WHERE id='w'");
  await checkInbox();
  sqlite.close();
});
