import DashboardPet from './DashboardPet';
import {lazy,Suspense} from 'react';
const ProcurementPoCards=lazy(()=>import('../procurement/DashboardOrders').then(m=>({default:m.ProcurementPoCards})));
import DeliveryPanel, {type DeliverySample, type DeliveryCounts} from './DeliveryPanel';
import {useEffect, useMemo, useState} from 'react';
import AppSidebar, {type AppSidebarProps} from './AppSidebar';
import HubungiProcurementWidget from './HubungiProcurementWidget';
import {reoRequest} from '../procurement/reo-api';
import type {PurchaseOrderItem, ReverseAuction} from '../types/chat';

type Props = Omit<AppSidebarProps, 'activePage'> & {purchaseOrders: PurchaseOrderItem[]; auctions: ReverseAuction[]; poScope?:string};
type Entry = {
  id: string; reference: string; title: string; status: string; currency: string; rfq_version: number;
  pic_id: string; pic_name: string; vendor_id: string; vendor_name: string;
  period_amount: number | null; period_rank: number | null; period_count: number; last_in_period: number | null; rank: number; amount: number; closed_at: number | null;
};
type CardId = 'po' | 'bids' | 'wins' | 'sla';

type VendorKpi={vendors?:[string,string][];count:number;outstanding_items?:number;values:{po_no:string;currency:string;minor:string;vendor_name?:string}[];mb51?:{counts:VendorKpi["delivery"];samples:DeliverySample[]};delivery:DeliveryCounts};
function formatMinor(minor:bigint,code:string){
  const absolute=minor<0n?-minor:minor;
  const cents=absolute%100n;
  return (minor<0n?'-':'')+(code==='IDR'?'Rp ':code+' ')+number.format(absolute/100n)+(cents?','+String(cents).padStart(2,'0'):'');
}
const presets = [['all','Semua'],['7d','7 Hari'],['30d','30 Hari'],['month','Bulan ini'],['year','Tahun ini']];
const statuses: Record<string,string> = {live:'Live',closed:'Ditutup',draft:'Draf',paused:'Dijeda',cancelled:'Dibatalkan'};
const number = new Intl.NumberFormat('id-ID');
const dayLabel = new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',year:'numeric',month:'short',day:'numeric'});
const inputClass = 'w-full min-w-0 rounded-[0.375rem] border border-[#ced4da] bg-white px-3 py-2 text-[0.85rem] text-[#212529] focus:border-[#d01f3c]';
function wibDay(ms: number) {return new Date(ms + 7 * 3600000).toISOString().slice(0,10);}
function currency(amount:number, code:string) {
  return new Intl.NumberFormat('id-ID',{style:'currency',currency:code,minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
}
function choices(rows: Entry[], key: 'pic' | 'vendor') {
  const items = new Map(rows.map(row => [row[`${key}_id`], row[`${key}_name`]]));
  return [...items].sort((a,b)=>a[1].localeCompare(b[1],'id'));
}

export default function DashboardPage(props: Props) {
  const staff = props.simulationRole === 'procurement';
  const [preset,setPreset] = useState('all');
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const [pic,setPic] = useState('');
  const [vendor,setVendor] = useState('');
  const [poSearch,setPoSearch] = useState('');
  const [slaStatus,setSlaStatus]=useState('');
  const [shipping,setShipping] = useState('');
  const [detail,setDetail] = useState<CardId | null>(staff?'po':null);
  const [tab,setTab] = useState('all');
  const [retry,setRetry] = useState(0);
  const [response,setResponse] = useState<{key:string;rows:Entry[];error?:string} | null>(null);
  const rangeError = Boolean(from && to && from > to);
  const [poCount,setPoCount]=useState<{key:string;count?:number;result?:VendorKpi;error?:string}>();
  const poMode=Boolean(props.poScope)&&(detail==='po'||detail==='sla');
  const [search,setSearch]=useState('');
  useEffect(()=>{const t=setTimeout(()=>setSearch(poSearch.trim()),250);return ()=>clearTimeout(t);},[poSearch]);
  const activeSearch=poMode?search:'';
  const activeStatus=poMode?shipping:'';

  const [businessDay,setBusinessDay]=useState(()=>wibDay(Date.now()));
  useEffect(()=>{
    if(!props.poScope)return;
    let timer:number;
    function schedule(){
      window.clearTimeout(timer);
      if(document.hidden)return;
      const now=Date.now();
      const today=wibDay(now);
      setBusinessDay(today);
      const nextMidnight=Date.parse(today+'T00:00:00+07:00')+86400000;
      timer=window.setTimeout(schedule,nextMidnight-now);
    }
    schedule();
    document.addEventListener('visibilitychange',schedule);
    window.addEventListener('pageshow',schedule);
    return ()=>{
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',schedule);
      window.removeEventListener('pageshow',schedule);
    };
  },[props.poScope]);
  const countKey=JSON.stringify([businessDay,props.poScope,from,to,retry,activeSearch,activeStatus]);
  useEffect(()=>{
    if(!props.poScope||rangeError)return;
    const controller=new AbortController();
    const params=new URLSearchParams({mode:'summary'});

    if(activeSearch)params.set('search',activeSearch);
    if(activeStatus)params.set('shipping',activeStatus);
    if(from)params.set('from',from);
    if(to)params.set('to',to);
    reoRequest<VendorKpi>('dashboard?'+params,{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setPoCount({key:countKey,count:data.count,result:data});
    }).catch(error=>{if(!controller.signal.aborted)setPoCount({key:countKey,error:error.message});});
    return ()=>controller.abort();
  },[props.poScope,from,to,countKey,rangeError]);
  const query = new URLSearchParams({from,to}).toString();
  const requestKey = [props.userName,props.simulationRole,query,retry].join('|');
  useEffect(()=>{
    if(rangeError)return;
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch('/api/dashboard?'+query,{signal:controller.signal,cache:'no-store'});
        if(!r.ok)throw Error('Ringkasan gagal dimuat.');
        const data = await r.json();
        if(!controller.signal.aborted)setResponse({key:requestKey,rows:data.activity});
      }catch(e){ if(!controller.signal.aborted)setResponse({key:requestKey,rows:[],error:'Ringkasan gagal dimuat.'}); }
    }
    void load();
    return ()=>controller.abort();
  },[query,requestKey,rangeError]);
  const ready = response?.key === requestKey && !rangeError;
  const available = ready && !response?.error;
  const rows = useMemo(()=>response?.rows || [],[response]);
  const picChoices = choices(rows,'pic');
  const vendorChoices = [...new Map([...choices(rows,'vendor'),...(poCount?.result?.vendors??[])])].sort((a,b)=>a[1].localeCompare(b[1],'id'));
  function applyPreset(next:string){
    const today=wibDay(Date.now());
    const midnight=Date.parse(today+'T00:00:00Z');
    const first:Record<string,string> = {all:'','7d':new Date(midnight-6*86400000).toISOString().slice(0,10),
      '30d':new Date(midnight-29*86400000).toISOString().slice(0,10),month:today.slice(0,7)+'-01',year:today.slice(0,4)+'-01-01'};
    setPreset(next);setFrom(first[next]);setTo(next==='all'?'':today);setTab('all');
  }
  function reset(){applyPreset('all');setPic('');setVendor('');setPoSearch('');setShipping('');setSlaStatus('');}
  const scoped = rows.filter(r=>(!staff || !pic || r.pic_id===pic) && (!staff || !vendor || r.vendor_id===vendor));
  const bidRows = scoped.filter(r=>r.period_count>0).map(r=>({...r,
    amount:r.period_amount ?? r.amount,rank:r.period_rank ?? r.rank
  }));
  const closedRows = scoped.filter(r=>r.closed_at!==null && (!from || wibDay(r.closed_at)>=from) && (!to || wibDay(r.closed_at)<=to));
  const winners = closedRows.filter(r=>r.rank===1);
  const closedCount = new Set(closedRows.map(r=>r.id)).size;
  const wonValues = new Map<string,number>();
  for(const row of winners)wonValues.set(row.currency,(wonValues.get(row.currency)||0)+row.amount);
  const count = bidRows.reduce((sum,r)=>sum+r.period_count,0);
  const packages = new Set(bidRows.map(r=>r.id)).size;
  const pendingValue = (value:string)=>available?value:'—';
  const kpi=props.poScope&&!rangeError&&poCount?.key===countKey?poCount.result:undefined;
  const vendorsByPo=useMemo(()=>{
    if(!staff||!kpi)return undefined;
    return new Map(kpi.values.map(row=>[row.po_no,row.vendor_name??'—']));
  },[staff,kpi]);
  const totals=new Map<string,bigint>();
  for(const row of kpi?.values??[])totals.set(row.currency,(totals.get(row.currency)??0n)+BigInt(row.minor));
  const poTotal=kpi?([...totals].map(([code,v])=>formatMinor(v,code)).join(' · ')||'0'):'—';
  const selectedSla=detail==='sla'?slaStatus:'';
  const filterSla=Boolean(activeSearch||activeStatus||selectedSla);
  const allSamples=kpi?.mb51?.samples;
  const samples=selectedSla?allSamples?.filter(row=>row.state===selectedSla):allSamples;
  const delivery=selectedSla&&samples?samples.reduce<DeliveryCounts>((counts,row)=>{counts[row.state]++;return counts;},{PASS:0,FAIL:0,PENDING:0,UNVERIFIED:0,EXCLUDED:0}):kpi?.mb51?.counts??kpi?.delivery;
  const assessed=delivery?delivery.PASS+delivery.FAIL:0;
  const unavailable=rangeError?'Periksa rentang tanggal':poCount?.key===countKey?(poCount.error||'Gagal memuat data PO'):'Memuat data PO…';
  const cards:{id:CardId;label:string;value:string;unit?:string;note:string;icon:string;color:string}[] = [
    {id:'sla',label:props.poScope?'SLA Pengiriman':'SLA Performance',value:delivery?(assessed?(delivery.PASS/assessed).toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1}):'Belum dinilai'):'—',note:props.poScope?(delivery?(kpi?.mb51?'MB51 · ':'')+delivery.PASS+' dari '+assessed+' pengiriman terukur tepat waktu':unavailable):'Data pengiriman PO belum terhubung',icon:'bi-speedometer2',color:'text-[#d01f3c]'},
    {id:'po',label:'PO Dikelola (Valid)',value:props.poScope&&!rangeError&&poCount?.key===countKey&&poCount.count!=null?number.format(poCount.count):'—',unit:'PO',note:props.poScope&&poCount?.key===countKey&&poCount.count==null?unavailable:!staff?'Lihat PO untuk supplier Anda':props.poScope?'Lihat PO supplier':'Data PO belum terhubung',icon:'bi-receipt',color:'text-[#d01f3c]'},
    {id:'bids',label:staff?'Total Bid Masuk (RFQ)':'Total Bid Diajukan',value:pendingValue(number.format(count)),unit:'kali',
      note:available?'Tersebar di '+number.format(packages)+' paket RFQ':'Jumlah penawaran dalam periode ini',icon:'bi-hammer',color:'text-[#d97706]'},
    {id:'wins',label:staff?'RFQ Selesai & Pemenang':'Menang dalam RFQ',value:pendingValue(number.format(winners.length)),unit:'RFQ',
      note:available?'Nilai pemenang: '+([...wonValues].map(([code,total])=>currency(total,code)).join(' · ')||'—'):'Peringkat pertama pada RFQ yang ditutup',icon:'bi-trophy',color:'text-[#16a34a]'},
  ];
  const period = [from && dayLabel.format(new Date(from+'T00:00:00+07:00')),to && dayLabel.format(new Date(to+'T00:00:00+07:00'))];
  const periodLabel = from&&to?period.join(' – '):from?'Mulai '+period[0]:to?'Sampai '+period[1]:'Semua Periode';
  const poFilters=new URLSearchParams();
  if(from)poFilters.set('from',from);
  if(to)poFilters.set('to',to);
  if(activeSearch)poFilters.set('search',activeSearch);
  if(activeStatus)poFilters.set('shipping',activeStatus);
  function toggle(id:CardId){setDetail(detail===id?null:id);setTab('all');}
  const isAuctionDetail = detail==='bids' || detail==='wins';
  const detailRows = detail==='wins'?winners:bidRows;
  const filterRows = (row:Entry, filter:string) => filter==='all' || filter==='highest' ||
    (filter==='rank1' ? row.rank===1 : filter.startsWith('v') ? row.rfq_version===Number(filter.slice(1)) : row.status===filter);
  const visibleRows = detailRows.filter(r=>filterRows(r,tab)).sort((a,b)=>{
    if(tab==='highest')return a.currency.localeCompare(b.currency)||b.amount-a.amount;
    const date=(r:Entry)=>detail==='wins'?r.closed_at||0:r.last_in_period||0;
    return date(b)-date(a) || a.id.localeCompare(b.id) || a.rank-b.rank;
  });
  const tabs = detail==='wins' ? [['all','Semua pemenang'],['highest','Nilai tertinggi'],...[...new Set(winners.map(r=>r.rfq_version))].sort((a,b)=>a-b).map(n=>['v'+n,'RFQ v'+n])] :
    [['all','Semua bid'],['live','Live'],['closed','Ditutup'],['rank1','Peringkat #1']];
  return <div className="min-h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row">
    <AppSidebar {...props} activePage="dashboard"/>
    <main className="flex-1 min-w-0 bg-[#f8f9fa] p-4 sm:p-6"><div className="w-full min-w-0 space-y-5 sm:space-y-6">
      <section aria-label="Filter Periodik Dashboard" className="flex flex-wrap items-end gap-2 border-b border-[#dee2e6] pb-3">
          <label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-40 text-[0.75rem] font-semibold text-[#495057]">Dari Tanggal
            <input className={inputClass+' mt-1 font-normal'} type="date" id="dash-start-date" value={from} max={to||undefined} onChange={e=>{setPreset('custom');setFrom(e.target.value);}}/></label>
          <label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-40 text-[0.75rem] font-semibold text-[#495057]">Sampai Tanggal
            <input className={inputClass+' mt-1 font-normal'} type="date" id="dash-end-date" value={to} min={from||undefined} onChange={e=>{setPreset('custom');setTo(e.target.value);}}/></label>
          {staff&&!poMode&&<><label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-40 text-[0.75rem] font-semibold text-[#495057]">Filter PIC Procurement<select id="dash-pic-filter" className={inputClass+' mt-1 font-normal'} value={pic} onChange={e=>setPic(e.target.value)}>
            <option value="">Semua PIC Procurement</option>{picChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          {!poMode&&<label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-40 text-[0.75rem] font-semibold text-[#495057]">Filter Vendor<select id="dash-vendor-filter" className={inputClass+' mt-1 font-normal'} value={vendor} onChange={e=>setVendor(e.target.value)}>
            <option value="">Semua Vendor</option>{vendorChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}</>}
          {poMode&&<>
            <label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-56 text-xs font-semibold">PGR, nomor PO atau nama vendor
              <input type="search" maxLength={100} placeholder="Cari PGR, nomor PO atau nama vendor" className={inputClass+' mt-1 font-normal'} value={poSearch} onChange={e=>setPoSearch(e.target.value)}/></label>
            <label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-44 text-xs font-semibold">Status kirim SAP
              <select className={inputClass+' mt-1 font-normal'} value={shipping} onChange={e=>setShipping(e.target.value)}>
                <option value="">Semua status</option><option value="complete">Sudah dikirim</option><option value="partial">Dikirim sebagian</option><option value="none">Belum dikirim</option>
              </select></label>
          </>}
          {detail==='sla'&&poMode&&<label className="min-w-0 w-[calc(50%-0.25rem)] sm:w-40 text-xs font-semibold">Status SLA
            <select className={inputClass+' mt-1 font-normal'} value={slaStatus} onChange={e=>setSlaStatus(e.target.value)}>
              <option value="">Semua status</option><option value="PASS">Tepat waktu</option><option value="FAIL">Terlambat</option>
            </select></label>}
          <div className="shrink-0"><button type="button" className="border border-[#d01f3c] text-[#d01f3c] bg-white rounded-md px-4 py-2 text-[0.85rem] font-semibold disabled:opacity-45"
            disabled={preset==='all'&&!pic&&!vendor&&!poSearch&&!shipping&&!slaStatus} onClick={reset}><i className="bi bi-funnel mr-2"/>Reset Filter</button></div>
          <div className="max-w-full sm:ml-auto flex items-center gap-1 p-1 bg-[#f1f3f5] rounded-md overflow-x-auto">{presets.map(([id,label])=>
            <button type="button" key={id} aria-pressed={preset===id} onClick={()=>applyPreset(id)} className={'px-3 py-1.5 text-[0.78rem] font-semibold rounded whitespace-nowrap '+(preset===id?'bg-[#d01f3c] text-white':'text-[#495057] hover:bg-white')}>{label}</button>)}</div>
          {(location.hostname==='vendor-livechat-staging.eprocsicepat.workers.dev' || import.meta.env.VITE_SI_GESIT==='1') &&
            <DashboardPet key={props.portalRole} role={props.portalRole} busy={!available}/>}
      </section>
      {rangeError?<p role="alert">Sampai Tanggal harus sama atau sesudah Dari Tanggal.</p>:!ready?<p role="status">Memuat ringkasan…</p>:response?.error?<p role="alert">{response.error} <button className="underline" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></p>:null}
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-5 items-start">
        <section aria-label="Ringkasan KPI Pengadaan" className="flex flex-col gap-2.5 w-full lg:w-72 xl:w-80 shrink-0">
          {cards.map(c=><button key={c.id} type="button" onClick={()=>toggle(c.id)} aria-expanded={detail===c.id}
            className={'text-left bg-white rounded-[0.5rem] p-4 border flex flex-col justify-between '+(detail===c.id?'border-[#d01f3c] ring-1 ring-[#d01f3c]':'border-[#dee2e6] hover:border-[#adb5bd]')}>
            <span className="flex justify-between gap-2 items-start"><span className="text-[0.8rem] font-semibold text-[#6c757d]">{c.label}</span><i className={'bi '+c.icon+' '+c.color}/></span>
            <span className="mt-2 flex flex-wrap items-baseline gap-x-3 text-[1.75rem] font-bold text-[#212529] leading-tight tabular-nums">
              <span>{c.value}<span className="ml-1.5 text-sm font-medium text-[#6c757d]">{c.unit}</span></span>
              {c.id==='po'&&props.poScope&&<span className="ml-auto max-w-full text-right text-xl [overflow-wrap:anywhere]"><span className="sr-only">Total Nilai PO </span>{poTotal}</span>}
              {c.id==='wins'&&!staff&&available&&closedCount>0&&<small className="ml-2 text-xs text-[#16a34a]">Win Rate {Math.round(winners.length/closedCount*100)}%</small>}</span>
            <span className="mt-2 pt-2 border-t border-[#f1f3f5] text-[0.78rem] text-[#6c757d]">{c.note}</span>
            <span className="flex justify-between mt-1 text-[0.72rem] font-semibold text-[#d01f3c]">{c.id===detail?'Rincian aktif':'Klik untuk rincian'}<i className={'bi bi-chevron-'+(c.id===detail?'up':'down')}/></span>
          </button>)}
        </section>
        <section aria-label="Panel Rincian KPI" className={'bg-white border border-[#dee2e6] rounded-[0.5rem] w-full flex-1 min-w-0 '+(detail?'p-4 sm:p-5':'flex flex-col justify-center items-center text-center p-8 min-h-[280px]')}>
        {detail==='sla'&&props.poScope&&delivery?<><DeliveryPanel vendorsByPo={vendorsByPo} counts={delivery} outstanding={selectedSla?samples?.filter(row=>(row.open_qty??0)>0).length:kpi?.outstanding_items} samples={samples}/>
        {filterSla&&samples?.length===0&&<p className="mt-3 text-sm">Tidak ada item PO yang sesuai dengan filter.</p>}</>:detail?<>{!(detail==='po'&&props.poScope)&&<div className="flex flex-wrap gap-2 justify-between items-center pb-3 border-b border-[#dee2e6]">
           <div><span className="text-xs text-[#d01f3c] font-bold uppercase">Rincian KPI</span><small className="ml-2 text-[#6c757d]">· {periodLabel}</small>
             <h2 className="font-bold">Rincian {cards.find(c=>c.id===detail)?.label}</h2></div>
           <button type="button" className="border border-[#dee2e6] rounded-md py-1 px-2 text-sm" onClick={()=>setDetail(null)}>Tutup Rincian</button></div>}
          {isAuctionDetail&&available?<><div className="flex flex-wrap gap-2 my-3">{tabs.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}
            className={'text-xs border rounded-md px-3 py-1.5 '+(tab===id?'bg-[#d01f3c] border-[#d01f3c] text-white':'border-[#dee2e6]')}>{label} ({detailRows.filter(r=>filterRows(r,id)).length})</button>)}</div>
            {visibleRows.length?<div className="overflow-x-auto"><table className="w-full text-[0.8rem] text-left"><thead className="bg-[#f8f9fa]"><tr>
              {['RFQ',staff?'Vendor':'PIC Procurement','Tanggal','Jumlah Bid','Harga Terbaik','Peringkat',''].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
              <tbody>{visibleRows.map(r=><tr key={r.id+':'+r.vendor_id} className="border-b border-[#dee2e6]"><td className="p-2"><strong>{r.title}</strong><small className="block">{r.reference} · RFQ v{r.rfq_version} · {statuses[r.status]}</small></td>
                <td className="p-2">{staff?r.vendor_name:r.pic_name}</td><td className="p-2">{dayLabel.format((detail==='wins'?r.closed_at:r.last_in_period)!)}</td>
                <td className="p-2">{number.format(r.period_count)}</td><td className="p-2 whitespace-nowrap">{currency(r.amount,r.currency)}</td><td className="p-2">#{r.rank}</td>
                <td className="p-2"><a className="text-[#d01f3c] font-semibold" href={'/?selected='+encodeURIComponent(r.id)+'#/reverse-auction'}>Buka RFQ</a></td></tr>)}</tbody></table></div>:
            <p className="text-sm text-[#6c757d] py-6">Belum ada {detail==='wins'?'pemenang':'penawaran'} untuk filter ini.</p>}</>:

          detail==='po'&&props.poScope ? (rangeError?null:<Suspense fallback={<p role="status">Memuat PO…</p>}><ProcurementPoCards procurement={staff} key={poFilters.toString()} period={poFilters.toString()}/></Suspense>) :
          detail==='sla'&&props.poScope ? <p role="status">{unavailable}</p> :
          <p className="text-sm text-[#6c757d] py-6">{isAuctionDetail?'Ringkasan belum tersedia.':detail==='sla'?'Data pengiriman PO untuk evaluasi SLA belum terhubung.':'Sumber data Purchase Order belum terhubung.'}</p>}</>:
          <><span className="w-16 h-16 rounded-full flex items-center justify-center mb-4 bg-[#e9ecef] text-[#6c757d]"><i className="bi bi-bar-chart-line text-2xl"/></span>
            <h2 className="font-semibold text-[1.05rem]">Rincian KPI</h2><p className="text-sm text-[#6c757d] mt-1">Pilih salah satu kartu KPI untuk menampilkan rincian data.</p></>}
        </section>
      </div>
    </div></main>{!staff&&<HubungiProcurementWidget mode="portal" onOpenLiveChat={()=>props.onNavigate('live-chat')}/>}
  </div>;
}
