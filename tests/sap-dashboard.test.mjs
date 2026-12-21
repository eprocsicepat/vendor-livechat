import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSap} from '../worker/sap-source.mjs';
import {renderSapDashboard} from '../worker/sap-dashboard.mjs';
import {packJson, unpackJson} from '../worker/reo-protocol.mjs';

const internal = {role: 'internal', actor: 'mock-staff'};
const vendor = {role: 'vendor', vendor_id: '0001', actor: 'mock-buyer'};
const vendors = [
  {Vendor: '0001', 'Supplier Name': 'Mock Alpha'},
  {Vendor: '0002', 'Supplier Name': 'Mock Beta'}
];
function order(number, overrides = {}) {
  return {
    'Purchasing Document': number, Item: '00010', 'Deletion indicator': '',
    'Name of Supplier': '0001 Alpha', 'Purchasing Group': 'REO',
    'Document Date': '2026-02-01', 'Delivery date': '2026-02-05',
    'Short Text': 'Widget', 'Item Text': 'Box', 'Order Unit': 'PC',
    'Order Quantity': 2.5, 'Still to be delivered (qty)': 0, 'Still to be invoiced (qty)': 1.25,
    'Net Price': 10.5, 'Net Order Value': 26.25, Currency: 'IDR',
    'Internal note': 'private', ...overrides
  };
}
function receipt(type, date) {
  return {'Purchase order': '100', Item: 10, 'Movement type': type, 'Posting Date': date,
    'Order Unit': 'PC', 'Qty in order unit': 2.5};
}
const po = [
  order(100), order(100, {Item: 20, 'Still to be delivered (qty)': 1}),
  order(101, {'Purchasing Group': 'XYZ', 'Document Date': '2026-02-02', 'Still to be delivered (qty)': 2.5}),
  order(102, {'Deletion indicator': 'L'}),
  order(200, {'Name of Supplier': '0002 Beta', 'Short Text': 'Other stock'})
];
const mb = [receipt(101, '2026-02-07'), receipt(101, '2026-02-03'), receipt(102, '2026-02-04')];
const snapshot = {version: 'v1', lines: normalizeSap({po, mb, vendors})};
const read = async (scope, query, source = snapshot) =>
  renderSapDashboard(source, scope, new URLSearchParams(query), '2026-02-08');

test('ME2N excludes deleted items, matches MKVZ by exact supplier code and scales amounts', () => {
  assert.deepEqual(snapshot.lines.map(l => l.po_no), ['100', '100', '101', '200']);
  const line = snapshot.lines[0];
  assert.equal(line.vendor_id, '0001');
  assert.equal(line.vendor_name, 'Mock Alpha');
  assert.deepEqual([line.order_milli, line.invoice_qty, line.net_price, line.net_value], [2500, 1250, 1050, 2625]);
  assert.ok(!JSON.stringify(snapshot).includes('private'));
  const conflict = [order(100), order(100, {Item: 20, 'Name of Supplier': '0002 Beta'})];
  assert.throws(() => normalizeSap({po: conflict, vendors, mb}), /INVALID_SAP_SOURCE/);
});

test('MB51 sorts receipts, reverses the first completion and assesses the later replacement', async () => {
  const {data} = await read(vendor, 'mode=summary&shipping=complete');
  assert.equal(data.mb51.samples.length, 1);
  const sample = data.mb51.samples[0];
  assert.deepEqual(sample.receipts.map(r => r.qty_milli), [2500, -2500, 2500]);
  assert.equal(sample.completed, '2026-02-07');
  assert.equal(sample.state, 'FAIL');
  assert.equal(data.delivery.FAIL, 1);
});

test('vendor sees own PGRs only, including when searching, while staff see all suppliers', async () => {
  const all = (await read(internal, 'mode=summary')).data;
  assert.equal(all.count, 3);
  assert.ok(all.values.some(row => row.vendor_name === 'Mock Beta'));
  const own = (await read(vendor, 'mode=summary')).data;
  assert.equal(own.count, 2);
  assert.equal(own.outstanding_items, 2);
  assert.equal(own.mb51.samples.length, 3);
  assert.deepEqual(own.values.map(row => row.minor), ['2625', '5250']);
  assert.equal((await read(vendor, 'mode=orders&search=xy')).data[0].po_no, '101');
  assert.deepEqual((await read(vendor, 'mode=orders&search=beta')).data, []);
  assert.equal((await read(vendor, 'mode=summary&search=200')).data.count, 0);
  assert.equal((await read({...vendor, vendor_id: '1'}, 'mode=summary')).data.count, 0);
  assert.ok(!JSON.stringify(await read(vendor, 'mode=orders')).includes('Other stock'));
});

