import {useEffect, useState} from 'react';
import type {AuctionVendorItem} from '../types/chat';

type Vendor = {id:string; name:string; username?:string};
type Props = {
  invited: AuctionVendorItem[];
  staff: boolean;
  extendedVendorIds?: string[];
  ready: boolean;
  change: (ids:string[], invite:boolean)=>Promise<void>;
};

export default function AuctionInvitations({invited,staff,extendedVendorIds,ready,change}:Props) {
  const [available,setAvailable]=useState<Vendor[]|null>(null);
  const [tab,setTab]=useState<'invited'|'available'>('invited');
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [confirm,setConfirm]=useState(false);
  const [notice,setNotice]=useState('');
  const [catalogError,setCatalogError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!staff || extendedVendorIds)return;
    const controller=new AbortController();
    setCatalogError(false);
    fetch('/api/auctions/vendors',{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!controller.signal.aborted)setAvailable(data.vendors);
    }).catch(()=>{if(!controller.signal.aborted)setCatalogError(true)});
    return ()=>controller.abort();
  },[staff,retry,extendedVendorIds]);
  const ids=new Set(invited.map(v=>v.id));
  const candidates=available?.filter(v=>!ids.has(v.id));
  const query=search.trim().toLowerCase();
  const matches=(v:{name:string;username?:string})=>(v.name+' '+(v.username||'')).toLowerCase().includes(query);
  const rows=tab==='available' ? (candidates||[]).filter(matches) :
    invited.filter(v=>matches(v)&&(!status||v.status===status));
  const visibleIds = rows.flatMap(v => v.id ? [v.id] : []);
  const chosen = visibleIds.filter(id => selected.includes(id));
  const allSelected = chosen.length > 0 && chosen.length === visibleIds.length;
  function clearSelection() {
    setSelected([]);
    setConfirm(false);
  }
  async function submit() {
    if (busy || !chosen.length) return;
    const invite = tab === 'available';
    setBusy(true);
    setNotice('');
    try {
      await change(chosen, invite);
      setNotice(invite ? chosen.length + ' vendor berhasil diundang.' : 'Undangan untuk ' + chosen.length + ' vendor dicabut.');
      clearSelection();
    } catch (error) {
      setNotice((error as Error).message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }
  const loading=!ready || (tab==='available' && !available && !catalogError);
  return <section aria-label="Undangan vendor" className="w-full min-w-0 text-sm">
    {staff && !extendedVendorIds && <div className="flex flex-wrap gap-4 border-b border-slate-200 mb-4">
      {(['invited','available'] as const).map(key=><button type="button" key={key} aria-pressed={tab===key}
        disabled={busy} onClick={()=>{setTab(key);clearSelection();setNotice('');setSearch('')}}
        className={'pb-2 font-semibold border-b-2 '+(tab===key?'text-[#ba1634] border-[#d01f3c]':'text-slate-600 border-transparent')}>
        {key==='invited'?'Sudah diundang':'Belum diundang'} {ready && (key==='invited' || candidates) ? '('+(key==='invited'?invited.length:candidates?.length)+')':''}
      </button>)}
    </div>}
    <div className="flex flex-wrap gap-2 mb-3">
      <input type="search" value={search} disabled={busy} onChange={e=>{clearSelection();setSearch(e.target.value)}} aria-label="Cari vendor atau PIC" placeholder="Cari nama vendor atau PIC…" className="w-full sm:w-72 bg-white border border-slate-300 rounded px-3 py-2"/>
      {tab==='invited' && <select aria-label="Filter status undangan" value={status} disabled={busy} onChange={e=>{clearSelection();setStatus(e.target.value)}} className="bg-white border border-slate-300 rounded px-2 py-2">
        <option value="">Semua status</option><option>Menunggu konfirmasi</option><option value="RFQ Dikonfirmasi">RFQ dikonfirmasi</option><option value="Sudah Bid">Sudah menawar</option>
      </select>}
    </div>
    <p role="status" className="text-sm">{notice}</p>
    {loading ? <p>Memuat daftar vendor…</p> : tab==='available' && catalogError ?
      <p>Daftar vendor gagal dimuat. <button onClick={()=>setRetry(n=>n+1)} className="underline">Coba lagi</button></p> :
      rows.length===0 ? <p>{search || (tab==='invited' && status)?'Tidak ada vendor yang cocok.':tab==='available'?'Semua vendor aktif sudah diundang.':'Belum ada vendor yang diundang.'}</p> :
      <>
        {staff && <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 py-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allSelected} disabled={busy}
              ref={node=>{if(node) node.indeterminate = chosen.length > 0 && !allSelected}}
              onChange={()=>{setConfirm(false);setSelected(allSelected ? [] : visibleIds)}} />
            Pilih semua ({visibleIds.length})
          </label>
          <span className="text-slate-600">{chosen.length} dipilih</span>
          {confirm && <><span>Cabut undangan untuk {chosen.length} vendor?</span>
            <button disabled={busy} onClick={()=>setConfirm(false)}>Batal</button></>}
          <button type="button" disabled={busy || !chosen.length} className="rounded bg-slate-900 px-3 py-2 font-semibold text-white disabled:opacity-50"
            onClick={()=>tab === 'invited' && !confirm ? setConfirm(true) : void submit()}>
            {busy ? 'Memproses…' : tab === 'available' ? 'Undang vendor terpilih' : confirm ? 'Ya, cabut' : 'Cabut undangan'}
          </button>
        </div>}
        <ul className="list-none p-0 divide-y divide-slate-200">{rows.map(v=>
          <li key={v.id || v.name} className="flex flex-wrap items-center gap-3 py-3">
            <label className="flex flex-1 items-center gap-2 min-w-32 break-words">
              {staff && v.id && <input type="checkbox" checked={selected.includes(v.id)} disabled={busy}
                onChange={event=>{
                  const id = v.id!;
                  setConfirm(false);
                  setSelected(event.target.checked ? [...selected,id] : selected.filter(value=>value!==id));
                }} />}
              {v.name}
            </label>
            {v.id && extendedVendorIds?.includes(v.id) && <span className="text-xs font-semibold text-emerald-700">Perpanjangan aktif</span>}
            {'status' in v && <span className="text-xs text-slate-600">{v.status==='Sudah Bid'?'Sudah menawar':v.status}</span>}
          </li>
        )}</ul>
      </>}
  </section>;
}
