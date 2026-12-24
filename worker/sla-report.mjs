import {sha256} from './reo-protocol.mjs';

// Same ordered dependencies and calculation revision as SEI reportKey(state, 3).
// Never accept a report path, supplier ID or publication from the browser.
export async function slaKey(sources) {
  const deps=['Report Dashboard.xlsx','ME2N 2026.XLSX','MKVZ.XLSX','MB51.XLSX','YSCPEFR017.XLSX'];
  const input=['po-calculation-17',...deps.map(name=>sources[name]||null)];
  const digest=await sha256(new TextEncoder().encode(JSON.stringify(input)));
  return 'SEI/procurement/reports/09405d8a89518618235f/'+digest+'/3';
}

function check(ok) {
  if (!ok) throw new Error('INVALID_SLA_REPORT');
}
const text=value=>String(value??'').trim();
function id(value) {
  const code=text(value).replace(/\.0+$/,'').replace(/^0+/,'');
  check(/^\d{1,10}$/.test(code));
  return code;
}
function day(value) {
  if (value==null || value==='') return null;
  if (Number.isFinite(value)) {
    check(value>0 && value<2958466);
    return new Date((Math.floor(value)-25569)*86400000).toISOString().slice(0,10);
  }
  check(/^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0,10)===value);
  return value;
}
function amount(value) {
  if (value==null || value==='') return null;
  check(Number.isFinite(value));
  return value;
}

// Use ME2N for ownership, never a vendor name match. Keep deleted lines in the
// SLA projection just as Dash does, without changing the valid-order dashboard.
export function slaOwners(po) {
  const owners=new Map(), suppliers=new Map();
  for(const row of po) {
    if(!text(row['Purchasing Document']))continue;
    const order=id(row['Purchasing Document']), key=order+'/'+id(row.Item);
    const supplier=text(row['Name of Supplier']).split(/\s+/,1)[0];
    check(/^\d{1,10}$/.test(supplier)&&!/^0+$/.test(supplier));
    check(!owners.has(key)&&(!suppliers.has(order)||suppliers.get(order)===supplier));
    suppliers.set(order,supplier);
    owners.set(key,{supplier,pgr:text(row['Purchasing Group']),open:amount(row['Still to be delivered (qty)'])});
  }
  return owners;
}

const columns=['Nomor PO','Tanggal PO','No','Short Text','Est Kirim','Tanggal Kirim',
  'Qty PO','Qty Kirim','Belum Kirim','SLA Barang','SLA PO','Name of Supplier',
  'Item Text','Material Document','Sumber GR'];
const statuses=new Set(['On Time','Terlambat','Belum dinilai','Perlu verifikasi']);

// Preserve column positions and discard unused values during decompression.
// If the exporter put headers after the rows, publishedRows will project them.
export function slaProjection() {
  let keep;
  return (row,metadata)=>{
    if(!Array.isArray(metadata.headers)) return row;
    keep??=[...columns,'Catatan GR'].map(name=>metadata.headers.indexOf(name)).filter(i=>i>=0);
    const projected=[];
    for(const i of keep) projected[i]=row[i];
    return projected;
  };
}

export function publishedRows(report,owners) {
  check(report?.name==='SLA Performance' && Array.isArray(report.headers) && Array.isArray(report.rows));
  const index=columns.map(name=>report.headers.indexOf(name));
  check(index.every(i=>i>=0));
  const note=report.headers.indexOf('Catatan GR');
  const seen=new Set(), orders=new Map();
  const rows=report.rows.map(row=>{
    check(Array.isArray(row));
    const value=i=>row[index[i]];
    const po=text(value(0)), item=text(value(2)), order=id(po), key=order+'/'+id(item);
    const owner=owners.get(key),supplier=text(value(11));
    check(owner && supplier.split(/\s+/,1)[0]===owner.supplier);
    seen.add(key);
    const poStatus=text(value(10)),itemStatus=text(value(9));
    check(statuses.has(poStatus) && (statuses.has(itemStatus)||itemStatus==='Belum ada GR 101'));
    check(!orders.has(order)||orders.get(order)===poStatus);
    orders.set(order,poStatus);
    const date=day(value(1)),qty=amount(value(6));
    check(date && qty!=null);
    // Explicit allow-list. Never pass full report rows or the owner index to clients.
    const view={po,date,item,description:text(value(3)),target:day(value(4)),delivered:day(value(5)),
      qty,shipped:amount(value(7)),remaining:amount(value(8)),itemStatus,poStatus,supplier,
      itemText:text(value(12)),doc:text(value(13)),source:text(value(14))};
    if(note>=0 && row[note])view.note=text(row[note]);
    return {order,owner,view};
  });
  check(seen.size===owners.size);
  return rows;
}

// The source decides the status of a whole PO before filtering. Count each
// matching PO once, including those without a net 101 or awaiting verification.
export function summarizeSla(rows,scope,{from,to,search,shipping},details) {
  const orders=new Set();
  let onTime=0;
  const result=details?[]:undefined;
  for(const {view,owner,order} of rows) {
    if(scope.role!=='internal' && (scope.role!=='vendor'||owner.supplier!==scope.vendor_id))continue;
    if((from && view.date<from)||(to && view.date>to))continue;
    if(shipping && !shipping({sap_open_milli:owner.open==null?null:owner.open*1000,order_milli:view.qty*1000}))continue;
    if(search && !view.po.includes(search) && !owner.pgr.toLowerCase().includes(search) &&
        !view.supplier.replace(/\s+/g,' ').toLowerCase().includes(search) &&
        !view.description.toLowerCase().includes(search) && !view.doc.toLowerCase().includes(search) &&
        !view.itemText.toLowerCase().includes(search))continue;
    if(!orders.has(order)){
      orders.add(order);
      if(view.poStatus==='On Time')onTime++;
    }
    if(details)result.push(view);
  }
  return {onTime,total:orders.size,...(details?{rows:result}:{})};
}
