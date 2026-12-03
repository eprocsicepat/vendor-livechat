import {useEffect, useState} from 'react';
import type {AuctionVendorItem} from '../types/chat';

type Vendor = {id:string; name:string; username?:string};
type Props = {
  invited: AuctionVendorItem[];
  staff: boolean;
  ready: boolean;
  change: (id:string, invite:boolean)=>Promise<void>;
};

export default function AuctionInvitations({invited,staff,ready,change}:Props) {
  const [available,setAvailable]=useState<Vendor[]|null>(null);
  const [tab,setTab]=useState<'invited'|'available'>('invited');
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState('');
  const [confirm,setConfirm]=useState('');
  const [notice,setNotice]=useState('');
  const [catalogError,setCatalogError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!staff)return;
    const controller=new AbortController();
    setCatalogError(false);
    fetch('/api/auctions/vendors',{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!controller.signal.aborted)setAvailable(data.vendors);
    }).catch(()=>{if(!controller.signal.aborted)setCatalogError(true)});
    return ()=>controller.abort();
  },[staff,retry]);
  const ids=new Set(invited.map(v=>v.id));
  const candidates=available?.filter(v=>!ids.has(v.id));
  const query=search.trim().toLowerCase();
  const matches=(v:{name:string;username?:string})=>(v.name+' '+(v.username||'')).toLowerCase().includes(query);
  const rows=tab==='available' ? (candidates||[]).filter(matches) :
    invited.filter(v=>matches(v)&&(!status||v.status===status));
  async function submit(id:string,name:string,invite:boolean){
    if(busy)return;
    setBusy(id);setNotice('');
    try{await change(id,invite);setNotice(invite?'Undangan dikirim ke '+name+'.':'Undangan '+name+' dicabut.');setConfirm('');}
    catch(e){setNotice((e as Error).message);}
    finally{setBusy('');}
  }
  const loading=!ready || (tab==='available' && !available && !catalogError);
  return <section aria-label="Undangan vendor" className="w-full min-w-0 text-sm">
    {staff && <div className="flex flex-wrap gap-4 border-b border-slate-200 mb-4">
      {(['invited','available'] as const).map(key=><button type="button" key={key} aria-pressed={tab===key}
        onClick={()=>{setTab(key);setConfirm('');setNotice('');setSearch('')}}
        className={'pb-2 font-semibold border-b-2 '+(tab===key?'text-[#ba1634] border-[#d01f3c]':'text-slate-600 border-transparent')}>
        {key==='invited'?'Sudah diundang':'Belum diundang'} {ready && (key==='invited' || candidates) ? '('+(key==='invited'?invited.length:candidates?.length)+')':''}
      </button>)}
    </div>}
    <div className="flex flex-wrap gap-2 mb-3">
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Cari vendor atau PIC" placeholder="Cari nama vendor atau PIC…" className="w-full sm:w-72 bg-white border border-slate-300 rounded px-3 py-2"/>
      {tab==='invited' && <select aria-label="Filter status undangan" value={status} onChange={e=>setStatus(e.target.value)} className="bg-white border border-slate-300 rounded px-2 py-2">
        <option value="">Semua status</option><option>Menunggu konfirmasi</option><option value="RFQ Dikonfirmasi">RFQ dikonfirmasi</option><option value="Sudah Bid">Sudah menawar</option>
      </select>}
    </div>
    <p role="status" className="text-sm">{notice}</p>
    {loading ? <p>Memuat daftar vendor…</p> : tab==='available' && catalogError ?
      <p>Daftar vendor gagal dimuat. <button onClick={()=>setRetry(n=>n+1)} className="underline">Coba lagi</button></p> :
      rows.length===0 ? <p>{search || (tab==='invited' && status)?'Tidak ada vendor yang cocok.':tab==='available'?'Semua vendor aktif sudah diundang.':'Belum ada vendor yang diundang.'}</p> :
      <ul className="list-none p-0 divide-y divide-slate-200">{rows.map(v=>{
        const invite=tab==='available';
        const id=v.id;
        return <li key={id||v.name} className="flex flex-wrap items-center gap-3 py-3">
          <span className="flex-1 min-w-32 break-words">{v.name}</span>
          {'status' in v && <span className="text-xs text-slate-600">{v.status==='Sudah Bid'?'Sudah menawar':v.status}</span>}
          {staff && id && (confirm===id && !invite ? <div className="flex items-center gap-2"><span>Cabut undangan?</span>
            <button disabled={!!busy} onClick={()=>setConfirm('')}>Batal</button>
            <button disabled={!!busy} className="font-semibold text-red-700" onClick={()=>void submit(id,v.name,false)}>Ya, cabut</button></div> :
            <button disabled={!!busy} className="rounded border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-50"
              onClick={()=>invite?void submit(id,v.name,true):setConfirm(id)}>{busy===id?'Memproses…':invite?'Undang':'Cabut undangan'}</button>)}
        </li>;
      })}</ul>}
  </section>;
}
