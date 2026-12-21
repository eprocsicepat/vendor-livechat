import {deliveryMb51} from './sap-mb51.mjs';
import {packJson, unpackJson, ReoError, requireThat} from './reo-protocol.mjs';

const pageSize = 25;
const shippingFilters = {
  complete: line => line.sap_open_milli != null && line.sap_open_milli <= 0,
  partial: line => line.sap_open_milli > 0 && line.sap_open_milli < line.order_milli,
  none: line => line.sap_open_milli > 0 && line.sap_open_milli >= line.order_milli
};

function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function readCursor(key, version) {
  if (key === null) return null;
  requireThat(key.length > 0 && key.length <= 2048, 400, 'INVALID_CURSOR');
  let cursor;
  try { cursor = unpackJson(key); } catch { throw new ReoError(400, 'INVALID_CURSOR'); }
  requireThat(cursor?.version === version, 409, 'STALE_CURSOR');
  requireThat(validDay(cursor.date) && typeof cursor.po === 'string' && /^\d+$/.test(cursor.po),
    400, 'INVALID_CURSOR');
  return cursor;
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const byItem = (a, b) => a.po_item.length - b.po_item.length || compare(a.po_item, b.po_item);
const byOrder = (a, b) => compare(b.po_date, a.po_date) || compare(b.po_no, a.po_no);

function orderPage(scoped, matching, internal, version, shipping) {
  const orders = new Map();
  let more = false;
  for (const {po_no, po_date} of matching.sort(byOrder)) {
    if (orders.has(po_no)) continue;
    if (orders.size === pageSize) { more = true; break; }
    orders.set(po_no, {po_no, po_date, items: [], totals: [], item_count: 0});
  }

  // The header counts and totals cover the whole authorized PO, even if a
  // shipping filter hides some of its items. Never rejoin against all suppliers.
  const details = scoped.filter(line => orders.has(line.po_no)).sort(byItem);
  for (const line of details) {
    const header = orders.get(line.po_no);
    header.item_count++;
    if (internal) header.vendor_name = line.vendor_name;
    let total = header.totals.find(([currency]) => currency === line.currency);
    if (!total) {
      total = [line.currency, 0];
      header.totals.push(total);
    }
    total[1] += line.net_value;
    if (shipping && !shipping(line)) continue;
    const {po_item, description, item_text, sap_delivery_date, order_milli, uom,
      sap_open_milli, invoice_qty, net_price, net_value, currency} = line;
    header.items.push({po_item, description, item_text, sap_delivery_date, order_milli,
      uom, sap_open_milli, invoice_qty, net_price, net_value, currency});
  }
  const data = [...orders.values()];
  const last = data.at(-1);
  const next_cursor = more ? packJson({version, date: last.po_date, po: last.po_no}) : null;
  return {data, meta: {version, next_cursor}};
}

function summary(matching, internal, version, asOf) {
  matching.sort((a, b) => byOrder(a, b) || byItem(a, b));
  const orders = new Set(), totals = new Map();
  let outstanding_items = 0;
  for (const line of matching) {
    const {po_no, currency} = line;
    orders.add(po_no);
    if (line.sap_open_milli > 0) outstanding_items++;
    const key = po_no + '|' + currency;
    let row = totals.get(key);
    if (!row) {
      row = {po_no, currency, minor: 0n};
      if (internal) row.vendor_name = line.vendor_name;
      totals.set(key, row);
    }
    row.minor += BigInt(line.net_value);
  }
  const values = [...totals.values()].map(row => ({...row, minor: String(row.minor)}));
  const mb51 = deliveryMb51(matching, orders, asOf);
  return {data: {count: orders.size, outstanding_items, values, mb51, delivery: mb51.counts},
    meta: {version}};
}

export function renderSapDashboard({version, lines}, scope, params, asOf) {
  const internal = scope?.role === 'internal';
  requireThat(internal ? scope.vendor_id == null :
    scope?.role === 'vendor' && typeof scope.vendor_id === 'string' &&
    /^[A-Za-z0-9_-]{1,80}$/.test(scope.vendor_id), 403, 'INVALID_SCOPE');
  requireThat(version && Array.isArray(lines), 409, 'SNAPSHOT_UNPUBLISHED');
  requireThat(params instanceof URLSearchParams, 400, 'INVALID_FILTER');
  const mode = params.get('mode');
  requireThat(mode === 'summary' || mode === 'orders', 400, 'INVALID_FILTER');
  const allowed = new Set(['mode', 'search', 'from', 'to', 'shipping']);
  if (mode === 'orders') allowed.add('cursor');
  for (const key of params.keys()) requireThat(allowed.delete(key), 400, 'INVALID_FILTER');

  const from = params.get('from'), to = params.get('to');
  for (const day of [from, to]) requireThat(day === null || validDay(day), 400, 'INVALID_DATE');
  requireThat(!from || !to || from <= to, 400, 'INVALID_DATE_RANGE');
  const search = (params.get('search') ?? '').trim().toLowerCase();
  const ship = params.get('shipping');
  requireThat(search.length <= 100 && (!ship || Object.hasOwn(shippingFilters, ship)), 400, 'INVALID_FILTER');
  const shipping = ship ? shippingFilters[ship] : null;
  const cursor = readCursor(params.get('cursor'), version);

  const scoped = internal ? lines : lines.filter(line => line.vendor_id === scope.vendor_id);
  const matching = scoped.filter(line => {
    if (from && line.po_date < from || to && line.po_date > to) return false;
    if (cursor && (line.po_date > cursor.date || line.po_date === cursor.date && line.po_no >= cursor.po)) return false;
    if (shipping && !shipping(line)) return false;
    return !search || line.po_no.includes(search) ||
      (line.vendor_name ?? '').toLowerCase().includes(search) ||
      (line.pgr ?? '').toLowerCase().includes(search);
  });
  return mode === 'orders'
    ? orderPage(scoped, matching, internal, version, shipping)
    : summary(matching, internal, version, asOf);
}
