type Line={po_no:string;po_item:string;description:string;uom:string;order_milli:number;sap_delivery_date:string|null;sap_open_milli:number|null};
import {qty} from './reo-api';

type PreviewLine = Omit<Line, 'po_no'>;
export type PoHeader = {po_no:string;po_date:string;item_count:number;items?:(PreviewLine & {item_text:string|null;invoice_qty:number|null;net_price:number|null;net_value:number;currency:string})[];vendor_name?:string;totals?:[string,number][];vendor_id?:string;first_item?:PreviewLine|null};
const dateFormat = new Intl.DateTimeFormat('id-ID', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

export function displayPoDate(value:string|null) {
  return value ? dateFormat.format(new Date(value+'T00:00:00Z')) : '—';
}

function money(minor:number|null,currency:string) {
  return minor==null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(minor/100);
}

function displayItemText(value:string) {
  return value.trim().replace(/^"([\s\S]*)"$/, '$1').replaceAll('<(>&<)>','&');
}

const columns=['Item','Deskripsi barang','Tanggal kirim','Qty pesan','Sisa kirim','Sisa tagih','Harga neto','Nilai neto'];
const cell='flex justify-between gap-3 py-1 @min-[60rem]:table-cell @min-[60rem]:p-2';
const mobileLabel='text-slate-600 @min-[60rem]:hidden';

export function VendorPoList({rows,procurement=false}:{rows:PoHeader[];procurement?:boolean}) {
  return <section aria-label="Daftar PO" className="space-y-3">
    {rows.map(po=><article key={po.po_no} className="rounded-md border border-slate-200 p-3">
      <header className="mb-2 flex flex-wrap gap-x-5 text-sm">
        <span>PO <strong>{po.po_no}</strong></span>
        <span>Tanggal PO <strong>{displayPoDate(po.po_date)}</strong></span>
        {procurement&&<span>Vendor <strong>{po.vendor_name||po.vendor_id}</strong></span>}
          <span>Total nilai PO <strong>{po.totals?.map(([currency,minor])=>money(minor,currency)).join(' · ')||'—'}</strong></span>
          {po.items && po.items.length<po.item_count && <span className="text-slate-600">
            Filter menampilkan {po.items.length} dari {po.item_count} item. Total mencakup seluruh PO.
          </span>}
      </header>
      <div className="@container">
        <table className="block w-full text-left text-sm @min-[60rem]:table">
          <thead className="hidden @min-[60rem]:table-header-group">
            <tr className="bg-slate-50 text-slate-600">{columns.map((label,i)=><th key={label} className={'p-2 align-bottom '+(i>=3?'text-right':'')}>{label}</th>)}</tr>
          </thead>
          <tbody className="block @min-[60rem]:table-row-group">
            {po.items?.map(line=><tr key={line.po_item} className="block border-t border-slate-200 py-2 align-top @min-[60rem]:table-row">
              <td className={cell}><span className={mobileLabel}>Item</span>{line.po_item}</td>
              <td className="block pb-2 [overflow-wrap:anywhere] @min-[60rem]:table-cell @min-[60rem]:w-1/3 @min-[60rem]:p-2">
                <strong>{line.description?.replaceAll('<(>&<)>','&')||'—'}</strong>
                {line.item_text&&<div className="mt-1 whitespace-pre-line font-normal text-slate-600">{displayItemText(line.item_text)}</div>}
              </td>
              {[displayPoDate(line.sap_delivery_date),
                ...[line.order_milli,line.sap_open_milli,line.invoice_qty].map(v=>v==null?'—':qty(v)+' '+line.uom),
                money(line.net_price,line.currency),money(line.net_value,line.currency)
              ].map((value,i)=><td key={columns[i+2]} className={cell+(i>0?' text-right':'')}>
                <span className={mobileLabel}>{columns[i+2]}</span><span className="whitespace-nowrap tabular-nums">{value}</span>
              </td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </article>)}
  </section>;
}

