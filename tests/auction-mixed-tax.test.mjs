import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { bidTotals, lowestBidTotal } from '../ui/src/auctionMoney.ts';
import { buildSummaryPdf } from '../worker/auction-attachment-pdf.mjs';

test('mixed-tax RFQ keeps fractional PPN in the PDF and selects the lowest tax-inclusive offer for the card', async () => {
  const taxable = { exclNumeric: 90123, taxMode: 'ppn' };
  const exempt = { exclNumeric: 99000, taxMode: 'non_ppn' };
  assert.deepEqual(bidTotals(90123), { tax: 9913.53, total: 100036.53 });
  assert.deepEqual(bidTotals(99000, 'non_ppn'), { tax: 0, total: 99000 });
  assert.equal(lowestBidTotal([taxable, exempt]), 99000);
  assert.equal(lowestBidTotal([exempt, taxable]), 99000);
  assert.equal(lowestBidTotal([taxable]), 100036.53);
  assert.equal(lowestBidTotal([]), null);

  const time = Date.UTC(2026, 11, 8);
  const auction = { reference: 'MIX', rfq_version: 1, title: 'QA', currency: 'IDR', status: 'closed', deadline: time, specification: '' };
  const bids = [exempt, taxable].map((bid, i) => ({
    vendor_name: 'Vendor ' + (i + 1), bid_id: String(i), rank: i + 1, amount: bid.exclNumeric, bid_count: 1, created_at: time,
  }));
  const events = bids.map((bid, i) => ({
    id: bid.bid_id, type: 'bid', created_at: time, actor_name: bid.vendor_name,
    detail: JSON.stringify({ amount: bid.amount, taxMode: [exempt, taxable][i].taxMode }),
  }));
  const pdf = await buildSummaryPdf({ detail: { auction, bids, events }, generatedAt: time, userName: 'QA' });
  const raw = Buffer.from(pdf).toString('latin1');
  const text = [];
  for (const match of raw.matchAll(/\/Length\s+(\d+)\s*>>\s*stream\r?\n/g)) {
    const offset = match.index + match[0].length;
    const decoded = inflateSync(Buffer.from(raw.slice(offset, offset + Number(match[1])), 'latin1')).toString('latin1');
    for (const fragment of decoded.matchAll(/<([\da-f]+)> Tj/gi)) text.push(Buffer.from(fragment[1], 'hex').toString('latin1'));
  }
  const rendered = text.join(' ').replace(/\s+/g, ' ');
  assert.match(rendered, /Pajak penawaran terbaik Non PPN/i);
  assert.match(rendered, /Total penawaran terbaik \(Incl\. PPN\) Rp 99\.000/i);
  assert.match(rendered, /2 Vendor 2 Rp 90\.123 PPN 11% · Rp 9\.913,53 Rp 100\.036,53/);
  assert.match(rendered, /1 Vendor 1 Rp 99\.000 Non PPN · Rp 0 Rp 99\.000/);
  assert.match(rendered, /PPN 11%: Rp 9\.913,53 · Incl\. PPN: Rp 100\.036,53/);
  assert.match(rendered, /Non PPN: Rp 0 · Incl\. PPN: Rp 99\.000/);
});
