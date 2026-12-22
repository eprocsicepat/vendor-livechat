import {useCallback,useEffect,useRef,useState} from 'react';
import {DashboardError,reoRequest,type Meta} from './reo-api';

type Summary<T>={key:string;result?:T;meta?:Meta;error?:string};

export function usePoSummary<T>(viewer:string,period:string,panel:string,retry:number,enabled:boolean,sla?:'summary'|'rows') {
  const [summary,setSummary]=useState<Summary<T>>();
  const [visible,setVisible]=useState(()=>!document.hidden);
  const [epoch,setEpoch]=useState(0);
  const recovering=useRef(false);
  const refresh=useCallback(()=>{
    setSummary(undefined);
    recovering.current=false;
    setEpoch(n=>n+1);
  },[]);

  // An account can be remapped without its user ID or the publication changing.
  // Never display a restored page until the server confirms its current scope.
  useEffect(()=>{
    if(!enabled){setSummary(undefined);return;}
    function suspend(){setVisible(false);setSummary(undefined);}
    function resume(){
      if(document.hidden){suspend();return;}
      setVisible(true);
      refresh();
    }
    setVisible(!document.hidden);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pageshow',resume);
    window.addEventListener('pagehide',suspend);
    window.addEventListener('focus',resume);
    return ()=>{
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('pageshow',resume);
      window.removeEventListener('pagehide',suspend);
      window.removeEventListener('focus',resume);
    };
  },[enabled,refresh]);

  const key=JSON.stringify([viewer,period,panel,retry,epoch,sla]);
  const active=enabled&&visible;
  const current=active&&summary?.key===key?summary:undefined;
  useEffect(()=>{
    if(!active)return;
    // A quick A -> B -> A filter or card change must not resurrect A's
    // previous result while the fresh request is still pending.
    setSummary(undefined);
    const controller=new AbortController();
    const params=new URLSearchParams(period);
    params.set('mode','summary');
    reoRequest<T>('dashboard?'+params,viewer,controller.signal,sla).then(({data,meta})=>{
      if(!controller.signal.aborted)setSummary({key,result:data,meta});
    }).catch(error=>{
      if(!controller.signal.aborted)setSummary({key,error:error.message});
    });
    return ()=>controller.abort();
  },[key,active,period,viewer,sla]);

  // A visible, idle dashboard only needs a small revision check, not all MB51 rows.
  const version=current?.meta?.version;
  const check=current?.meta?.canCheckRevision;
  useEffect(()=>{
    if(!check||!version)return;
    const controller=new AbortController();
    let timer=window.setTimeout(validate,60000);
    async function validate(){
      try {
        const {meta}=await reoRequest<null>('dashboard?mode=revision',viewer,controller.signal);
        if(controller.signal.aborted)return;
        if(meta.version!==version){refresh();return;}
        timer=window.setTimeout(validate,60000);
      } catch(error) {
        if(!controller.signal.aborted)setSummary({key,error:error instanceof Error?error.message:'Gagal memeriksa akses PO.'});
      }
    }
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[key,viewer,version,check,refresh]);

  const invalidate=useCallback((error:DashboardError)=>{
    // One recovery per failed navigation. A second mismatch requires an explicit retry.
    if(error.status===409 && error.code==='STALE_CURSOR' && !recovering.current){
      recovering.current=true;
      setSummary(undefined);
      setEpoch(n=>n+1);
    } else setSummary({key,error:error.message});
  },[key]);
  const recovered=useCallback(()=>{recovering.current=false;},[]);
  return {key,current,refresh,invalidate,recovered};
}
