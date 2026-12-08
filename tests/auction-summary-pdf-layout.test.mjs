import assert from 'node:assert/strict';
import test from 'node:test';
import {inflateSync} from 'node:zlib';
import {buildSummaryPdf} from '../worker/auction-attachment-pdf.mjs';

test('long product URLs wrap into clickable lines inside the summary margins', async () => {
  const url = 'https://example.test/item/' + 'W'.repeat(320);
  const time = Date.UTC(2026, 11, 4);
  const auction = {
    reference: 'RFQ-1', rfq_version: 1, title: 'Product', status: 'live',
    currency: 'IDR', deadline: time, specification: url,
  };
  const pdf = await buildSummaryPdf({detail: {auction}, generatedAt: time, userName: 'Procurement'});

  // This image-free fixture uses Flate streams for both page contents and PDF objects.
  const streams = Array.from(Buffer.from(pdf).toString('latin1').matchAll(/\/Length\s+(\d+)\s*>>\s*stream\r?\n/g),
    match => inflateSync(Buffer.from(match.input.slice(match.index + match[0].length, match.index + match[0].length + Number(match[1])), 'latin1')).toString('latin1')).join('\n');
  const fragments = Array.from(streams.matchAll(/<([\da-f]+)> Tj/gi),
    match => Buffer.from(match[1], 'hex').toString('latin1'))
    .filter(text => text.startsWith('https://example.test/') || /^W+$/.test(text));
  assert.ok(fragments.length > 1, 'the URL spans multiple printed lines');
  assert.equal(fragments.join(''), url);

  const targets = [...streams.matchAll(/\/URI\s+<([\da-f]+)>/gi)];
  assert.equal(targets.length, 1);
  assert.equal(Buffer.from(targets[0][1], 'hex').toString('utf8'), url);
  const rectangles = [...streams.matchAll(/\/Rect\s*\[([^\]]+)\]/g)];
  assert.equal(rectangles.length, fragments.length);
  const margin = 16 * 72 / 25.4;
  for (const rect of rectangles) {
    const [left, , right] = rect[1].trim().split(/\s+/).map(Number);
    assert.ok(left >= margin && right > left && right <= 595.28 - margin);
  }
});
