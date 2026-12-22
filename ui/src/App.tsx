import {CaptchaContext} from './components/GoogleCaptcha';
import FeatureView from './components/FeatureView';
import { Component, type ReactNode, lazy, Suspense, useMemo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import PortalPet from './components/DashboardPet';
import LoginPage from './components/LoginPage';
import PublicHomePage from './components/PublicHomePage';
import AppSidebar from './components/AppSidebar';
import {reloadAfterSignIn, takeLoginGuide} from './loginGuide';
import {MenuGuide} from './components/navigation/MenuGuide';
import {watchSessionExpiry} from './sessionExpiry';
import {useAuctionBadge} from './auctionBadge';
import {publishAgentAvailability,useNativeNotifications} from './nativeNotifications';
import {setBadgeAccount} from './unread';
import type {PageRoute, ProcurementMember, VendorContact} from './types/chat';

const Catalog=lazy(()=>import('./components/Catalog'));
const TimelineView=lazy(()=>import('./components/TimelineView'));
const SavingPage=lazy(()=>import('./components/SavingPage'));
const TopikReal=lazy(()=>import('./components/TopikReal'));
const ReverseAuctionReal=lazy(()=>import('./components/ReverseAuctionReal'));
const DashboardPage=lazy(()=>import('./components/DashboardPage'));
const LiveChatReal=lazy(()=>import('./components/LiveChatReal'));

// A previous tab may request a chunk from an older release. Never reload
// automatically or repeat a form submission if a screen cannot be loaded.
class ScreenBoundary extends Component<{page:PageRoute; children:ReactNode}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidUpdate(previous:Readonly<{page:PageRoute;children:ReactNode}>){
    if(this.state.failed&&previous.page!==this.props.page)this.setState({failed:false});
  }
  render(){
    if(!this.state.failed)return this.props.children;
    return <main className="p-4">
      <p role="alert">Halaman ini belum berhasil dibuka. Periksa koneksi Anda.</p>
      <button className="mt-2 rounded bg-slate-900 px-4 py-2 text-white" type="button" onClick={()=>location.reload()}>Muat ulang halaman</button>
    </main>;
  }
}

