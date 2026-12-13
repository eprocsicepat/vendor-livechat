import {useLayoutEffect, useState} from 'react';

type Pet = HTMLElement & {
  setSession(session:{status:'authenticated', role:string}):boolean;
  info():{sessionEpoch:number};
  setPage(page:string, options:{epoch:number}):void;
  setSuspended(reason:string, value:boolean):void;
  destroy():void;
};

export default function DashboardPet({role,busy}:{role?:string;busy:boolean}) {
  const [enabled,setEnabled]=useState(false);
  const [failed,setFailed]=useState(false);
  const allowed=role==='vendor'||role==='procurement'||role==='admin';
  useLayoutEffect(()=>{
    if(!enabled || !allowed || busy) return;
    let cancelled=false;
    let pet:Pet|undefined;
    const guard=()=>{
      if(!pet) return;
      const blocked=document.hidden || innerWidth<993 || innerHeight<540 ||
        !!document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
        !!document.querySelector('dialog[open],[role=dialog]:not([hidden]),[aria-modal=true],[aria-busy=true]');
      if(pet.hidden!==blocked){
        pet.hidden=blocked;
        pet.setSuspended('modal',blocked);
      }
    };
    const observer=new MutationObserver(guard);
    const events=['focusin','focusout','visibilitychange','resize'];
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
      document.body.append(pet);
      // Admin uses the portal's procurement presentation. No account data leaves React.
      if(!pet.setSession({status:'authenticated',role:role==='admin'?'procurement':role!})) throw Error();
      pet.setPage('dashboard',{epoch:pet.info().sessionEpoch});
      events.forEach(event=>window.addEventListener(event,guard,true));
      observer.observe(document.body,{childList:true,subtree:true,attributes:true,
        attributeFilter:['open','aria-modal','aria-busy','role','hidden']});
      guard();
    }).catch(()=>{
      stop();
      if(!cancelled){setEnabled(false);setFailed(true);}
    });
    return ()=>{cancelled=true;stop();};
  },[enabled,role,allowed,busy]);
  if(!allowed) return null;
  return <button type="button" aria-pressed={enabled}
    className="hidden min-[993px]:inline-flex items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 aria-pressed:bg-red-50"
    onClick={()=>{setFailed(false);setEnabled(!enabled);}}>
    {failed?'Coba lagi Si Gesit':enabled?'Sembunyikan Si Gesit':'Tampilkan Si Gesit'}
  </button>;
}
