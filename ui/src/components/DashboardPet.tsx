import {createContext, type ReactNode, useCallback, useLayoutEffect, useRef, useState} from 'react';

type Props={page:string;role?:string;accountId?:string;pending:boolean;active:boolean;children:ReactNode};
type Preference={enabled:boolean;setEnabled:(enabled:boolean)=>void};
export const PetPreference=createContext<Preference|null>(null);
type Role='guest'|'procurement'|'vendor';
type Pet=HTMLElement & {
  setSession(s:{status:'guest'}|{status:'authenticated';role:'vendor'|'procurement'}):boolean;
  info():{sessionEpoch:number};
  setPage(page:string,options:{epoch:number;announce:boolean}):boolean;
  setPosition(p:[number,number]):void;
  setSuspended(reason:string,value:boolean):void;
  setBusy(value:boolean,epoch:number):void;
  setStoryEnabled(value:boolean):void;
  react(event:string,epoch:number):void;
  closeCompanion(options:{quiet:boolean}):void;
  hide():void;
  restore():void;
  destroy():void;
};

type Anchor=[number,number];
type Bounds={left:number;right:number;top:number;bottom:number};
function validAnchor(a:unknown):a is Anchor{
  return Array.isArray(a)&&a.length===2&&a.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1);
}

function nearestFree(x:number,y:number,limits:Bounds,blocked:Bounds[]):Anchor{
  const free=(left:number,top:number)=>!blocked.some(b=>left>b.left&&left<b.right&&top>b.top&&top<b.bottom);
  if(free(x,y))return [x,y];
  // The closest free point lies on the requested axes or an obstacle edge.
  const xs=new Set([x]),ys=new Set([y]);
  for(const b of blocked){
    for(const edge of [b.left,b.right])if(edge>=limits.left&&edge<=limits.right)xs.add(edge);
    for(const edge of [b.top,b.bottom])if(edge>=limits.top&&edge<=limits.bottom)ys.add(edge);
  }
  const columns=[...xs].sort((a,b)=>Math.abs(a-x)-Math.abs(b-x));
  let best=Infinity,px=x,py=y;
  for(const top of [...ys].sort((a,b)=>Math.abs(a-y)-Math.abs(b-y))){
    if((top-y)**2>=best)break;
    for(const left of columns){
      const distance=(left-x)**2+(top-y)**2;
      if(distance>=best)break;
      if(free(left,top)){best=distance;px=left;py=top;break;}
    }
  }
  return [px,py];
}

// Only semantic keys allowed by the V13.1.9 dialogue catalog. Unmapped pages
// use the neutral dashboard context without announcing a business outcome.
function context(role:Role,page:string) {
  if(role==='guest')return 'login';
  switch(page){
    case 'reverse-auction':return 'bids';
    case 'timeline':case 'notifications':case 'announcement':return 'updates';
    case 'workspace':case 'workspace-full':return 'topics';
    case 'live-chat':case 'live-chat-full':return 'chat';
    case 'barang':return 'items';
    case 'alamat':return 'address';
    case 'saving':case 'users':return role==='procurement'?page:'dashboard';
    case 'profile':return role==='vendor'?'profile':'dashboard';
    default:return 'dashboard';
  }
}