test('inclusive dates and shipping restrict items but keep full authorized order totals', async () => {
  // Even if an inconsistent snapshot reaches the renderer, detail lookup must
  // never bring another supplier's lines back through a matching PO number.
  const collision = {...snapshot.lines.at(-1), po_no: '100', po_item: '30', sap_open_milli: 1000};
  const source = {...snapshot, lines: [...snapshot.lines, collision]};
  const {data} = await read(vendor, 'mode=orders&from=2026-02-01&to=2026-02-01&shipping=partial', source);
  assert.equal(data.length, 1);
  assert.equal(data[0].item_count, 2);
  assert.deepEqual(data[0].totals, [['IDR', 5250]]);
  assert.deepEqual(data[0].items.map(row => row.po_item), ['20']);
  assert.equal((await read(vendor, 'mode=summary&shipping=partial')).data.values[0].minor, '2625');
});

test('unknown roles, missing mappings and invalid filters fail closed', async () => {
  for (const scope of [{role: 'admin'}, {role: 'vendor'}, {...internal, vendor_id: '0001'}])
    await assert.rejects(read(scope, 'mode=orders'), {status: 403});
  for (const filter of ['vendor_id=0002', 'shipping=bad', 'from=2026-02-30', 'mode=orders',
    'from=2026-03-01&to=2026-02-01', 'cursor=bad'])
    await assert.rejects(read(vendor, 'mode=summary&' + filter), {status: 400});
});

const mixed = Array.from({length: 26}, (_, i) => [
  order(300 + i), order(300 + i, {Item: 20}),
  order(300 + i, {Item: 30, 'Purchasing Group': 'XYZ', 'Still to be delivered (qty)': 1}),
  order(400 + i, {'Name of Supplier': '0002 Beta'})
]).flat();
const source = {version: 'mock-publication', lines: normalizeSap({po: mixed, vendors, mb: []})};

test('mixed PGR filters match summary items and retain full authorized PO headers', async () => {
  const details = async search => (await read(vendor, 'mode=orders&search=' + search, source)).data;
  const rows = await details('REO');
  const {data} = await read(vendor, 'mode=summary&search=REO', source);
  assert.equal(data.count, 26);
  assert.equal(data.mb51.samples.length, 52);
  assert.deepEqual(data.mb51.samples.slice(0, 2).map(row => row.item), ['10', '20']);
  assert.equal(data.values[0].minor, '5250');
  assert.equal(rows[0].item_count, 3);
  assert.deepEqual(rows[0].totals, [['IDR', 7875]]);
  assert.deepEqual(rows[0].items.map(row => row.po_item), ['10', '20']);
  assert.deepEqual(await details('REO&shipping=partial'), []);
  assert.equal((await details('325'))[0].items.length, 3);
  assert.equal((await details('alpha'))[0].items.length, 3);
});

test('equal dates and mixed items page by distinct PO under normalized filters', async () => {
  const first = await read(vendor, 'mode=orders&search=REO', source);
  assert.equal(first.data.length, 25);
  const next = 'mode=orders&cursor=' + first.meta.next_cursor + '&search=+reo+';
  const second = await read(vendor, next, source);
  assert.equal(second.data.length, 1);
  assert.equal(second.data[0].items.length, 2);
  assert.deepEqual([...first.data, ...second.data].map(row => row.po_no),
    Array.from({length: 26}, (_, i) => String(325 - i)));
  assert.equal(second.meta.next_cursor, null);
  assert.deepEqual(await read(vendor, 'search=reo&mode=orders', source), first);
  assert.deepEqual(await read(vendor, next, source), second);
});

test('cursor rejects a different supplier, actor, role, publication or active filter', async () => {
  const query = {mode: 'orders', search: 'alpha', from: '2026-02-01', to: '2026-02-02', shipping: 'complete'};
  const {meta} = await read(vendor, query, source);
  const next = {...query, cursor: meta.next_cursor};
  const stale = {status: 409, code: 'STALE_CURSOR'};
  for (const changed of [{...vendor, vendor_id: '0002'}, {...vendor, actor: 'mock-other'},
    {...internal, actor: vendor.actor}]) await assert.rejects(read(changed, next, source), stale);
  await assert.rejects(read(vendor, next, {...source, version: 'v2'}), stale);
  for (const change of [{search: 'reo'}, {from: '2026-01-01'}, {to: '2026-02-03'}, {shipping: 'partial'}])
    await assert.rejects(read(vendor, {...next, ...change}, source), stale);
  assert.equal((await read({...vendor, vendor_id: '0002'}, 'mode=orders', source)).data.length, 25);
  await assert.rejects(read(vendor, next, {...source, version: null}), {status: 409, code: 'SNAPSHOT_UNPUBLISHED'});
});

test('cursor contains no raw identifiers, and stale legacy cursors can trigger recovery', async () => {
  const {meta} = await read(vendor, 'mode=orders&search=alpha', source);
  const token = unpackJson(meta.next_cursor);
  assert.deepEqual(Object.keys(token).sort(), ['page', 'tag']);
  assert.match(token.tag, /^[a-f0-9]{64}$/);
  const old = packJson({version: source.version, date: '2026-02-01', po: '301'});
  for (const cursor of [old, packJson({...token, page: token.page + 1})])
    await assert.rejects(read(vendor, {mode: 'orders', search: 'alpha', cursor}, source), {status: 409, code: 'STALE_CURSOR'});
  await assert.rejects(read(vendor, 'mode=orders&cursor=!!', source), {status: 400, code: 'INVALID_CURSOR'});
});
