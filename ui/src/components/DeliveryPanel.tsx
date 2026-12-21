import {useState} from 'react';

export type DeliveryCounts = Record<'PASS'|'FAIL'|'UNVERIFIED'|'PENDING'|'EXCLUDED',number>;
export type DeliverySample = {
  po_no:string; po_date?:string|null; item:string; description?:string|null; target:string|null; qty:number; open_qty?:number|null; uom:string;
  receipts:{receipt_date:string;qty_milli:number}[];
  assessed_on?:string; completed?:string|null; state:keyof DeliveryCounts;
};

const labels = {PASS:'Tepat waktu',FAIL:'Terlambat',PENDING:'Menunggu',UNVERIFIED:'Belum terverifikasi',EXCLUDED:'Dikecualikan'};
const date = new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const formatDate = (day:string)=>date.format(new Date(day));
const quantity = (value:number,unit:string)=>(value/1000).toLocaleString('id-ID')+' '+unit;
const layout = 'grid gap-2 px-2 @min-[42rem]:grid-cols-[3rem_2fr_1fr_1.5fr_1.2fr]';

function targetBeforePo(row:DeliverySample){return Boolean(row.po_date && row.target && row.target<row.po_date);}

function Shipment({row}:{row:DeliverySample}) {
  const complete=row.completed;
  const assessedDate=complete??row.assessed_on;
  const days=assessedDate && row.target ? (Date.parse(assessedDate)-Date.parse(row.target))/86400000 : 0;
  const tone=row.state==='PASS'?'bg-emerald-50 text-emerald-800':row.state==='FAIL'?'bg-rose-50 text-rose-800':'bg-slate-100 text-slate-700';
  return <li className={layout+' border-t border-slate-200 py-2 text-sm leading-5 tabular-nums'}>
    <div><span className="@min-[42rem]:hidden">Item </span>{row.item}</div>
    <strong className="min-w-0 [overflow-wrap:anywhere]">{row.description||'—'}</strong>
    <div><span className="block text-slate-600 @min-[42rem]:hidden">Target awal</span>
      <strong>{row.target?formatDate(row.target):'—'}</strong><div>{quantity(row.qty,row.uom)}</div>
      {targetBeforePo(row)&&<div className="text-amber-800">Perlu verifikasi: target sebelum tanggal PO</div>}
      {row.open_qty!=null&&row.open_qty>0&&<div className="text-amber-800">Sisa kirim SAP · {quantity(row.open_qty,row.uom)}</div>}
    </div>
    <div><span className="block text-slate-600 @min-[42rem]:hidden">Penerimaan MB51</span>
      {row.receipts.map((r,i)=><div key={i}>{formatDate(r.receipt_date)} · {quantity(r.qty_milli,row.uom)}</div>)}
    </div>
    <div><span className={'inline-block rounded-full px-3 py-0.5 font-semibold '+tone}>
      {row.state==='PASS'&&!complete?'On track':labels[row.state]}{row.state==='FAIL'&&days>0?' '+days+' hari':''}
    </span>{complete&&<div className="mt-1 text-slate-600">Lengkap {formatDate(complete)}</div>}</div>
  </li>;
}

export default function DeliveryPanel({counts,samples,outstanding,vendorsByPo}:{
  vendorsByPo?:Map<string,string>;
  counts:DeliveryCounts; outstanding?:number; samples?:DeliverySample[];
}) {
  const [pageIndex,setPageIndex]=useState(0);
  const assessed=counts.PASS+counts.FAIL;
  const total=assessed+counts.PENDING+counts.UNVERIFIED+counts.EXCLUDED;
  const ratio=assessed?counts.PASS/assessed:0;
  const flagged=samples?.filter(targetBeforePo).length??0;
  const orders=new Map<string,DeliverySample[]>();
  for(const row of samples??[]){
    const items=orders.get(row.po_no);
    if(items)items.push(row);
    else orders.set(row.po_no,[row]);
  }
  const newestFirst = Array.from(orders).sort(([poA, itemsA], [poB, itemsB]) =>
    (itemsB[0].po_date ?? '').localeCompare(itemsA[0].po_date ?? '') || poB.localeCompare(poA)
  );
  // Paginate whole orders only. All delivery counts above still cover the full filter.
  const pageSize=25;
  const pages=Math.ceil(orders.size/pageSize);
  const page=Math.min(pageIndex,Math.max(0,pages-1));
  const start=page*pageSize;
  const visible=newestFirst.slice(start,start+pageSize);
  const pageButton='rounded border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50';
  return <section aria-label="SLA Pengiriman" className="@container text-slate-900">
    <div className="mb-5 grid items-center gap-5 @min-[34rem]:grid-cols-[1fr_2fr]">
      <div><strong className="text-3xl">{assessed?ratio.toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1}):'Belum dinilai'}</strong>
        <p className="mt-1 text-sm text-slate-600">{assessed} dari {total} pengiriman dinilai</p></div>
      <div><div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span className="text-emerald-800">{counts.PASS} tepat waktu</span><span className="text-rose-800">{counts.FAIL} terlambat</span>
      </div><div aria-hidden="true" className={'mt-2 h-2 overflow-hidden rounded-full '+(assessed?'bg-rose-500':'bg-slate-200')}>
        <div className="h-full bg-emerald-600" style={{width:ratio*100+'%'}}/>
      </div></div>
    </div>
    {(['PENDING','UNVERIFIED','EXCLUDED'] as const).map(key=>counts[key]>0&&<p key={key}>{labels[key]} · {counts[key]}</p>)}
    {flagged>0&&<p className="mt-2 text-sm text-amber-800">Perlu verifikasi · {flagged} item dengan target sebelum tanggal PO</p>}
    {outstanding!=null&&<p className="mt-2 text-sm font-semibold">Outstanding pengiriman SAP · {outstanding.toLocaleString('id-ID')} item PO</p>}
    {pages>1&&<nav aria-label="Halaman rincian SLA" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="mr-auto" aria-live="polite">PO {start+1}–{start+visible.length} dari {orders.size.toLocaleString('id-ID')}</span>
      <button type="button" className={pageButton} disabled={page===0} onClick={()=>setPageIndex(page-1)}>Sebelumnya</button>
      <select aria-label="Pilih halaman SLA" className={pageButton} value={page} onChange={event=>setPageIndex(Number(event.target.value))}>
        {Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} / {pages}</option>)}
      </select>
      <button type="button" className={pageButton} disabled={page+1>=pages} onClick={()=>setPageIndex(page+1)}>Berikutnya</button>
    </nav>}
    {orders.size>0&&<div className="mt-3 space-y-3">{visible.map(([po,items])=><article key={po} aria-label={'PO '+po} className="rounded-md border border-slate-200 p-3">
      <header className="mb-2 flex flex-wrap gap-x-5 text-sm">
        <span>PO <strong>{po}</strong></span>
        <span>Tanggal PO <strong>{items[0].po_date?formatDate(items[0].po_date):'—'}</strong></span>
        {vendorsByPo?.has(po)&&<span>Vendor <strong>{vendorsByPo.get(po)}</strong></span>}
      </header>
      <div aria-hidden="true" className={layout+' hidden bg-slate-50 py-2 text-sm font-semibold text-slate-600 @min-[42rem]:grid'}>
        <span>Item</span><span>Deskripsi barang</span><span>Target awal</span><span>Penerimaan MB51</span><span>Status SLA</span>
      </div>
      <ul>{items.map(row=><Shipment key={row.item} row={row}/>)}</ul>
    </article>)}</div>}
  </section>;
}