export default function PortalPet({role,accountId,page,pending,active,children}:Props){
  const verified:Role=!accountId?'guest':role==='vendor'?'vendor':
    role==='procurement'||role==='admin'?'procurement':'guest';
  const storageKey=verified==='guest'?null:'portal:si-gesit:enabled:v1:'+accountId;
  // Load the animation only on first use. Hiding it later keeps this session's favorites.
  const [choice,setChoice]=useState<{key:string|null;enabled:boolean;loaded:boolean}>();
  const select=useCallback((enabled:boolean)=>{
    setChoice(prev=>prev?.key===storageKey&&prev.enabled===enabled?prev:{
      key:storageKey,enabled,loaded:enabled||(prev?.key===storageKey&&prev.loaded)
    });
  },[storageKey]);
  useLayoutEffect(()=>{
    if(!active)return;
    if(!storageKey){select(true);return;}
    function refresh(){
      try{select(localStorage.getItem(storageKey!)==='1')}catch{/* Keep the in-memory choice. */}
    }
    refresh();
    const abort=new AbortController();
    const options={signal:abort.signal};
    window.addEventListener('storage',event=>{
      if(event.key===storageKey||event.key===null)refresh();
    },options);
    window.addEventListener('pageshow',refresh,options);
    document.addEventListener('visibilitychange',refresh,options);
    return ()=>abort.abort();
  },[active,storageKey,select]);
  const setEnabled=useCallback((enabled:boolean)=>{
    select(enabled);
    if(storageKey)try{localStorage.setItem(storageKey,enabled?'1':'0')}catch{/* Optional on shared devices. */}
  },[storageKey,select]);
  const current=active&&choice?.key===storageKey?choice:undefined;
  return <PetPreference.Provider value={active&&storageKey?{enabled:!!current?.enabled,setEnabled}:null}>
    {children}
    {current?.loaded&&<Companion key={JSON.stringify([storageKey,role])} role={verified} page={page}
      pending={pending} storageKey={storageKey} enabled={current.enabled} setEnabled={setEnabled}/>}
  </PetPreference.Provider>;
}

