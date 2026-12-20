// Run with node --test tests/daily_logout.mjs (Node 22.13+). No network or live database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {FIRST_LOGOUT, LOGOUT_CRON, nextLogout, expireOlderSessions, sessionWindow, sessionDeadline, socketExpired} from '../worker/daily-logout.mjs';
import {readFileSync} from 'node:fs';

const day = 86400000;
const forever = 253402300799000;
const first = Date.parse('2026-12-21T00:01:00+07:00');
const tomorrow = first + day;

test('00:01 Jakarta, not midnight and not 24 hours after sign-in', () => {
  assert.equal(FIRST_LOGOUT, first);
  assert.equal(nextLogout(first - 15 * day), first);
  assert.equal(nextLogout(first - 60000), first);
  assert.equal(nextLogout(first - 1), first);
  assert.equal(nextLogout(first), tomorrow);
  assert.equal(nextLogout(tomorrow - 1), tomorrow);
  assert.equal(nextLogout(tomorrow), tomorrow + day);
  assert.equal(nextLogout(Date.parse('2026-12-31T23:59:59+07:00')), Date.parse('2027-01-01T00:01:00+07:00'));
  const config = JSON.parse(readFileSync(new URL('../wrangler.json', import.meta.url)));
  assert.equal(LOGOUT_CRON,'1 17 * * *');
  assert.deepEqual(config.triggers.crons.sort(), ['*/5 * * * *', LOGOUT_CRON]);
});

test('a missed or delayed cron cannot prolong old sessions or revoke newer ones', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE sessions (id TEXT, created_at INTEGER, expires_at INTEGER, last_activity INTEGER)');
  const insert = db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)');
  insert.run('old',first-15*day,forever,first-15*day);
  insert.run('limited',first-1000,first-1,first-1000);
  insert.run('active',first-4000000,first,first-1);
  insert.run('new',first,tomorrow,first);
  insert.run('other',first+500,tomorrow,first+1000);
  insert.run('stale',first+2000,forever,first+2000);
  const rows = db.prepare('SELECT id FROM sessions s WHERE s.created_at <= ?1 AND '+sessionWindow('s','?1')+' ORDER BY id');
  const valid = t=>rows.all({'1':t}).map(r=>r.id);
  assert.deepEqual(valid(first-2),['active','limited','old']);
  assert.deepEqual(valid(first-1),['active','old']);
  assert.deepEqual(valid(first),['new']);
  assert.deepEqual(valid(first+10*3600000),['new','other','stale']);
  assert.deepEqual(valid(tomorrow),[]);
  const d1 = {prepare:sql=>({bind:time=>({run:()=>db.prepare(sql).run({'1':time})})})};
  await expireOlderSessions(d1,first);
  await expireOlderSessions(d1,first+3600000);
  assert.deepEqual(valid(first+3600000),['new','other','stale']);
  assert.equal(db.prepare("SELECT expires_at FROM sessions WHERE id='limited'").get().expires_at, first-1);
  assert.equal(db.prepare("SELECT expires_at FROM sessions WHERE id='old'").get().expires_at, first);
  assert.equal(db.prepare("SELECT expires_at FROM sessions WHERE id='stale'").get().expires_at, forever);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,6);
  db.close();
});

test('short password change expiry and legacy idle limits never extend', () => {
  assert.equal(sessionDeadline(first-day*3,forever,first-2500),first);
  assert.equal(sessionDeadline(first-1000,first+20000,first-1000),first);
  assert.equal(sessionDeadline(first,first+900000,first),first+900000);
  assert.equal(sessionDeadline(first,first+7200000,first),first+3600000);
  assert.equal(sessionDeadline(first,tomorrow,first),tomorrow);
});

test('socket cutoff also handles pre-release attachments and preserves public connections', () => {
  for (const s of [{directory:true,tokenHash:'old'}, {expiresAt:forever}, {expiresAt:first}, {directory:true,tokenHash:'a',expiresAt:first}]) {
    assert.equal(socketExpired(s,first-1),false);
    assert.equal(socketExpired(s,first),true);
  }
  assert.equal(socketExpired({directory:true,tokenHash:null},first),false);
  assert.equal(socketExpired({expiresAt:tomorrow,tokenHash:'new'},first+3600000),false);
});
