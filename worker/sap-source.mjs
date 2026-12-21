// The portal consumes a fixed projection of ME2N, MKVZ and MB51. Never spread
// source rows into it: other columns can contain internal procurement notes.
class InvalidSapSource extends Error {}

function check(ok) {
  if (!ok) throw new InvalidSapSource('INVALID_SAP_SOURCE');
}

function text(value) {
  if (value == null) return '';
  check(typeof value === 'string' || Number.isFinite(value));
  return String(value).trim();
}

function code(value) {
  const id = text(value);
  check(/^\d{1,10}$/.test(id) && !/^0+$/.test(id));
  return id;
}

function itemId(value) {
  // SAP exports may pad item numbers differently in the two reports.
  // Supplier IDs must match the portal mapping exactly.
  return code(value).replace(/^0+/, '');
}

function scaled(value, factor) {
  check(Number.isFinite(value));
  const amount = Math.abs(value);
  if (amount < 0.5 / factor) return 0;
  // Shift fractional decimals before rounding to avoid losing a half-cent
  // to binary floating point. Integer amounts use the common fast path.
  const shifted = Number.isInteger(amount)
    ? amount * factor : Number(amount + (factor === 100 ? 'e2' : 'e3'));
  const units = Math.round(shifted);
  check(Number.isSafeInteger(units));
  return value < 0 ? -units : units;
}

function dateReader() {
  const cache = new Map();
  return value => {
    if (cache.has(value)) return cache.get(value);
    let day;
    if (typeof value === 'number') {
      check(value >= 61 && value < 2958466);
      day = new Date((Math.floor(value) - 25569) * 86400000).toISOString().slice(0, 10);
    } else {
      check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
      const date = new Date(value + 'T00:00:00Z');
      check(Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value + 'T'));
      day = value;
    }
    cache.set(value, day);
    return day;
  };
}

const movements = new Set(['101', '102', '122', '123', '161', '162']);

// Called only after resolving the exact PO and item. Count the first failure
// per receipt and keep a marker so a valid receipt cannot mask a bad reversal.
function receipt(row, uom, date, issues) {
  let postingDate = '', field = 'date';
  try {
    postingDate = date(row['Posting Date']);
    field = 'movement';
    const movement = text(row['Movement type']);
    check(movements.has(movement));
    field = 'unit';
    const unit = text(row['Order Unit']);
    check(unit === uom);
    field = 'quantity';
    const qty = scaled(row['Qty in order unit'], 1000);
    check(qty !== 0);
    // deliveryMb51 applies the movement sign and checks the order unit.
    return [postingDate, movement, qty, unit, null, null];
  } catch (error) {
    if (!(error instanceof InvalidSapSource)) throw error;
    issues[field]++;
    // A known future date must still respect the assessment cutoff. An
    // unknown date sorts first and immediately makes this item unverifiable.
    return [postingDate, '', null, null, null, null];
  }
}

export function normalizeSap({po, mb, vendors}) {
  check(Array.isArray(po) && Array.isArray(mb) && Array.isArray(vendors));
  const date = dateReader();
  const names = new Map();
  for (const row of vendors) {
    const id = code(row.Vendor);
    const name = text(row['Supplier Name']);
    check(name && !names.has(id));
    names.set(id, name);
  }

  const lines = [], orders = new Map();
  for (const row of po) {
    const document = text(row['Purchasing Document']);
    if (!document) continue;
    check(Object.hasOwn(row, 'Deletion indicator'));
    if (text(row['Deletion indicator'])) continue;
    const po_no = code(document), po_item = itemId(row.Item);
    const po_date = date(row['Document Date']);
    const supplier = text(row['Name of Supplier']);
    const vendor_id = code(supplier.split(/\s+/, 1)[0]);
    const vendor_name = names.get(vendor_id) ?? supplier.slice(vendor_id.length).trim();
    const pgr = text(row['Purchasing Group']), uom = text(row['Order Unit']);
    const currency = text(row.Currency), order_milli = scaled(row['Order Quantity'], 1000);
    check(vendor_name && pgr && uom && /^[A-Z]{3}$/.test(currency) && order_milli > 0);

    let order = orders.get(po_no);
    if (!order) {
      order = {vendor_id, po_date, items: new Map()};
      orders.set(po_no, order);
    }
    check(order.vendor_id === vendor_id && order.po_date === po_date && !order.items.has(po_item));
    const target = row['Delivery date'];
    const line = {
      po_no, po_item, po_date, vendor_id, vendor_name, pgr,
      description: text(row['Short Text']), item_text: text(row['Item Text']) || null,
      sap_delivery_date: target == null || target === '' ? null : date(target),
      order_milli, uom,
      sap_open_milli: scaled(row['Still to be delivered (qty)'], 1000),
      invoice_qty: scaled(row['Still to be invoiced (qty)'], 1000),
      net_price: scaled(row['Net Price'], 100),
      net_value: scaled(row['Net Order Value'], 100),
      currency, gr: null
    };
    order.items.set(po_item, line);
    lines.push(line);
  }

  // Non-PO movements are unrelated, but a report missing the entire PO
  // column cannot safely be interpreted as no matching receipts.
  check(!mb.length || mb.some(row => row != null && Object.hasOwn(row, 'Purchase order')));
  const issues = {date: 0, movement: 0, unit: 0, quantity: 0};
  for (const row of mb) {
    check(row && typeof row === 'object' && !Array.isArray(row));
    const order = orders.get(text(row['Purchase order']));
    if (!order) continue;
    const line = order.items.get(itemId(row.Item));
    if (!line) continue;
    (line.gr ??= []).push(receipt(row, line.uom, date, issues));
  }
  if (Object.values(issues).some(Boolean)) console.warn('Invalid MB51 receipts', issues);
  for (const line of lines) {
    // Stable sort retains the SAP source order for same-day reversals.
    if (line.gr?.length > 1) line.gr.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    line.gr = line.gr ? JSON.stringify(line.gr) : '[]';
  }
  return lines;
}
