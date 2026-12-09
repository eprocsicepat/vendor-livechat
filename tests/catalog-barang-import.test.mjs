import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {localD1, worker} from './helpers/local-worker.mjs';

test('Master Barang import authorizes, validates, and saves whole files without overwriting items', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  const env = {DB: localD1(sql)};
  const timestamp = Date.now();
  for (const role of ['admin', 'procurement', 'vendor']) {
    sql.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES (?,?,?,'h','s',?,?)")
      .run(role,role,role,role,timestamp);
    const hash = createHash('sha256').update(role).digest('base64');
    sql.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
      .run(hash,role,timestamp,timestamp+3600000);
  }
  const origin = 'https://portal.test';
  const path = '/api/catalog/barang';
  async function post(body, {role = 'procurement', route = path + '/import', headers = {}} = {}) {
    return worker.fetch(new Request(origin + route, {method: 'POST', body: JSON.stringify(body),
      headers: {origin, 'content-type': 'application/json', cookie: 'vdp_session=' + role, ...headers}}), env);
  }
  const item = n => ({id: 'item-' + n, itemCode: 'B' + n, itemName: 'Item ' + n,
    specification: '', status: 'Active', uom: 'LUM', materialGroup: 'General', price: 0});
  const count = () => sql.prepare("SELECT count(*) AS n FROM portal_catalog WHERE kind='barang'").get().n;
  const body = {records: [item(1), item(2)]};
  assert.equal((await post(body, {role: 'unknown'})).status, 401);
  assert.equal((await post(body, {role: 'vendor'})).status, 403);
  assert.equal((await post(body, {headers: {origin: 'https://elsewhere.test'}})).status, 403);
  assert.equal((await post(body, {headers: {'content-type': 'text/plain'}})).status, 415);
  for (const records of [[], Array.from({length: 101}, (_, i) => item(i)),
    [item(1), {...item(2), price: -1}], [item(1), {...item(2), itemName: ' '}],
    [item(1), {...item(2), id: item(1).id}], [item(1), {...item(2), itemCode: ' b1 '}]]) {
    assert.equal((await post({records})).status, 400);
  }
  assert.equal(count(), 0);

  const newRecords = Array.from({length: 100}, (_, i) => item(i + 1));
  assert.equal((await post({records: newRecords})).status, 201);
  assert.equal(count(), 100);
  assert.equal((await post({records: [item(101), {...item(102), itemCode: ' b2 '}]}, {role: 'admin'})).status, 409);
  assert.equal((await post({records: [item(101), {...item(102), id: item(1).id}]})).status, 409);
  assert.equal((await post(body)).status, 409);
  assert.equal(count(), 100);
  assert.equal((await post({record: {...item(101), itemCode: 'b2'}, create: true}, {route: path})).status, 409);
  assert.equal((await post({record: {...item(1), itemCode: 'B2'}, create: false}, {route: path})).status, 409);
  assert.equal((await post({records: [item(101)]}, {role: 'admin'})).status, 201);

  // A legacy duplicate must still accept edits that retain its own item code.
  sql.prepare("INSERT INTO portal_catalog(kind,id,record) VALUES ('barang',?,?)")
    .run('older', JSON.stringify({...item(2), id: 'older'}));
  assert.equal((await post({record: {...item(2), itemName: 'Updated'}, create: false}, {route: path})).status, 200);
  assert.equal(count(), 102);
});