type Person = {id:string;name:string;role:'vendor'|'procurement'|'admin';online?:number};
async function api(path:string, data?:unknown, signal?:AbortSignal) {
  const response=await fetch('/api/'+path, data===undefined ? {signal} : {
    method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const result=await response.json();
  if(!response.ok) throw Error(result.error || 'Permintaan gagal');
  return result;
}
function readRoute():PageRoute {
  const value=location.hash.replace(/^#\/?/,'').split(/[/?]/)[0];
  const mapped:Record<string,string>={auction:'reverse-auction',livechat:'live-chat','change-password':'login'};
  return (mapped[value] || value || 'home') as PageRoute;
}
function isDashboardRoute(page:PageRoute):page is 'login'|'dashboard'|'vendor'|'barang'|'alamat'{
  return page==='login'||page==='dashboard'||page==='vendor'||page==='barang'||page==='alamat';
}
export default function App() {
  const [people,setPeople]=useState<Person[]>([]);
  const [person,setPerson]=useState<Person|null>(null);
  // Each account starts in light mode. Only an explicit choice for this account
  // may override it, including a change made inside the notifications frame.
  useLayoutEffect(()=>{
    const key=person?.id ? 'vdp-theme:v2:'+person.id : null;
    function sync(){
      let dark=false;
      try{dark=!!key && localStorage.getItem(key)==='dark';}catch{ /* Light is the fallback. */ }
      document.documentElement.dataset.portalTheme=dark?'dark':'light';
    }
    function changed(e:StorageEvent){if(e.key===key || e.key===null)sync();}
    sync();
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[person?.id]);
  const [agentPresence,setAgentPresence]=useState<{accountId:string;vendors:Record<string,number>}|null>(null);
  const [guideOpen,setGuideOpen]=useState(false);
  const [restricted,setRestricted]=useState(false);
  const [captcha,setCaptcha]=useState({captchaSiteKey:'',localChallenge:false});
  const cancelExpiry=useRef<(() => void) | undefined>(undefined);
  const [sessionAttempt,setSessionAttempt]=useState(0);
  const [sessionFailed,setSessionFailed]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const [page,setPage]=useState<PageRoute>(readRoute());
  useEffect(()=>{
    let current=true;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),20000);
    api('session',undefined,controller.signal).then(session=>{
      if(!current)return;
      setCaptcha({captchaSiteKey:session.captchaSiteKey || '',localChallenge:session.localChallenge===true});
      if(session.user || session.passwordChangeRequired) cancelExpiry.current=watchSessionExpiry(session);
      setGuideOpen(takeLoginGuide() && !!session.user && !session.passwordChangeRequired);
      setPerson(session.user || null);
      setRestricted(Boolean(session.passwordChangeRequired));
      setReady(true);
    }).catch(()=>{if(current)setSessionFailed(true)}).finally(()=>window.clearTimeout(timeout));
    return ()=>{current=false;window.clearTimeout(timeout);controller.abort();cancelExpiry.current?.()};
  },[sessionAttempt]);
  useEffect(()=>{
    if(!person || restricted || page!=='live-chat')return;
    let current=true;
    let loading=false;
    const refresh=async()=>{
      if(document.hidden || loading)return;
      loading=true;
      try{
        const data=await api('directory');
        if(current)setPeople(data.people || []);
      }catch{/* Keep the last available directory on a temporary network error. */}
      finally{loading=false;}
    };
    void refresh();
    const timer=person.role==='vendor' ? window.setInterval(refresh,30000) : undefined;
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      current=false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[person?.id,restricted,page]);
  useEffect(()=>{
    if(!person || restricted || person.role==='vendor')return;
    const controller=new AbortController();
    let pending=false;
    const beat=async()=>{
      if(document.hidden || pending)return;
      pending=true;
      const start=Date.now();
      try{
        const response=await fetch('/api/admin/live-chat/availability',{method:'PATCH',signal:controller.signal});
        if(!response.ok)return;
        const data=await response.json() as {serverTime:number;vendors:{id:string;expiresAt:number}[]};
        if(!controller.signal.aborted && Array.isArray(data.vendors)){
          publishAgentAvailability(person.id,data,start);
          setAgentPresence({accountId:person.id,vendors:Object.fromEntries(data.vendors.map(v=>[v.id,start+v.expiresAt-data.serverTime]))});
        }
      }catch{/* Existing presence indicators expire if the request fails. */}
      finally{pending=false;}
    };
    void beat();
    const timer=window.setInterval(beat,45_000);
    document.addEventListener('visibilitychange',beat);
    return ()=>{
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',beat);
    };
  },[person?.id,restricted]);
  useEffect(()=>{setBadgeAccount(person?.id||'')},[person?.id]);
  const nativePage=['live-chat','workspace','reverse-auction','home','dashboard','vendor','barang','alamat'].includes(page) && !location.search.includes('view=conversation') && !/^#\/(?:livechat|live-chat)\//.test(location.hash);
  useEffect(()=>{
    if (!nativePage || person?.role !== 'vendor' || restricted) return;
    const report = () => {
      if (document.visibilityState === 'visible') {
        void fetch('/api/presence?count=0', {method:'PATCH'}).catch(()=>{});
      }
    };
    report();
    const timer = window.setInterval(report, 25000);
    document.addEventListener('visibilitychange', report);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', report);
    };
  }, [nativePage, person?.id, person?.role, restricted]);
  // Reuse verified viewer data from the portal's existing badge/list requests.
  // No pet-specific network request, even on tab changes. Expire locally if polling stalls.
  const [petSession,setPetSession]=useState<'verified'|'pending'|'guest'>('verified');
  const verification=useRef(0);
  const expiry=useRef(0);
  const watchSession=useCallback(()=>{
    window.clearTimeout(expiry.current);
    expiry.current=window.setTimeout(()=>{
      verification.current++;
      setPetSession('guest');
    },120_000);
  },[]);
  const petActive=import.meta.env.VITE_SI_GESIT==='1'&&!!person&&!restricted;
  useEffect(()=>{
    if(!petActive)return;
    const suspend=()=>{
      verification.current++;
      setPetSession(state=>state==='guest'?'guest':'pending');
      watchSession();
    };
    const visibility=()=>{if(document.hidden)suspend()};
    if(document.hidden)suspend();else watchSession();
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',suspend);
    return ()=>{
      verification.current++;
      window.clearTimeout(expiry.current);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',suspend);
    };
  },[petActive,person,watchSession]);
  const beginViewerCheck=useCallback(()=>{
    const ticket=++verification.current;
    return (id?:string,role?:string)=>{
      if(ticket!==verification.current||document.hidden)return;
      const matches=!!person&&!!id&&id===person.id&&role===person.role;
      setPetSession(matches?'verified':'guest');
      if(matches)watchSession();
    };
  },[person,watchSession]);
  const observeViewer=petActive?beginViewerCheck:undefined;
  useAuctionBadge(restricted ? undefined : person?.id, page, observeViewer);
  // Badge unread (chat & topik) harus tetap hidup di SEMUA halaman portal yang sudah login —
  // termasuk halaman iframe legacy (Update/Project/dll) — kecuali tampilan percakapan legacy.
  const badgeScope=!location.search.includes('view=conversation') && !/^#\/(?:livechat|live-chat)\//.test(location.hash);
  useNativeNotifications(badgeScope&&!restricted?person?.id:undefined,Boolean(person && person.role!=='vendor'));
  useEffect(()=>{
    const update=()=>{
      const retired=/^#\/(faq|team|custom-[1-4])(?:[/?]|$)/.exec(location.hash);
      if(retired){
        const destination=retired[1]==='custom-1'?'reverse-auction':retired[1]==='team'?'timeline':'';
        history.replaceState(null,'',location.pathname+'#/'+destination);
      }
      setPage(readRoute());
    };
    update();
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);
  useEffect(()=>{
    if(!person || restricted || page!=='login') return;
    const topic=/^#\/(?:login|change-password)\/topic\/([\w-]{1,100})\/([\w-]{1,100})$/.exec(location.hash);
    const defaultPage = person.role === 'vendor' ? '#/reverse-auction' : '#/dashboard';
    const destination=topic ? '#/workspace/'+topic[2] : location.hash==='#/login/support' ? '#/live-chat' : defaultPage;
    location.replace(destination);
  },[person,restricted,page]);
  const {vendors,procurementMembers}=useMemo(()=>{
    const rows=people.map(p=>({...p,initials:p.name.split(' ').map(w=>w[0]).slice(0,2).join(''),avatarUrl:'',email:'',phone:'',colorClass:'bg-[#cff4fc] text-[#087990]' as const,online:Boolean(p.online),muted:false,fav:false}));
    const vendors:VendorContact[]=rows.filter(p=>p.role==='vendor').map(p=>({...p,company:p.name,baseTime:'',baseUnread:0,basePreview:'',assignedProcurementId:'',defaultMessages:[]}));
    const procurementMembers:ProcurementMember[]=rows.filter(p=>p.role==='procurement').map(p=>({...p,title:'Procurement',section:'Tim Procurement'}));
    return {vendors,procurementMembers};
  },[people]);
  // Start with a fresh session even when the credential response included a user.
  function verifyAfterLogin(){
    history.replaceState({...history.state,showLoginGuide:true},'');
    cancelExpiry.current?.();
    setSessionFailed(false);setReady(false);setGuideOpen(false);setError('');
    setPerson(null);setPeople([]);setAgentPresence(null);setRestricted(false);
    setPetSession('verified');
    setSessionAttempt(n=>n+1);
  }
  async function logout(destination:'home'|'login'='home'){
    try {await api('logout',{});cancelExpiry.current?.();setGuideOpen(false);setPerson(null);setPeople([]);setRestricted(false);location.hash=destination==='home'?'/':'/login';setPage(destination);setError('');}catch(e){setError(String(e));}
  }
  function navigate(next:PageRoute){
    if(person && next==='login'){void logout('login');return;}
    location.hash='/'+next;
    setPage(next);
  }
  const renderRoute=()=>{
  const notice=error && <p role="alert" className="p-3 text-red-800">{error}</p>;
  if(!ready&&!sessionFailed&&page==='home')return <PublicHomePage signedIn={false} pending/>;
  if(!ready)return sessionFailed ? <main className="p-4">
    <p role="alert">Sesi belum berhasil diperiksa. Periksa koneksi Anda lalu coba lagi.</p>
    <button type="button" className="mt-2 rounded bg-slate-900 px-4 py-2 text-white" onClick={()=>{setSessionFailed(false);setSessionAttempt(n=>n+1)}}>Coba lagi</button>
  </main> : <p role="status">Memuat portal…</p>;
  if(restricted)return <>{notice}<CaptchaContext.Provider value={captcha}><LoginPage onAuthenticated={verifyAfterLogin} passwordChangeRequired/></CaptchaContext.Provider></>;
  if(page==='home')return <>{notice}<PublicHomePage signedIn={Boolean(person)}/></>;
  if(!person){
    if(['register','projects','project'].includes(page))return <div className="min-h-dvh bg-[#f8f9fa]"><nav className="flex items-center justify-between px-4 py-2 text-[#a91d32] font-semibold"><a href="#/">← Halaman utama</a><a href="#/login">Masuk ke portal</a></nav><FeatureView page={page} onRegistered={()=>reloadAfterSignIn('#/login')}/></div>;
    return <>{notice}<CaptchaContext.Provider value={captcha}><LoginPage onAuthenticated={verifyAfterLogin} passwordChangeRequired={false}/></CaptchaContext.Provider></>;
  }
  if(page==='login')return <p role="status">Memuat portal…</p>;
  if(new URLSearchParams(location.search).get('view')==='conversation' || /^#\/(?:livechat|live-chat)\/.+/.test(location.hash))return <FeatureView page={page}/>;
  const roleRestricted=(person.role!=='admin' && page==='categories') || (page==='saving' && person.role!=='admin' && person.role!=='procurement') || (person.role==='vendor' && ['users','announcement','vendor','barang','alamat'].includes(page));
  const common={userName:person.name,userRoleLabel:person.role==='admin'?'Super Admin':person.role,portalRole:person.role,simulationRole:person.role==='admin'?'procurement' as const:person.role,
    activeVendorId:person.role==='vendor'?person.id:(vendors[0]?.id||''), activeProcurementId:person.role==='procurement'?person.id:(procurementMembers[0]?.id||''),
    vendors,procurementMembers,purchaseOrders:[],auctions:[],onNavigate:navigate,onSignOut:logout};
  const content=()=>{
  if(roleRestricted)return <div className="min-h-dvh flex flex-col min-[993px]:flex-row"><AppSidebar {...common} activePage={page}/><main className="p-6"><h1>Akses terbatas</h1><a href="#/timeline">Kembali ke Update</a></main></div>;
  if((page==='vendor'||page==='barang'||page==='alamat')&&person.role!=='vendor')return <Catalog key={page+person.id} kind={page} common={common}/>;
  if(isDashboardRoute(page))return <>{notice}<DashboardPage key={person.id} {...common} poScope={person.id}/></>;
  if(page==='live-chat')return <>{notice}<LiveChatReal key={person.id} person={person} vendorPresence={agentPresence?.accountId===person.id?agentPresence.vendors:undefined} directoryVendors={vendors} procurementMembers={procurementMembers} onNavigate={navigate} onSignOut={logout}/></>;
  if(page==='reverse-auction')return <>{notice}<ReverseAuctionReal key={person.id} beginViewerCheck={observeViewer} person={person} vendors={vendors} procurementMembers={procurementMembers} onNavigate={navigate} onSignOut={logout}/></>;
  if(page==='saving')return <div className="flex h-dvh overflow-hidden flex-col min-[993px]:flex-row bg-[#f8f9fa]">
    <AppSidebar {...common} activePage="saving"/>
    <main className="flex-1 min-w-0 min-h-0 overflow-auto">{notice}<SavingPage key={person.id}/></main>
  </div>;
  if(page==='timeline')return <div className="flex h-dvh overflow-hidden flex-col min-[993px]:flex-row bg-[#f8f9fa]">
    <AppSidebar {...common} activePage="timeline"/>
    <main className="flex min-w-0 min-h-0 flex-1 flex-col">{notice}<TimelineView/></main>
  </div>;
  if(page==='workspace')return <>{notice}<TopikReal key={person.id} person={person} vendors={vendors} procurementMembers={procurementMembers} onNavigate={navigate} onSignOut={logout}/></>;
  return <div className="min-h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row"><AppSidebar {...common} activePage={page==='workspace-full'?'workspace':page==='live-chat-full'?'live-chat':page}/><main className="stage-workspace flex-1 min-w-0">{notice}
    <FeatureView key={person.id+':'+page} page={page}
      onOpenLiveChat={page==='notifications' && person.role==='vendor' ? ()=>navigate('live-chat') : undefined}/>
  </main></div>;
  };
  return <MenuGuide key={person.id} open={guideOpen} setOpen={setGuideOpen}>{content()}</MenuGuide>;
  };
  const verified=ready&&!restricted&&petSession!=='guest'?person:null;
  return <><ScreenBoundary page={page}><Suspense fallback={<p role="status">Memuat portal…</p>}>{renderRoute()}</Suspense></ScreenBoundary>
    {ready&&import.meta.env.VITE_SI_GESIT==='1'&&
      <PortalPet page={restricted?'login':page} accountId={verified?.id} role={verified?.role}
        pending={Boolean(person&&!restricted&&petSession==='pending')}/>}
  </>;
}
