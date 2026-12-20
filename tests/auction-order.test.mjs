import assert from 'node:assert/strict';
import test from 'node:test';
import { compareAuctionsByUrgency } from '../ui/src/auctionTime.ts';

function live(id, deadline, serverTime) {
  return {
    id, status: 'Live', createOptions: { deadline },
    secondsLeft: Math.max(0, Math.ceil((deadline - serverTime) / 1000)),
  };
}

const order = rows => [...rows].sort(compareAuctionsByUrgency).map(a => a.id);

test('selecting a room or polling cannot reorder live RFQs as countdowns round', () => {
  for (const now of [0, 300, 800, 8300, 16100, 60500]) {
    const rows = [live('003', 60450, now), live('002', 60450, now), live('001', 60100, now)];
    assert.deepEqual(order(rows), ['001', '003', '002']);
    assert.deepEqual(order(rows.reverse()), ['001', '003', '002']);
  }
});

test('an actual extension changes priority and paused rooms keep their frozen time', () => {
  const rows = [
    { id: 'closed', status: 'Ditutup' },
    { id: 'paused-2', status: 'Paused', secondsLeft: 50 },
    live('001', 60100, 0),
    { id: 'draft', status: 'Draf' },
    { id: 'paused-1', status: 'Paused', secondsLeft: 10 },
    live('002', 60450, 0),
  ];
  const rest = ['paused-1', 'paused-2', 'draft', 'closed'];
  assert.deepEqual(order(rows), ['001', '002', ...rest]);
  rows[2] = live('001', 120100, 8000);
  assert.deepEqual(order(rows), ['002', '001', ...rest]);
});

test('legacy rooms without an absolute deadline still sort by remaining time', () => {
  assert.deepEqual(order([
    { id: 'a', status: 'Live', secondsLeft: 50 },
    { id: 'b', status: 'Live', secondsLeft: 10 },
  ]), ['b', 'a']);
});
