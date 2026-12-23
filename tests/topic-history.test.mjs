import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settled } from 'node:timers/promises';
import { watchTopic } from '../ui/src/topicHistory.ts';

test('topic cursor pagination, moderation, unread and access loss keep the open history consistent', async t => {
  const original = new Map();
  let room;
  function replace(name, value) {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  t.after(() => {
    room?.stop();
    for (const [name, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });

  let socket;
  class RoomSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() { socket = this; }
    close() {}
  }
  const doc = new EventTarget();
  doc.hidden = false;
  doc.querySelector = () => ({ dataset: { activeTopic: 'sample' }, getClientRects: () => [1] });
  replace('document', doc);
  replace('location', new URL('https://portal.example/'));
  replace('navigator', { onLine: true });
  replace('WebSocket', RoomSocket);
  replace('window', { setTimeout, setInterval, clearTimeout, clearInterval });

  const source = Array.from({ length: 720 }, (_, i) => ({ id: 'm' + i, createdAt: i, body: 'text' }));
  const cursors = [];
  const reads = [];
  const hidden = new Set();
  let deny = false;
  function encode(row) { return JSON.stringify([row.createdAt,row.id]); }
  replace('fetch', async (url, options) => {
    const {pathname, searchParams} = new URL(url, location);
    if (deny) return Response.json({ error: 'Akses ditutup' }, {status: 403});
    if (pathname.endsWith('/read')) {
      reads.push(...JSON.parse(JSON.parse(options.body).cursor));
      return Response.json({ok:true});
    }
    cursors.push(searchParams.toString());
    const after = JSON.parse(searchParams.get('after') || 'null');
    const before = JSON.parse(searchParams.get('before') || 'null');
    const include = JSON.parse(searchParams.get('include') || '[]');
    let rows = source.filter(row => !hidden.has(row.id));
    if (after) rows = rows.filter(row => row.createdAt > after[0] || include.includes(row.id));
    if (before) rows = rows.filter(row => row.createdAt < before[0]);
    const hasMore = rows.length > 500;
    rows = after ? rows.slice(0, 500) : rows.slice(-500);
    return Response.json({
      context:{topicStatus:'open'},messages:rows,has_more:!!after && hasMore,
      older_before:!after && hasMore ? encode(rows[0]):null,
      next_cursor:after && (!rows.length || rows.at(-1).createdAt <= after[0]) ? JSON.stringify(after) : encode(rows.at(-1)),
      read_cursor:rows.some(row => row.id === 'm719') && !reads.includes('m719') ? JSON.stringify(['m719']) : null,
    });
  });

  let latest;
  const published = [];
  room = watchTopic('sample', next => { latest = next; published.push(next); }, () => {});
  await room.refresh();
  assert.equal(latest.messages.length, 500);
  assert.equal(latest.hasOlder, true);
  assert.deepEqual(reads, ['m719']);
  await room.refresh();
  assert.match(cursors.at(-1), /^after=/);
  await t.test('a targeted check without a socket event preserves the older page cursor', async () => {
    const older = source[301];
    older.body = 'updated by server';
    await room.reconcile(older.id);
    const query = new URLSearchParams(cursors.at(-1));
    assert.equal(query.get('after'), encode(source[719]));
    assert.deepEqual(JSON.parse(query.get('include')), [older.id]);
    assert.equal(latest.messages.find(row => row.id === older.id).body, older.body);
    assert.equal(latest.hasOlder, true);
  });
  room.loadOlder();
  await settled();
  assert.equal(new URLSearchParams(cursors.at(-1)).get('before'), encode(source[220]));
  assert.equal(latest.messages.length, 720);
  assert.equal(latest.hasOlder, false);
  hidden.add('m122');
  socket.onmessage({ data: JSON.stringify({ type:'moderation', messageId:'m122' }) });
  await settled();
  assert.equal(latest.messages.some(row => row.id === 'm122'), false);
  hidden.delete('m122');
  source.find(row => row.id === 'm122').body = 'restored';
  socket.onmessage({ data: JSON.stringify({ type:'moderation', messageId:'m122' }) });
  await settled();
  assert.equal(latest.messages[122].body, 'restored');
  source.push({ id:'m720', createdAt:720, body:'new' });
  await room.refresh();
  assert.equal(latest.messages.length, 721);
  assert.equal(latest.messages.at(-1).id, 'm720');
  hidden.add('m0');
  socket.onopen();
  await settled();
  assert.equal(latest.messages.some(row => row.id === 'm0'), false);
  assert.equal(latest.messages.length, 720);

  await t.test('uncertain moderation keeps the row until the server confirms it is gone', async () => {
    hidden.add('m44');
    const checking = room.reconcile('m44');
    assert.equal(latest.messages.some(row => row.id === 'm44'), true);
    await checking;
    assert.equal(latest.messages.some(row => row.id === 'm44'), false);
    assert.equal(latest.messages.length, 719);
    assert.equal(latest.messages.at(-1).id, 'm720');
  });

  await t.test('confirmed deletion is immediate and stale in-flight data cannot restore the row', async () => {
    // Capture a response with m45 before the deletion, without a socket notification.
    const stale = room.reconcile('m45');
    hidden.add('m45');
    const start = published.length;
    room.reconcile('m45', true);
    assert.equal(latest.messages.some(row => row.id === 'm45'), false);
    await stale;
    assert.equal(latest.messages.length, 718);
    assert.equal(latest.hasOlder, false);
    assert.equal(published.slice(start).some(view => view.messages.some(row => row.id === 'm45')), false);
    const query = new URLSearchParams(cursors.at(-1));
    assert.deepEqual(JSON.parse(query.get('include')), ['m45']);
    assert.equal(query.get('after'), encode(source[720]));
  });
  deny = true;
  await room.refresh();
  assert.equal(latest.messages.length, 0);
  assert.equal(latest.context, null);
  assert.equal(latest.error, 'Akses ditutup');
  room.stop();
  const count = published.length;
  await room.reconcile('m46', true);
  assert.equal(published.length, count);
});

test('the Worker returns the same visible messages for full, incremental and targeted refreshes', async () => {
  const {readFileSync} = await import('node:fs');
  const {DatabaseSync} = await import('node:sqlite');
  const {runInNewContext} = await import('node:vm');
  const worker = readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8');
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  sql.exec(`
    INSERT INTO users(id,username,name,role,password_hash,password_salt,created_at)
      VALUES ('v','v','Vendor','vendor','h','s',0),('p','p','Buyer','procurement','h','s',0);
    INSERT INTO projects(id,name,period,description,created_by,created_at) VALUES('p','P','','','p',1);
    INSERT INTO topics(id,project_id,title,description,created_by,created_at) VALUES('t','p','T','','p',1);
    INSERT INTO messages(id,project_id,topic_id,sender_id,body,created_at,visibility,unread_eligible)
      VALUES ('old','p','t','p','old',3,'visible',1),('new','p','t','p','new',7,'visible',1),
             ('hidden','p','t','p','hidden',9,'hidden',1);
  `);
  const db = {prepare(query) {
    return {bind(...values) {
      const stmt = sql.prepare(query);
      const args = Object.fromEntries([...query.matchAll(/\?(\d+)/g)].map(([,key]) => [key,values[Number(key) - 1]]));
      return {all: () => ({results: stmt.all(args)})};
    }};
  }};
  const format = runInNewContext('(' + worker.match(/^async function formatMessages\([^]*?^}/m)[0] + ')', {
    MESSAGE_PAGE_SIZE: 500, isProcurement: user => user.role !== 'vendor',
    ensureTopicAliases: () => new Map(), filesForMessages: () => new Map(),
  });
  const load = async (options, role = 'vendor') => {
    const result = await format({DB:db}, {topic_id:'t'}, {role,id:role==='vendor'?'v':'p'}, options);
    return Array.from(result.messages, row => row.id);
  };
  assert.deepEqual(await load({}), ['old','new']);
  assert.deepEqual(await load({after:[3,'old']}), ['new']);
  assert.deepEqual(await load({after:[7,'new']}), []);
  assert.deepEqual(await load({before:[7,'new']}), ['old']);
  assert.deepEqual(await load({after:[7,'new'],includeIds:['old','hidden']}), ['old']);
  assert.deepEqual(await load({after:[7,'new'],includeIds:['old','hidden']},'admin'), ['old','hidden']);
  sql.close();
});
