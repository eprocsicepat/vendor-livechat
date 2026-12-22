import assert from 'node:assert/strict';
import test from 'node:test';
import {appendSent, mergeInbox, snapshotQueue} from '../ui/src/components/chatRefresh.ts';

const tick = () => new Promise(resolve => setImmediate(resolve));
function stub() {
  const requests = [], rendered = [], errors = [];
  const queue = snapshotQueue(
    () => new Promise((resolve, reject) => requests.push({resolve, reject})),
    data => rendered.push(data), err => errors.push(err.message),
  );
  return {queue, requests, rendered, errors};
}

test('websocket bursts coalesce, no simultaneous snapshots can render out of order', async () => {
  const {queue, requests, rendered} = stub();
  const done = queue.request();
  for (let i = 0; i < 40; i++) queue.request();
  assert.equal(requests.length, 1);
  requests[0].resolve('first');
  await tick();
  assert.equal(requests.length, 2);
  requests[1].resolve('latest');
  await done;
  assert.deepEqual(rendered, ['first', 'latest']);
});

test('a sent message invalidates late vendor snapshot or late staff detail', async () => {
  const {queue, requests, rendered} = stub();
  const done = queue.request();
  queue.invalidate();
  queue.request();
  requests[0].resolve('before write');
  await tick();
  assert.deepEqual(rendered, []);
  requests[1].resolve('after write');
  await done;
  assert.deepEqual(rendered, ['after write']);
});

test('switching contacts or accounts discards pending and queued reads', async () => {
  const a = stub(), b = stub();
  const pending = a.queue.request();
  a.queue.request();
  a.queue.stop();
  const next = b.queue.request();
  b.requests[0].resolve('B');
  await next;
  a.requests[0].resolve('A');
  await pending;
  assert.deepEqual(a.rendered, []);
  assert.deepEqual(b.rendered, ['B']);
  assert.equal(a.requests.length, 1);
});

test('failed reads release queue, unmounted reads cannot notify', async () => {
  const {queue, requests, rendered, errors} = stub();
  const first = queue.request();
  requests[0].reject(new Error('offline'));
  await first;
  const second = queue.request();
  requests[1].resolve('restored');
  await second;
  const third = queue.request();
  queue.stop();
  requests[2].reject(new Error('abort'));
  await third;
  assert.deepEqual(errors, ['offline']);
  assert.deepEqual(rendered, ['restored']);
});

test('unrelated notices reuse the active row, changes or unscoped events force detail', () => {
  const rows = [{id:'a',vendor_id:'1',count:1},{id:'b',vendor_id:'2',count:4}];
  const next = structuredClone(rows);
  const merged = mergeInbox(rows, next, new Set(['b']));
  assert.equal(merged[0], rows[0]);
  assert.equal(merged[1], next[1]);
  assert.equal(mergeInbox(rows,next,new Set()),rows);
  assert.equal(mergeInbox(rows,next,null),next);
  assert.equal(mergeInbox(rows,next,new Set(['a']))[0],next[0]);
  next[0].count++;
  assert.equal(mergeInbox(rows,next,new Set(['b']))[0],next[0]);
  next[0].count--;
  next[0].id = 'replacement';
  assert.equal(mergeInbox(rows,next,new Set())[0],next[0]);
  assert.deepEqual(mergeInbox(rows, [], new Set()), []);
});

test('a POST arriving after its WS echo must not duplicate the message', () => {
  const messages = [{id:'m1'}, {id:'m2'}];
  assert.equal(appendSent(messages, {id:'m2'}), messages);
  assert.deepEqual(appendSent(messages, {id:'m3'}), [...messages, {id:'m3'}]);
  assert.equal(messages.length, 2);
});
