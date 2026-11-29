import {useEffect,useState} from 'react';
import type {ComponentProps} from 'react';
import DashboardPage from './DashboardPage';
import BarangPage from './BarangPage';
import AlamatPage from './AlamatPage';
import VendorPage from './VendorPage';
import type {MasterAddress,MasterItem} from '../types/chat';
import type {VendorDirectoryEntry,VendorLogEntry} from '../data/vendorDirectory';
type RecordValue=MasterItem|MasterAddress|VendorDirectoryEntry;
export default function Catalog({kind,common}:{kind:'vendor'|'barang'|'alamat';common:ComponentProps<typeof DashboardPage>}){
  const [records,setRecords]=useState<RecordValue[]>([]);
  const [logs,setLogs]=useState<Record<string,VendorLogEntry[]>>({});
  const [error,setError]=useState('');
  const path='/api/catalog/'+kind;
  async function load(signal?:AbortSignal){
    const r=await fetch(path,{signal});const data=await r.json();if(!r.ok)throw Error(data.error);
    setRecords(data.records);
    const history:Record<string,VendorLogEntry[]>={};
    for(const item of data.logs)(history[item.vendor_id]||=[]).push({actor:item.actor,action:item.action,time:new Date(item.changed_at).toLocaleString('id-ID')});
    setLogs(history);
  }
  useEffect(()=>{const c=new AbortController();load(c.signal).catch(e=>{if(!c.signal.aborted)setError(e.message)});return ()=>c.abort();},[path]);
  async function save(record:RecordValue,create:boolean,action?:string){
    try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({record,create,action})});if(!r.ok)throw Error((await r.json()).error);await load();setError('');}catch(e){setError(String(e))}
  }
  function toggle(id:string){const row=records.find(r=>r.id===id);if(row&&'status'in row)void save({...row,status:row.status==='Active'?'Inactive':'Active'},false);}
  return <>{error&&<p role="alert" className="p-3 text-red-800">{error}</p>}
    {kind==='barang'?<BarangPage {...common} items={records as MasterItem[]} onSaveItem={save} onToggleItemStatus={toggle}/>:
     kind==='alamat'?<AlamatPage {...common} addresses={records as MasterAddress[]} onSaveAddress={save} onToggleAddressStatus={toggle}/>:
     <VendorPage {...common} directoryEntries={records as VendorDirectoryEntry[]} vendorLogs={logs} onAddDirectoryEntry={row=>save(row,true,'Tambah vendor')} onUpdateDirectoryEntry={(id,patch,action)=>{const row=records.find(r=>r.id===id) as VendorDirectoryEntry;if(row)void save({...row,...patch},false,action)}} onOpenLiveChatWithVendor={id=>{location.hash='/live-chat?vendor='+encodeURIComponent(id)}}/>}
  </>;
}