function Companion({role,page,pending,storageKey,enabled,setEnabled}:Preference&{role:Role;page:string;pending:boolean;storageKey:string|null}){
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const current=useRef({page,pending,enabled});
  const update=useRef<null|(()=>void)>(null);
  useLayoutEffect(()=>{current.current={page,pending,enabled};update.current?.()},[page,pending,enabled]);
  useLayoutEffect(()=>{
    const abort=new AbortController();
    const signal=abort.signal;
    let pet:Pet|undefined;
    let frame=0,scrollTimer=0,epoch=0;
    let activePage='',privacy=false,busy=false;
    // Position is scoped to a verified account, or to this tab for guests.
    const positionKey=storageKey?storageKey+':position':'portal:si-gesit:guest-position:v1';
    function readPosition():Anchor|null{
      try{
        const raw=(storageKey?localStorage:sessionStorage).getItem(positionKey);
        const value:unknown=raw?JSON.parse(raw):null;
        return validAnchor(value)?value:null;
      }catch{return null}
    }
    let preferred=readPosition(),placePending=true;
    function remember(anchor:Anchor|null){
      preferred=anchor;placePending=true;
      try{
        const store=storageKey?localStorage:sessionStorage;
        if(anchor)store.setItem(positionKey,JSON.stringify(anchor));
        else store.removeItem(positionKey);
      }catch{/* Keep using the in-memory choice if storage is unavailable. */}
      queue();
    }
    let child:Document|null=null;
    let childEvents:AbortController|undefined;
    const pauses=new Set<string>();
    const queue=()=>{if(!frame&&!signal.aborted)frame=requestAnimationFrame(()=>{frame=0;sync()})};
    // Reuse node lists on scroll. Rectangles are always measured in the current viewport.
    const selectors=new WeakMap<Document,{labels:NodeListOf<Element>;controls:NodeListOf<Element>}>();
    function candidates(doc:Document){
      let value=selectors.get(doc);
      if(!value){
        value={
          labels:doc.querySelectorAll('h1,h2,h3,h4,p,label,small,span,strong,time,td,th'),
          controls:doc.querySelectorAll('input:not([type=hidden]),textarea,select,button,a[href],[role=button],[contenteditable=true]')
        };
        selectors.set(doc,value);
      }
      return value;
    }
    const observer=new MutationObserver(changes=>{
      // Ignore clocks and text-only updates. The animation is isolated in its shadow root.
      if(changes.some(m=>m.type==='attributes'||Array.from(m.addedNodes).some(n=>n.nodeType===1)||Array.from(m.removedNodes).some(n=>n.nodeType===1))){
        selectors.delete(document);
        if(child)selectors.delete(child);
        queue();
      }
    });
    // A newly navigated iframe can already have a Document but no documentElement.
    // Observe the Document so insertion/replacement of its root is also covered.
    const observe=(d:Document)=>observer.observe(d,{childList:true,subtree:true,attributes:true,
      attributeFilter:['hidden','aria-busy','data-pv-menu','aria-modal','aria-hidden','open','role','data-settings-open','type','disabled','href','contenteditable']});
    function listen(d:Document,s:AbortSignal){
      for(const evt of ['focusin','focusout','load','visibilitychange'])d.addEventListener(evt,queue,{capture:true,signal:s});
      d.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=window.setTimeout(queue,140)},{capture:true,passive:true,signal:s});
    }
    function bindFrame(){
      // Only the active portal view is mounted. Keep third-party frames out of scope.
      const next=document.querySelector<HTMLIFrameElement>(
        'iframe[title="Fitur portal"],iframe[title="Update Pengadaan"]'
      )?.contentDocument??null;
      if(child===next)return;
      childEvents?.abort();observer.disconnect();observe(document);
      child=next;
      if(child){childEvents=new AbortController();listen(child,childEvents.signal);observe(child);}
    }
    function pause(reason:string,on:boolean){
      if(pauses.has(reason)===on)return;
      if(on)pauses.add(reason);else pauses.delete(reason);
      pet?.setSuspended(reason,on);
    }
    function stop(){
      abort.abort();childEvents?.abort();observer.disconnect();
      clearTimeout(scrollTimer);cancelAnimationFrame(frame);update.current=null;
      pet?.destroy();pet=undefined;
    }
    // Try the lower right first. Move away from inputs, links and action buttons.
    // Keep the user's drag position unless it would cover a critical control.
    function position(el:Pet,docs:Document[],topInset:number){
      const view=window.visualViewport;
      const w=view?.width??innerWidth,h=view?.height??innerHeight;
      const x=view?.offsetLeft??0,y=view?.offsetTop??0;
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const boxes:Bounds[]=[];
      const sidebar=document.querySelector('.pv-rail:not([hidden])');
      if(sidebar)boxes.push(sidebar.getBoundingClientRect());
      const labels:typeof boxes=[];
      for(const doc of docs){
        const rect=doc===document?null:doc.defaultView?.frameElement?.getBoundingClientRect();
        const dx=rect?.left??0,dy=rect?.top??0;
        if(!preferred){
          // Prefer open space over instructions and numeric labels. Measure layout only.
          const range=doc.createRange();
          for(const item of candidates(doc).labels){
            if(labels.length>260)break;
            const b=item.getBoundingClientRect();
            if(!b.width||!b.height||b.top+dy>y+h||b.bottom+dy<y)continue;
            for(const n of item.childNodes){
              if(n.nodeType!==Node.TEXT_NODE)continue;
              range.selectNodeContents(n);
              for(const line of range.getClientRects()){
                if(line.width>0)labels.push({left:line.left+dx,right:line.right+dx,top:line.top+dy,bottom:line.bottom+dy});
              }
            }
          }
        }
        for(const item of candidates(doc).controls){
          const b=item.getBoundingClientRect();
          if(!b.width||!b.height||b.top+dy>y+h||b.bottom+dy<y)continue;
          boxes.push({left:b.left+dx,right:b.right+dx,top:b.top+dy,bottom:b.bottom+dy});
        }
      }
      const overlaps=(left:number,top:number)=>boxes.some(b=>b.left<left+r.width-2&&b.right>left+r.width*.15&&b.top<top+r.height&&b.bottom>top);
      const originX=x+8,originY=Math.min(Math.max(y,topInset)+8,Math.max(y+8,y+h-8-r.height));
      const maxX=Math.max(0,w-r.width-16),maxY=Math.max(0,y+h-8-r.height-originY);
      if(preferred){
        // Scrolling must not re-run automatic docking or move a safe drop.
        if(!placePending&&!overlaps(r.left,r.top))return;
        // A scroll collision should be resolved from the current location, not an old drop.
        const x0=placePending?originX+maxX*preferred[0]:Math.min(originX+maxX,Math.max(originX,r.left));
        const y0=placePending?originY+maxY*preferred[1]:Math.min(originY+maxY,Math.max(originY,r.top));
        const bounds={left:originX,top:originY,right:originX+maxX,bottom:originY+maxY};
        // Convert control rectangles to forbidden positions of the pet's top-left corner.
        const blocked=boxes.map(b=>({left:b.left-r.width-2,right:b.right+2,
          top:b.top-r.height-2,bottom:b.bottom+2}));
        const [left,top]=nearestFree(x0,y0,bounds,blocked);
        placePending=false;
        if(Math.abs(r.left-left)>.5||Math.abs(r.top-top)>.5)
          el.setPosition([maxX?(left-originX)/maxX:0,maxY?(top-originY)/maxY:0]);
        return;
      }
      const chat=context(role,current.current.page)==='chat';
      const bottom=chat?Math.max(0,1-80/Math.max(1,maxY)):1;
      let best=Infinity,anchor:[number,number]=[1,bottom];
      search:for(const py of [bottom,.88,.77,.65,.55,.42,.3,.15,0])for(const px of [1,0,.72,.28,.5]){
        const left=originX+px*maxX,top=originY+py*maxY;
        if(overlaps(left,top))continue;
        const l=left+r.width*.20,right=left+r.width*.8;
        let score=0;
        for(const b of labels){
          if(b.left<right&&b.right>l&&b.top<top+r.height&&b.bottom>top)
            score+=(Math.min(right,b.right)-Math.max(l,b.left))*(Math.min(top+r.height,b.bottom)-Math.max(top,b.top));
          if(score>=best)break;
        }
        if(score<best){best=score;anchor=[px,py];}
        if(!score)break search;
      }
      if(Math.abs(r.left-originX-anchor[0]*maxX)>1||Math.abs(r.top-originY-anchor[1]*maxY)>1)el.setPosition(anchor);
    }
    function sync(){
      const el=pet;if(!el||signal.aborted)return;
      if(!current.current.enabled){
        if(el.dataset.mode!=='hidden')el.hide();
        return;
      }
      bindFrame();
      const docs=child?[document,child]:[document];
      const next=current.current.page;
      const routeChanged=activePage!==next;
      const shown=(selector:string)=>docs.some(d=>Array.from(d.querySelectorAll(selector)).some(n=>n.getClientRects().length>0));
      const pwd=docs.some(d=>d.activeElement?.matches('input[type=password],input[autocomplete*=password],input[name=pin]'))||
        shown('input[type=text][autocomplete*=password],input[type=text][name=password]');
      if(privacy!==pwd){privacy=pwd;el.react(pwd?'password:focus':'password:blur',epoch);}
      const editing=docs.some(d=>d.activeElement?.matches('input,textarea,select,[contenteditable=true],[role=textbox]'));
      const loading=current.current.pending||shown('[aria-busy=true],.login-form button[type=submit]:disabled');
      if(loading!==busy){busy=loading;el.setBusy(busy,epoch);}
      pause('modal',shown('dialog[open],[role=dialog]:not([aria-hidden=true]),[aria-modal=true]'));
      pause('user',document.hidden||privacy||editing||busy);
      const hidden=pauses.size>0;
      const resumed=el.hidden&&!hidden;
      if(resumed&&el.dataset.mode==='hidden')el.restore();
      else if(el.hidden!==hidden)el.hidden=hidden;
      if(routeChanged){
        const firstPage=!activePage||activePage==='login'||activePage==='register';
        if(activePage)el.closeCompanion({quiet:false});
        activePage=next;placePending=true;
        const key=context(role,next);
        // Keep the landing page quiet even when the user previously expanded the pet.
        const quiet=firstPage||['home','projects','project','login','register','live-chat','live-chat-full','reverse-auction'].includes(next);
        el.setStoryEnabled(!quiet);
        el.setPage(key,{epoch,announce:!quiet&&key!=='dashboard'&&key!=='login'});
      }
      if(hidden)return;
      const h=window.visualViewport?.height??innerHeight;
      // The component already adds an 8px margin above the pet.
      const header=next==='home'?document.querySelector('header'):null;
      const topInset=Math.min(68,h*.12,header?Math.max(0,header.offsetHeight-8):68);
      const inset=topInset+'px';
      const resized=el.style.getPropertyValue('--pet-top-inset')!==inset;
      if(resized)el.style.setProperty('--pet-top-inset',inset);
      if(resumed||resized){
        placePending=true;
        if(!preferred)el.setPosition([1,1]);
      }
      if(!el.matches(':active')&&!el.shadowRoot?.querySelector('.character[aria-expanded=true]'))position(el,docs,topInset);
    }
    // The menu guide can still request the same module immediately.
    const mount=()=>import('./sicepat-pet.js').then(()=>{
      if(signal.aborted)return;
      const el=pet=document.createElement('sicepat-pet') as Pet;
      el.setAttribute('size','small');el.classList.add('no-print');
      el.style.setProperty('--pet-z-index','25');
      document.body.append(el);
      if(!el.setSession(role==='guest'?{status:'guest'}:{status:'authenticated',role}))throw Error('Invalid companion context');
      epoch=el.info().sessionEpoch;
      const root=el.shadowRoot!;
      root.querySelector('.panel')?.setAttribute('aria-label','Si Gesit');
      const style=document.createElement('style');
      style.textContent=':host([data-size=small]){font:400 var(--spm-ui-size)/1.5 var(--spm-ui-font)} :host([data-size=small][data-mode=expanded]){width:clamp(76px, min(24vw, 19dvh), 144px)} :host([data-size=small]) .stage{height:clamp(70px,min(28vw,21dvh),162px)!important} .reduce{position:absolute;right:0;top:0;width:26px;height:26px;z-index:1;background:#fff;color:#94152c;box-shadow:0 1px 5px #0002;border:1px solid #e3d6d9;border-radius:50%;font:600 17px/1 system-ui;pointer-events:auto;padding:0} @media print{:host{display:none!important}}';
      style.textContent+=':host([data-size=small]) :is(.bubble,.bubble-note,.companion-head,.companion-head .companion-context,.companion-controls button){font-family:var(--spm-ui-font);font-size:var(--spm-ui-size);letter-spacing:normal}';
      root.append(style);
      const reduce=document.createElement('button');
      reduce.className='reduce';reduce.type='button';reduce.textContent='−';reduce.title='Kecilkan Si Gesit';
      reduce.setAttribute('aria-label',reduce.title);
      reduce.addEventListener('click',()=>setEnabled(false),{signal});
      root.querySelector('.panel')?.append(reduce);
      el.addEventListener('pet-position-change',event=>{
        const anchor=(event as CustomEvent<{anchor?:unknown}>).detail?.anchor;
        if(validAnchor(anchor))remember(anchor);
      },{signal});
      // The component handles Home before the event reaches the host.
      el.addEventListener('keydown',event=>{
        if(event.key==='Home'&&event.defaultPrevented)remember(null);
      },{signal});
      listen(document,signal);observe(document);
      const relayout=()=>{placePending=true;queue()};
      // Wait for the dashboard sidebar and its spacer to settle after navigation.
      document.addEventListener('transitionend',event=>{
        if(event.propertyName==='width'&&event.target instanceof HTMLElement&&
           event.target.matches('aside,aside + div'))relayout();
      },{signal});
      window.addEventListener('resize',relayout,{signal});window.addEventListener('pageshow',relayout,{signal});
      window.visualViewport?.addEventListener('resize',relayout,{signal});
      update.current=sync;
      sync();
    }).catch(()=>{if(!signal.aborted){stop();setFailed(true)}});
    let paint=0,idle=0,timer=0;
    const start=()=>{if(!signal.aborted)void mount()};
    paint=requestAnimationFrame(()=>{paint=requestAnimationFrame(()=>{
      if(typeof window.requestIdleCallback==='function')idle=window.requestIdleCallback(start,{timeout:1200});
      else timer=window.setTimeout(start,120);
    })});
    return ()=>{
      cancelAnimationFrame(paint);
      if(idle)window.cancelIdleCallback?.(idle);
      window.clearTimeout(timer);
      stop();
    };
  },[role,storageKey,attempt,setEnabled]);
  if(!failed||!enabled)return null;
  return <button type="button" className="fixed bottom-3 right-3 z-20 rounded-full border bg-white p-2 text-sm text-red-800" onClick={()=>{setFailed(false);setAttempt(n=>n+1)}}>Muat ulang Si Gesit</button>;
}
