import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatReadAt, markChatRead } from '../ui/src/unread.ts';

test('chat receipts are account-specific and never advance past the messages viewed', () => {
  const storage = new Map([['vdp-lc-read', '{"vendor":999}']]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key,value) => storage.set(key,value),
  } });
  try {
    assert.deepEqual(chatReadAt('agent-A'), {});
    markChatRead('agent-A', { vendor: 100 });
    markChatRead('agent-A', { vendor: 80, another: 40 });
    assert.deepEqual(chatReadAt('agent-A'), { vendor: 100, another: 40 });
    assert.deepEqual(chatReadAt('agent-B'), {});
    assert.deepEqual(chatReadAt('vendor'), {});
    markChatRead('agent-B', { vendor: 130 });
    assert.equal(chatReadAt('agent-A').vendor, 100);
  } finally {
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  }
});
