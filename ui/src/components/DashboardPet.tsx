import {useLayoutEffect, useState} from 'react';

type Pet = HTMLElement & {
  setSession(session:{status:'authenticated',role:string}|{status:'guest'}):boolean;
  info():{sessionEpoch:number};
  setPage(page:string, options:{epoch:number}):void;
  setSuspended(reason:string, value:boolean):void;
  setPosition(anchor:[number,number]):void;
  destroy():void;
};

export default function DashboardPet({role,busy,guest=false}:{role?:string;busy:boolean;guest?:boolean}) {
  const [enabled,setEnabled]=useState(false);
  const [failed,setFailed]=useState(false);
  const allowed=guest||role==='vendor'||role==='procurement'||role==='admin';
  useLayoutEffect(()=>{
    if(!enabled || !allowed || busy) return;
    let cancelled=false;
    let pet:Pet|undefined;
    const guard=()=>{
      if(!pet) return;
      const blocked=document.hidden || (!guest && (innerWidth<993 || innerHeight<540)) ||
        !!document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
        !!document.querySelector('dialog[open],[role=dialog]:not([hidden]),[aria-modal=true],[aria-busy=true],aside[data-settings-open=true]');
      if(pet.hidden!==blocked){
        pet.hidden=blocked;
        pet.setSuspended('modal',blocked);
      }
    };
    const observer=new MutationObserver(guard);
    const events=['focusin','focusout','visibilitychange','resize','pageshow'];
    function stop(){
      observer.disconnect();
      events.forEach(event=>window.removeEventListener(event,guard,true));
      pet?.destroy?.();
      pet?.remove();
      pet=undefined;
    }
    import('./sicepat-pet.js').then(()=>{
      if(cancelled) return;
      pet=document.createElement('sicepat-pet') as Pet;
      pet.setAttribute('size','small');
      pet.style.setProperty('--pet-top-inset','96px');
      // Keep chat and the sidebar accessible even after dragging.
      pet.style.setProperty('--pet-z-index','20');
      document.body.append(pet);
      const session=guest?{status:'guest' as const}:{status:'authenticated' as const,role:role==='admin'?'procurement':role!};
      if(!pet.setSession(session)) throw Error();
      if(!guest) pet.setPage('dashboard',{epoch:pet.info().sessionEpoch});
      if(role==='vendor') pet.setPosition([Math.max(0.6,1-138/Math.max(1,innerWidth-196)),1]);
      events.forEach(event=>window.addEventListener(event,guard,true));
      observer.observe(document.body,{childList:true,subtree:true,attributes:true,
        attributeFilter:['open','aria-modal','aria-busy','role','hidden','data-settings-open']});
      guard();
    }).catch(()=>{
      stop();
      if(!cancelled){setEnabled(false);setFailed(true);}
    });
    return ()=>{cancelled=true;stop();};
  },[enabled,role,allowed,busy,guest]);
  if(!allowed) return null;
  return <button type="button" aria-pressed={enabled} disabled={busy}
    className={(guest?'inline-flex ':'hidden min-[993px]:inline-flex ')+
      'items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 aria-pressed:bg-red-50 disabled:opacity-50'}
    onClick={()=>{setFailed(false);setEnabled(!enabled);}}>
    {failed?'Coba lagi Si Gesit':enabled?'Sembunyikan Si Gesit':'Tampilkan Si Gesit'}
  </button>;
}
