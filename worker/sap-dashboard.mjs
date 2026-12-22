import {deliveryMb51} from './sap-mb51.mjs';
import {summarizeSla} from './sla-report.mjs';
import {packJson, unpackJson, ReoError, requireThat, sha256} from './reo-protocol.mjs';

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

// A cursor only identifies a page in an immutable, authorized result. The
// digest detects stale context; access is always enforced on the rows below.
async function pageCursor(context, page) {
  const tag = await sha256(new TextEncoder().encode(JSON.stringify([context, page])));
  return packJson({page, tag});
}

async function readPage(key, context) {
  if (key === null) return 0;
  requireThat(key.length > 0 && key.length <= 2048, 400, 'INVALID_CURSOR');
  let cursor;
  try { cursor = unpackJson(key); } catch { throw new ReoError(400, 'INVALID_CURSOR'); }
  // Open tabs may still hold a cursor issued before scope-aware pagination.
  if (cursor?.version && cursor.date && cursor.po) throw new ReoError(409, 'STALE_CURSOR');
  requireThat(Number.isSafeInteger(cursor?.page) && cursor.page > 0 && typeof cursor.tag === 'string',
    400, 'INVALID_CURSOR');
  requireThat(key === await pageCursor(context, cursor.page), 409, 'STALE_CURSOR');
  return cursor.page;
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const byItem = (a, b) => a.po_item.length - b.po_item.length || compare(a.po_item, b.po_item);
const byOrder = (a, b) => compare(b.po_date, a.po_date) || compare(b.po_no, a.po_no);

async function orderPage(scoped, matching, scope, version, filters, key) {
  const context = [version, scope.role, scope.actor, scope.vendor_id, filters];
  const page = await readPage(key, context);
  const ids = [...new Set(matching.sort(byOrder).map(line => line.po_no))];
  const start = page * pageSize;
  requireThat(page === 0 || start < ids.length, 409, 'STALE_CURSOR');
  const orders = new Map();
  for (const po_no of ids.slice(start, start + pageSize)) {
    orders.set(po_no, {po_no, items: [], totals: [], item_count: 0});
  }

  // Headers cover the whole authorized PO. Items use the exact same predicate
  // as the summary, including when only some lines match a purchasing group.
  const visible = new Set(matching);
  const details = scoped.filter(line => orders.has(line.po_no)).sort(byItem);
  for (const line of details) {
    const header = orders.get(line.po_no);
    header.po_date = line.po_date;
    header.item_count++;
    if (scope.role === 'internal') header.vendor_name = line.vendor_name;
    let total = header.totals.find(([currency]) => currency === line.currency);
    if (!total) {
      total = [line.currency, 0];
      header.totals.push(total);
    }
    total[1] += line.net_value;
    if (!visible.has(line)) continue;
    const {po_item, description, item_text, sap_delivery_date, order_milli, uom,
      sap_open_milli, invoice_qty, net_price, net_value, currency} = line;
    header.items.push({po_item, description, item_text, sap_delivery_date, order_milli,
      uom, sap_open_milli, invoice_qty, net_price, net_value, currency});
  }
  const data = [...orders.values()];
  const next_cursor = start + pageSize < ids.length ? await pageCursor(context, page + 1) : null;
  return {data, meta: {version, next_cursor}};
}

function summary(matching, internal, version, asOf, sla) {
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
  if(sla!==undefined)return {data:{count:orders.size,outstanding_items,values,sla},meta:{version}};
  const mb51 = deliveryMb51(matching, orders, asOf);
  return {data: {count: orders.size, outstanding_items, values, mb51, delivery: mb51.counts},
    meta: {version}};
}

export async function renderSapDashboard({version, lines}, scope, params, asOf, report) {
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

  const scoped = internal ? lines : lines.filter(line => line.vendor_id === scope.vendor_id);
  const matching = scoped.filter(line => {
    if (from && line.po_date < from || to && line.po_date > to) return false;
    if (shipping && !shipping(line)) return false;
    return !search || line.po_no.includes(search) ||
      (line.vendor_name ?? '').toLowerCase().includes(search) ||
      (line.pgr ?? '').toLowerCase().includes(search);
  });
  if(mode==='orders')return orderPage(scoped, matching, scope, version, [from, to, search, ship || null], params.get('cursor'));
  let sla;
  if(report) {
    try {
      sla=summarizeSla(await report.load(),scope,{from,to,search,shipping},report.details);
    } catch {
      // Do not silently substitute a different MB51 percentage.
      sla=null;
      console.warn('Published SLA report unavailable');
    }
  }
  return summary(matching, internal, version, asOf, sla);
}
