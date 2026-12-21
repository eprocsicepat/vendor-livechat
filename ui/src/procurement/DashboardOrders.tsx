import {useEffect,useState} from 'react';
import {VendorPoList,type PoHeader} from './VendorPurchaseOrders';
import {reoRequest,button,DashboardError,type Meta} from './reo-api';
type Page<T> = {data:T;meta:Meta};
type Load<T> = {path:string;page?:Page<T>;error?:string};

type Context={
  viewer:string;version:string;
  invalidate:(error:DashboardError)=>void;
  recovered:()=>void;
};
function useReoRead<T>(path:string,{viewer,version,invalidate,recovered}:Context) {
  const [state,setState]=useState<Load<T>>({path:''});
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    setState(old=>old.path===path&&old.page?old:{path});
    reoRequest<T>(path,viewer,abort.signal)
      .then(page=>{
        if(abort.signal.aborted)return;
        if(page.meta.version!==version)throw new DashboardError(409,'STALE_CURSOR');
        setState({path,page});
        recovered();
      })
      .catch(e=>{
        if(abort.signal.aborted)return;
        if(e instanceof DashboardError && [401,403,409].includes(e.status))invalidate(e);
        else setState({path,error:e.message});
      });
    return ()=>abort.abort();
  },[path,attempt,viewer,version,invalidate,recovered]);
  return {...(state.path===path?state:{path}),retry:()=>setAttempt(n=>n+1)};
}
function Feedback({error,retry}:{error?:string;retry:()=>void}) {
  return error ? <p role="alert" className="my-3 text-red-800">{error} <button className={button} onClick={retry}>Coba lagi</button></p>
    : <p role="status" className="my-3 text-sm">Memuat data…</p>;
}
function Pager({cursors,next,change}:{cursors:string[];next?:string|null;change:(value:string[])=>void}) {
  if(!cursors.length&&!next)return null;
  return <nav aria-label="Halaman hasil" className="my-3 flex flex-wrap items-center gap-2">
    <button className={button} onClick={()=>change([])} disabled={!cursors.length}>Halaman pertama</button>
    <button className={button} onClick={()=>change(cursors.slice(0,-1))} disabled={!cursors.length}>Sebelumnya</button>
    <span>Halaman {cursors.length+1}</span>
    <button className={button} onClick={()=>next&&change([...cursors,next])} disabled={!next}>Berikutnya</button>
  </nav>;
}
export function ProcurementPoCards({period,procurement,...context}:Context & {period:string;procurement:boolean}) {
  const [cursors,setCursors]=useState<string[]>([]);
  const params=new URLSearchParams(period);
  params.set('mode','orders');
  if(cursors.length)params.set('cursor',cursors[cursors.length-1]);
  const {page,error,retry}=useReoRead<PoHeader[]>('dashboard?'+params,context);
  if(!page)return <Feedback error={error} retry={retry}/>;
  return <>{page.data.length?<VendorPoList procurement={procurement} rows={page.data}/>:<p role="status">Tidak ada PO pada periode ini.</p>}
    <Pager cursors={cursors} next={page.meta.next_cursor} change={setCursors}/></>;
}
