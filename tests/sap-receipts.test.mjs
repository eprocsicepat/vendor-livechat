import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {normalizeSap} from '../worker/sap-source.mjs';
import {deliveryMb51} from '../worker/sap-mb51.mjs';
import {serveReoDashboard} from '../worker/reo-dashboard.mjs';

const vendors = [{Vendor: '001', 'Supplier Name': 'Alpha'}, {Vendor: '002', 'Supplier Name': 'Beta'}];
const po = [['100', 10, '001 Alpha'], ['200', 10, '002 Beta'], ['200', 20, '002 Beta']]
  .map(([number, Item, supplier]) => ({
    'Purchasing Document': number, Item, 'Name of Supplier': supplier,
    'Purchasing Group': 'ABC', 'Deletion indicator': '', 'Document Date': '2020-01-01',
    'Delivery date': '2020-01-05', 'Order Unit': 'EA', 'Order Quantity': 5,
    'Still to be delivered (qty)': 0, 'Still to be invoiced (qty)': 0,
    'Net Price': 10, 'Net Order Value': 50, Currency: 'IDR'
  }));
const receipt = {
  'Purchase order': '200', Item: '00010', 'Movement type': '101', 'Posting Date': '2020-01-02',
  'Order Unit': 'EA', 'Qty in order unit': 5
};
const good = [{...receipt, 'Purchase order': '100'}, receipt, {...receipt, Item: 20}];
const reversal = {...receipt, 'Movement type': '102', 'Qty in order unit': -5};

function assess(mb, day = '2020-01-06') {
  const lines = normalizeSap({po, mb, vendors});
  return deliveryMb51(lines, new Set(['200']), day).samples[0];
}

test('an invalid receipt marks only its item and logs aggregate reasons without source data', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const bad = [
    {'Posting Date': '2020-02-31'}, {'Order Unit': 'PK'}, {'Movement type': '103'},
    ...[NaN, Infinity, null, 0, 1e20, 'private'].map(qty => ({'Qty in order unit': qty}))
  ].map(fields => ({...reversal, ...fields}));
  const sample = assess([receipt, ...bad]);
  assert.equal(sample.state, 'UNVERIFIED');
  assert.equal(sample.completed, null);
  assert.deepEqual(sample.receipts, [{receipt_date: '2020-01-02', qty_milli: 5000}]);
  assert.deepEqual(warn.mock.calls.map(c => c.arguments), [
    ['Invalid MB51 receipts', {date: 1, movement: 1, unit: 1, quantity: 6}]
  ]);
});

test('future evidence respects the cutoff, and same-day reversals keep their source order', t => {
  t.mock.method(console, 'warn', () => {});
  const later = {...reversal, 'Posting Date': '2020-01-07', 'Order Unit': 'PK'};
  assert.equal(assess([later, receipt]).state, 'PASS');
  assert.equal(assess([later, receipt], '2020-01-07').state, 'UNVERIFIED');
  const replacement = {...receipt, 'Posting Date': '2020-01-06'};
  const sample = assess([replacement, receipt, reversal]);
  assert.deepEqual(sample.receipts.map(r => r.qty_milli), [5000, -5000, 5000]);
  assert.equal(sample.completed, '2020-01-06');
  assert.equal(sample.state, 'FAIL');
  assert.equal(assess([replacement, reversal, receipt]).state, 'UNVERIFIED');
});

test('an open item with only invalid evidence cannot be scored from its due date', t => {
  t.mock.method(console, 'warn', () => {});
  const open = {...po[1], 'Still to be delivered (qty)': 5};
  const lines = normalizeSap({po: [open], vendors, mb: [{...receipt, 'Posting Date': null}]});
  for (const day of ['2020-01-03', '2020-01-10']) {
    const {counts, samples} = deliveryMb51(lines, new Set(['200']), day);
    assert.equal(counts.UNVERIFIED, 1);
    assert.equal(counts.PASS + counts.FAIL, 0);
    assert.deepEqual(samples[0].receipts, []);
  }
});

test('failed identity checks and broken source structures still reject the publication', () => {
  for (const overrides of [
    {mb: [receipt, null]}, {mb: [{Item: 10}]}, {mb: [{...receipt, Item: ''}]},
    {mb: [{...receipt, 'Purchase order': {}}]}, {mb: null},
    {po: [...po, {...po[0], Item: 20, 'Name of Supplier': '002 Beta'}]},
    {po: [...po, {...po[0], Item: '00010'}]}, {vendors: [...vendors, vendors[0]]}
  ]) {
    assert.throws(() => normalizeSap({po, mb: good, vendors, ...overrides}), /INVALID_SAP_SOURCE/);
  }
});

test('both vendor dashboard modes stay available with one bad receipt in either order', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const pack = value => gzipSync(JSON.stringify(value)).toString('base64');
  const file = data => pack({rows: data.length, data});
  const sources = {
    'ME2N 2026.XLSX': 'procurement/online/ME2N 2026.json',
    'MKVZ.XLSX': 'procurement/online/MKVZ.json',
    'MB51.XLSX': 'procurement/online/MB51.json'
  };
  const fixtures = {
    'procurement/state-v1': pack({sources}),
    [sources['ME2N 2026.XLSX']]: file(po),
    [sources['MKVZ.XLSX']]: file(vendors)
  };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const {params} = JSON.parse(options.body);
    return Response.json({rows: params.map(key => [key, fixtures[key]])});
  });
  let revision = 0;
  async function readBoth(mb) {
    // A distinct mock host forces a cold publication read for each fixture.
    fixtures[sources['MB51.XLSX']] = file(mb);
    const env = {
      DASH_SAP_LIVE: '1',
      DASH_SAP_READ_URL: 'postgresql://livechat_sap_reader:mock@ep-fixture-' +
        (++revision) + '.example.aws.neon.tech/test?sslmode=require',
      DB: {prepare: () => ({bind: id => ({first: () => ({a: '001', b: '002'})[id]})})}
    };
    async function get(id, mode) {
      const request = new Request('https://example.test/api/procurement/dashboard?mode=' + mode);
      const response = await serveReoDashboard(request, env, {role: 'vendor', id});
      assert.equal(response.status, 200);
      return (await response.json()).data;
    }
    return {
      a: [await get('a', 'orders'), await get('a', 'summary')],
      orders: await get('b', 'orders'), summary: await get('b', 'summary')
    };
  }
  const control = await readBoth(good);
  assert.deepEqual(control.a[0].map(row => row.po_no), ['100']);
  assert.deepEqual(control.orders.map(row => row.po_no), ['200']);
  assert.equal(control.summary.delivery.PASS, 2);
  assert.equal(warn.mock.callCount(), 0);
  for (const fields of [{'Order Unit': 'PK'}, {'Posting Date': ''},
    {'Movement type': '103'}, {'Qty in order unit': null}]) {
    const invalid = {...reversal, ...fields};
    for (const mb of [[...good, invalid], [invalid, ...good]]) {
      const {a, orders, summary} = await readBoth(mb);
      assert.deepEqual(a, control.a);
      assert.deepEqual(orders, control.orders);
      assert.deepEqual(summary.values, control.summary.values);
      assert.deepEqual(summary.delivery, {PASS: 1, FAIL: 0, UNVERIFIED: 1, PENDING: 0, EXCLUDED: 0});
      const [affected, other] = summary.mb51.samples;
      assert.equal(affected.item, '10');
      assert.equal(affected.state, 'UNVERIFIED');
      assert.equal(affected.completed, null);
      assert.deepEqual(other, control.summary.mb51.samples[1]);
    }
  }
  assert.equal(warn.mock.callCount(), 8);
});
