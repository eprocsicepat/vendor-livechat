const $ = (s, root=document) => root.querySelector(s);
const conversationWindow = new URLSearchParams(location.search).get("view")==="conversation";
function conversationWindowURL(hash){
  const url=new URL("/",location.href);
  url.searchParams.set("view","conversation");
  url.hash=hash;
  return url.href;
}
function openConversationWindow(hash){
  if(!/^#\/(?:chat\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+|livechat(?:\/[A-Za-z0-9_-]+)?)$/.test(hash))return;
  const {availWidth,availHeight,availLeft=0,availTop=0}=window.screen;
  window.open(conversationWindowURL(hash),"_blank",`popup=yes,width=${availWidth},height=${availHeight},left=${availLeft},top=${availTop},resizable=yes,scrollbars=yes,noopener,noreferrer`);
}
function conversationWindowButton(hash){
  return conversationWindow?"":`<button type="button" class="btn btn-ghost btn-small" data-action="conversation-window" data-destination="${esc(hash)}" title="Buka di jendela baru" aria-label="Buka di jendela baru">${actionIcon("popout")}</button>`;
}
function conversationUnavailableView(){
  return `<section class="card empty"><strong>Percakapan tidak tersedia</strong><p>${esc(state.conversationError||"Buka jendela ini dari topik atau percakapan yang ingin Anda lihat.")}</p><button type="button" class="btn btn-ghost" data-action="close-window">Tutup jendela</button></section>`;
}
function showConversationUnavailable(message){
  closeSocket();closeSupportAdmin();
  state.conversationError=message;state.page="conversation-unavailable";
  state.context=null;state.topic=null;state.messages=[];state.supportSelected=null;state.supportMessages=[];
  render();
}
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const timeFormatter = new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"});
const fmtTime = (ts) => timeFormatter.format(ts);
const fmtLogin = new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"});
const dayFormatter = new Intl.DateTimeFormat("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Jakarta"});
const fmtDay = (ts) => dayFormatter.format(ts);
const jakartaClock = new Intl.DateTimeFormat("en-GB",{
  timeZone:"Asia/Jakarta",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",
});
const fmtSize = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(1)} MB`;
const initials = (name) => String(name || "?").split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
const actionIcon = (name) => {
  const paths = {
    edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:'<path d="m3 3 18 18"/><path d="M10.6 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.1 3.2M6.6 6.6C3.6 8.6 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.1-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    pin:'<path d="m14 4 6 6-3 1-4 4-1 5-3-3-5 1 4-4 1-3Z"/><path d="m5 19-2 2"/>',
    pinOff:'<path d="m3 3 18 18"/><path d="m14 4 6 6-3 1-2 2M12 16l-3-3-1 1-4 4 5-1 3 3Z"/><path d="m5 19-2 2"/>',
    close:'<circle cx="12" cy="12" r="9"/><path d="m6.5 17.5 11-11"/>',
    reopen:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    trash:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/>',
    key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M15 8l2 2M17 6l2 2"/>',
    folderOpen:'<path d="M3 17V6a2 2 0 0 1 2-2h5l2 3h6a2 2 0 0 1 2 2"/><path d="m3 18 3-7h16l-3 8a1 1 0 0 1-1 .7H5a2 2 0 0 1-2-1.7Z"/>',
    archive:'<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9m-10 4h6"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    popout:'<path d="M14 3h7v7M21 3l-9 9"/><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
    home:'<rect x="3" y="6" width="18" height="15" rx="3"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 11c5 3 13 3 18 0M10 13h4"/>',
    workspace:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 8h10M7 12h10M7 16h6"/>',
    timeline:'<path d="M4 19V5m0 14h16"/><path d="m6 15 4-5 3 2 5-7"/><circle cx="6" cy="15" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="13" cy="12" r="1"/><circle cx="18" cy="5" r="1"/>',
    team:'<circle cx="9" cy="8" r="3"/><circle cx="18" cy="9" r="2"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 15a5 5 0 0 1 5 5"/>',
    faq:'<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.7 2.7 0 1 1 4.2 2.2c-1.1.7-1.5 1.3-1.5 2.3M12 16.5h.01"/>',
    livechat:'<path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-6 4V5a1 1 0 0 1 1-1Z"/><path d="M7 9h10M7 13h6"/>',
    users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5v1"/>',
    categories:'<path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    "edit-announcement":'<path d="m3 10 3-1h4l9-5v15l-9-5H6l-3-1Zm4 4 1 6h3l-1-6"/>',
    login:'<path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M3 12h12m-5-5 5 5-5 5"/>',
    logout:'<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M9 12h12m-5-5 5 5-5 5"/>',
    register:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M18 7v6m-3-3h6"/>'
  };
  return '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || "") + '</svg>';
};
const state = {user:null,needsSetup:false,projects:[],users:[],project:null,topics:[],topic:null,messages:[],page:"projects",socket:null,socketTopic:null,reconnect:null,socketPing:null,wsState:"offline",selectedFiles:[],replyTo:null,search:"",publishFileId:null};
Object.assign(state, {page:"home", selectedUsers:new Set(), userSearch:"", supplierFilter:"all", searchResults:null, passwordChangeRequired:false,
  categories:[],workspaceTopics:[],topicUnreadCount:0,supportInbox:[],supportUnanswered:[],supportHistory:[],supportTab:"unanswered",supportSearch:"",supportTabCounts:{unanswered:0,open:0,history:0},supportServerTimeOffset:0,supportAgents:[],supportSelected:null,supportMessages:[],agentStatus:"offline",supportAwaitingCount:0,vendorTotal:0,vendorProfile:null});
let passwordChangePending=false;
const supportState = {open:false,minimized:false,conversation:null,messages:[],socket:null,socketId:null,ping:null,reconnect:null,adminSocket:null,adminPing:null,adminReconnect:null,adminPoll:null,adminHeartbeat:null,unread:0,loaded:false,loading:false};
const isProc = () => !!state.user && ["procurement","admin"].includes(state.user.role);
const REGISTRATION_CONSENT_VERSION = "2026-11-15-final-2";
let supportSelection = 0;
let vendorPresencePending = false;
let vendorChatStarting = false;
let vendorSupportRefresh = 0;
let agentAvailabilityPending = false;
let supportInboxRefresh = 0;
let presenceRequest;
let presenceViewer;
let presenceLastRefresh = 0;
let supportAdminRequest = null;
let supportAdminQueued = false;
let supportAdminTimer = null;
let supportAdminLastRefresh = 0;
let supportAdminRetryDelay = 1000;
let vendorSupportRequest = null;
let vendorSupportQueued = false;
let vendorSupportTimer = null;
let vendorSupportRetryDelay = 1000;
let topicRetryDelay = 1000;
let supportLoadedRevision = "";
const networkAvailable = () => navigator.onLine !== false;
const retryDelay = delay => Math.round(delay * (0.8 + Math.random() * 0.4));

async function refreshPortalPresence(force=false){
  const viewer=state.user;
  // Only vendors and Procurement renew portal presence from a standalone window.
  if(conversationWindow&&!(viewer&&["vendor","procurement"].includes(viewer.role)))return;
  if(!networkAvailable()||(!viewer&&document.hidden)||presenceRequest?.viewer===viewer)return;
  if(force!==true&&presenceViewer===viewer&&Date.now()-presenceLastRefresh<(viewer?30000:60000))return;
  presenceViewer=viewer;
  presenceLastRefresh=Date.now();
  const request=presenceRequest={viewer};
  const method=viewer&&["vendor","procurement"].includes(viewer.role)?"PATCH":"GET";
  try{
    const readPresence=async()=>{
      const presenceAt=Date.now();
      const {online}=await api("/api/presence",{method,signal:AbortSignal.timeout(10000)});
      return {online,presenceAt};
    };
    const data=viewer?await pooledAccountRequest("presence",viewer,30000,readPresence):await readPresence();
    if(!data||presenceRequest!==request||state.user!==viewer)return;
    presenceLastRefresh=data.presenceAt;
    const el=$("#portal-online-count");
    const label=`${Number(data.online||0)} Online`;
    if(el&&el.textContent!==label)el.textContent=label;
    if(viewer)sessionWindowChannel?.postMessage({presenceUserId:viewer.id,presenceAt:data.presenceAt,online:data.online,poolGeneration:sessionPoolGeneration()});
  }catch{} finally{
    if(presenceRequest===request)presenceRequest=null;
  }
}

function applyTheme(theme){
  document.documentElement.dataset.theme=theme;
  $('meta[name="theme-color"]')?.setAttribute("content",theme==="light"?"#fffafa":"#080d1b");
  const label=$("#portal-theme-label");
  const icon=$("#portal-theme-icon");
  if(label)label.textContent=theme==="light"?"Mode gelap":"Mode terang";
  if(icon)icon.textContent=theme==="light"?"☾":"☀";
  const headerToggle=$("#crystal-header-theme");
  if(headerToggle){
    const nextLabel=theme==="light"?"Mode gelap":"Mode terang";
    headerToggle.textContent=theme==="light"?"☾":"☀";
    headerToggle.setAttribute("aria-label",nextLabel);
    headerToggle.title=nextLabel;
  }
  const timelineFrame=$("#timeline-frame");
  timelineFrame?.contentWindow?.postMessage({type:"portal-theme",theme},location.origin);
}

// Use the same per-account key as the parent portal. Ignore the old shared preference.
function themeKey(){
  return state.user?.id ? "vdp-theme:v2:"+state.user.id : null;
}
function syncAccountTheme(){
  const key=themeKey();
  let dark=false;
  try{dark=!!key&&localStorage.getItem(key)==="dark"}catch{}
  applyTheme(dark?"dark":"light");
}
window.addEventListener("storage",event=>{
  if(event.key===null||event.key===themeKey())syncAccountTheme();
});

function toggleTheme(){
  const next=document.documentElement.dataset.theme==="light"?"dark":"light";
  applyTheme(next);
  const key=themeKey();
  try{if(key)localStorage.setItem(key,next)}catch{}
}

const announcementBar=$("#portal-announcement");
const announcementViewport=$(".announcement-viewport",announcementBar);
const announcementTrack=$(".announcement-track",announcementBar);
const announcementText=$("#portal-announcement-text");
const announcementCopy=$("#portal-announcement-copy");
const announcementMotion=$("#portal-announcement-motion");
const announcementEditor=$("#announcement-editor");
const announcementPreference=window.matchMedia("(prefers-reduced-motion: reduce)");
let announcementPaused;
let announcementRevision=0;
let announcementRefreshPending=false;
let announcementRefreshQueued=false;
let announcementLastSuccess=-Infinity;

function setAnnouncementText(text){
  if(typeof text!=="string"||!text.trim())return;
  if(announcementText.textContent!==text)announcementText.textContent=text;
  if(announcementCopy.textContent!==text)announcementCopy.textContent=text;
}

function syncAnnouncementMotion(){
  const paused=announcementPaused??announcementPreference.matches;
  announcementBar.dataset.paused=String(paused);
  announcementMotion.textContent=paused?"Putar":"Jeda";
  announcementMotion.setAttribute("aria-label",paused?"Putar teks pengumuman":"Jeda teks pengumuman");
}

function syncAnnouncementLayout(){
  const paused=announcementBar.dataset.paused==="true";
  const canScroll=paused&&announcementViewport.scrollHeight>announcementViewport.clientHeight;
  announcementViewport.tabIndex=canScroll?0:-1;
  if(!paused){
    const distance=announcementTrack.scrollWidth/2;
    const duration=Math.max(26,distance/40);
    announcementTrack.style.setProperty("--announcement-duration",`${duration}s`);
  }
}

let firstAnnouncement;
function initAnnouncement(){
  try{
    const saved=localStorage.getItem("vdp-announcement-paused");
    if(saved!==null)announcementPaused=saved==="true";
  }catch{}
  setAnnouncementText(announcementText.textContent);
  syncAnnouncementMotion();
  const layoutObserver=new ResizeObserver(syncAnnouncementLayout);
  layoutObserver.observe(announcementTrack);
  layoutObserver.observe(announcementViewport);
  announcementMotion.hidden=false;
  announcementMotion.addEventListener("click",()=>{
    announcementPaused=announcementBar.dataset.paused!=="true";
    syncAnnouncementMotion();
    try{localStorage.setItem("vdp-announcement-paused",String(announcementPaused))}catch{}
  });
  announcementPreference.addEventListener("change",syncAnnouncementMotion);
  announcementEditor.addEventListener("keydown",event=>{
    if(event.key==="Escape")event.stopPropagation();
  });
  announcementEditor.addEventListener("close",()=>{
    const trigger=desktopNavigation.matches?$('#portal-sidebar [data-action="edit-announcement"]'):$("#portal-menu-toggle");
    if(document.activeElement===document.body)trigger?.focus({preventScroll:true});
  });
  firstAnnouncement=refreshAnnouncement();
}

async function refreshAnnouncement(invalidated=false){
  if(conversationWindow)return;
  if(invalidated)announcementLastSuccess=-Infinity;
  if(announcementRefreshPending){
    announcementRefreshQueued ||= invalidated;
    return;
  }
  if(document.hidden||!networkAvailable())return;
  if(!invalidated&&Date.now()-announcementLastSuccess<10000)return;
  announcementRefreshPending=true;
  const revision=announcementRevision;
  try{
    const data=await api("/api/announcement",{signal:AbortSignal.timeout(10000)});
    if(revision===announcementRevision){
      setAnnouncementText(data?.text);
      if(!announcementRefreshQueued)announcementLastSuccess=Date.now();
    }
  }catch{/* Keep the last known announcement when the service is unavailable. */}
  finally{
    announcementRefreshPending=false;
    if(announcementRefreshQueued){
      announcementRefreshQueued=false;
      void refreshAnnouncement(true);
    }
  }
}

function editAnnouncement(){
  if(!isProc()||state.passwordChangeRequired||announcementEditor.open)return;
  $("#announcement-input").value=announcementText.textContent;
  $("#announcement-error").textContent="";
  announcementEditor.showModal();
}

async function saveAnnouncement(form){
  if(!isProc()||state.passwordChangeRequired)return;
  const submit=$("button[type='submit']",form);
  if(submit.disabled)return;
  const input=$("#announcement-input");
  const error=$("#announcement-error");
  const text=input.value.trim();
  if(!text||input.value.length>input.maxLength||/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(input.value)){
    error.textContent=`Tulis pengumuman dalam satu baris dengan maksimal ${input.maxLength.toLocaleString("id-ID")} karakter.`;
    input.focus();
    return;
  }
  error.textContent="";
  submit.disabled=true;
  try{
    const saved=await api("/api/announcement",{method:"PATCH",body:{text}});
    announcementRevision++;
    setAnnouncementText(saved?.text);
    announcementEditor.close();
    toast("Pengumuman diperbarui.");
    void refreshAnnouncement(true);
  }catch(failure){
    if(announcementEditor.open)error.textContent=failure.message;
    else toast(failure.message,"error");
  }finally{submit.disabled=false}
}


async function api(path, options={}) {
  const opts = {credentials:"same-origin", ...options, headers:{...(options.headers||{})}};
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== "string") {
    opts.headers["content-type"] = "application/json";
    opts.body = JSON.stringify(opts.body);
  }
  const response = await fetch(path, opts);
  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(data?.error || `Request gagal (${response.status})`);
    error.code = data?.code;
    error.status = response.status;
    throw error;
  }
  return data;
}
function toast(message,type="success") {
  const el=document.createElement("div");el.className=`toast ${type}`;el.textContent=message;
  $("#toast-stack").append(el);setTimeout(()=>el.remove(),3800);
}
function setHash(hash){
  if(hash==="#/"){
    if(location.hash)history.pushState(null,"",location.pathname+location.search);
  }else if(location.hash!==hash)history.pushState(null,"",hash);
}
const SUPPORT_LOGIN_HASH = "#/login/support";
function topicDestination(hash) {
  const match = /^#\/(?:chat|login\/topic|change-password\/topic)\/([A-Za-z0-9_-]{1,100})\/([A-Za-z0-9_-]{1,100})$/.exec(hash || "");
  return match ? `#/chat/${match[1]}/${match[2]}` : null;
}
function topicAuthHash(page, destination) {
  return destination ? destination.replace("#/chat/", `#/${page}/topic/`) : `#/${page}`;
}
function showNotificationHelp() {
  openModal("Notifikasi perangkat", "", `
    <p>Di Android atau komputer, buka portal di browser yang mendukung Web Push. Masuk, buka Menu, pilih Status Notifikasi : Tidak Aktif, lalu izinkan notifikasi.</p>
    <p>Di iPhone atau iPad dengan iOS/iPadOS 16.4 atau lebih baru, buka portal di Safari. Pilih Bagikan → Tambahkan ke Layar Utama. Buka Discussion Portal dari ikon yang ditambahkan, masuk, lalu aktifkan notifikasi dari Menu.</p>
    <p>Cuplikan pesan bisa terlihat di layar terkunci tergantung pengaturan perangkat. Suara dari perangkat mengikuti pengaturan sistem.</p>`);
}
const portalNotifications = createPortalNotifications({
  api,
  activityOnly: conversationWindow,
  activeTopic: () => {
    const topic = state.topic;
    const project = state.project;
    return state.page === "chat" && state.context && !state.passwordChangeRequired && topic && project &&
      location.hash === `#/chat/${encodeURIComponent(project.id)}/${encodeURIComponent(topic.id)}`
      ? topic.id : null;
  },
  onChange: () => portalNotifications.updateControls(),
  onHelp: showNotificationHelp,
});
let sessionActivityRequest = null;
let sessionActivityLast = 0;
let sessionExpiryTimer = null;
let sessionDeadline = 0;
let serverOffset = 0;
function sessionPoolGeneration(){
  try{return localStorage.getItem("vdp-session-pool-generation")||"initial";}catch{return null;}
}
function resetSessionRequestPool(){
  sessionActivityLast=0;
  sessionActivityRequest=null;
  try{localStorage.setItem("vdp-session-pool-generation",crypto.randomUUID());}catch{}
}
async function pooledAccountRequest(kind,user,interval,perform){
  const generation=sessionPoolGeneration();
  const current=()=>state.user===user&&sessionPoolGeneration()===generation;
  const direct=async()=>{
    if(!current())return null;
    try{const data=await perform();return current()?data:null;}
    catch(error){if(!current())return null;throw error;}
  };
  // Serializing only while a bounded request runs lets any remaining window
  // take over. Browsers without both facilities retain independent requests.
  if(typeof navigator==="undefined"||!navigator.locks?.request)return direct();
  if(generation===null)return direct();
  const key=`vdp-request-pool:${kind}:${user.id}`;
  const valid=record=>{
    const age=Date.now()-record?.at;
    return record?.userId===user.id&&record.generation===generation&&
      Number.isFinite(record.at)&&age>=0&&age<interval&&
      (kind==="activity"?record.data?.sessionExpiresAt===null || Number.isFinite(record.data?.sessionExpiresAt)&&
        record.data.sessionExpiresAt>Date.now()+serverOffset&&record.data.sessionExpiresAt<=record.at+serverOffset+86401000:
        kind==="presence"?Number.isSafeInteger(record.data?.online)&&record.data.online>=0&&
          Number.isFinite(record.data.presenceAt)&&record.data.presenceAt>=record.at&&record.data.presenceAt<=Date.now():
        kind==="availability"&&record.data?.status==="online");
  };
  let entered=false;
  try{
    return await navigator.locks.request(key,{signal:AbortSignal.timeout(3000)},async()=>{
      entered=true;
      if(!current()||sessionPoolGeneration()!==generation)return null;
      try{localStorage.setItem("vdp-session-pool-generation",generation);}catch{return direct();}
      let record;
      try{record=JSON.parse(localStorage.getItem(key));}catch{}
      if(valid(record))return record.data;
      const at=Date.now();
      const data=await perform();
      if(!current()||sessionPoolGeneration()!==generation)return null;
      record={userId:user.id,generation,at,data};
      if(valid(record)){try{localStorage.setItem(key,JSON.stringify(record));}catch{}}
      return data;
    });
  }catch(error){
    if(entered){
      if(!current()||sessionPoolGeneration()!==generation)return null;
      throw error;
    }
    return direct();
  }
}
let sessionWindowChannel = null;
try{
  sessionWindowChannel=new BroadcastChannel("vdp-session-activity");
  sessionWindowChannel.onmessage=({data})=>{
    if(data?.userId===state.user?.id&&Number.isFinite(data.expiresAt)&&data.expiresAt>Date.now()+serverOffset&&
        (data.poolGeneration===undefined||data.poolGeneration===sessionPoolGeneration()))scheduleSessionExpiry(data.expiresAt);
    if(state.user&&data?.presenceUserId===state.user.id&&Number.isFinite(data.presenceAt)&&
        (data.poolGeneration===undefined||data.poolGeneration===sessionPoolGeneration())&&
        data.presenceAt<=Date.now()+1000&&data.presenceAt>Date.now()-30000&&Number.isSafeInteger(data.online)&&data.online>=0){
      presenceViewer=state.user;presenceLastRefresh=Math.max(presenceLastRefresh,data.presenceAt);
      const count=$("#portal-online-count");
      if(count)count.textContent=`${Math.max(0,data.online)} Online`;
    }
  };
}catch{/* The existing activity timeout remains available in older browsers. */}
function scheduleSessionExpiry(deadline, serverTime) {
  clearTimeout(sessionExpiryTimer);
  if (Number.isFinite(serverTime)) serverOffset = serverTime - Date.now();
  sessionDeadline = Number.isFinite(deadline) ? deadline : 0;
  if (!sessionDeadline) return;
  checkSessionExpiry();
}
function checkSessionExpiry() {
  if (!sessionDeadline || (!state.user && !state.passwordChangeRequired)) return;
  clearTimeout(sessionExpiryTimer);
  const remaining = sessionDeadline - (Date.now() + serverOffset);
  if (remaining > 0) {
    sessionExpiryTimer = setTimeout(checkSessionExpiry, Math.min(remaining, 86400000));
    return;
  }
  // The React shell owns navigation in embedded views. Do not log out a new cookie.
  clearSessionView();
  document.documentElement.style.visibility = "hidden";
  if (window === window.top) location.replace("/#/login");
}
window.addEventListener("pageshow",checkSessionExpiry);
window.addEventListener("focus",checkSessionExpiry);
document.addEventListener("visibilitychange",checkSessionExpiry);
async function reportSessionActivity() {
  if (!state.user || sessionActivityRequest || Date.now() - sessionActivityLast < 15000) return;
  const user = state.user;
  sessionActivityLast = Date.now();
  const generation=sessionPoolGeneration();
  const request = sessionActivityRequest = pooledAccountRequest("activity",user,15000,
    ()=>api("/api/session/activity", {method:"PATCH",signal:AbortSignal.timeout(10000)}));
  try {
    const updated = await request;
    if (updated && state.user === user) {
      scheduleSessionExpiry(updated.sessionExpiresAt);
      sessionWindowChannel?.postMessage({userId:user.id,expiresAt:updated.sessionExpiresAt,poolGeneration:generation});
    }
  } catch (error) {
    if (error.status === 401 && state.user === user) {
      const destination = location.hash;
      clearSessionView(); state.loginReturn = destination; go("login", "#/login");
      toast("Sesi berakhir. Silakan masuk kembali.", "error");
    }
  } finally { if (sessionActivityRequest === request) sessionActivityRequest = null; }
}
function closeSocket(){
  clearTimeout(state.reconnect);state.reconnect=null;
  clearInterval(state.socketPing);state.socketPing=null;
  if(state.socket){state.socket.onclose=null;try{state.socket.close()}catch{}}
  state.socket=null;state.socketTopic=null;state.wsState="offline";
}
function clearSessionView(){
  resetSessionRequestPool();
  clearTimeout(sessionExpiryTimer);sessionExpiryTimer=null;sessionDeadline=0;serverOffset=0;
  clearTimeout(vendorSupportTimer);vendorSupportTimer=null;
  supportLoadedRevision="";
  closeSocket();
  closeVendorSupportSocket();
  closeSupportAdmin();
  supportSelection++;
  Object.assign(supportState,{
    open:false,minimized:false,conversation:null,messages:[],unread:0,loaded:false,loading:false,
  });
  Object.assign(state,{
    user:null,projects:[],project:null,topic:null,topics:[],messages:[],context:null,chatHistory:null,users:[],
    userSearch:"",supplierFilter:"all",search:"",searchResults:null,searchError:null,loginReturn:null,selectedFiles:[],
    replyTo:null,publishFileId:null,passwordChangeRequired:false,workspaceTopics:[],workspaceSearch:"",topicUnreadCount:0,
    supportInbox:[],supportUnanswered:[],supportHistory:[],supportTab:"unanswered",supportSearch:"",supportTabCounts:{unanswered:0,open:0,history:0},supportServerTimeOffset:0,supportAgents:[],supportSelected:null,supportMessages:[],agentStatus:"offline",supportAwaitingCount:0,
  });
  state.selectedUsers.clear();
  portalNotifications.setAccount(null);
  syncDirectorySocket();
}
function go(page, hash=null){
  if(state.passwordChangeRequired){
    page="change-password";hash=null;
    const destination=topicDestination(state.loginReturn)||topicDestination(location.hash);
    if(destination)state.loginReturn=destination;
    const passwordHash=topicAuthHash("change-password",destination);
    if(location.hash!==passwordHash)history.replaceState(null,"",passwordHash);
  }
  if(page!=="chat")closeSocket();
  closeModal();
  state.page=page;
  if(hash)setHash(hash);
  render();
  const snapshot=directoryLive.unreadSnapshot;
  const freshTotal=["home","projects","workspace"].includes(page)&&snapshot?.user===state.user&&Date.now()-snapshot.at<1000;
  if(!freshTotal)queueDirectoryRefresh(false);
}
function defaultPostLoginHash(user){
  return "#/timeline";
}
const portalMenu=$("#portal-menu");
const portalMenuToggle=$("#portal-menu-toggle");
const desktopNavigation=window.matchMedia("(min-width: 992px)");
let portalMenuMarkup="";
let sidebarHidden=false;
try{sidebarHidden=localStorage.getItem("vdp-sidebar-hidden")==="true"}catch{}

function syncMenuToggle(){
  const desktop=desktopNavigation.matches;
  const expanded=desktop?!sidebarHidden:portalMenu.open;
  document.documentElement.toggleAttribute("data-sidebar-hidden",desktop&&sidebarHidden);
  portalMenuToggle.setAttribute("aria-controls",desktop?"portal-sidebar":"portal-menu");
  if(desktop)portalMenuToggle.removeAttribute("aria-haspopup");
  else portalMenuToggle.setAttribute("aria-haspopup","dialog");
  portalMenuToggle.setAttribute("aria-expanded",String(expanded));
  const label=desktop?(expanded?"Ringkas menu":"Perluas menu"):(expanded?"Tutup menu":"Buka menu");
  portalMenuToggle.setAttribute("aria-label",label);
  portalMenuToggle.title=label;
}

function placePortalMenu(){
  const content=$("#portal-menu-content");
  const focused=document.activeElement;
  const wasInNavigation=portalMenu.contains(focused)||$("#portal-sidebar").contains(focused)||focused===portalMenuToggle;
  if(desktopNavigation.matches&&portalMenu.open)portalMenu.close();
  const host=desktopNavigation.matches?$("#sidebar-menu-slot"):$(".portal-menu-panel",portalMenu);
  host.append(content);
  syncMenuToggle();
  if(wasInNavigation){
    const target=desktopNavigation.matches&&!sidebarHidden?(content.contains(focused)?focused:content.querySelector("button")):portalMenuToggle;
    target?.focus({preventScroll:true});
  }
}
if(!conversationWindow){
  placePortalMenu();
  desktopNavigation.addEventListener("change",placePortalMenu);
}

portalMenuToggle.addEventListener("click",()=>{
  if(desktopNavigation.matches){
    sidebarHidden=!sidebarHidden;
    try{localStorage.setItem("vdp-sidebar-hidden",String(sidebarHidden))}catch{}
    syncMenuToggle();
    return;
  }
  if(portalMenu.open)return;
  portalMenu.showModal();
  syncMenuToggle();
  void portalNotifications.refreshSettings();
});
$("#portal-menu-close").addEventListener("click",()=>portalMenu.close());
portalMenu.addEventListener("click",event=>{
  if(event.target===portalMenu||event.target.closest('button[data-action]:not([data-action="theme"])'))portalMenu.close();
});
portalMenu.addEventListener("keydown",event=>{
  if(event.key==="Escape")event.stopPropagation();
});
portalMenu.addEventListener("close",syncMenuToggle);

function header(){
  if(conversationWindow)return;
  const user=state.user;
  const restricted=state.passwordChangeRequired;
  if(announcementEditor.open&&(!isProc()||restricted))announcementEditor.close();
  for(const brand of [$("#portal-brand"),$("#sidebar-brand")]){
    if(restricted){
      brand.removeAttribute("href");
      delete brand.dataset.action;
    }else{
      brand.setAttribute("href","#/");
      brand.dataset.action="homepage";
    }
  }
  $("#crystal-header-login").hidden=!!user||restricted||state.needsSetup||state.page==="login";
  const topics=["workspace","workspace","Topik"];
  const pages=[
    ...(user && (user.role==="vendor"||isProc()) ? [["auction","auction","Submit Penawaran","workspace"]] : []),
    ...(user ? [["timeline","timeline","Update"],topics] : []),
    ...(user && (user.role==="vendor"||isProc()) ? [["livechat","livechat","Live Chat"]] : []),
    ...(user?[["home","projects","Project"]]:[]),
    ...(isProc()?[["users","users","Pengguna"]]:[]),
    ...(user?.role==="admin"?[["categories","categories","Pengaturan"]]:[]),
    ...(isProc()?[["edit-announcement",null,"Pengumuman"]]:[]),
  ];
  const role=user?.role==="admin"?"Super Admin":user?.role==="procurement"?"Procurement":"Vendor";
  const currentMenuPage=({project:"projects",locked:"workspace",chat:"workspace"})[state.page]||state.page;
  const markup=`
    ${restricted?"":`<nav class="portal-menu-group" aria-label="Halaman portal">
      <span class="crystal-menu-label">Halaman</span>
      ${pages.map(([action,page,label,icon=action])=>{
        const badge = action==="workspace" ? '<span id="topic-nav-count" hidden></span>'
          : action==="livechat" ? '<span id="support-nav-count" class="support-unread" hidden></span>' : "";
        return `<button type="button" class="portal-menu-item" data-action="${action}" title="${label}" aria-label="${label}" ${currentMenuPage===page?'aria-current="page"':""} ${action==="edit-announcement"?'aria-haspopup="dialog"':""}>${actionIcon(icon)}<span class="nav-label">${label}</span>${badge}</button>`;
      }).join("")}
    </nav>`}
    <div class="portal-menu-group">
      <span class="crystal-menu-label">Akun</span>
      ${user?`
        <button type="button" class="portal-menu-profile" data-action="profile" aria-label="Buka profil akun ${esc(user.name)}"><span class="avatar ${user.role==="vendor"?"vendor":""}" aria-hidden="true">${esc(initials(user.name))}</span><span><strong>${esc(user.name)}</strong><small>${role} · Profil</small></span></button>
        <button class="portal-menu-item" type="button" data-action="logout">${actionIcon("logout")}Keluar</button>`:`
        <button class="portal-menu-item" type="button" data-action="login" ${state.page==="login"?'aria-current="page"':""}>${actionIcon("login")}Masuk</button>
        <button class="portal-menu-item" type="button" data-action="register" ${state.page==="register"?'aria-current="page"':""}>${actionIcon("register")}Daftar Vendor</button>`}
    </div>
    <div class="portal-menu-group">
      <button class="portal-menu-item" type="button" data-action="theme"><span id="portal-theme-label"></span><span id="portal-theme-icon" aria-hidden="true"></span></button>
      ${user&&!restricted?`
        <button class="portal-menu-item" type="button" id="portal-sound-toggle" data-action="notification-sound">Suara notifikasi: ON</button>
        <button class="portal-menu-item" type="button" id="portal-push-toggle" data-action="notification-push">Status Notifikasi : Tidak Aktif</button>
        <button class="portal-menu-item" type="button" data-action="notification-help">Panduan notifikasi</button>`:""}
    </div>`;
  if(portalMenuMarkup!==markup){
    const content=$("#portal-menu-content");
    const focusedAction=desktopNavigation.matches&&content.contains(document.activeElement)?document.activeElement.dataset.action:null;
    if(portalMenu.open)portalMenu.close();
    content.innerHTML=markup;
    if(focusedAction){
      const nextFocus=[...content.querySelectorAll("button[data-action]")].find(button=>button.dataset.action===focusedAction)||content.querySelector("button");
      nextFocus?.focus({preventScroll:true});
    }
    portalMenuMarkup=markup;
  }
  applyTheme(document.documentElement.dataset.theme);
  portalNotifications.updateControls();
}
function render(){
  if(state.page!=="users"||state.passwordChangeRequired||!isProc())userRender?.stop();
  document.documentElement.classList.toggle("hide-announcement",["livechat","timeline"].includes(state.page));
  document.documentElement.toggleAttribute("data-timeline-page",["timeline","team"].includes(state.page));
  const auctionPage = !state.needsSetup && !state.passwordChangeRequired && (
    (state.page === "custom-1" && state.user?.role === "admin") ||
    (state.page === "auction" && (isProc() || state.user?.role === "vendor"))
  );
  document.documentElement.toggleAttribute("data-auction-page", auctionPage);
  const rainPage = state.page === "custom-2" && state.user?.role === "admin" && !state.passwordChangeRequired && !state.needsSetup;
  document.documentElement.toggleAttribute("data-custom-2-page", rainPage || auctionPage);
  if (!conversationWindow) {
    const menuHeading = $("#portal-sidebar .sidebar-heading");
    if (portalMenuToggle.parentElement !== menuHeading) menuHeading.append(portalMenuToggle);
  }
  portalNotifications.setAccount(state.passwordChangeRequired?null:state.user?.id||null);
  document.documentElement.toggleAttribute("data-content-restricted",!isProc());
  if(state.user!==presenceViewer)void refreshPortalPresence();
  header();
  renderTopicNavCount();
  renderSupportNavCount();
  const app=$("#app");
  if(state.page==="login" && !state.passwordChangeRequired){window.top.location.replace("/"+(state.loginReturn||(state.user?"#/timeline":"#/login")));return;}
  if(state.passwordChangeRequired) app.innerHTML=changePasswordView();
  else if(state.needsSetup) app.innerHTML=setupView();
  else if(state.page==="load-error") app.innerHTML=pageLoadErrorView(state.pageLoadError);
  else if(state.page==="login") app.innerHTML=authView("login");
  else if(state.page==="register") app.innerHTML=authView("register");
  else if(state.page==="faq") app.innerHTML=faqView();
  else if (auctionPage) {
    if (!app.querySelector(".auction-page-frame")) {
      app.innerHTML = '<iframe class="auction-page-frame" src="/views/room" title="SiCepat Submit Penawaran"></iframe>';
    }
  }
  else if (rainPage) {
    if (!app.querySelector(".custom-2-rain-frame")) {
      app.innerHTML = '<iframe class="custom-2-rain-frame" src="/views/rain" title="Latar hujan" tabindex="-1" aria-hidden="true"></iframe>';
    }
  }
  else if(state.user?.role==="admin" && /^custom-[3-4]$/.test(state.page)) app.replaceChildren();
  else if(state.page==="project"&&state.project&&!conversationWindow) app.innerHTML=projectView();
  else if(state.page==="chat"&&state.topic){app.innerHTML=chatView();connectSocket(state.topic.id);}
  else if(state.page==="locked"&&state.topic) app.innerHTML=lockedTopicView();
  else if(state.page==="users"&&isProc()) app.innerHTML=usersView();
  else if(state.page==="projects"&&notificationPanel())app.replaceChildren(document.createTextNode(""));
  else if(state.page==="profile"&&state.user) app.innerHTML=profileView();
  else if(state.page==="categories"&&state.user?.role==="admin") app.innerHTML=categoriesView();
  else if(state.page==="workspace"&&state.user) {
    app.innerHTML=workspaceView();
    const url=new URL(location.href);
    if(isProc() && url.searchParams.get("action")==="create-topic"){
      url.searchParams.delete("action");
      history.replaceState(null,"",url);
      void topicModal().catch(error=>toast(error.message,"error"));
    }
  }
  else if(["timeline","team"].includes(state.page)){app.innerHTML=timelineView(state.page);void loadTimelineDocument(state.page);}
  else if(state.page==="livechat"&&isProc()) replaceSupportMarkup(app, conversationWindow?(state.supportSelected?supportConversationView():conversationUnavailableView()):liveChatInboxView(), state.supportSelected?.id);
  else if(state.page==="livechat"&&state.user?.role==="vendor") replaceSupportMarkup(app, vendorConversationMarkup(true), supportState.conversation?.id || "vendor-history");
  else if(conversationWindow) app.innerHTML=state.page==="project"?'<div class="empty">Memuat percakapan…</div>':conversationUnavailableView();
  else if(state.page==="home") app.innerHTML=homeView();
  else app.innerHTML=projectsView();
  if(state.page==="livechat"&&isProc()&&!conversationWindow)updateSupportInboxSearch();
  const footer = $("#portal-footer");
  if (footer) {
    const visible = footerVisible();
    footer.hidden = !visible;
    if (visible && !footer.innerHTML) footer.innerHTML = portalFooter();
    if (!visible) footer.innerHTML = "";
  }
  if(state.page==="login"||state.page==="register")mountCaptcha();
  renderSupportWidget();
  portalNotifications.reportActivity();
  syncDirectorySocket();
  if(isProc()&&!state.passwordChangeRequired&&(!conversationWindow||state.page==="livechat")) connectSupportAdmin();
  else closeSupportAdmin();
}
function changePasswordView(){
  return `<section class="auth-wrap card">
    <div class="eyebrow">Keamanan akun</div>
    <h1>Ganti Password</h1>
    <p>Buat password baru sebelum masuk ke Topik Procurement.</p>
    <form data-form="change-password">
      <div class="field"><label for="new-account-password">Password baru</label><input class="input" id="new-account-password" name="password" type="password" minlength="12" maxlength="128" required autocomplete="new-password" aria-describedby="new-password-hint"><small id="new-password-hint">12–128 karakter.</small></div>
      <div class="field"><label for="confirm-account-password">Ulangi password baru</label><input class="input" id="confirm-account-password" name="confirmPassword" type="password" minlength="12" maxlength="128" required autocomplete="new-password"></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions">
        <button class="btn btn-ghost" type="button" data-action="logout" ${passwordChangePending?"disabled":""}>Keluar</button>
        <button class="btn btn-primary" type="submit" ${passwordChangePending?"disabled":""}>Simpan Password</button>
      </div>
    </form>
  </section>`;
}
function profileView(){
  const user=state.user, profile=state.vendorProfile||{};
  const isVendor=user.role==="vendor";
  const role=user.role==="admin"?"Super Admin":user.role==="procurement"?"Procurement":"Vendor";
  return `<section class="profile-page"><header class="profile-heading"><div class="eyebrow">Profil Akun</div><h1>Profil</h1><p>Informasi akun dan data pemulihan.</p></header>
    <div class="profile-card-grid">
      <section class="card profile-card"><div class="profile-card-avatar avatar ${isVendor?"vendor":""}" aria-hidden="true">${esc(initials(user.name))}</div><div class="eyebrow">Informasi Akun</div><h2>Detail Akun</h2>
        <dl class="profile-details"><div><dt>${isVendor?"Nama Vendor":"Nama Akun"}</dt><dd>${esc(user.name)}</dd></div><div><dt>Username</dt><dd>@${esc(user.username)}</dd></div><div><dt>Peran</dt><dd>${role}</dd></div></dl>
      </section>
      <section class="card profile-card"><div class="eyebrow">Kontak</div><h2>Informasi Kontak</h2><dl class="profile-details"><div><dt>Alamat Email</dt><dd>${esc(profile.email||"Belum dilengkapi")}</dd></div><div><dt>Nomor WhatsApp</dt><dd>${esc(profile.phone||"Belum dilengkapi")}</dd></div></dl></section>
      ${isVendor?`<section class="card profile-card profile-recovery-card"><div class="eyebrow">Keamanan Akun</div><h2>Data Pemulihan</h2><p>${profile.recoveryProfileComplete?"Perbarui kontak pemulihan dan PIN akun Anda.":"Tambahkan email, nomor WhatsApp, dan PIN agar akun dapat dipulihkan jika lupa password."}</p>
        <form data-form="enroll-recovery"><div class="field"><label>Alamat Email</label><input class="input" type="email" name="email" maxlength="254" value="${esc(profile.email||"")}" required></div>
        <div class="field"><label>Nomor WhatsApp</label><input class="input" type="tel" name="phone" maxlength="22" value="${esc(profile.phone||"")}" required></div>
        <div class="field"><label>Recovery PIN baru</label><input class="input" type="password" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" required><small>Gunakan 6 digit dan simpan secara rahasia.</small></div>
        <div class="field"><label>Password saat ini</label><input class="input" name="password" type="password" autocomplete="current-password" required></div><div id="form-error" role="alert"></div><button class="btn btn-primary">Simpan Profil</button></form>
      </section>`:""}
    </div>
  </section>`;
}
function setPasswordChangePending(pending){
  passwordChangePending=pending;
  for(const button of document.querySelectorAll('form[data-form="change-password"] button'))button.disabled=pending;
}
function setupView(){return `<section class="auth-wrap card">
  <div class="eyebrow">First-time setup</div><h1>Aktifkan Procurement Admin</h1>
  <p>Buat akun Super Admin pertama. Setup hanya tersedia sekali dan memerlukan secret yang Anda simpan di Cloudflare Worker.</p>
  <form data-form="setup">
    <div class="field"><label>Setup Secret</label><input class="input" name="secret" type="password" required autocomplete="off"></div>
    <div class="field"><label>Nama Admin</label><input class="input" name="name" required minlength="3" placeholder="Nama lengkap"></div>
    <div class="field"><label>Username</label><input class="input" name="username" required minlength="3" autocomplete="username" placeholder="admin.procurement"></div>
    <div class="field"><label>Password (minimal 12 karakter)</label><input class="input" name="password" type="password" required minlength="12" autocomplete="new-password"></div>
    <div id="form-error"></div><button class="btn btn-primary" style="width:100%">Buat Super Admin</button>
  </form>
  <div class="alert info">Setelah akun admin pertama dibuat, secret tidak dapat digunakan kembali untuk membuat admin kedua.</div>
</section>`}
function authView(kind){
  const login=kind==="login";
  const supportLogin=login&&location.hash===SUPPORT_LOGIN_HASH;
  const topicLogin=login&&location.hash.startsWith("#/login/topic/")&&topicDestination(location.hash);
  return `<section class="auth-wrap card">
    <div class="eyebrow">${login?"Welcome back":"Vendor onboarding"}</div>
    <h1>${login?"Masuk ke portal":"Registrasi Vendor"}</h1>
    <p>${supportLogin?"Masuk dengan akun Vendor untuk membuka Live Chat Procurement.":topicLogin?"Masuk untuk membuka Topik yang dituju.":login?"Gunakan akun Vendor atau Procurement untuk melanjutkan diskusi.":"Akun vendor langsung aktif setelah registrasi. Tidak perlu menunggu approval."}</p>
    ${login?"":`<div class="alert"><strong>WAJIB menggunakan Nama Perusahaan &amp; Nama Anda.</strong> Akun yang tidak menggunakan format tersebut akan dihapus.</div>`}
    <form data-form="${kind}">
      <div class="field"><label>Username</label><input class="input" name="username" required autocomplete="username" placeholder="username"></div>
      ${login?"":`<div class="field"><label for="vendor-company">Nama Vendor / Perusahaan - Nama Anda</label><input id="vendor-company" class="input" name="company" required maxlength="120" placeholder="PT Abadi Budi Cemerlang - Dermawan" aria-describedby="vendor-company-hint"><small id="vendor-company-hint">Format wajib: Nama Perusahaan - Nama Anda</small></div>`}
      <div class="field"><label>Password</label><input class="input" type="password" name="password" required ${login?"":"minlength=\"10\""} autocomplete="${login?"current-password":"new-password"}"></div>
      ${login?"":recoveryFields()+registrationConsentFields()}
      ${captchaField()}
      <div id="form-error" role="alert"></div><button type="submit" ${login?"":"data-register-submit disabled"} class="btn btn-primary" style="width:100%">${login?"Masuk":"Buat Akun Vendor"}</button>
    </form>
    ${login?"":registrationConsentDialog()}
    ${login?`<button class="btn btn-ghost" style="width:100%;margin-top:10px" type="button" data-action="forgot-password">Lupa password?</button>`:""}
    <p style="margin:16px 0 0;text-align:center">${login?`Belum punya akun? <a href="#/register" data-action="register">Daftar vendor</a>`:`Sudah punya akun? <a href="#/login" data-action="login">Masuk</a>`}</p>
    <button class="btn btn-ghost" style="width:100%;margin-top:12px" data-action="home">Kembali ke daftar project</button>
  </section>`;
}
function renderMarkdown(value){
  let text=esc(String(value||"")).replace(/\r\n?/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  const links=[];
  text=text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi,(_match,label,target)=>{
    try{
      const url=new URL(target.replace(/&amp;/g,"&"));
      if(!["http:","https:"].includes(url.protocol))return label;
      const index=links.push(`<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`)-1;
      return `\u0000${index}\u0000`;
    }catch{return label}
  });
  text=text.replace(/https?:\/\/[^\s<>"\x00]+/gi,match=>{
    try {
      const target=new URL(match.replace(/&amp;/g,"&"));
      const index=links.push('<a href="'+esc(target.href)+'" target="_blank" rel="noopener noreferrer">'+match+'</a>')-1;
      return '\u0000'+index+'\u0000';
    } catch {return match}
  });
  text=text.replace(/`([^`\n]+)`/g,'<code>$1</code>');
  text=text.replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');
  text=text.replace(/__([^_\n]+)__/g,'<strong>$1</strong>');
  text=text.replace(/(^|[\s(])\*([^*\n]+)\*(?=[$\s).,!?:;]|$)/g,'$1<em>$2</em>');
  text=text.replace(/(^|[\s(])_([^_\n]+)_(?=[$\s).,!?:;]|$)/g,'$1<em>$2</em>');
  if(!text)return "";
  const restoreLinks=value=>value.replace(/\u0000(\d+)\u0000/g,(_match,index)=>links[Number(index)]||"");
  return text.split(/\n{2,}/).map(paragraph=>{
    const lines=paragraph.split("\n");
    if(lines.every(line=>/^\s*[-*]\s+/.test(line)))return `<ul>${lines.map(line=>`<li>${restoreLinks(line.replace(/^\s*[-*]\s+/,""))}</li>`).join("")}</ul>`;
    if(lines.every(line=>/^\s*\d+\.\s+/.test(line)))return `<ol>${lines.map(line=>`<li>${restoreLinks(line.replace(/^\s*\d+\.\s+/,""))}</li>`).join("")}</ol>`;
    return `<p>${restoreLinks(lines.join("<br>"))}</p>`;
  }).join("");
}
function recoveryFields(){
  return '<label class="field">Alamat Email<input class="input" type="email" name="email" maxlength="254" required></label><label class="field">Nomor WhatsApp<input class="input" type="tel" name="phone" maxlength="22" required></label><label class="field">Recovery PIN<input class="input" type="password" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label><small>Recovery PIN digunakan untuk memulihkan akun jika Anda lupa username atau password. Simpan PIN ini secara rahasia.</small>';
}
function captchaField(){return '<div class="portal-captcha"></div>'}
let captchaLoader;
async function loadLocalChallenge(box){
  const form = box.closest("form");
  box.dataset.widget = "local";
  box.innerHTML = '<label class="field"><span aria-live="polite">Memuat pertanyaan verifikasi…</span><input class="input" name="localAnswer" inputmode="numeric" autocomplete="off" maxlength="4" required></label><input type="hidden" name="localChallengeId">';
  const label = box.querySelector("span");
  try {
    const data = await api("/api/local-challenge?purpose=" + encodeURIComponent(form.dataset.form), {cache:"no-store"});
    if (!label.isConnected) return;
    box.querySelector('[name="localChallengeId"]').value = data.id;
    label.textContent = "Verifikasi lokal · " + data.question;
    const answer=box.querySelector('[name="localAnswer"]');
    answer.oninput=()=>registrationCaptchaReady(box,Boolean(answer.value.trim()));
    answer.oninput();
  } catch (err) {
    label.textContent = err.message;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn btn-ghost";
    retry.textContent = "Coba lagi";
    retry.onclick = () => loadLocalChallenge(box);
    box.append(retry);
  }
}
function registrationCaptchaReady(box,ready){
  const button=box.closest("form")?.querySelector("[data-register-submit]");
  if(button)button.disabled=!ready;
}
function mountCaptcha(){
  const boxes=document.querySelectorAll(".portal-captcha:not([data-widget])");
  if(state.localChallenge && !state.captchaSiteKey){
    boxes.forEach(loadLocalChallenge);
    return;
  }
  if(!boxes.length || !state.captchaSiteKey)return;
  captchaLoader ||= new Promise((resolve,reject)=>{
    window.portalCaptchaReady=resolve;
    const script=document.createElement("script");script.async=true;script.src="https://www.google.com/recaptcha/api.js?onload=portalCaptchaReady&render=explicit&hl=id";
    script.onerror=()=>{script.remove();captchaLoader=null;reject(Error("Gagal memuat reCAPTCHA."))};
    document.head.append(script);
  });
  captchaLoader.then(()=>boxes.forEach(box=>{
    if(box.isConnected && !box.hasAttribute("data-widget"))box.dataset.widget=window.grecaptcha.render(box,{
      sitekey:state.captchaSiteKey,size:"compact",
      callback:token=>registrationCaptchaReady(box,Boolean(token)),
      "expired-callback":()=>registrationCaptchaReady(box,false),
      "error-callback":()=>registrationCaptchaReady(box,false)
    });
  })).catch(err=>toast(err.message,"error"));
}
function resetCaptcha(form){
  const box=form.querySelector(".portal-captcha[data-widget]");
  if(box)registrationCaptchaReady(box,false);
  if(box?.dataset.widget==="local")void loadLocalChallenge(box);
  else if(box)window.grecaptcha?.reset(Number(box.dataset.widget));
}
function credentialLine(label,value){
  return '<p><strong>'+esc(label)+'</strong></p><div class="row wrap"><code>'+esc(value)+'</code><button type="button" class="btn btn-ghost btn-small" data-action="copy-credential">Salin '+esc(label)+'</button></div>';
}
function forgotPasswordInfo(){
  openModal("Lupa Password Vendor","Verifikasi data yang terdaftar.",'<form data-form="recover">'+recoveryFields()+captchaField()+'<div id="form-error"></div><button class="btn btn-primary">Verifikasi Data</button></form>');
  mountCaptcha();
}
const registrationTerms = [
  { key:"etiquette", title:"Etika Diskusi",
    label:"Saya memahami dan akan mengikuti etika diskusi." },
  { key:"dataUse", title:"Penggunaan data pribadi",
    label:"Saya menyetujui penggunaan data pribadi untuk pengelolaan akun dan diskusi portal.",
    text:"Portal memproses nama, nama perusahaan, username, email, nomor WhatsApp, data autentikasi, alamat IP untuk pembatasan percobaan masuk dan registrasi, catatan persetujuan, serta aktivitas diskusi. Data digunakan untuk mengelola dan mengamankan akun serta menjalankan diskusi pengadaan. Procurement dan Super Admin yang berwenang dapat melihat identitas vendor. Vendor lain melihat alias." },
  { key:"confidentiality", title:"Kerahasiaan data",
    label:"Saya setuju menjaga kerahasiaan data dan isi diskusi.",
    text:"Saya akan menjaga password dan akses topik privat. Saya tidak akan menyalin, merekam, memotret, atau menyebarkan data dan isi diskusi tanpa izin pihak yang berwenang." },
];
function registrationConsentFields(){
  return `<fieldset class="registration-consents">
    <legend>Persetujuan registrasi</legend>
    <button class="btn btn-ghost btn-small" type="button" data-action="registration-terms">Baca ketentuan</button>
    ${registrationTerms.map(({key,label})=>`<label><input type="checkbox" name="${key}" required> <span>${label}</span></label>`).join("")}
  </fieldset>`;
}
function registrationConsentDialog(){
  return `<dialog class="modal registration-dialog" id="registration-dialog" aria-labelledby="registration-dialog-title">
    <h2 id="registration-dialog-title">Ketentuan Registrasi Vendor</h2>
    ${registrationTerms.map(({key,title,text})=>`<h3>${title}</h3>${key==="etiquette"?`<p class="etiquette-heading">${discussionEtiquetteTitle}</p>${discussionEtiquette()}`:`<p>${text}</p>`}`).join("")}
    <form method="dialog" class="form-actions">
      <button class="btn btn-ghost" value="cancel" autofocus>Kembali</button>
      <button class="btn btn-primary" id="confirm-registration" value="confirm" hidden>Setuju dan Buat Akun</button>
    </form>
  </dialog>`;
}
function showRegistrationTerms(confirming=false){
  const dialog=$("#registration-dialog");
  if(!dialog||dialog.open)return Promise.resolve(false);
  $("#confirm-registration",dialog).hidden=!confirming;
  dialog.returnValue="";
  return new Promise(resolve=>{
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="confirm"),{once:true});
    dialog.showModal();
  });
}
const previewMessages = [
  { avatar:"y8F2", name:"y8F2", company:"PT Contoh Perangkat", time:"10:21", body:"Apakah RAM 16GB boleh konfigurasi 2×8GB dual-channel?" },
  { avatar:"PR", name:"PROCUREMENT", time:"10:23", body:"Klarifikasi resmi: 2×8GB dual-channel diperbolehkan, wajib upgradeable ke 32GB." },
  { avatar:"H34b", name:"H34b", company:"PT Contoh Solusi", time:"10:25", body:"Apakah NVMe Gen3 masih diterima untuk kapasitas 1TB?" },
];

function previewContent(){
  const mode=state.previewMode==="proc"?"proc":"vendor";
  return `
    <span class="preview-stamp">Identitas dilindungi</span>
    <div class="preview-heading">
      <div><h2>Ruang Diskusi · Laptop 2027</h2><span>Ilustrasi tampilan</span></div>
      <div class="preview-toggle" role="group" aria-label="Sudut pandang ilustrasi">
        <button type="button" data-action="preview-mode" data-mode="vendor" aria-pressed="${mode==="vendor"}">Vendor</button>
        <button type="button" data-action="preview-mode" data-mode="proc" aria-pressed="${mode==="proc"}">Procurement</button>
      </div>
    </div>
    <div class="preview-thread">
      ${previewMessages.map(({avatar,name,company,time,body})=>`
        <div class="preview-message ${company?"":"preview-official"}">
          <span class="mini-avatar" aria-hidden="true">${avatar}</span>
          <div><div class="preview-message-meta"><strong>${name}</strong>${mode==="proc"&&company?`<span class="preview-company">${company}</span>`:""}<time>${time} WIB</time></div><p>${body}</p></div>
        </div>`).join("")}
    </div>
    <p class="preview-privacy" role="status">${mode==="proc"?"Procurement yang berwenang dapat melihat identitas di balik alias.":"Vendor lain hanya melihat alias. Nama asli, username, dan ID akun tidak dikirim ke perangkat vendor lain."}</p>`;
}

function renderPortalPreview(){
  const preview=$("#portal-preview");
  if(!preview)return;
  const focus=preview.contains(document.activeElement);
  preview.innerHTML=previewContent();
  if(focus)$("[aria-pressed='true']",preview)?.focus();
}

const discussionEtiquetteTitle = "Aturan Peserta — Vendor Discussion Portal SiCepat";
const discussionRules = [
  ["Jaga Kerahasiaan Identitas", "Jangan membagikan nama perusahaan, kontak pribadi, dokumen, atau tautan yang dapat mengungkap identitas. Vendor lain hanya dapat melihat alias Anda, sedangkan identitas asli hanya dapat dilihat oleh Procurement dan Super Admin yang berwenang."],
  ["Gunakan Diskusi dengan Bijak", "Ajukan pertanyaan yang jelas dan sesuai topik. Gunakan fitur <strong>Balas (Reply)</strong> untuk menanggapi pesan. Vendor lain yang memiliki akses ke topik yang sama dapat membaca percakapan."],
  ["Tidak Ada Unggah Dokumen", "Portal hanya untuk diskusi dan tidak menyediakan unggah lampiran. Dokumen tender, klarifikasi, dan adendum dibagikan oleh Procurement melalui tautan resmi yang dapat diakses seluruh vendor peserta proyek."],
  ["Dilarang Membagikan Penawaran dan Harga", "Jangan mengirim harga, dokumen penawaran, atau informasi rahasia melalui chat maupun tautan pribadi. Penawaran hanya dikirim melalui email atau kanal resmi yang ditentukan Procurement."],
  ["Utamakan Informasi Resmi dan Sopan Santun", "Hanya jawaban dan dokumen resmi Procurement yang menjadi acuan. Gunakan bahasa yang sopan, hindari spam, dan jangan menyebarkan informasi yang tidak benar."],
  ["Patuhi Aturan Moderasi", "Pesan langsung tampil tanpa persetujuan awal. Procurement dapat menyembunyikan atau menghapus pesan yang melanggar aturan dengan alasan yang tercatat. Akun yang menyalahgunakan portal juga dapat dinonaktifkan."],
];

function discussionEtiquette(){
  return `<p class="etiquette-intro">Portal ini digunakan untuk diskusi dan klarifikasi antara Procurement SiCepat dan vendor. Demi menjaga kenyamanan dan kerahasiaan, seluruh peserta wajib mengikuti aturan berikut.</p>
    <ol class="card etiquette-list">${discussionRules.map(([title,text])=>`<li><strong class="etiquette-rule-title">${title}</strong><p>${text}</p></li>`).join("")}</ol>`;
}

const portalSteps = [
  ["Registrasi 3 field", "Isi username, nama perusahaan dan nama Anda, serta password. Akun langsung aktif setelah registrasi."],
  ["Masuk ke project Open Public", "Semua vendor aktif bebas mengikuti project berstatus Open Public. Tidak ada undangan, tidak ada approval per project."],
  ["Diskusi dengan alias", "Anda tampil dengan kode empat karakter yang berbeda di tiap topik, misalnya y8F2. Procurement dan Super Admin yang berwenang dapat melihat identitas asli."],
];

function portalFooter(){
  return `<div class="portal-footer-inner">
    <img class="portal-footer-logo" src="/media/sicepat-ekspres-logo.png" width="4273" height="1333" alt="SiCepat Ekspres" loading="lazy">
    <div class="portal-footer-office">
      <h2>Procurement</h2>
      <p class="portal-footer-company">PT Sicepat Ekspres Indonesia</p>
      <address>Menara 2 BTN Lt. 15, Jalan H.R. Rasuna Said Superblok II · Kawasan Kuningan Persada, Desa/Kelurahan Guntur, Kec. Setiabudi, · Kota Adm. Jakarta Selatan, Provinsi DKI Jakarta.</address>
    </div>
    <div class="portal-footer-bottom">
      <small>© 2026 Teguh Firmansyah. 20060294.</small>
      <span><time id="jakarta-clock" title="Waktu Jakarta">${jakartaClock.format(new Date())}</time> WIB · Asia/Jakarta</span>
    </div>
  </div>`;
}

// Project, Topic, and their conversation views use the full viewport. Keep the
// footer available for the other portal pages, but do not render it on these
// route families so it cannot leave trailing space or cover chat controls.
function footerVisible(){
  if(conversationWindow)return false;
  return !new Set(["projects","project","workspace","chat","locked","livechat","timeline","team"]).has(state.page);
}

let timelineDocumentRequest;
function timelineView(page){
  const title=page==="team"?"Our Team":"Update";
  return `<section class="timeline-page" aria-label="${title}"><iframe id="timeline-frame" title="${title}" loading="lazy" referrerpolicy="no-referrer"></iframe></section>`;
}
async function loadTimelineDocument(page){
  const frame=$("#timeline-frame");
  if(!frame||frame.dataset.loaded==="true")return;
  try{
    let html;
    if(page==="team"){
      const result=await api("/api/team",{cache:"no-store"});
      html=result.document;
    }else{
      timelineDocumentRequest ||= fetch("/views/timeline-source.txt",{credentials:"same-origin",cache:"no-store"}).then(response=>{
        if(!response.ok)throw new Error("Halaman Update belum dapat dimuat.");
        return response.text();
      }).catch(err=>{timelineDocumentRequest=null;throw err});
      html=await timelineDocumentRequest;
    }
    if(state.page!==page||!frame.isConnected)return;
    const doc = new DOMParser().parseFromString(html,'text/html');
    function applyPortalStyle(target) {
      target.querySelectorAll('style,link[rel=stylesheet]').forEach(node=>node.remove());
      target.querySelectorAll('[style]').forEach(node=>node.removeAttribute('style'));
      const link=target.createElement('link');link.rel='stylesheet';link.href='/views/portal.css';target.head.append(link);
      for(const nested of target.querySelectorAll('iframe[srcdoc]')){
        const child=new DOMParser().parseFromString(nested.srcdoc,'text/html');
        applyPortalStyle(child);nested.srcdoc=child.documentElement.outerHTML;
      }
    }
    applyPortalStyle(doc);
    frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;
    frame.dataset.loaded="true";
  }catch(err){
    if(state.page===page&&frame.isConnected){
      if(page==="team"&&err.status===401){
        clearSessionView();
        state.loginReturn="#/team";
        go("login","#/login");
        return;
      }
      const message=document.createElement("p");
      message.className="empty timeline-error";
      message.textContent=`Halaman ${page==="team"?"Our Team":"Update"} belum dapat dimuat. Muat ulang halaman untuk mencoba kembali.`;
      frame.replaceWith(message);
    }
  }
}
window.addEventListener("message",event=>{
  if(event.source!==$("#timeline-frame")?.contentWindow)return;
  if(event.data?.type==="portal-navigate"&&event.data.page==="timeline")go("timeline","#/timeline");
});

const faqSections = [
  ["Memulai", [
    ["Untuk apa portal ini dan bagaimana cara membukanya?", `<p>Vendor Discussion Portal SiCepat adalah tempat untuk bertanya dan membaca klarifikasi pengadaan dari Procurement. Buka <strong>☰</strong> di kanan atas untuk mencari menu. Sebagai tamu, Anda dapat melihat daftar Project yang ditampilkan dan membaca FAQ. Masuk untuk menggunakan menu <strong>Topik</strong>, mengikuti diskusi, dan menghubungi Procurement lewat Live Chat. Menu staf muncul sesuai peran akun.</p>`],
    ["Bagaimana cara mendaftar sebagai vendor?", `<p>Buka <strong>☰ → Daftar Vendor</strong>. Isi username 3–30 karakter dengan huruf, angka, titik, tanda hubung, atau garis bawah. Isi nama dengan format <strong>Nama Perusahaan - Nama Anda</strong>, misalnya <strong>PT Abadi Budi Cemerlang - Dermawan</strong>, maksimal 120 karakter. Buat password minimal 10 karakter. Buka <strong>Baca ketentuan</strong>, centang tiga persetujuan tentang Etika Diskusi, penggunaan data pribadi, dan kerahasiaan, lalu pilih <strong>Buat Akun Vendor → Setuju dan Buat Akun</strong>. Akun langsung aktif setelah registrasi berhasil.</p>`],
    ["Bagaimana cara masuk dan keluar?", `<p>Buka <strong>☰ → Masuk</strong> dan isi username serta password. Pilih <strong>☰ → Keluar</strong> untuk mengakhiri sesi, terutama bila menggunakan perangkat bersama.</p>`],
    ["Bagaimana jika nama saya salah, lupa password, atau akun diblokir?", `<p>Untuk koreksi nama perusahaan atau nama Anda, minta Super Admin memperbarui nama tampilan. Username tetap sama. Jika lupa password, gunakan Lupa Password pada halaman Masuk lalu verifikasi email, WhatsApp, dan Recovery PIN. Untuk akun lama yang belum memiliki data pemulihan atau akun yang diblokir, hubungi pengelola portal atau kirim email ke <strong>procurement@sicepat.com</strong>. Bagikan username saat meminta bantuan. Jaga kerahasiaan password Anda.</p>`],
  ]],
  ["Project dan Topik", [
    ["Apa bedanya Project dan Topik?", `<p>Satu <strong>Project</strong> mewakili pengadaan dan dapat berisi beberapa <strong>Topik</strong>. Topik adalah ruang diskusi untuk satu bahasan, misalnya spesifikasi atau jadwal. Pilih <strong>☰ → Project</strong> untuk mencari pengadaan, atau <strong>☰ → Topik</strong> setelah masuk untuk melihat topik dari berbagai project. Klik kartu Topik untuk membuka ruang diskusinya.</p>`],
    ["Bagaimana mencari dan mengurutkan Project atau Topik?", `<p>Gunakan kolom pencarian untuk mencari judul atau keterangan. Di halaman <strong>Topik</strong>, Anda juga bisa mencari dengan nama project. Pilih filter <strong>Semua</strong>, <strong>Open Public</strong>, atau <strong>Closed</strong>. Urutan Project tersedia dalam <strong>Terbaru</strong>, <strong>Teraktif</strong>, atau <strong>Nama A–Z</strong>. Urutan Topik tersedia dalam <strong>Terbaru</strong>, <strong>Pesan terbanyak</strong>, atau <strong>Nama A–Z</strong>. Pilih <strong>Simpan tampilan</strong> untuk menyimpan filter dan urutan daftar tersebut di browser yang sama.</p>`],
    ["Mengapa Project atau Topik tertentu muncul paling atas?", `<p>Procurement dan Super Admin dapat menyematkan beberapa Project dan Topik. Yang bertanda <strong>Disematkan</strong> muncul di atas hasil yang sesuai dengan filter.</p>`],
    ["Apa arti Open Public, Topik Privat, Closed, dan Tersembunyi?", `<ul>
        <li><strong>Open Public</strong> berarti vendor aktif dapat mengikuti topik publik pada project tersebut tanpa undangan. Topik di dalamnya dapat memiliki aturan akses sendiri.</li>
        <li><strong>Topik Privat</strong> meminta password khusus. Judul dan keterangan topik yang ditampilkan tetap bisa terlihat, sedangkan isi, cuplikan, dan tautan diskusi hanya tersedia untuk peserta yang memiliki akses.</li>
        <li><strong>Topik ditutup</strong> berarti vendor yang memiliki akses hanya bisa membaca riwayat selama project masih terbuka. Jika seluruh <strong>Project Closed</strong>, riwayat chat hanya dapat dibuka oleh Procurement dan Super Admin.</li>
        <li><strong>Tersembunyi</strong> berarti Project atau Topik hanya dapat diakses staf. Tautan langsung juga tidak bisa dibuka oleh vendor.</li>
      </ul>`],
    ["Bagaimana membuka Topik Privat?", `<p>Masuk sebagai vendor, pilih topik berlabel <strong>Topik Privat</strong>, isi <strong>Password topik</strong> dari Procurement, lalu pilih <strong>Buka Diskusi</strong>. Password topik berbeda dari password akun. Akses berlaku selama sesi masuk yang sama. Jika Anda keluar atau password topik diganti, buka kembali menggunakan password yang berlaku.</p>`],
  ]],
  ["Diskusi dan kerahasiaan", [
    ["Siapa yang bisa melihat identitas dan pesan saya?", `<p>Procurement dan Super Admin yang berwenang dapat melihat identitas vendor. Peserta vendor lain yang memiliki akses ke topik hanya melihat kode empat karakter, misalnya <strong>y8F2</strong>. Kode Anda tetap sama saat kembali ke topik itu dan berbeda di topik lain. Pesan lama dan baru di topik yang sama memakai kode yang sama. Hindari menuliskan nama perusahaan atau kontak Anda di isi pesan.</p>`],
    ["Bagaimana mengirim pesan, membalas, atau membaca pesan lama?", `<p>Pilih topik yang dapat Anda akses, tulis pesan, lalu klik <strong>Kirim pesan</strong>. Pesan bisa berisi hingga 5.000 karakter dan langsung tampil untuk peserta yang berhak. Di komputer, tekan <strong>Enter</strong> untuk mengirim atau <strong>Shift+Enter</strong> untuk membuat baris baru. Pilih <strong>Balas</strong> pada pesan tertentu agar konteksnya terlihat. Jika tersedia, klik <strong>Muat pesan sebelumnya</strong> untuk membaca riwayat yang lebih lama.</p>`],
    ["Apa arti angka di Topik dan Project?", `<p>Angka di menu <strong>Topik</strong> adalah total pesan yang belum Anda baca di semua topik yang bisa Anda buka. Angka pada kartu Topik menghitung pesan di topik itu saja. Pada kartu Project, angka merangkum pesan dari topik yang bisa Anda buka dalam project tersebut. Jumlah mengikuti akun Anda dan berkurang setelah pesan dibaca.</p>`],
    ["Bagaimana membuka dokumen atau klarifikasi dari Procurement?", `<p>Buka topik terkait dan pilih tautan referensi di bagian atas chat jika tersedia. Tautan hanya terlihat oleh peserta yang bisa membuka topik tersebut. Portal mendukung diskusi teks. Untuk penawaran, harga, dan dokumen rahasia, gunakan email atau kanal resmi yang ditetapkan Procurement.</p>`],
    ["Apa aturan saat berdiskusi?", `<p>Jaga kerahasiaan identitas dan password, kirim pertanyaan yang sesuai topik, dan gunakan bahasa yang sopan. Rujuk jawaban dan dokumen resmi Procurement. Hindari spam, informasi keliru, serta membagikan rekaman, tangkapan layar, atau isi diskusi tanpa izin. Procurement dan Super Admin dapat menyembunyikan atau menghapus pesan yang melanggar aturan dengan alasan yang tercatat. Akun yang menyalahgunakan portal dapat diblokir.</p>`],
  ]],
  ["Live Chat dan bantuan", [
    ["Bagaimana cara menghubungi Procurement?", `<p>Masuk dengan akun Vendor, lalu pilih <strong>Live Chat</strong> di menu portal. Pilih <strong>Mulai Live Chat</strong> atau <strong>Lanjutkan Percakapan</strong>. Anda juga dapat mengirim surel ke <strong>procurement@sicepat.com</strong> tanpa masuk ke portal.</p>`],
    ["Apakah riwayat Live Chat tetap ada setelah saya keluar?", `<p>Ya. Saat membuka Live Chat dengan akun yang sama, riwayat tampil sebagai satu percakapan berurutan, termasuk nama petugas yang membalas. Jika sesi chat sudah berakhir, pilih <strong>Lanjutkan Percakapan</strong>. Procurement dapat membalas pesan yang masih menunggu saat Anda offline.</p>`],
    ["Apa bedanya Live Chat dan diskusi Topik?", `<p><strong>Live Chat</strong> adalah percakapan bantuan antara akun vendor dan tim Procurement. Tim yang berwenang bisa melihat identitas akun dan riwayatnya. <strong>Topik</strong> adalah ruang diskusi pengadaan yang dapat dibaca peserta lain sesuai akses topik, dengan identitas vendor tampil sebagai kode.</p>`],
  ]],
  ["Tampilan portal", [
    ["Bagaimana membaca atau menjeda pengumuman?", `<p>Pengumuman berjalan di bawah header pada halaman portal selain Live Chat, termasuk sebelum masuk. Pilih <strong>Jeda</strong> agar teks berhenti bergerak. Gulir teks jika pengumuman panjang, lalu pilih <strong>Putar</strong> untuk melanjutkan gerakan. Preferensi gerak tersimpan di browser.</p>`],
    ["Bagaimana mengatur musik?", `<p>Pemutar <strong>#SiCepatMelayani</strong> ada di atas header. Pilih <strong>Putar</strong> jika browser meminta klik pertama. Gunakan <strong>Jeda</strong>, <strong>Bisukan</strong>, atau <strong>Aktifkan suara</strong> sesuai kebutuhan. Geser slider ke bagian lagu yang diinginkan. <strong>Ulangi</strong> aktif otomatis dan bisa dimatikan dari tombol yang sama.</p>`],
    ["Bagaimana mengganti tema dan membaca waktu portal?", `<p>Buka <strong>☰ → Mode gelap</strong> atau <strong>Mode terang</strong>. Pilihan tema disimpan di browser yang digunakan. Jam di bagian bawah portal menggunakan waktu Jakarta (<strong>WIB</strong>).</p>`],
  ]],
  ["Untuk Procurement dan Super Admin", [
    ["Bagaimana membuat atau mengubah Project dan Topik?", `<p>Pilih <strong>Project → Buat Project</strong>, lalu isi nama, keterangan, kategori, dan periode. Buka project dan pilih <strong>Buat Topik</strong> untuk mengisi judul, keterangan, serta akses <strong>Public</strong> atau <strong>Privat</strong>. Gunakan ikon pensil untuk mengubah rincian Project atau judul dan keterangan Topik. Judul dan keterangan tidak boleh memuat informasi rahasia karena dapat muncul dalam daftar atau pencarian.</p>`],
    ["Bagaimana menyematkan, menyembunyikan, atau menutup Project dan Topik?", `<p>Gunakan ikon pin untuk menyematkan atau melepas sematan. Ikon mata mengubah visibilitas untuk vendor, termasuk akses dari tautan langsung. Gunakan aksi <strong>Tutup Project</strong> atau <strong>Tutup Topik</strong> untuk menghentikan diskusi sesuai dampak akses masing-masing. Project dan Topik dapat ditampilkan atau dibuka kembali memakai aksi pada kartu yang sama.</p>`],
    ["Bagaimana mengatur password Topik Privat?", `<p>Saat membuat Topik Privat, masukkan password unik 8–128 karakter, atau kosongkan agar portal membuatkannya. Di daftar topik, klik ikon kunci <strong>Lihat Password</strong> untuk melihat password atau pilih <strong>Regenerasi Password</strong> jika perlu menggantinya. Regenerasi langsung membatalkan password lama dan akses vendor yang sudah dibuka. Bagikan password terbaru hanya kepada peserta yang diizinkan.</p>`],
    ["Bagaimana membagikan tautan atau memoderasi pesan?", `<p>Buka chat Topik dan pilih <strong>Tambah Link</strong> atau <strong>Edit Link</strong>. Setiap topik mendukung satu tautan HTTPS. Kosongkan isian dan simpan jika ingin mencabut tautan. Untuk pesan yang melanggar aturan, klik <strong>Sembunyikan</strong> atau <strong>Hapus</strong> dan isi alasannya. Gunakan <strong>Pulihkan</strong> pada pesan yang perlu ditampilkan kembali. Penghapusan pesan dan penghapusan Topik adalah tindakan yang berbeda.</p>`],
    ["Bagaimana mengambil dan membalas Live Chat?", `<p>Buka <strong>☰ → Live Chat → Antrean aktif</strong>, pilih vendor, lalu klik <strong>Ambil Chat → Kirim Balasan</strong>. Percakapan aktif dibalas oleh petugas yang mengambilnya. Petugas yang menangani atau Super Admin dapat memilih <strong>Tutup Percakapan</strong>. Untuk pesan yang belum dibalas dari vendor offline, buka <strong>Riwayat</strong>, pilih vendor yang bertanda <strong>Menunggu balasan</strong>, lalu balas di sana jika tombol kirim tersedia.</p>`],
    ["Bagaimana status agen dan angka antrean dihitung?", `<p>Status agen mengikuti sesi portal yang aktif secara otomatis. Setelah keluar, sesi habis, atau sinyal browser terputus sekitar 90 detik, status menjadi nonaktif ketika sistem memeriksanya. Chat yang ditangani agen nonaktif atau masih menunggu balasan sekitar lima menit dapat kembali ke antrean. Angka di menu <strong>Live Chat</strong> sama untuk seluruh staf. Angka menghitung percakapan yang menunggu balasan manusia, termasuk pesan dari vendor offline. Membaca, mengambil chat, dan pesan otomatis tidak mengurangi angka. Waktu respons pertama dihitung sampai balasan pertama dari staf.</p>`],
    ["Bagaimana mengubah teks pengumuman?", `<p>Buka <strong>☰ → Pengumuman</strong>, isi pesan satu baris, lalu pilih <strong>Simpan Pengumuman</strong>. Batasnya 1.000 karakter. Satu teks yang sama tampil untuk semua pengunjung. Gunakan kolom ini untuk informasi yang dapat dilihat publik.</p>`],
  ]],
  ["Khusus Super Admin", [
    ["Bagaimana mengelola akun Vendor dan Procurement?", `<p>Buka <strong>☰ → Pengguna</strong>. Cari berdasarkan nama, username, peran, atau status. Daftar juga menampilkan tanggal pendaftaran dan login terakhir. Gunakan <strong>Tambah Procurement</strong> untuk membuat akun petugas, <strong>Edit Nama</strong> untuk mengoreksi nama tampilan, dan <strong>Blokir</strong> atau <strong>Aktifkan</strong> untuk mengubah akses. Pemblokiran mengakhiri sesi aktif.</p>`],
    ["Bagaimana mereset password Procurement?", `<p>Di <strong>Pengguna</strong>, pilih <strong>Reset Password</strong> pada akun Procurement yang masih aktif. Password lama langsung berhenti berlaku dan sesi aktif berakhir. Password sementara ditampilkan sekali, berlaku 24 jam, dan harus diberikan secara pribadi kepada pemilik akun. Pada login berikutnya, pemilik akun wajib membuat password baru 12–128 karakter sebelum melanjutkan.</p>`],
    ["Bagaimana menghapus akun vendor atau Topik?", `<p>Untuk akun vendor, pilih <strong>Hapus Akun</strong> atau centang beberapa vendor dan pilih <strong>Hapus Akun Terpilih</strong>. Tinjau pilihan dan isi alasan. Sesi yang ada dicabut, sementara riwayat diskusi dan audit tetap tersimpan. Untuk menghapus Topik, gunakan <strong>Hapus Topik</strong> dan catat alasannya. Topik beserta percakapannya hilang dari portal dan tidak dapat dipulihkan lewat portal.</p>`],
    ["Bagaimana mengelola kategori Project?", `<p>Buka <strong>☰ → Pengaturan</strong>. Super Admin dapat menambah, mengedit, mengurutkan, mengaktifkan, atau menonaktifkan kategori. Jika kategori sudah dipakai, pilih kategori aktif pengganti sebelum menghapusnya.</p>`],
  ]],
];

function faqView(){
  return `<section class="faq-page">
    <div class="section-head"><h1>Pertanyaan yang Sering Diajukan</h1></div>
    ${faqSections.map(([title,entries],index)=>`<section class="faq-group" aria-labelledby="faq-group-${index}">
      <h2 id="faq-group-${index}">${esc(title)}</h2>
      <div class="faq-list">${entries.map(([question,answer])=>`
        <details class="card"><summary>${esc(question)}</summary><div class="faq-answer">${answer}</div></details>
      `).join("")}</div>
    </section>`).join("")}
  </section>`;
}

function projectSummary(){
  const open=state.projects.filter(project=>project.status==="open").length;
  const closed=state.projects.filter(project=>project.status==="closed").length;
  return directoryStats([["grid","Total Project",state.projects.length],["folderOpen","Project Open",open],["archive","Project Closed",closed]]);
}
function directoryStats(stats){
  return stats.map(([icon,label,count])=>`<div class="crystal-stat card"><dt><span class="crystal-stat-icon" aria-hidden="true">${actionIcon(icon)}</span>${label}</dt><dd>${count}</dd></div>`).join("");
}

function homeView(){
  return `<div class="portal-home">
  <section class="crystal-hero">
    <div class="crystal-hero-copy">
      <div class="eyebrow">#SiCepatMelayani</div>
      <h1>Kolaborasi lebih cepat.<br>Diskusi lebih transparan.</h1>
      <p>Selamat datang di Vendor Discussion Portal SiCepat Ekspres. Temukan Informasi Pengadaan (Topik &amp; Project), Informasi PIC Procurement, Diskusi bersama Vendor lain nya dan Live Chat tim Procurement.</p>
      <div class="row wrap crystal-hero-actions"><a class="btn btn-primary" href="#/projects">Jelajahi Project</a>
        ${state.user?"":'<a class="btn btn-ghost" href="#/register">Daftar sebagai Vendor</a><a class="btn btn-ghost" href="#/login">Masuk</a>'}</div>
    </div>
    <div class="crystal-hero-art" aria-hidden="true"><i></i><i></i></div>
  </section>

    <div class="crystal-home-guide">
      <section class="card anonymity-banner" aria-labelledby="anonymity-title">
        <h2 id="anonymity-title">Klarifikasi terbuka. Identitas vendor terjaga.</h2>
        <p>Satu ruang diskusi untuk seluruh vendor dalam project pengadaan. Semua peserta membaca jawaban yang sama tanpa saling mengetahui identitas.</p>
        <p>Identitas vendor hanya dapat dilihat oleh Procurement dan Super Admin yang berwenang. Moderasi dilakukan setelah pesan tayang dan setiap tindakan tercatat.</p>
        <ul class="feature-badges">
          ${["Akun langsung aktif","Alias unik per topik","Pesan tayang tanpa approval"].map(label=>`<li><span aria-hidden="true">✓</span> ${label}</li>`).join("")}
        </ul>
      </section>
      <section class="hero-card portal-preview" id="portal-preview" aria-label="Contoh diskusi anonim">${previewContent()}</section>
    </div>

    <section class="etiquette-section" aria-labelledby="etiquette-title">
      <div class="eyebrow portal-eyebrow">Etika Diskusi</div>
      <h2 id="etiquette-title">${discussionEtiquetteTitle}</h2>
      ${discussionEtiquette()}
    </section>

    <section aria-labelledby="steps-title">
      <div class="section-head"><div><div class="eyebrow portal-eyebrow">Cara Kerja</div><h2 id="steps-title">Tiga langkah, tanpa birokrasi</h2></div></div>
      <ol class="portal-steps">${portalSteps.map(([title,body])=>`<li class="card"><h3>${title}</h3><p>${body}</p></li>`).join("")}</ol>
    </section>

  </div>`;
}

function projectGrid(projects){
  return projects.length
    ?`<div class="grid crystal-project-grid">${projects.map(projectCard).join("")}</div>`
    :`<div class="card empty"><strong>Belum ada project</strong>Project yang dibuat Procurement akan muncul di sini.</div>`;
}

function directoryResults(){
  const query=state.search.trim();
  const status=state.projectStatusFilter||"all";
  if(query&&state.searchError)return `<p class="alert error" role="status">${esc(state.searchError)}</p>`;
  if(query&&!state.searchResults)return `<p class="muted" role="status">Mencari project dan topik…</p>`;
  const results=query?state.searchResults:{projects:state.projects,topics:[]};
  const projects=results.projects.filter(project=>status==="all"||project.status===status);
  const topics=results.topics.filter(topic=>status==="all"||(topic.project_status||state.projects.find(project=>project.id===topic.project_id)?.status)===status);
  projects.sort((a,b)=>{
    const pinned=comparePins(a,b);
    if(pinned)return pinned;
    if(state.projectSort==="name")return a.name.localeCompare(b.name,"id");
    if(state.projectSort==="active")return (b.last_activity??b.created_at)-(a.last_activity??a.created_at);
    return b.created_at-a.created_at;
  });

  if(!projects.length&&!topics.length&&(query||status!=="all")){
    return `<div class="card empty" role="status"><strong>Tidak ada hasil yang cocok</strong>Coba kata kunci atau filter lain.</div>`;
  }
  return `
    ${query?`<p class="directory-count" role="status">${projects.length} project · ${topics.length} topik</p>`:""}
    ${projects.length||!query?projectGrid(projects):""}
    ${topics.length?`<section class="directory-topics" aria-labelledby="topic-results-title">
      <h2 id="topic-results-title">Topik Diskusi</h2>
      <div class="topic-list">${topics.map(topic=>`
        <a class="card topic-card directory-topic${topic.is_private?" topic-private":""}" target="_blank" rel="noopener noreferrer" href="?view=conversation#/chat/${encodeURIComponent(topic.project_id)}/${encodeURIComponent(topic.id)}">
          <div class="grow">
            <div class="row wrap"><h3>${esc(topic.title)}</h3>${topic.is_private?'<span class="pill private">Topik Privat</span>':""}${pinBadge(topic)}${hiddenBadge(topic)}${unreadBadge(topic,"topic")}</div>
            <p>${esc(topic.description)}</p>
            <p class="directory-topic-project">${esc(topic.project_name||state.projects.find(project=>project.id===topic.project_id)?.name||"")}</p>
          </div>
          <span class="directory-arrow" aria-hidden="true">→</span>
        </a>`).join("")}</div>
    </section>`:""}
    ${query?"":`<p class="directory-count" role="status">${projects.length} project ditampilkan</p>`}`;
}

function renderDirectoryResults(){
  const results=$("#directory-results");
  if(results)results.innerHTML=directoryResults();
}

function projectDirectoryControls(){
  const status=state.projectStatusFilter||"all";
  const sort=state.projectSort||"new";
  return `<div class="toolbar directory-filters">
      <label class="crystal-project-search">${actionIcon("search")}<input type="search" class="input directory-search" id="project-search" aria-label="Cari judul atau deskripsi project dan topik" placeholder="Cari project atau topik…" value="${esc(state.search)}"></label>
      <div class="directory-filter-buttons" role="group" aria-label="Status project">
        ${[["all","Semua"],["open","Open Public"],["closed","Closed"]].map(([value,label])=>`<button type="button" class="btn btn-ghost btn-small" data-action="project-status-filter" data-status="${value}" aria-pressed="${status===value}">${label}</button>`).join("")}
      </div>
      <select class="input select directory-sort" id="project-sort" aria-label="Urutkan project">
        ${[["new","Terbaru"],["active","Teraktif"],["name","Nama A–Z"]].map(([value,label])=>`<option value="${value}" ${sort===value?"selected":""}>${label}</option>`).join("")}
      </select>
      <button class="btn btn-ghost btn-small" type="button" data-action="save-directory-view">Simpan tampilan</button>
    </div>`;
}
function projectsView(){
  return `<div class="portal-directory crystal-projects">
    <dl class="crystal-stats" id="project-summary" aria-label="Ringkasan project">${projectSummary()}</dl>
    <div class="section-head directory-heading">
      <h2>Daftar Project</h2>
      ${isProc()?`<button type="button" class="btn btn-primary" data-action="create-project">＋ Buat Project</button>`:""}
    </div>
    ${projectDirectoryControls()}
    <div id="directory-results">${directoryResults()}</div>
  </div>`;
}
function supplierFilters(){
  const vendors=state.users.filter(user=>user.role==="vendor");
  const filled=vendors.filter(user=>user.supplier_code).length;
  return [["all","Semua pengguna",state.users.length],["missing","Belum diisi",vendors.length-filled],["filled","Sudah diisi",filled]]
    .map(([key,label,count])=>`<button type="button" data-action="filter-supplier" data-filter="${key}" aria-pressed="${state.supplierFilter===key}">${label} <b>${count}</b></button>`).join("");
}
function usersView(){
  const admin=state.user?.role==="admin";
  return `${admin ? `<div class="section-head"><div><h2>Kelola Pengguna</h2><p>Super Admin dapat membuat akun Procurement dan mengelola akun vendor.</p></div><button class="btn btn-primary" data-action="create-procurement">＋ Tambah Procurement</button></div>` : ""}
    <div class="row wrap users-toolbar">
      <label class="user-search-field" for="user-search">Cari pengguna<input id="user-search" class="input" type="search" value="${esc(state.userSearch)}" placeholder="Nama, username, atau kode SAP"></label>
      <div class="user-supplier-filters"><span id="supplier-filter-label">Kode supplier SAP</span><div id="supplier-filters" role="group" aria-labelledby="supplier-filter-label">${supplierFilters()}</div></div>
      <div class="user-tools">
      ${admin ? `<button id="bulk-remove-button" class="btn btn-danger" data-action="bulk-remove" ${state.selectedUsers.size?"":"disabled"}>Hapus Akun Terpilih (${state.selectedUsers.size})</button>` : ""}
      <button class="btn btn-ghost" data-action="export-users">Export XLSX</button>
      </div>
      <span class="vendor-total" id="vendor-total" aria-live="polite">Total ${state.vendorTotal} vendor</span>
    </div>
    <div id="user-results">${userRows($("#user-results tbody")?.rows.length)}</div>`;
}
function userPhone(phone){
  if(!phone)return "—";
  const digits=String(phone).replace(/[ ()+-]/g,"").replace(/^0/,"62");
  return /^[1-9]\d{7,14}$/.test(digits) ? `<a href="https://wa.me/${digits}" target="_blank" rel="noopener noreferrer">${esc(phone)}</a>` : esc(phone);
}
let userRender=null;
function userRows(retain=0){
  userRender?.stop();
  userRender=null;
  const admin=state.user?.role==="admin";
  const term=state.userSearch.trim().toLowerCase();
  const users=state.users.filter(user=>{
    if(state.supplierFilter!=="all" && (user.role!=="vendor" || Boolean(user.supplier_code)!==(state.supplierFilter==="filled")))return false;
    return [user.name,user.username,user.role,user.status,user.supplier_code].some(value=>String(value??"").toLowerCase().includes(term));
  });
  if(!users.length)return `<div class="card empty" role="status"><strong>${term?"Tidak ada pengguna yang cocok dengan pencarian.":state.supplierFilter==="missing"?"Semua vendor sudah memiliki kode supplier SAP.":state.supplierFilter==="filled"?"Belum ada vendor dengan kode supplier SAP.":"Belum ada pengguna."}</strong></div>`;
  // Preserve the original table and append its next rows before they enter
  // the viewport. Never replace selected controls while scrolling.
  const batch=64;
  const initial=Math.max(batch,retain);
  if(users.length>initial){
    let offset=initial;
    const owner=state.user;
    const source=state.users;
    let observer;
    const more=(all=false)=>{
      if(userRender!==job)return;
      if(state.user!==owner||state.users!==source||state.page!=="users"){job.stop();return;}
      const body=$("#user-results tbody");
      if(!body||!body.isConnected)return;
      observer?.disconnect();
      const end=all?users.length:Math.min(users.length,offset+batch);
      if(end>offset)body.insertAdjacentHTML("beforeend",userRowMarkup(users.slice(offset,end),admin));
      offset=end;
      if(offset===users.length)job.stop();
      else watch(body);
    };
    const watch=body=>{
      if(!("IntersectionObserver" in window)){more(true);return;}
      observer=new IntersectionObserver(entries=>{
        if(entries.some(e=>e.isIntersecting))more();
      },{rootMargin:"800px 0px"});
      observer.observe(body.lastElementChild);
    };
    const focus=event=>{
      if(event.target.closest?.("#user-results tbody tr")?.matches("tr:nth-last-child(-n+3)"))more();
    };
    const reveal=()=>more(true);
    const find=event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="f")reveal();};
    const job=userRender={stop(){
      observer?.disconnect();
      document.removeEventListener("focusin",focus);
      document.removeEventListener("keydown",find);
      window.removeEventListener("beforeprint",reveal);
      if(userRender===job)userRender=null;
    }};
    queueMicrotask(()=>{
      if(userRender!==job)return;
      const body=$("#user-results tbody");
      if(!body?.lastElementChild||state.page!=="users"){job.stop();return;}
      document.addEventListener("focusin",focus);
      document.addEventListener("keydown",find);
      window.addEventListener("beforeprint",reveal);
      watch(body);
    });
  }
  return `<div class="${admin?"card":"users-readonly"} user-table"><table>
    <thead><tr>${admin ? '<th scope="col">Pilih</th>' : ''}<th scope="col">Nama pengguna</th><th scope="col">Username</th><th scope="col">Nomor telepon</th><th scope="col">Kode supplier SAP</th>${admin ? '<th scope="col">Role</th>' : ''}<th scope="col">Status akun</th><th scope="col">Terdaftar</th><th scope="col">Login terakhir</th>${admin ? '<th scope="col">Aksi</th>' : ''}</tr></thead>
    <tbody>${userRowMarkup(users.slice(0,initial),admin)}</tbody>
  </table></div>`;
}
function userRowMarkup(users,admin){
  return users.map(user=>`<tr>
      ${admin ? `<td>${user.role==="vendor"?`<input type="checkbox" data-select-user="${esc(user.id)}" aria-label="Pilih @${esc(user.username)}" ${state.selectedUsers.has(user.id)?"checked":""}>`:""}</td>` : ""}
      <td>
        <b>${esc(user.name)}</b></td><td data-label="Username" class="soft">@${esc(user.username)}
      </td>
      <td data-label="Nomor telepon">${userPhone(user.phone)}</td>
      <td data-label="Kode supplier SAP" class="user-supplier-cell">${!admin ? esc(user.supplier_code || "—") : user.role==="vendor"?`
        <button type="button" class="supplier-code-action" data-action="edit-supplier-code" data-id="${esc(user.id)}" aria-label="${user.supplier_code?"Ubah":"Isi"} kode supplier SAP untuk @${esc(user.username)}">${user.supplier_code?esc(user.supplier_code):"—"}</button>`:'<span class="soft">Tidak berlaku</span>'}</td>
      ${admin ? `<td data-label="Role">${user.role==="procurement"?"Procurement":"Vendor"}</td>` : ""}
      <td data-label="Status akun"><span class="pill ${user.status==="active"?"open":"closed"}">${esc(user.status)}</span></td>
      <td data-label="Terdaftar" class="soft">${fmtTime(user.created_at)}</td>
      <td data-label="Login terakhir" class="soft">${user.last_login?fmtLogin.format(user.last_login):"Belum Pernah"}</td>
      ${admin ? `<td><div class="user-row-actions">
        <button class="btn btn-ghost btn-small" type="button" data-action="edit-account-name" data-id="${esc(user.id)}" aria-label="Edit akun @${esc(user.username)}">Edit akun</button>
        ${state.user?.role==="admin"&&user.status==="active"?`<button class="btn btn-ghost btn-small" type="button" data-action="reset-procurement-password" data-id="${esc(user.id)}" aria-label="Reset Password @${esc(user.username)}">Reset Password</button>`:""}
        ${user.status==="active"?`<button class="btn btn-danger btn-small" data-user-status="${esc(user.id)}" data-status="blocked">Blokir</button>`:`<button class="btn btn-primary btn-small" data-user-status="${esc(user.id)}" data-status="active">Aktifkan</button>`}
        ${user.role==="procurement"?`<button class="btn btn-danger btn-small" type="button" data-action="remove-procurement" data-id="${esc(user.id)}">Hapus Akun</button>`:""}
        ${user.role==="vendor"?`<button class="btn btn-danger btn-small" type="button" data-action="remove-account" data-id="${esc(user.id)}" aria-label="Hapus Akun @${esc(user.username)}">Hapus Akun</button>`:""}
      </div></td>` : ""}
    </tr>`).join("");
}
async function loadUsers(){
  const data=await api("/api/admin/users");
  state.vendorTotal=Number(data.vendorTotal||0);
  setUserRows(data.users||[]);
}
function setUserRows(users){
  state.users=users;
  const eligible=new Set(state.users.filter(user=>user.role==="vendor").map(user=>user.id));
  state.selectedUsers=new Set([...state.selectedUsers].filter(id=>eligible.has(id)));
}
async function resetProcurementPassword(button){
  const actor=state.user;
  if(actor?.role!=="admin"||button.disabled)return;
  const account=state.users.find(user=>user.id===button.dataset.id&&user.status==="active");
  if(!account)return;
  if(!confirm(`Reset password @${account.username}? Password lama berhenti berlaku dan semua sesi aktif akun ini berakhir.`))return;
  button.disabled=true;
  try{
    const {temporaryPassword}=await api(`/api/admin/users/${encodeURIComponent(account.id)}/reset-password`,{method:"POST"});
    if(state.user!==actor)return;
    openModal("Password Sementara",`@${account.username}`,`
      <p>Password ini hanya ditampilkan sekali dan berlaku selama 24 jam. Berikan hanya kepada pemilik akun. Pemilik akun wajib membuat password baru saat masuk.</p>
      ${credentialLine("Password sementara",temporaryPassword)}`);
  }finally{button.disabled=false}
}
function editAccountNameModal(id){
  if(state.user?.role!=="admin")return;
  const user=state.users.find(account=>account.id===id);
  if(!user)return;
  openModal("Edit akun",`@${user.username}`,`
    <form data-form="edit-account-name" data-id="${esc(id)}">
      ${user.role==="procurement"?`<label class="field">Username<input class="input" name="username" minlength="3" maxlength="30" required value="${esc(user.username)}"></label>`:""}
      <div class="field"><label for="account-display-name">Nama akun</label><input id="account-display-name" class="input" name="name" value="${esc(user.name)}" required minlength="3" maxlength="120"></div>
      ${user.role==="vendor"?`<label class="field">Kode supplier SAP<input class="input" name="supplier_code" inputmode="numeric" value="${esc(user.supplier_code||"")}"><small>Cocokkan 1–10 digit dengan daftar resmi SAP. Kode tidak boleh semuanya nol. Kosongkan untuk mencabut akses PO dan SLA.</small></label>`:""}
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div>
    </form>`);
}
function removeAccountsModal(ids){
  if(state.user?.role!=="admin")return;
  const targets=state.users.filter(user=>user.role==="vendor"&&ids.has(user.id));
  if(!targets.length)return;
  openModal(`Hapus ${targets.length} akun vendor?`,"Sesi akun terpilih akan dicabut. Riwayat diskusi dan catatan audit tetap tersimpan.",`
    <ul class="bulk-targets">${targets.map(user=>`<li>${esc(user.name)} (@${esc(user.username)})</li>`).join("")}</ul>
    <form data-form="bulk-remove">
      ${targets.map(user=>`<input type="hidden" name="userId" value="${esc(user.id)}">`).join("")}
      <div class="field"><label for="remove-reason">Alasan penghapusan</label><textarea class="input" id="remove-reason" name="reason" required maxlength="300" rows="2"></textarea></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button class="btn btn-danger">${targets.length===1?"Hapus Akun":"Hapus Akun Terpilih"}</button></div>
    </form>`);
}
function procurementModal(){
  openModal("Tambah Akun Procurement","Akun Procurement dapat membuat project dan topik, membalas chat, serta memoderasi pesan.",`
    <form data-form="create-procurement">
      <div class="field"><label>Nama</label><input class="input" name="name" required minlength="3"></div>
      <div class="field"><label>Username</label><input class="input" name="username" required minlength="3"></div>
      <div class="field"><label>Password awal (minimal 10 karakter)</label><input class="input" name="password" type="password" required minlength="10"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button class="btn btn-primary">Buat Akun</button></div>
    </form>`);
}
function projectCard(p){
  const open=p.status==="open";
  const closedToVendor=!open&&state.user?.role==="vendor";
  const tag=closedToVendor?"article":"a";
  return `<${tag} class="card project-card portal-project-card" ${closedToVendor?"":`href="#/project/${encodeURIComponent(p.id)}" aria-label="Lihat topik ${esc(p.name)}" aria-describedby="unread-project-${esc(p.id)}"`}>
    <div class="portal-card-header"><span class="crystal-project-icon" aria-hidden="true">${actionIcon(open?"folderOpen":"archive")}</span><div class="row wrap"><span class="pill ${open?"open":"closed"}">${open?"Open Public":"Closed"}</span>${hiddenBadge(p)}${pinBadge(p)}${unreadBadge(p,"project")}</div></div>
    <div><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p></div>
    <div class="project-meta">${p.category?`<span class="project-category">${esc(p.category)}</span>`:""}<span>${p.topic_count||0} topik</span><span>${p.message_count||0} pesan</span><span>${p.vendor_count||0} vendor</span>${p.period?`<span>${esc(p.period)}</span>`:""}</div>
    <div class="portal-card-footer"><span>Aktivitas ${p.last_activity?fmtTime(p.last_activity):"—"}</span><strong>${closedToVendor?"Project ditutup":'Lihat topik <span aria-hidden="true">→</span>'}</strong></div>
  </${tag}>`;
}
function comparePins(a,b){
  return Number(Boolean(b.is_pinned))-Number(Boolean(a.is_pinned))||
    (a.is_pinned?(b.pinned_at||0)-(a.pinned_at||0):0);
}
function pinBadge(project){
  return project.is_pinned?'<span class="pill shared project-pin">Disematkan</span>':"";
}
function pinButton(item, type="project"){
  const kind=type==="topic"?"Topik":"Project";
  const label=item.is_pinned?`Lepas Sematan ${kind}`:`Sematkan ${kind}`;
  return isProc()?`<button class="btn btn-ghost btn-small${type==="topic"&&item.is_pinned?" topic-pin-active":""}" type="button" data-action="toggle-pin"
    data-id="${esc(item.id)}" data-type="${type}" data-pinned="${!!item.is_pinned}" aria-pressed="${!!item.is_pinned}" aria-label="${label}" title="${label}">${actionIcon(item.is_pinned?"pinOff":"pin")}</button>`:"";
}
function priorityBadge(item){return item.is_priority?'<span class="pill priority-badge">PRIORITY</span>':""}
function priorityButton(item){
  if(!isProc())return "";
  const active=Boolean(item.is_priority);
  return `<button class="btn btn-ghost btn-small" type="button" data-action="toggle-priority" data-id="${esc(item.id)}" data-priority="${active}" aria-pressed="${active}" aria-label="${active?"Hapus priority":"Tandai priority"}" title="${active?"Hapus priority":"Tandai priority"}">⚑</button>`;
}
function topicListItem(item){
  if(!item)return null;
  return {...item,id:item.topic_id??item.id,title:item.topic_title??item.title,
    description:item.topic_description??item.description,status:item.topic_status??item.status};
}
function findListedTopic(id){
  const workspace=state.page==="workspace"?state.workspaceTopics.find(item=>item.topic_id===id):null;
  return topicListItem(workspace||state.topics.find(item=>item.id===id)||(state.topic?.id===id?state.topic:null));
}
function topicActions(item){
  const topic=topicListItem(item);
  if(!isProc()||!topic)return "";
  return `${pinButton(topic,"topic")}${priorityButton(topic)}
    <button class="btn btn-ghost btn-small" type="button" data-action="edit-topic" data-id="${esc(topic.id)}" aria-label="Edit Topik" title="Edit Topik">${actionIcon("edit")}</button>
    ${topic.is_private?`<button class="btn btn-ghost btn-small" type="button" data-action="topic-password" data-id="${esc(topic.id)}" aria-label="Lihat Password" title="Lihat Password">${actionIcon("key")}</button>`:""}
    ${visibilityButton("topic",topic)}
    <button class="btn btn-ghost btn-small" type="button" data-topic-status="${esc(topic.id)}" data-status="${topic.status}" aria-label="${topic.status==="open"?"Tutup Topik":"Buka Topik"}" title="${topic.status==="open"?"Tutup Topik":"Buka Topik"}">${actionIcon(topic.status==="open"?"close":"reopen")}</button>
    ${deleteTopicButton(topic)}`;
}
async function refreshTopicList(page=state.page,hash=location.hash,projectId=state.project?.id){
  if(state.page!==page||location.hash!==hash)return;
  if(page==="workspace"){
    if(await loadWorkspace()&&state.page===page&&location.hash===hash)updateDirectoryMarkup($("#workspace-results"),workspaceRows());
  }else if(page==="project"&&projectId)await openProject(projectId,false);
}
function unreadCount(item){
  return Number.isSafeInteger(item.unread_count)&&item.unread_count>0?item.unread_count:0;
}
function unreadBadgeLabel(count){
  const label=`${count} pesan belum dibaca`;
  return count?`<span class="pill open unread-badge" role="img" aria-label="${label}" title="${label}">${count}</span>`:"";
}
function unreadBadge(item,kind){
  const count=unreadCount(item);
  return `<span id="unread-${kind}-${esc(item.id)}" data-unread-${kind}="${esc(item.id)}" ${count?"":"hidden"}>${unreadBadgeLabel(count)}</span>`;
}

function renderBrowserBadge() {
  if (conversationWindow) return;
  const direct = state.user?.role === "vendor" ? supportState.unread : state.supportAwaitingCount;
  const total = state.user ? (state.topicUnreadCount || 0) + (direct || 0) : 0;
  if(parent!==window && state.user)parent.postMessage({portalUnread:{topic:state.topicUnreadCount||0,chat:direct||0}},location.origin);
  document.title = (total ? "(" + total + ") " : "") + "Vendor Discussion Portal — Live Chat";
  const icon = document.querySelector('link[rel="icon"]');
  if (!icon || icon.dataset.total === String(total)) return;
  icon.dataset.total = String(total);
  icon.type = total ? "image/svg+xml" : "image/png";
  const number = total > 99 ? "99+" : String(total);
  const badge = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="12" fill="#ad1335"/><text x="16" y="22" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-weight="bold" font-size="' + (number.length>2?15:20) + '">' + number + '</text></svg>';
  icon.href = total ? "data:image/svg+xml," + encodeURIComponent(badge) : "/media/sicepat-favicon.png";
}

function renderTopicNavCount() {
  renderBrowserBadge();
  const badge = $("#topic-nav-count");
  if (!badge) return;
  badge.hidden = state.topicUnreadCount === 0;
  badge.innerHTML = unreadBadgeLabel(state.topicUnreadCount);
}
function applyTopicNavTotal(data,user=state.user){
  if(state.user!==user||state.passwordChangeRequired||!Number.isSafeInteger(data?.total_unread)||data.total_unread<0)return false;
  state.topicUnreadCount=user?data.total_unread:0;
  directoryLive.unreadSnapshot={user,at:Date.now()};
  renderTopicNavCount();
  return true;
}

async function refreshTopicNavCount(user) {
  try {
    const data = await api("/api/topics/unread", {signal:AbortSignal.timeout(10000)});
    if (state.user !== user || state.passwordChangeRequired) return;
    const count = unreadCount(data);
    if (count === state.topicUnreadCount) return;
    state.topicUnreadCount = count;
    renderTopicNavCount();
  } catch (error) {
    if (state.user === user && error.status === 401) {
      state.topicUnreadCount = 0;
      renderTopicNavCount();
    }
  }
}

const directoryPages = new Set(["projects","project","workspace","categories","users"]);
const directoryLive = {socket:null, identity:null, retry:null, delay:1000, ping:null, refresh:null, pending:false, dirty:false, viewDirty:false};

function notificationPanel(){
  return !!state.user && window.frameElement?.dataset?.portalFeature==="notifications"
    && new URLSearchParams(location.search).get("panel")==="notifications";
}
function hostFeed(){
  if(conversationWindow||!state.user||state.passwordChangeRequired||state.needsSetup||window===parent)return;
  try{return parent.portalFeed?.(state.user.id,window.frameElement)}catch{return;}
}
function releaseFeed(){
  directoryLive.unsubscribe?.();
  directoryLive.unsubscribe=null;
  directoryLive.feed=null;
}
function directoryConnected(){
  return directoryLive.feed?.connected()||directoryLive.socket?.readyState===WebSocket.OPEN;
}
window.addEventListener("pagehide",releaseFeed);
window.addEventListener("pageshow",event=>{if(event.persisted)syncDirectorySocket()});
function syncDirectorySocket() {
  if(conversationWindow)return;
  const identity = !state.passwordChangeRequired && !state.needsSetup
    ? state.user?.id || "guest" : null;
  if (identity !== directoryLive.identity) {
    releaseFeed();
    clearTimeout(directoryLive.retry);
    clearInterval(directoryLive.ping);
    directoryLive.socket?.close();
    Object.assign(directoryLive, {identity, socket:null, retry:null, ping:null, delay:1000});
  }
  if (!identity || !networkAvailable() || directoryLive.socket || directoryLive.retry) return;
  const feed=hostFeed();
  if(feed){
    if(directoryLive.feed)return;
    directoryLive.feed=feed;
    directoryLive.unsubscribe=feed.listen(signal=>{
      if(directoryLive.feed!==feed||state.user?.id!==identity||state.passwordChangeRequired)return;
      if(signal==="connected"){queueDirectoryRefresh();void refreshAnnouncement(true);}
      else if(signal==="directory_changed")queueDirectoryRefresh();
      else if(signal==="announcement_changed")void refreshAnnouncement(true);
      else if(signal==="support_changed"&&state.user?.role==="vendor")queueVendorSupportRefresh();
      else if(signal?.type==="portal_notice")portalNotifications.onNotice(signal.noticeId);
      else if(signal?.type==="topic_notification")portalNotifications.onTopicMessage(signal);
    });
    return;
  }
  releaseFeed();
  const url = new URL("/api/directory/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url);
  directoryLive.socket = socket;
  socket.onopen = () => {
    if (directoryLive.socket !== socket) return;
    directoryLive.delay = 1000;
    let awaitingPong = false;
    socket.onmessage = event => {
      if (directoryLive.socket !== socket) return;
      if (event.data === "pong") awaitingPong = false;
      else if (event.data === '{"type":"directory_changed"}') queueDirectoryRefresh();
      else if (event.data === '{"type":"announcement_changed"}') void refreshAnnouncement(true);
      else if (event.data === '{"type":"support_changed"}' && state.user?.role === "vendor") queueVendorSupportRefresh();
      else {
        let notification;
        try { notification = JSON.parse(event.data); } catch { return; }
        if (notification?.type === "portal_notice") portalNotifications.onNotice(notification.noticeId);
        if (notification?.type === "topic_notification") portalNotifications.onTopicMessage(notification);
      }
    };
    directoryLive.ping = setInterval(() => {
      if (awaitingPong) socket.close();
      else if (socket.readyState === WebSocket.OPEN) {
        awaitingPong = true;
        socket.send("ping");
      }
    }, 30000);
    queueDirectoryRefresh();
    void refreshAnnouncement(true);
  };
  socket.onclose = () => {
    if (directoryLive.socket !== socket) return;
    clearInterval(directoryLive.ping);
    directoryLive.socket = null;
    directoryLive.retry = setTimeout(() => {
      directoryLive.retry = null;
      syncDirectorySocket();
    }, retryDelay(directoryLive.delay));
    directoryLive.delay = Math.min(directoryLive.delay * 2, 30000);
  };
}

function queueDirectoryRefresh(refreshView=true) {
  if(conversationWindow)return;
  if(state.page==="projects"&&notificationPanel())return;
  if (document.hidden || !networkAvailable() || !directoryLive.identity || (!state.user && !directoryPages.has(state.page))) return;
  directoryLive.dirty = true;
  directoryLive.viewDirty ||= refreshView !== false;
  if (directoryLive.pending || directoryLive.refresh) return;
  directoryLive.refresh = setTimeout(() => {
    directoryLive.refresh = null;
    void refreshDirectoryView();
  }, 350);
}

function updateDirectoryMarkup(container, markup) {
  if (!container) return;
  const focus = document.activeElement;
  const href = container.contains(focus) && focus?.getAttribute("href");
  container.innerHTML = markup;
  if (href) {
    [...container.querySelectorAll("a[href]")].find(link => link.getAttribute("href") === href)?.focus({preventScroll:true});
  }
}

async function refreshDirectoryView() {
  const {user, page, project} = state;
  if (document.hidden || !networkAvailable() || !directoryLive.identity || state.passwordChangeRequired) return;
  const hash = location.hash;
  const projectList = page === "projects";
  const search = projectList ? state.search.trim() : "";
  const sameView = () => state.user === user && state.page === page && location.hash === hash;
  const refreshView = directoryLive.viewDirty;
  directoryLive.dirty = false;
  directoryLive.viewDirty = false;
  directoryLive.pending = true;
  const embeddedUnread=refreshView&&["projects","workspace"].includes(page);
  let receivedTotal=false;
  let refreshUnread=user&&!embeddedUnread?refreshTopicNavCount(user):null;
  try {
    if (!refreshView || !directoryPages.has(page)) return;
    let path = "/api/projects";
    if (page === "workspace") path = "/api/workspace/topics";
    if (page === "categories") path = "/api/admin/categories";
    if (page === "users") path = "/api/admin/users";
    if (page === "project") {
      if (!project) return;
      path += "/" + encodeURIComponent(project.id);
    }
    if (search) path = "/api/search?q=" + encodeURIComponent(search);
    const data = await api(path);
    if (!sameView() || (projectList && search !== state.search.trim())) return;
    receivedTotal=applyTopicNavTotal(data,user);
    const changed = (before, after) => JSON.stringify(before) !== JSON.stringify(after);
    if (page === "workspace") {
      const topics = data.topics || [];
      if (!changed(state.workspaceTopics, topics)) return;
      setWorkspaceTopics(topics);
      updateDirectoryMarkup($("#workspace-results"), workspaceRows());
    } else if (page === "project") {
      const topics = data.topics || [];
      if (!changed([state.project,state.topics], [data.project,topics])) return;
      Object.assign(state, {project:data.project, topics});
      updateDirectoryMarkup($("#app"), projectView());
    } else if (page === "categories") {
      const categories = data.categories || [];
      if (!changed(state.categories, categories)) return;
      state.categories = categories;
      updateDirectoryMarkup($("#app"), categoriesView());
    } else if (page === "users") {
      const users = data.users || [];
      const vendorTotal = Number(data.vendorTotal || 0);
      if (state.vendorTotal !== vendorTotal) {
        state.vendorTotal = vendorTotal;
        const count = $("#vendor-total");
        if (count) count.textContent = `Total ${vendorTotal} vendor`;
      }
      if (!changed(state.users, users)) return;
      const results = $("#user-results");
      if (results?.contains(document.activeElement)) {
        results.addEventListener("focusout", queueDirectoryRefresh, {once:true});
        return;
      }
      setUserRows(users);
      updateDirectoryMarkup($("#supplier-filters"),supplierFilters());
      // Keep the scrollable height when a live update replaces rows.
      updateDirectoryMarkup(results, userRows(results?.querySelector("tbody")?.rows.length));
      const bulk = $("#bulk-remove-button");
      if (!bulk) return;
      bulk.disabled = state.selectedUsers.size === 0;
      bulk.textContent = `Hapus Akun Terpilih (${state.selectedUsers.size})`;
    } else {
      const before = search ? state.searchResults : state.projects;
      const after = search ? data : (data.projects || []);
      if (!changed(before, after) && !state.searchError) return;
      if (search) {
        state.searchResults = data;
        state.searchError = null;
      } else {
        state.projects = after;
        const summary = $("#project-summary");
        if (summary) updateDirectoryMarkup(summary, projectSummary());
      }
      updateDirectoryMarkup($("#directory-results"), directoryResults());
    }
  } catch (error) {
    if (sameView() && page === "project" && error.status === 404) {
      go("projects", "#/projects");
      queueDirectoryRefresh();
    }
  } finally {
    if(user&&embeddedUnread&&!receivedTotal&&!refreshUnread&&sameView())refreshUnread=refreshTopicNavCount(user);
    await refreshUnread;
    directoryLive.pending = false;
    if (directoryLive.dirty) queueDirectoryRefresh(false);
  }
}
function hiddenBadge(item){
  return item.is_hidden||item.project_hidden?'<span class="pill closed">Tersembunyi</span>':"";
}
function visibilityButton(type,item){
  if(!isProc())return "";
  const label=type==="project"?"Project":"Topik";
  const actionLabel=`${item.is_hidden?"Tampilkan":"Sembunyikan"} ${label}`;
  return `<button class="btn btn-ghost btn-small" type="button" data-action="toggle-visibility"
    data-type="${type}" data-id="${esc(item.id)}" data-hidden="${!!item.is_hidden}" aria-label="${actionLabel}" title="${actionLabel}">${actionIcon(item.is_hidden?"eye":"eyeOff")}</button>`;
}
function deleteTopicButton(topic){
  return state.user?.role==="admin"?`<button class="btn btn-danger btn-small" type="button" data-action="delete-topic"
    data-id="${esc(topic.id)}" aria-label="Hapus Topik" title="Hapus Topik">${actionIcon("trash")}</button>`:"";
}
function projectView(){
  const p=state.project, closedVendor=p.status==="closed"&&state.user?.role==="vendor";
  return `<div class="breadcrumb"><button data-action="home">Project</button><span>›</span><span>${esc(p.name)}</span></div>
  <section class="card project-head">
    <div class="row between wrap"><div class="row wrap"><span class="pill ${p.status==="open"?"open":"closed"}">${p.status==="open"?"● Open":"Closed"}</span>${hiddenBadge(p)}${pinBadge(p)}${unreadBadge(p,"project")}</div>
      ${isProc()?`<div class="row wrap icon-actions"><button class="btn btn-ghost btn-small" type="button" data-action="edit-project" aria-label="Edit Project" title="Edit Project">${actionIcon("edit")}</button>${pinButton(p)}${visibilityButton("project",p)}<button class="btn ${p.status==="open"?"btn-danger":"btn-primary"} btn-small" data-action="toggle-project" aria-label="${p.status==="open"?"Tutup Project":"Buka Kembali"}" title="${p.status==="open"?"Tutup Project":"Buka Kembali"}">${actionIcon(p.status==="open"?"close":"reopen")}</button>
        ${state.user?.role==="admin"?`<button class="btn btn-danger btn-small" type="button" data-action="delete-project" data-id="${esc(p.id)}" aria-label="Hapus Project" title="Hapus Project">${actionIcon("trash")}</button>`:""}</div>`:""}
    </div>
    <h1>${esc(p.name)}</h1><p>${esc(p.description)}</p>
    <div class="project-meta"><span>${esc(p.category||"")}</span><span>Periode: ${esc(p.period||"")}</span><span>${p.participant_count||0} peserta</span><span>${p.message_count||0} pesan</span></div>
  </section>
  ${closedVendor?`<div class="alert">Project telah ditutup. Riwayat percakapan hanya dapat diakses oleh Procurement.</div>`:""}
  <div class="section-head"><div><h2>Topik Diskusi</h2><p>Pilih topik untuk membuka ruang live chat.</p></div>${isProc()?`<button class="btn btn-primary" data-action="create-topic">＋ Buat Topik</button>`:""}</div>
  ${state.topics.length?`<div class="topic-list" data-project-topics>${state.topics.map(t=>`<article class="card topic-card${t.is_private?" topic-private":""}${t.is_pinned?" topic-pinned":""}" data-project-topic-id="${esc(t.id)}" ${closedVendor?"":`data-topic="${esc(t.id)}"`}>
    <div class="topic-icon" aria-hidden="true">▤</div><div class="grow"><div class="row wrap"><h3>${closedVendor?esc(t.title):`<a target="_blank" rel="noopener noreferrer" href="?view=conversation#/chat/${encodeURIComponent(p.id)}/${encodeURIComponent(t.id)}">${esc(t.title)}</a>`}</h3><span class="pill ${t.status==="open"?"open":"closed"}">${t.status==="open"?"Open":"Topik Ditutup"}</span>${t.is_private?'<span class="pill private">Topik Privat</span>':""}${priorityBadge(t)}${pinBadge(t)}${hiddenBadge(t)}${unreadBadge(t,"topic")}</div><p>${esc(t.description)}</p></div>
    ${closedVendor||t.message_count==null?"":`<div class="topic-count">${t.message_count} pesan<br><span class="soft">${t.last_activity?fmtTime(t.last_activity):"—"}</span></div>`}
    ${isProc()?`<div class="row wrap icon-actions">${topicActions(t)}</div>`:""}
  </article>`).join("")}</div>`:emptyTopicList()}
  <div class="row" style="margin-top:20px"><button class="btn btn-ghost" data-action="home">← Kembali ke project</button></div>`;
}
function emptyTopicList(){
  return '<div class="card empty"><strong>Belum ada topik</strong>Procurement akan menambahkan topik klarifikasi untuk project ini.</div>';
}
function lockedTopicView(){
  const topic=state.topic;
  return `<section class="auth-wrap card">
    <div class="eyebrow">Topik Privat</div>
    <h1>${esc(topic.title)}</h1>
    <p>${esc(topic.description)}</p>
    <form data-form="unlock-topic">
      <div class="field"><label for="unlock-password">Password topik</label><input class="input" id="unlock-password" type="password" name="password" required maxlength="128" autocomplete="off"></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="${conversationWindow?"close-window":"open-project"}">${conversationWindow?"Tutup jendela":"Kembali"}</button><button class="btn btn-primary">Buka Diskusi</button></div>
    </form>
  </section>`;
}
function httpsReferenceUrl(value){
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&!url.username&&!url.password?url.href:null;
  }catch{return null}
}
function chatReferenceHTML(value){
  if(!state.user)return "";
  const url=httpsReferenceUrl(value);
  if(!url&&!isProc())return "";
  return `<div class="chat-reference">
    ${url?`<strong>Link Reffensi:</strong><a href="${esc(url)}" title="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`:""}
    ${isProc()?`<button class="btn btn-ghost btn-small" type="button" data-action="edit-topic-reference">${url?"Edit Link":"Tambah Link"}</button>`:""}
  </div>`;
}
function updateChatReference(){
  const slot=$("#chat-reference-slot");
  if(slot)slot.innerHTML=chatReferenceHTML(state.context?.referenceUrl);
}
function chatInfoButton(panel) {
  return '<button class="chat-info-trigger" type="button" aria-label="Informasi percakapan" data-info-panel="'+panel+'">i</button>';
}
const chatBackButton = '<button class="btn btn-ghost btn-small" data-action="chat-back" aria-label="Kembali">←</button>';
function chatView(){
  const c=state.context||{},p=state.project,t=state.topic;
  const closedProject=p?.status==="closed",closedTopic=t?.status==="closed";
  const canSend=!!state.user&&!closedProject&&(isProc()||!closedTopic);
  document.title=conversationWindow?`${t.title} — Diskusi SiCepat`:"Vendor Discussion Portal — Live Chat";
  return `${conversationWindow?"":`<div class="breadcrumb"><button data-chat-project-name data-action="open-project" data-id="${esc(p?.id||"")}">${esc(p?.name||"Project")}</button><span>›</span><span data-chat-topic-name>${esc(t.title)}</span></div>`}
  <section class="chat-shell">
    <div class="chat-head">
      ${conversationWindow?"":`<button class="btn btn-ghost btn-small" data-action="open-project" data-id="${esc(p?.id||"")}">←</button>`}
      <div class="grow"><h2 data-chat-topic-name>${esc(t.title)}</h2></div>
      <span class="connection ${state.wsState==="online"?"online":state.wsState==="offline"?"offline":""}" id="connection">${state.wsState==="online"?"Realtime aktif":state.wsState==="offline"?"Menghubungkan…":"Menghubungkan…"}</span>
      ${chatInfoButton("chat-panel-info")}
      ${conversationWindowButton(`#/chat/${encodeURIComponent(p?.id||"")}/${encodeURIComponent(t?.id||"")}`)}
      ${isProc()?`<div class="row wrap chat-staff-actions"><button class="btn btn-ghost btn-small" data-action="toggle-topic">${t.status==="open"?"Tutup Topik":"Buka Topik"}</button>${deleteTopicButton(t)}</div>`:""}
    </div>
    <div class="chat-tab-panel chat-tab-panel-chat" id="chat-panel-chat" data-chat-panel="chat">
      <div class="messages" id="messages">${messagesHTML()}</div>
      ${closedProject?`<div class="composer"><div class="alert">Project Closed — ruang chat bersifat arsip dan tidak menerima pesan baru.</div></div>`:!canSend?`<div class="composer"><div class="alert">Topik ditutup oleh Procurement. Anda masih dapat membaca riwayat diskusi.</div></div>`:
      `<form class="composer" data-form="message">
        <div id="reply-bar"></div>
        <div class="composer-row">
          <textarea name="body" id="message-input" rows="1" maxlength="5000" placeholder="Tulis pertanyaan atau balasan… (Enter kirim)"></textarea>
          <button class="send" aria-label="Kirim pesan">➤</button>
        </div>
      </form>`}
    </div>
    <div class="chat-tab-panel chat-tab-panel-info" id="chat-panel-info" data-chat-panel="info" hidden>
      <section class="chat-info-card">
        <div class="chat-info-eyebrow">INFORMASI TOPIK</div>
        <div class="chat-info-row"><span>Project</span><strong data-chat-project-name>${esc(p?.name||"")}</strong></div>
        ${p?.description?`<div class="chat-info-row"><span>Keterangan project</span><p>${esc(p.description)}</p></div>`:""}
        <div class="chat-info-row"><span>Topik</span><p>${esc(t.description||"—")}</p></div>
        <div class="chat-info-status"><span>Status</span><span data-chat-topic-status class="pill ${t.status==="open"?"open":"closed"}">${t.status==="open"?"Open":"Topik Ditutup"}</span>${t.is_private?'<span class="pill private">Topik Privat</span>':""}</div>
      </section>
      <section class="chat-info-card chat-privacy-card">
        <div class="chat-info-eyebrow">IDENTITAS DAN PRIVASI</div>
        ${isProc()?'<p><strong>Mode Procurement:</strong> Anda dapat melihat kode per topik dan identitas vendor. Vendor lain hanya melihat kode.</p>'
          :`<p>Kode Anda di topik ini <b>${esc(c.myAlias||"")}</b>. Vendor lain tidak dapat melihat nama perusahaan atau username Anda.</p>`}
      </section>
      <section class="chat-info-card chat-message-info-card">
        <div class="chat-info-eyebrow">PESAN DAN PANDUAN</div>
        <p class="chat-info-note">${isProc()?(t.is_private?"Pesan terlihat oleh peserta yang memiliki akses ke topik privat.":"Pesan Procurement langsung terlihat oleh seluruh vendor."):"Pesan tampil dengan alias anonim."}</p>
        <details class="chat-help chat-info-help"><summary aria-label="Panduan format pesan">ⓘ Panduan</summary><span>Markdown: <strong>**tebal**</strong>, <em>_miring_</em>, <code>kode</code>. Enter untuk kirim, Shift+Enter untuk baris baru.</span></details>
      </section>
      <section class="chat-info-card chat-reference-card">
        <div class="chat-info-eyebrow">TAUTAN REFERENSI</div>
        <div id="chat-reference-slot">${chatReferenceHTML(c.referenceUrl)||(isProc()?"":"<p class=\"chat-info-note\">Belum ada tautan referensi.</p>")}</div>
      </section>
    </div>
  </section>`;
}
function messagesHTML(){
  if(!state.messages.length)return `<div class="empty"><strong>Belum ada pesan</strong>Jadilah yang pertama memulai diskusi di topik ini.</div>`;
  let out=state.chatHistory?.olderBefore
    ?`<div class="row" style="justify-content:center"><button class="btn btn-ghost btn-small" type="button" data-action="load-older-messages" ${state.chatHistory.loading?"disabled":""}>Muat pesan sebelumnya</button></div>`
    :"";
  let lastDay="";
  for(const m of state.messages){
    const day=fmtDay(m.createdAt);
    if(day!==lastDay){out+=`<div class="day-sep">${esc(day)}</div>`;lastDay=day}
    const parent=m.replyTo?state.messages.find(x=>x.id===m.replyTo):null;
    const hidden=m.visibility!=="visible";
    out+=`<div class="message ${m.senderRole==="procurement"?"official":""} ${m.isMine?"mine":""}" id="msg-${esc(m.id)}">
      <div class="message-avatar ${m.senderRole==="procurement"?"proc":""}">${m.senderRole==="procurement"?"PR":esc(m.senderLabel)}</div>
      <div class="message-main">
        <div class="message-top"><strong>${esc(m.senderLabel)}</strong>${isProc()&&m.senderCompany?`<small class="soft">· ${esc(m.senderCompany)}</small>`:""}${m.senderRole==="procurement"?`<span class="pill message-role">Procurement</span>`:""}
          ${hidden?`<span class="pill closed">${m.visibility==="hidden"?"Disembunyikan":"Dihapus"}</span>`:""}
          <time>${fmtTime(m.createdAt)}</time>
          <span class="message-tools">
            ${!hidden?`<button data-reply="${esc(m.id)}">Balas</button>`:""}
            ${isProc()?`<button data-moderate="${esc(m.id)}" data-visibility="${hidden?"visible":"hidden"}">${hidden?"Pulihkan":"Sembunyikan"}</button>${state.user.role==="admin"?`<button data-moderate="${esc(m.id)}" data-visibility="deleted">Hapus</button>`:""}`:""}
          </span>
        </div>
        ${parent?`<div class="reply-preview">Membalas ${esc(parent.senderLabel)}: ${esc(parent.body.slice(0,120))}</div>`:""}
        <div class="message-body" ${hidden?'style="opacity:.55"':""}>${renderMarkdown(m.body)}</div>
        ${hidden&&m.modReason&&isProc()?`<div class="soft" style="font-size:10px;margin-top:5px">Alasan moderasi: ${esc(m.modReason)}</div>`:""}
        ${m.files?.length?`<div class="message-files">${m.files.map(f=>`<span class="row wrap"><a class="file-chip" href="/api/files/${encodeURIComponent(f.id)}" target="_blank" rel="noopener">▧ ${esc(f.name)} <small>${fmtSize(f.size)} · ${f.access==="private"?"Privat":"Shared"}</small></a>${isProc()&&f.access==="private"?`<button class="btn btn-ghost btn-small" data-publish-file="${esc(f.id)}">Publikasikan salinan sanitasi</button>`:""}</span>`).join("")}</div>`:""}
      </div></div>`;
  }
  return out;
}
function renderMessages(keepBottom=true){
  const box=$("#messages");if(!box)return;
  const offset=box.scrollTop;
  const bottom=box.scrollHeight-offset-box.clientHeight<100;
  box.innerHTML=messagesHTML();
  box.scrollTop=keepBottom||bottom?box.scrollHeight:offset;
}
async function loadMessages({resetHistory=false,incremental=false,messageId=null}={}){
  const history=state.chatHistory;
  if(!history)return;
  history.messageIds ||= new Set();
  if(messageId)history.messageIds.add(messageId);
  history.refreshQueued=true;
  history.fullRefreshQueued ||= !incremental||resetHistory;
  history.resetHistoryQueued ||= resetHistory;
  if(history.refreshRequest)return history.refreshRequest;
  history.refreshRequest=(async()=>{
    do{
      const options={resetHistory:history.resetHistoryQueued,incremental:!history.fullRefreshQueued};
      history.refreshQueued=false;history.fullRefreshQueued=false;history.resetHistoryQueued=false;
      await performLoadMessages(options);
    }while(history.refreshQueued&&state.chatHistory===history);
  })().finally(()=>{history.refreshRequest=null});
  return history.refreshRequest;
}
async function performLoadMessages({resetHistory=false,incremental=false}={}){
  const topic=state.topic;
  const history=state.chatHistory;
  if(!topic||!history)return;
  if(resetHistory){
    history.loadedEarlier=false;
    history.olderBefore=null;
    history.epoch++;
  }
  const request=++history.latestRequest;
  const hash=location.hash;
  const after=incremental&&!resetHistory?history.nextCursor:null;
  const ids=after?[...history.messageIds].slice(0,100):[];
  if(after)for(const id of ids)history.messageIds.delete(id);
  else history.messageIds.clear();
  let data;
  try{
    data=await api(`/api/topics/${encodeURIComponent(topic.id)}/messages${after?`?after=${encodeURIComponent(after)}${ids.length?`&include=${encodeURIComponent(JSON.stringify(ids))}`:""}`:""}`);
  }catch(error){
    for(const id of ids)history.messageIds.add(id);
    throw error;
  }
  if(state.page!=="chat"||state.topic!==topic||state.chatHistory!==history||location.hash!==hash||history.latestRequest!==request)return;
  const first=data.messages[0];
  const earlier=after?state.messages:first&&history.loadedEarlier
    ?state.messages.filter(message=>message.createdAt<first.createdAt||
      (message.createdAt===first.createdAt&&message.id<first.id))
    :[];
  if(!after&&!earlier.length){
    history.olderBefore=data.older_before;
    history.loadedEarlier=false;
  }
  const previousReference=state.context?.referenceUrl;
  state.context=data.context;
  const messages=new Map(earlier.map(message=>[message.id,message]));
  for(const message of data.messages)messages.set(message.id,message);
  state.messages=[...messages.values()].sort((a,b)=>a.createdAt-b.createdAt||(a.id<b.id?-1:a.id>b.id?1:0));
  if(previousReference!==data.context.referenceUrl)updateChatReference();
  history.latestCursor=data.read_cursor||(after?history.latestCursor:null);
  history.nextCursor=Object.hasOwn(data,"next_cursor")?data.next_cursor:history.nextCursor;
  if((data.has_more&&data.next_cursor)||history.messageIds.size){history.refreshQueued=true;}
  if(state.project){
    if(data.context.projectId && data.context.projectId!==state.project.id)syncChatProject(data.context);
    state.project.status=data.context.projectStatus;
    state.project.name=data.context.projectName;
    for(const label of document.querySelectorAll("[data-chat-project-name]"))label.textContent=state.project.name;
  }
  state.topic.status=data.context.topicStatus;
  state.topic.title=data.context.topicTitle;
  for(const label of document.querySelectorAll("[data-chat-topic-name]"))label.textContent=state.topic.title;
  renderMessages(false);
  updateConnection();
  markMessagesRead(data.read_cursor);
}
function markMessagesRead(cursor){
  const history=state.chatHistory;
  const topic=state.topic;
  const project=state.project;
  const user=state.user;
  if(!cursor||!history||history.lastRead===cursor||!topic||!project||!user||state.page!=="chat"||document.hidden)return;
  history.lastRead=cursor;
  history.readQueue=history.readQueue.then(async()=>{
    if(state.user!==user)return;
    const data=await api(`/api/topics/${encodeURIComponent(topic.id)}/read`,{method:"POST",body:{cursor}});
    if(state.user!==user)return;
    const remaining=unreadCount(data);
    const difference=remaining-unreadCount(topic);
    topic.unread_count=remaining;
    for(const item of new Set([project,...state.projects,...(state.searchResults?.projects||[])])){
      if(item.id===project.id)item.unread_count=Math.max(0,unreadCount(item)+difference);
    }
    queueDirectoryRefresh();
  }).catch(error=>{
    if(history.lastRead===cursor)history.lastRead=null;
    console.error(error);
  });
}
async function loadOlderMessages(button){
  const topic=state.topic;
  const history=state.chatHistory;
  const before=history?.olderBefore;
  if(!before||history.loading)return;
  const epoch=history.epoch;
  history.loading=true;
  button.disabled=true;
  try{
    const data=await api(`/api/topics/${encodeURIComponent(topic.id)}/messages?before=${encodeURIComponent(before)}`);
    if(state.page!=="chat"||state.topic!==topic||state.chatHistory!==history||history.olderBefore!==before||history.epoch!==epoch)return;
    const box=$("#messages");
    const offset=box.scrollHeight-box.scrollTop;
    const currentIds=new Set(state.messages.map(message=>message.id));
    const earlier=data.messages.filter(message=>!currentIds.has(message.id));
    state.messages=[...earlier,...state.messages];
    history.olderBefore=data.older_before;
    history.loadedEarlier=history.loadedEarlier||earlier.length>0;
    history.loading=false;
    renderMessages(false);
    box.scrollTop=box.scrollHeight-offset;
    if(document.hidden)history.earlierCursor=data.read_cursor;
    else markMessagesRead(data.read_cursor);
  }finally{
    history.loading=false;
    if(state.chatHistory===history){
      const nextButton=$('[data-action="load-older-messages"]');
      if(nextButton)nextButton.disabled=false;
    }
  }
}
function updateConnection(){
  const el=$("#connection");if(!el)return;
  el.className=`connection ${state.wsState==="online"?"online":state.wsState==="offline"?"offline":""}`;
  el.textContent=state.wsState==="online"?"Realtime aktif":state.wsState==="offline"?"Terputus · mencoba ulang":"Menghubungkan…";
}
function refreshChatAccess(){
  closeSocket();
  state.messages=[];state.context=null;
  $("#messages")?.replaceChildren();
  $("#chat-reference-slot")?.replaceChildren();
  $(".composer")?.remove();
  void route();
}

function syncChatProject(context) {
  if (!context.projectId || !state.topic || !state.project || state.project.id === context.projectId) return;
  const suffix = "/" + encodeURIComponent(state.topic.id);
  const oldRoute = "#/chat/" + encodeURIComponent(state.project.id) + suffix;
  if (location.hash === oldRoute) history.replaceState(null, "", "#/chat/" + encodeURIComponent(context.projectId) + suffix);
  state.topic.project_id = context.projectId;
  state.project = { id: context.projectId, name: context.projectName, status: context.projectStatus };
}
async function leaveDeletedTopic(topicId){
  if(state.topic?.id!==topicId)return;
  if(conversationWindow){showConversationUnavailable("Topik ini sudah dihapus atau akses Anda telah berakhir.");return}
  const projectId=state.project?.id;
  closeSocket();
  closeModal();
  Object.assign(state,{topic:null,context:null,chatHistory:null,messages:[],replyTo:null,selectedFiles:[],publishFileId:null});
  forgetTopic(topicId);
  if(!projectId){go("projects","#/projects");return}
  const destination=`#/project/${encodeURIComponent(projectId)}`;
  history.replaceState(null,"",destination);
  go("project");
  toast("Topik ini sudah dihapus.");
  try{
    await openProject(projectId,false);
  }catch{
    if(location.hash===destination)go("projects","#/projects");
  }
}
function forgetTopic(topicId){
  state.topics=state.topics.filter(topic=>topic.id!==topicId);
  state.workspaceTopics=state.workspaceTopics.filter(topic=>topic.topic_id!==topicId);
  if(state.searchResults)state.searchResults.topics=state.searchResults.topics.filter(topic=>topic.id!==topicId);
}
function connectSocket(topicId){
  if(!networkAvailable())return;
  if(state.socketTopic===topicId&&state.socket&&[WebSocket.OPEN,WebSocket.CONNECTING].includes(state.socket.readyState))return;
  closeSocket();state.socketTopic=topicId;state.wsState="connecting";updateConnection();
  const scheme=location.protocol==="https:"?"wss":"ws";
  const ws=new WebSocket(`${scheme}://${location.host}/api/topics/${encodeURIComponent(topicId)}/ws`);
  state.socket=ws;
  ws.onopen=()=>{
    if(state.socket!==ws)return;
    state.wsState="online";topicRetryDelay=1000;updateConnection();
    clearInterval(state.socketPing);
    state.socketPing=setInterval(()=>{if(ws.readyState===WebSocket.OPEN)ws.send("authping")},30000);
  };
  ws.onmessage=async(event)=>{
    if(state.socket!==ws||event.data==="pong")return;
    try{const payload=JSON.parse(event.data);
      if(payload.type==="project_status"&&payload.status==="closed"&&state.user?.role==="vendor"){
        toast("Project ditutup Procurement. Akses vendor ke histori dihentikan.","error");
        closeSocket();await loadProjects();await openProject(state.project.id,false);return;
      }
      await loadMessages({resetHistory:["moderation","file_published"].includes(payload.type),incremental:payload.type==="message",messageId:payload.type==="message"?payload.messageId:null});
      if(state.socket!==ws)return;
      if(["topic_status","project_status"].includes(payload.type)){render();return}
      if(["message","moderation","file_published"].includes(payload.type)) {
        const target=payload.messageId?document.getElementById(`msg-${payload.messageId}`):null;
        if(target)target.scrollIntoView({block:"nearest"});
      }
    }catch(err){
      if(state.socket===ws&&(err.code==="TOPIC_LOCKED"||err.status===404))refreshChatAccess();
      else console.error(err);
    }
  };
  ws.onclose=(event)=>{
    if(state.socket!==ws)return;
    clearInterval(state.socketPing);state.socketPing=null;
    state.wsState="offline";updateConnection();
    if(event.code===1008&&event.reason==="Project closed"){
      closeSocket();openProject(state.project.id).catch(error=>toast(error.message,"error"));return;
    }
    if(event.code===1008&&event.reason==="Topic access changed"){
      refreshChatAccess();
      return;
    }
    if(event.code===1008&&event.reason==="Topic deleted"){
      void leaveDeletedTopic(topicId);
      return;
    }
    if(event.code===1008){
      clearSessionView();
      go("login","#/login");toast("Sesi berakhir. Silakan masuk kembali.","error");return;
    }
    const delay=retryDelay(topicRetryDelay);
    topicRetryDelay=Math.min(topicRetryDelay*2,30000);
    state.reconnect=setTimeout(async()=>{
      if(state.socket!==ws||state.page!=="chat"||state.topic?.id!==topicId)return;
      if(!networkAvailable()){connectSocket(topicId);return;}
      try{await loadMessages({resetHistory:true})}catch(err){
        if(state.socket===ws&&(err.code==="TOPIC_LOCKED"||err.status===404)){refreshChatAccess();return}
      }
      if(state.socket===ws)connectSocket(topicId);
    },delay);
  };
  ws.onerror=()=>{try{ws.close()}catch{}};
}
async function loadCategories() {
  if (!isProc()) return;
  const endpoint = state.user.role === "admin" ? "/api/admin/categories" : "/api/categories";
  const data = await api(endpoint);
  state.categories = data.categories || [];
}

async function loadWorkspace() {
  const user=state.user;
  const data = await api("/api/workspace/topics");
  if(state.user!==user)return false;
  setWorkspaceTopics(data.topics || []);
  applyTopicNavTotal(data,user);
  return true;
}

function setWorkspaceTopics(topics){
  state.workspaceTopics=topics;
  const summary=$("#workspace-summary");
  if(summary)updateDirectoryMarkup(summary,workspaceSummary());
}
const workspaceFilters = [["all","Semua"],["open","Open Public"],["closed","Closed"]];
const workspaceSorts = [["new","Terbaru"],["messages","Pesan terbanyak"],["name","Nama A–Z"]];

function workspaceSummary(){
  const total=state.workspaceTopics.length;
  const open=state.workspaceTopics.filter(workspaceTopicOpen).length;
  return directoryStats([["grid","Total Topik",total],["workspace","Topik Open",open],["archive","Topik Closed",total-open]]);
}

function workspaceSelection() {
  const query=(state.workspaceSearch||"").trim().toLocaleLowerCase("id");
  const status=state.workspaceStatus||"all";
  const sort=state.workspaceSort||"new";
  return state.workspaceTopics.filter(topic=>{
    const open=workspaceTopicOpen(topic);
    if(status==="open"&&!open || status==="closed"&&open)return false;
    return !query || [topic.topic_title,topic.topic_description,topic.project_name].some(value=>
      String(value||"").toLocaleLowerCase("id").includes(query));
  }).sort((a,b)=>{
    const pinned=comparePins(a,b);
    if(pinned)return pinned;
    if(sort==="name")return a.topic_title.localeCompare(b.topic_title,"id")||a.topic_id.localeCompare(b.topic_id);
    if(sort==="messages"&&(b.message_count||0)!==(a.message_count||0))return (b.message_count||0)-(a.message_count||0);
    return (b.last_activity??b.created_at)-(a.last_activity??a.created_at)||a.topic_title.localeCompare(b.topic_title,"id");
  });
}

function workspaceRows() {
  const rows = workspaceSelection().map(t => {
    const open=workspaceTopicOpen(t);
    const canOpen=isProc()||t.project_status==="open";
    const titleId=`workspace-title-${esc(t.topic_id)}`;
    const item=topicListItem(t);
    const snippet=t.can_read?String(t.last_message||"").replace(/\s+/g," ").slice(0,240):"";
    const href=`?view=conversation#/chat/${encodeURIComponent(t.project_id)}/${encodeURIComponent(t.topic_id)}`;
    const time=t.can_read&&t.last_activity?fmtTime(t.last_activity):"";
    const preview=snippet||String(t.topic_description||"").replace(/\s+/g," ").slice(0,160);
    return `<article class="workspace-row${t.is_private?" topic-private":""}${t.is_pinned?" topic-pinned":""}">
      ${canOpen?`<a class="workspace-row-link" target="_blank" rel="noopener noreferrer" href="${href}" aria-labelledby="${titleId}"></a>`:""}
      <span class="workspace-row-icon" aria-hidden="true">${actionIcon("workspace")}</span>
      <div class="workspace-row-main">
        <div class="workspace-row-title"><h3 id="${titleId}">${esc(t.topic_title)}</h3>${t.is_private?'<span class="pill private">Privat</span>':""}${priorityBadge(item)}${pinBadge(item)}${hiddenBadge(item)}${unreadBadge(item,"topic")}</div>
        <div class="workspace-row-sub">${preview?`<span class="workspace-row-snippet">${esc(preview)}</span>`:""}<span class="workspace-row-project">${esc(t.project_name)}</span>${t.can_read?`<span class="workspace-row-count">${Number(t.message_count||0)} pesan</span>`:""}</div>
      </div>
      <div class="workspace-row-side"><span class="pill ${open?"open":"closed"}">${open?"Open":"Closed"}</span>${time?`<span class="workspace-row-time">${time}</span>`:""}<strong class="workspace-row-cta">${canOpen?'Buka topik <span aria-hidden="true">→</span>':"Ditutup"}</strong></div>
      ${isProc()?`<div class="workspace-row-actions">${topicActions(item)}</div>`:""}
    </article>`;
  }).join("");
  if(rows)return '<div class="workspace-list">' + rows + '</div>';
  const filtered=state.workspaceSearch?.trim()||(state.workspaceStatus&&state.workspaceStatus!=="all");
  return `<div class="card empty" role="status"><strong>${filtered?"Tidak ada topik yang cocok":"Belum ada topik"}</strong>${filtered?"Coba kata kunci atau filter lain.":"Topik baru akan muncul di sini."}</div>`;
}
function workspaceTopicOpen(topic){
  return topic.topic_status==="open"&&topic.project_status==="open";
}

function workspaceView() {
  const status=state.workspaceStatus||"all", sort=state.workspaceSort||"new";
  return `<section class="portal-directory crystal-projects topic-directory">
    <dl class="crystal-stats" id="workspace-summary" aria-label="Ringkasan topik">${workspaceSummary()}</dl>
    <div class="section-head directory-heading">
      <h2>Daftar Topik</h2>
      ${isProc()?'<button class="btn btn-primary" type="button" data-action="create-topic">＋ Buat Topik</button>':""}
    </div>
    <div class="toolbar directory-filters">
      <label class="crystal-project-search">${actionIcon("search")}<input type="search" class="input directory-search" id="workspace-search" aria-label="Cari topik atau project" placeholder="Cari topik atau project…" value="${esc(state.workspaceSearch||"")}"></label>
      <div class="directory-filter-buttons" role="group" aria-label="Status topik">
        ${workspaceFilters.map(([value,label])=>`<button type="button" class="btn btn-ghost btn-small" data-action="workspace-filter" data-status="${value}" aria-pressed="${value===status}">${label}</button>`).join("")}
      </div>
      <select class="input select directory-sort" id="workspace-sort" aria-label="Urutkan topik">
        ${workspaceSorts.map(([value,label])=>`<option value="${value}" ${value===sort?"selected":""}>${label}</option>`).join("")}
      </select>
      <button class="btn btn-ghost btn-small" type="button" data-action="save-workspace-view">Simpan tampilan</button>
    </div>
    <div id="workspace-results">${workspaceRows()}</div>
  </section>`;
}

function categoriesView() {
  const rows = state.categories.map((c, index) =>
    '<tr><td><b>' + esc(c.name) + '</b></td><td>' + Number(c.usage_count || 0) + '</td><td><span class="pill ' + (c.is_active ? "open" : "closed") + '">' + (c.is_active ? "Aktif" : "Nonaktif") + '</span></td>' +
    '<td><div class="row"><button class="btn btn-ghost btn-small" data-category-action="move-up" data-id="' + esc(c.id) + '" ' + (index === 0 ? "disabled" : "") + '>↑</button><button class="btn btn-ghost btn-small" data-category-action="move-down" data-id="' + esc(c.id) + '" ' + (index === state.categories.length - 1 ? "disabled" : "") + '>↓</button></div></td>' +
    '<td><div class="row wrap"><button class="btn btn-ghost btn-small" data-category-action="edit" data-id="' + esc(c.id) + '">Edit</button><button class="btn btn-ghost btn-small" data-category-action="toggle" data-id="' + esc(c.id) + '" data-active="' + (c.is_active ? "1" : "0") + '">' + (c.is_active ? "Nonaktifkan" : "Aktifkan") + '</button><button class="btn btn-danger btn-small" data-category-action="delete" data-id="' + esc(c.id) + '">Hapus</button></div></td></tr>'
  ).join("");
  return '<div class="section-head"><div><div class="eyebrow">Super Admin</div><h2>Pengaturan Kategori</h2><p>Kelola kategori project. Kategori yang dipakai project harus dipindahkan ke pengganti sebelum dihapus.</p></div><button class="btn btn-primary" data-category-action="create">＋ Tambah Kategori</button></div>' +
    (rows ? '<div class="card table-scroll"><table class="admin-table"><thead><tr><th>Kategori</th><th>Project</th><th>Status</th><th>Urutan</th><th>Aksi</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="card empty"><strong>Belum ada kategori</strong>Buat kategori pertama untuk project baru.</div>');
}

function categoryModal(categoryId = "") {
  const category = state.categories.find(c => c.id === categoryId);
  const edit = !!category;
  const body = '<form data-form="' + (edit ? "update-category" : "create-category") + '">' +
    (edit ? '<input type="hidden" name="id" value="' + esc(category.id) + '">' : "") +
    '<div class="field"><label>Nama kategori</label><input class="input" name="name" required minlength="2" maxlength="80" value="' + esc(category?.name || "") + '"></div>' +
    (edit ? '<label class="category-active-control"><input type="checkbox" name="is_active" ' + (category.is_active ? "checked" : "") + '> Kategori aktif untuk project baru</label>' : "") +
    '<div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button class="btn btn-primary">' + (edit ? "Simpan" : "Tambah Kategori") + '</button></div></form>';
  openModal(edit ? "Edit Kategori" : "Tambah Kategori", "Perubahan kategori dicatat pada audit log.", body);
}

function deleteCategoryModal(categoryId) {
  const category = state.categories.find(c => c.id === categoryId);
  if (!category) return;
  const alternatives = state.categories.filter(c => c.id !== category.id && c.is_active);
  const replacement = Number(category.usage_count || 0) > 0;
  const body = '<form data-form="delete-category"><input type="hidden" name="id" value="' + esc(category.id) + '">' +
    '<p>Hapus kategori <b>' + esc(category.name) + '</b>?</p>' +
    (replacement ? '<div class="field"><label>Kategori pengganti untuk ' + Number(category.usage_count) + ' project</label><select class="input" name="replacementId" required>' + alternatives.map(c => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join("") + '</select></div>' : '<p class="soft">Kategori ini belum digunakan oleh project.</p>') +
    '<div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button class="btn btn-danger">Hapus Kategori</button></div></form>';
  openModal("Hapus Kategori", replacement ? "Project yang memakai kategori ini akan dipindahkan ke kategori pengganti." : "Kategori akan dihapus.", body);
}

function durationLabel(milliseconds) {
  if (milliseconds == null || milliseconds < 0) return "Belum dijawab";
  const minutes = Math.floor(milliseconds / 60000);
  if (minutes < 1) return "kurang dari 1 menit";
  if (minutes < 60) return minutes + " menit";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours + " jam" + (rest ? " " + rest + " menit" : "");
}

function supportMessagesHTML(messages, procurementView) {
  if (!messages?.length) return '<div class="support-empty">Belum ada pesan.</div>';
  let previousDay="";
  return messages.map(m => {
    const day=fmtDay(m.created_at);
    const separator=day===previousDay?"":`<div class="chat-day-separator">${esc(day)}</div>`;
    previousDay=day;
    const automatic = Boolean(m.is_automatic);
    const vendor = m.sender_role === "vendor";
    const mine = !automatic && (procurementView ? !vendor : vendor);
    const label = automatic ? "Pesan otomatis Procurement"
      : vendor ? (procurementView ? m.sender_name || "Vendor" : "Anda")
      : m.sender_name ? "Procurement · " + m.sender_name : "Procurement";
    return separator + '<div class="support-message ' + (automatic ? "automatic " : "") + (mine ? "mine" : "") + '"><div class="support-message-meta"><b>' + esc(label) + '</b></div><div class="support-message-body">' + renderMarkdown(m.body) + '</div><time>' + fmtTime(m.created_at) + '</time></div>';
  }).join("");
}

function replaceSupportMarkup(root, markup, conversationId) {
  const search = root.querySelector("#support-conversation-search");
  const searchFocused = search && search === document.activeElement;
  const previous = root.querySelector("form:is([data-form='support-message'],[data-form='admin-support-message']) [name='body']");
  const sameConversation = root.dataset.supportConversation === conversationId;
  const focused = sameConversation && previous === document.activeElement;
  const previousMessages = root.querySelector(".support-messages, .support-admin-messages");
  const scrollTop = previousMessages?.scrollTop || 0;
  const wasNearBottom = !previousMessages || previousMessages.scrollHeight - previousMessages.clientHeight - scrollTop < 48;
  root.innerHTML = markup;
  if (searchFocused) {
    const nextSearch = root.querySelector("#support-conversation-search");
    if (nextSearch) {
      nextSearch.focus({preventScroll:true});
      nextSearch.setSelectionRange(search.selectionStart, search.selectionEnd);
    }
  }
  if (conversationId) root.dataset.supportConversation = conversationId;
  else delete root.dataset.supportConversation;
  const input = root.querySelector("form:is([data-form='support-message'],[data-form='admin-support-message']) [name='body']");
  if (sameConversation && input && previous) {
    input.value = previous.value;
    resizeChatInput(input);
    if (focused) {
      input.focus({preventScroll:true});
      input.setSelectionRange(previous.selectionStart, previous.selectionEnd);
    }
  }
  const messages = root.querySelector(".support-messages, .support-admin-messages");
  if (messages) messages.scrollTop = sameConversation && !wasNearBottom ? scrollTop : messages.scrollHeight;
}

function renderSupportWidget() {
  const root = $("#support-root");
  if (!root) return;
  // Chat routes manage their own composer.
  if (state.page === "chat" || (state.page === "livechat" && state.user?.role === "vendor")) {
    supportState.open = false;
    supportState.minimized = false;
    root.innerHTML = "";
    return;
  }
  if (state.passwordChangeRequired || state.needsSetup || isProc()) {
    root.innerHTML = "";
    closeVendorSupportSocket();
    return;
  }
  const vendor = state.user?.role === "vendor";
  if (vendor && !supportState.loaded && !supportState.loading) {
    supportState.loading = true;
    const user = state.user;
    loadVendorSupport().finally(() => {
      if (state.user === user) supportState.loading = false;
    });
  }
  if (!vendor || !supportState.open || supportState.minimized) {
    // Si Gesit is owned by the portal shell. Keep the full Live Chat route intact.
    if (root.hasChildNodes()) root.replaceChildren();
    return;
  }
  replaceSupportMarkup(root, vendorConversationMarkup(false), supportState.conversation?.id || "vendor-history");
}

function vendorConversationMarkup(fullPage) {
  const conversation = supportState.conversation;
  const active = conversation && conversation.status !== "closed";
  const hasMessages = supportState.messages.length > 0;
  const titleStatus = active
    ? (conversation.assigned_name ? "Ditangani oleh " + conversation.assigned_name : "Menunggu Procurement")
    : hasMessages ? "Riwayat percakapan" : "Mulai percakapan";
  const messageClass = fullPage ? "support-admin-messages" : "support-messages";
  const conversationHtml = active || hasMessages
    ? '<div class="' + messageClass + '" id="support-messages">' + supportMessagesHTML(supportState.messages, false) + '</div>' +
      (active ? '<form class="support-composer" data-form="support-message"><textarea name="body" rows="1" maxlength="5000" autocomplete="off" aria-label="Pesan ke Procurement" placeholder="Tulis pesan… (Enter kirim, Shift+Enter baris baru)" required></textarea><button class="btn btn-primary support-send" aria-label="Kirim pesan">➤</button></form>'
        : '<button class="btn btn-primary btn-small support-new-chat" data-support-action="start">Lanjutkan Percakapan</button>')
    : '<div class="support-welcome"><b>Butuh bantuan Procurement?</b><p>Kirim pesan langsung ke tim Procurement.</p><button class="btn btn-primary" data-support-action="start">Mulai Live Chat</button></div>';
  if (fullPage) {
    const agent = conversation?.assigned_name || (!active && supportState.history?.[0]?.assigned_name);
    const status = conversation?.status==="closed" || (!active && hasMessages) ? "Percakapan Selesai" : agent ? "Ditangani Procurement" : "Menunggu Procurement";
    const name = agent || "Live Chat Procurement";
    return '<section class="support-detail-card vendor-direct"><header class="support-detail-head">'+chatBackButton+'<span class="chat-agent-avatar">'+(agent?esc(agent.split(/\s+/).map(word=>word[0]).slice(0,2).join("")):'<img src="/media/sicepat-favicon.png" alt="SiCepat">')+'</span><div class="grow"><strong>'+esc(name)+'</strong><small>'+status+'</small></div>'+chatInfoButton("vendor-chat-info")+'</header><div hidden id="vendor-chat-info"><p>'+esc(state.user?.name||"Vendor")+'</p><p>'+esc(name)+' · '+status+'</p></div>'+conversationHtml+'</section>';
  }
  return '<section class="support-panel" aria-label="Live Chat Procurement"><header class="support-panel-head"><div><b>Live Chat Procurement</b><small>' + esc(titleStatus) + '</small></div>' +
    '<button class="btn btn-ghost btn-small" data-support-action="minimize" aria-label="Minimalkan">−</button><button class="btn btn-ghost btn-small" data-support-action="close" aria-label="Tutup">×</button></header>' +
    conversationHtml + '</section>';
}

function setVendorSupport(data) {
  const {conversation = null, messages = []} = data;
  supportState.history=data.history || [];
  const currentIds = new Set(supportState.messages.map(message => message.id));
  const newReplies = supportState.loaded ? messages.filter(message =>
    message.sender_role !== "vendor" && !message.is_automatic && !currentIds.has(message.id)).length : 0;
  const pageVisible = state.page === "livechat";
  if (newReplies && !pageVisible && (!supportState.open || supportState.minimized)) {
    supportState.unread += newReplies;
    const reply = messages.filter(message => message.sender_role !== "vendor" && !message.is_automatic && !currentIds.has(message.id)).at(-1);
    portalNotifications.onNotice(reply.id);
  }
  const changed = JSON.stringify([conversation, messages]) !== JSON.stringify([supportState.conversation, supportState.messages]);
  supportState.conversation = conversation;
  supportState.messages = messages;
  supportState.loaded = true;
  if (conversation && conversation.status !== "closed") connectVendorSupportSocket(conversation.id);
  else closeVendorSupportSocket();
  if (changed) {
    if (pageVisible) replaceSupportMarkup($("#app"), vendorConversationMarkup(true), conversation?.id || "vendor-history");
    else renderSupportWidget();
    renderSupportNavCount();
  }
}

async function loadVendorSupport() {
  clearTimeout(vendorSupportTimer);vendorSupportTimer=null;
  vendorSupportQueued=true;
  if(vendorSupportRequest)return vendorSupportRequest;
  vendorSupportRequest=(async()=>{
    do{
      vendorSupportQueued=false;
      await performLoadVendorSupport();
    }while(vendorSupportQueued&&state.user?.role==="vendor");
  })().finally(()=>{vendorSupportRequest=null});
  return vendorSupportRequest;
}
function queueVendorSupportRefresh(){
  if(vendorSupportTimer||!networkAvailable())return;
  vendorSupportTimer=setTimeout(()=>{vendorSupportTimer=null;void loadVendorSupport()},250);
}
async function performLoadVendorSupport() {
  const user = state.user;
  if (user?.role !== "vendor" || vendorChatStarting || !networkAvailable()) return;
  const refresh = ++vendorSupportRefresh;
  try {
    const data = await api("/api/live-chat/current");
    if (state.user !== user || refresh !== vendorSupportRefresh) return;
    setVendorSupport(data);
  } catch (err) {
    if (state.user !== user) return;
    if (err.status === 401) expireSupportSession();
    else toast(err.message, "error");
  }
}

function expireSupportSession() {
  const destination = location.hash;
  clearSessionView();
  state.loginReturn = destination;
  go("login", "#/login");
  toast("Sesi berakhir. Silakan masuk kembali.", "error");
}

async function refreshVendorPresence(forceRefresh = false) {
  const user = state.user;
  const conversation = supportState.conversation;
  if (user?.role !== "vendor" || vendorPresencePending || vendorChatStarting || !networkAvailable()) return;
  if (!conversation || conversation.status === "closed") {
    if ((supportState.open && !supportState.minimized) || (state.page === "livechat" && (forceRefresh || directoryLive.socket?.readyState !== WebSocket.OPEN))) await loadVendorSupport();
    return;
  }
  vendorPresencePending = true;
  try {
    await api("/api/live-chat/presence", {method:"PATCH", body:{conversationId:conversation.id}});
    if (state.user !== user || supportState.conversation?.id !== conversation.id) return;
    if (forceRefresh || supportState.socket?.readyState !== WebSocket.OPEN) {
      await loadVendorSupport();
    }
  } catch (err) {
    if (state.user !== user || supportState.conversation?.id !== conversation.id) return;
    if (err.status === 401) expireSupportSession();
    else if (err.code === "SUPPORT_INACTIVE") await loadVendorSupport();
    else console.error(err);
  } finally {
    vendorPresencePending = false;
  }
}

async function openVendorSupport() {
  if (state.user?.role !== "vendor" || state.passwordChangeRequired || state.needsSetup) return;
  supportState.open = true;
  supportState.minimized = false;
  supportState.unread = 0;
  renderSupportNavCount();
  renderSupportWidget();
  const panel = $("#support-root .support-panel");
  const closeButton = panel?.querySelector('[data-support-action="close"]');
  closeButton?.focus({preventScroll:true});
  await loadVendorSupport();
  if (document.activeElement === document.body && supportState.open && !supportState.minimized) {
    $('#support-root [data-support-action="close"]')?.focus({preventScroll:true});
  }
}

async function startVendorSupport() {
  const user = state.user;
  if (vendorChatStarting || user?.role !== "vendor" || state.passwordChangeRequired || state.needsSetup) return;
  vendorChatStarting = true;
  vendorSupportRefresh++;
  const button = $('[data-support-action="start"]');
  if (button) button.disabled = true;
  try {
    const data = await api("/api/live-chat/conversations", {method:"POST", body:{}});
    if (state.user !== user) return;
    setVendorSupport(data);
  } catch (err) {
    if (state.user !== user) return;
    if (err.status === 401) expireSupportSession();
    else toast(err.message, "error");
  } finally {
    vendorChatStarting = false;
    if (button) button.disabled = false;
  }
}

function closeVendorSupportSocket() {
  clearInterval(supportState.ping);
  clearTimeout(supportState.reconnect);
  supportState.ping = null;
  supportState.reconnect = null;
  if (supportState.socket) {
    supportState.socket.onclose = null;
    try { supportState.socket.close(); } catch {}
  }
  supportState.socket = null;
  supportState.socketId = null;
}

function connectVendorSupportSocket(conversationId) {
  if(!networkAvailable())return;
  if (!conversationId || (supportState.socketId === conversationId && supportState.socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(supportState.socket.readyState))) return;
  closeVendorSupportSocket();
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(scheme + "://" + location.host + "/api/live-chat/conversations/" + encodeURIComponent(conversationId) + "/ws");
  supportState.socket = ws;
  supportState.socketId = conversationId;
  ws.onopen = () => {
    if (supportState.socket !== ws) return;
    vendorSupportRetryDelay=1000;
    supportState.ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("authping"); }, 30000);
  };
  ws.onmessage = event => {
    if (supportState.socket !== ws || event.data === "pong") return;
    queueVendorSupportRefresh();
  };
  ws.onclose = event => {
    if (supportState.socket !== ws) return;
    clearInterval(supportState.ping);
    supportState.ping = null;
    if (event.code === 1008) {
      closeVendorSupportSocket();
      void refreshVendorPresence(true);
      return;
    }
    const delay=retryDelay(vendorSupportRetryDelay);
    vendorSupportRetryDelay=Math.min(vendorSupportRetryDelay*2,30000);
    supportState.reconnect = setTimeout(() => {
      if (state.user?.role === "vendor" && (supportState.open || supportState.conversation)) connectVendorSupportSocket(conversationId);
    }, delay);
  };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

async function loadSupportInbox() {
  const user = state.user;
  const refresh = ++supportInboxRefresh;
  const data = await api("/api/admin/live-chat/conversations?status=dashboard");
  if (state.user !== user || refresh !== supportInboxRefresh) return;
  state.supportInbox = data.conversations || [];
  state.supportUnanswered = data.unanswered || [];
  state.supportHistory = data.history || [];
  state.supportTabCounts={
    unanswered:Number.isSafeInteger(data.unansweredCount)?data.unansweredCount:state.supportInbox.filter(row=>row.awaiting_reply).length,
    open:Number.isSafeInteger(data.activeCount)?data.activeCount:state.supportInbox.length,
    history:Number.isSafeInteger(data.historyCount)?data.historyCount:state.supportHistory.length,
  };
  if(Number.isFinite(data.serverTime))state.supportServerTimeOffset=data.serverTime-Date.now();
  setSupportNavCount(data.awaitingCount);
  state.supportAgents = data.agents || [];
  const current = state.supportAgents.find(a => a.id === state.user?.id);
  state.agentStatus = current?.status || "offline";
}

function startProcurementConversationModal(preferredVendor="") {
  openModal("Mulai Chat Vendor", "", `
    <form data-form="start-procurement-chat">
      <div class="field"><label for="support-recipient-search">Cari vendor</label><input class="input" id="support-recipient-search" type="search" maxlength="120" placeholder="Nama atau username vendor"></div>
      <div class="field"><label for="support-vendor-id">Penerima</label><select class="input" id="support-vendor-id" name="vendorId" required></select><small id="support-search-status" role="status"></small></div>
      <div class="field"><label for="support-first-message">Pesan</label><textarea class="input" id="support-first-message" name="body" rows="3" maxlength="5000" required></textarea></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-primary" disabled>Kirim Pesan</button></div>
    </form>`);
  const search = $("#support-recipient-search"), form = search.form;
  const select = form.elements.vendorId, status = $("#support-search-status", form);
  const submit = form.querySelector("button[type=submit]");
  let timer, revision = 0;
  function updateRecipients(delay) {
    const request = ++revision;
    clearTimeout(timer);
    select.replaceChildren(new Option("Pilih vendor", ""));
    submit.disabled = true;
    status.textContent = "Memuat vendor…";
    timer = setTimeout(async () => {
      if (!form.isConnected) return;
      try {
        const data = await api("/api/admin/live-chat/vendors?q=" + encodeURIComponent(search.value.trim()));
        if (!form.isConnected || revision !== request) return;
        for (const v of data.vendors) select.add(new Option(v.name + " · @" + v.username, v.id));
        if(preferredVendor && data.vendors.some(v=>v.id===preferredVendor)){select.value=preferredVendor;preferredVendor="";}
        submit.disabled = !data.vendors.length;
        status.textContent = !data.vendors.length ? "Vendor tidak ditemukan." : data.hasMore ? "Ketik nama atau username untuk mempersempit hasil." : "";
      } catch (error) {
        if (form.isConnected && revision === request) status.textContent = error.message;
      }
    }, delay);
  }
  search.addEventListener("input", () => updateRecipients(250));
  updateRecipients(0);
  search.focus();
}

function renderSupportNavCount() {
  renderBrowserBadge();
  const badge = $("#support-nav-count");
  if (!badge) return;
  const vendor = state.user?.role === "vendor";
  const count = vendor ? supportState.unread : state.supportAwaitingCount;
  badge.hidden = count === 0;
  badge.textContent = count || "";
  badge.setAttribute("aria-label", count + (vendor ? " pesan Live Chat belum dibaca" : " percakapan menunggu balasan"));
}

function setSupportNavCount(count) {
  if (!Number.isSafeInteger(count) || count < 0) return;
  state.supportAwaitingCount = count;
  renderSupportNavCount();
}

async function refreshSupportNavCount() {
  const user = state.user;
  if (!isProc() || state.passwordChangeRequired || document.hidden || !networkAvailable()) return;
  try {
    const data = await api("/api/admin/live-chat/unread");
    if (state.user === user) setSupportNavCount(data.awaitingCount);
  } catch (err) {
    if (state.user !== user) return;
    if (err.status === 401) expireSupportSession();
    else console.error(err);
  }
}

function clearSupportSelection() {
  supportSelection++;
  supportLoadedRevision="";
  state.supportSelected = null;
  state.supportMessages = [];

}

async function loadSupportConversation(conversationId) {
  const user = state.user;
  const selection = ++supportSelection;

  const row=[...state.supportInbox,...state.supportUnanswered,...state.supportHistory].find(item=>item.id===conversationId);
  const revision=supportConversationRevision(row);
  const data = await api("/api/live-chat/conversations/" + encodeURIComponent(conversationId));
  if (state.user !== user || selection !== supportSelection) return;
  state.supportSelected = data.conversation;
  state.supportMessages = data.messages || [];
  supportLoadedRevision=revision;
  return data;
}
function supportConversationRevision(conversation){
  if(!conversation)return "";
  return JSON.stringify([conversation.id,conversation.status,conversation.assigned_to,conversation.assigned_name,
    conversation.last_message_at,conversation.message_count,conversation.awaiting_reply,conversation.can_reply_offline,
    conversation.vendor_name,conversation.vendor_username]);
}

function supportWaitLabel(timestamp){
  const elapsed=Date.now()+Number(state.supportServerTimeOffset||0)-Number(timestamp||Date.now());
  return "Menunggu " + durationLabel(Math.max(0,elapsed));
}
function updateSupportWaitLabels(){
  document.querySelectorAll("[data-unanswered-since]").forEach(node=>{
    node.textContent=supportWaitLabel(node.dataset.unansweredSince);
  });
}
function normalizeSupportSearch(value){
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("id-ID");
}
function updateSupportInboxSearch(){
  const list=$("#support-inbox-list");
  if(!list)return;
  const query=normalizeSupportSearch($("#support-conversation-search")?.value||state.supportSearch);
  const cards=[...list.querySelectorAll("[data-support-admin='open']")];
  let visible=0;
  for(const card of cards){
    const match=!query||normalizeSupportSearch(card.dataset.search).includes(query);
    card.hidden=!match;
    if(match)visible++;
  }
  const noMatches=list.querySelector("[data-support-search-empty]");
  if(noMatches)noMatches.hidden=!query||visible>0;
  const noChats=list.querySelector("[data-support-empty]");
  if(noChats)noChats.hidden=Boolean(query)||cards.length>0;
}

function liveChatInboxView() {
  const unique=new Map();
  for(const c of [...state.supportInbox,...state.supportUnanswered,...state.supportHistory]){
    if(!c?.id)continue;
    const current=unique.get(c.id);
    if(!current||Number(c.awaiting_reply)>Number(current.awaiting_reply))unique.set(c.id,c);
  }
  const conversations=[...unique.values()].sort((a,b)=>{
    const aWaiting=Number(a.awaiting_reply)>0,bWaiting=Number(b.awaiting_reply)>0;
    if(aWaiting!==bWaiting)return aWaiting?-1:1;
    if(aWaiting&&bWaiting){
      const aStart=Number(a.first_unanswered_at||a.created_at||a.last_message_at||0);
      const bStart=Number(b.first_unanswered_at||b.created_at||b.last_message_at||0);
      return aStart-bStart||Number(a.created_at||0)-Number(b.created_at||0);
    }
    const rank=row=>row.status==="waiting"?0:row.status==="active"?1:2;
    return rank(a)-rank(b)||Number(b.last_message_at||b.created_at||0)-Number(a.last_message_at||a.created_at||0);
  });
  const rows = conversations.map(c => {
    const response = c.first_agent_reply_at ? durationLabel(c.first_agent_reply_at - c.created_at) : "Belum dijawab";
    const status = c.status === "active" ? "Aktif" : c.status === "waiting" ? "Menunggu" : c.awaiting_reply ? "Sesi nonaktif" : "Selesai";
    return '<button type="button" class="support-inbox-row ' + (state.supportSelected?.id === c.id ? "selected" : "") + '" data-support-admin="open" data-id="' + esc(c.id) + '" data-search="' + esc([c.vendor_name,c.vendor_username,c.last_message].join(" ")) + '">' +
      '<div class="row between wrap"><b title="' + esc(c.vendor_name) + '">' + esc(c.vendor_name) + '</b><span class="pill ' + (c.status === "active" ? "open" : "closed") + '">' + status + '</span></div>' +
      '<small>@' + esc(c.vendor_username) + ' · ' + (c.assigned_name ? "Agen: " + esc(c.assigned_name) : "Belum ada agen") + '</small>' +
      '<p title="' + esc(String(c.last_message || "Belum ada pesan")) + '">' + esc(String(c.last_message || "Belum ada pesan")) + '</p>' +
      (c.awaiting_reply ? '<span class="pill closed">Belum terbalas</span>' : '') +
      (Number(c.awaiting_reply)>0&&c.first_unanswered_at ? '<time class="support-waiting-time" data-unanswered-since="' + Number(c.first_unanswered_at) + '">' + esc(supportWaitLabel(c.first_unanswered_at)) + '</time>' : '') +
      '<div class="support-inbox-meta"><span>' + Number(c.message_count || 0) + ' pesan</span><span>Respons: ' + esc(response) + '</span><span>' + fmtTime(c.last_message_at || c.created_at) + '</span></div></button>';
  }).join("");
  const detail = state.supportSelected ? '<div class="support-detail">' + supportConversationView() + '</div>' : '';
  const emptyLabel="Belum ada percakapan.";
  return '<h1>Live Chat</h1>' + (state.user?.role === "admin" ? '<div class="support-agent-strip" role="list" aria-label="Status agen Procurement">' + state.supportAgents.map(a => '<span class="support-agent-chip ' + esc(a.status) + '" role="listitem" title="' + esc(a.name + (a.status === "offline" ? " — Offline" : " — Online")) + '" aria-label="' + esc(a.name + (a.status === "offline" ? ", offline" : ", online")) + '"><i aria-hidden="true"></i><span>' + esc(a.name) + '</span></span>').join("") + '</div>' : '') +
    '<div class="section-head support-inbox-toolbar" role="region" aria-label="Live Chat Procurement"><button type="button" class="btn btn-primary" data-support-admin="start">Mulai Chat Vendor</button></div>' +
    '<div class="support-inbox-search-wrap"><input class="input support-inbox-search" id="support-conversation-search" type="search" maxlength="120" value="' + esc(state.supportSearch) + '" placeholder="Cari nama vendor atau pesan terakhir…" aria-label="Cari riwayat percakapan berdasarkan nama vendor atau pesan terakhir"><small>Pencarian lokal: nama vendor, username, dan pesan terakhir. Nama agen tidak ikut dicari.</small></div>' +
    '<div class="support-admin-layout' + (state.supportSelected ? ' has-selection' : ' inbox-only') + '"><div class="support-inbox" id="support-inbox-list">' + rows + (!rows?'<div class="card empty support-inbox-empty" data-support-empty><strong>' + emptyLabel + '</strong></div>':'') + '<div class="card empty support-inbox-empty" data-support-search-empty hidden><strong>Tidak ada percakapan yang cocok.</strong></div></div>' + detail + '</div>';
}

function supportConversationView() {
  const c = state.supportSelected;
  if(conversationWindow)document.title=`${c.vendor_name} — Live Chat SiCepat`;

  const isMine = c?.assigned_to === state.user?.id;
  const canClose = !c.assigned_to || isMine || state.user?.role === "admin";
  const available = state.agentStatus !== "offline";
  const response = c?.first_agent_reply_at ? durationLabel(c.first_agent_reply_at - c.created_at) : "Belum ada balasan Procurement";
  const closedInfo = c?.status === "closed" ? '<div class="alert">Percakapan ditutup pada ' + (c.closed_at ? fmtTime(c.closed_at) : "—") + '. ' + (c.can_reopen ? 'Vendor sedang online; ambil percakapan untuk melanjutkan.' : c.awaiting_reply ? 'Pesan terakhir masih menunggu balasan Procurement.' : 'Vendor perlu membuka Live Chat agar percakapan dapat diambil kembali.') + '</div>' : "";
  const reopenTitle=!available?"Status agen Anda harus online.":!c?.vendor_online?"Menunggu Vendor online.":"Hanya percakapan terbaru yang dapat dilanjutkan.";
  const controls = c?.status === "closed"
    ? '<div class="support-agent-controls"><button class="btn btn-primary btn-small" data-support-admin="claim" data-id="' + esc(c.id) + '"' + (available&&c.can_reopen ? '' : ' disabled title="' + esc(reopenTitle) + '"') + '>Ambil Percakapan</button></div>' :
    '<div class="support-agent-controls">' +
    (c.status === "waiting" && !c.assigned_to
      ? '<button class="btn btn-primary btn-small" data-support-admin="claim" data-id="' + esc(c.id) + '"' + (available ? '' : ' disabled title="Menunggu sesi agen aktif"') + '>Ambil Percakapan</button>'
      : '<span class="support-ownership">Sedang ditangani oleh ' + esc(isMine ? "Anda" : (c.assigned_name || "agen lain")) + '</span>') +
    (canClose ? '<button class="btn btn-primary btn-small support-close" data-support-admin="close" data-id="' + esc(c.id) + '">Tutup Percakapan</button>' : '') + '</div>';
  const composer = c.can_reply
    ? '<form class="support-admin-composer" data-form="admin-support-message"><textarea name="body" rows="1" maxlength="5000" aria-label="Balasan ke Vendor" placeholder="Balas ke Vendor…" required></textarea><button class="btn btn-primary">Kirim Balasan</button></form>'
    : c.status === "closed" ? "" : '<div class="alert">' + (c.status === "waiting" ? "Ambil chat terlebih dahulu untuk membalas Vendor." : "Percakapan hanya dapat dibalas oleh agen yang menangani.") + '</div>';
  return '<section class="support-detail-card"><header class="support-detail-head">' + chatBackButton + '<div class="grow"><div class="support-vendor-heading">' + esc(c.vendor_name) + '</div><small>' + esc(c.status==="closed"?"Percakapan Selesai":c.status==="waiting"?"Menunggu Procurement":"Percakapan aktif") + '</small></div><div class="row wrap support-detail-actions">' + chatInfoButton("support-panel-info") + conversationWindowButton('#/livechat/' + encodeURIComponent(c.id)) + '</div></header>' +
    '<div class="support-conversation-panel support-conversation-chat" id="support-panel-chat">' +
      controls + '<div class="support-admin-messages">' + supportMessagesHTML(state.supportMessages, true) + '</div>' + composer +
    '</div>' +
    '<div class="support-conversation-panel support-conversation-info" id="support-panel-info" hidden>' +
      '<section class="support-info-card"><div class="eyebrow">Identitas Vendor</div><h3>' + esc(c.vendor_name) + '</h3><small>@' + esc(c.vendor_username) + '</small>' +
      '<div class="support-contact-details"><div class="support-info-row"><span>Email</span><strong>' + esc(c.vendor_email || "Belum dilengkapi") + '</strong></div><div class="support-info-row"><span>Nomor WhatsApp</span><strong>' + esc(c.vendor_phone || "Belum dilengkapi") + '</strong></div></div></section>' +
      '<section class="support-info-card"><div class="eyebrow">Detail Percakapan</div><div class="support-info-row"><span>Status</span><span class="pill ' + (c.status === "waiting" || c.status === "closed" ? "closed" : "open") + '">' + esc(c.status) + '</span></div>' +
      '<div class="support-response-row"><span>Mulai ' + fmtTime(c.created_at) + '</span><span>Waktu respons pertama: ' + esc(response) + '</span><span>Agen: ' + esc(c.assigned_name || "Belum ditetapkan") + '</span></div>' +
      closedInfo +
      '</section>' +
    '</div></section>';
}

async function refreshSupportAdmin() {
  if(conversationWindow&&state.page!=="livechat")return;
  clearTimeout(supportAdminTimer);supportAdminTimer=null;
  if(!isProc()||state.passwordChangeRequired||document.hidden||!networkAvailable())return;
  supportAdminQueued=true;
  if(supportAdminRequest)return supportAdminRequest;
  supportAdminRequest=(async()=>{
    do{
      supportAdminQueued=false;
      supportAdminLastRefresh=Date.now();
      await performRefreshSupportAdmin();
    }while(supportAdminQueued&&isProc()&&!document.hidden&&networkAvailable());
  })().finally(()=>{supportAdminRequest=null});
  return supportAdminRequest;
}
function queueSupportAdminRefresh(){
  if(supportAdminTimer||document.hidden||!networkAvailable())return;
  supportAdminTimer=setTimeout(()=>{supportAdminTimer=null;void refreshSupportAdmin()},350);
}
async function performRefreshSupportAdmin() {
  if (state.page !== "livechat") {
    await refreshSupportNavCount();
    return;
  }
  const user = state.user;
  const before=JSON.stringify([state.supportInbox,state.supportUnanswered,state.supportHistory,state.supportAgents,state.supportSelected,state.supportMessages]);
  try {
    if(conversationWindow){
      const id=location.hash.match(/^#\/livechat\/([A-Za-z0-9_-]+)$/)?.[1];
      if(!id)return;
      await loadSupportConversation(id);
      if(state.user===user&&state.page==="livechat"&&before!==JSON.stringify([state.supportInbox,state.supportUnanswered,state.supportHistory,state.supportAgents,state.supportSelected,state.supportMessages]))render();
      return;
    }
    await loadSupportInbox();
    if (state.user !== user || state.page !== "livechat") return;
    if (state.supportSelected) {
      const selected = state.supportSelected;
      const current = [...state.supportInbox,...state.supportUnanswered,...state.supportHistory].find(c => c.id === selected.id);
      if (current) {
        if(supportConversationRevision(current)!==supportLoadedRevision)await loadSupportConversation(current.id);
      } else clearSupportSelection();
    }
    if (state.user === user && state.page === "livechat"&&before!==JSON.stringify([state.supportInbox,state.supportUnanswered,state.supportHistory,state.supportAgents,state.supportSelected,state.supportMessages])) render();
  } catch (err) {
    if (state.user !== user || state.page !== "livechat") return;
    if (err.status === 401) expireSupportSession();
    else if(conversationWindow&&[403,404].includes(err.status))showConversationUnavailable("Percakapan ini tidak tersedia atau Anda tidak memiliki akses.");
    else console.error(err);
  }
}

async function refreshAgentAvailability() {
  if(document.hidden)return;
  if(conversationWindow&&state.page!=="livechat")return;
  const user = state.user;
  if (!isProc() || state.passwordChangeRequired || agentAvailabilityPending || !networkAvailable()) return;
  if(state.page!=="livechat"&&hostFeed()?.recentAvailability())return;
  agentAvailabilityPending = true;
  try {
    const data = await pooledAccountRequest("availability",user,40000,
      ()=>api("/api/admin/live-chat/availability", {method:"PATCH",body:{},signal:AbortSignal.timeout(10000)}));
    if (data && state.user === user && state.page === "livechat" && state.agentStatus !== data.status) {
      if(conversationWindow){state.agentStatus=data.status;render();}
      else await refreshSupportAdmin();
    }
  } catch (err) {
    if (state.user !== user) return;
    if (err.status === 401) expireSupportSession();
    else console.error(err);
  } finally {
    agentAvailabilityPending = false;
  }
}

function connectSupportAdmin() {
  if(conversationWindow&&state.page!=="livechat")return;
  if (!isProc() || state.passwordChangeRequired) return;
  if (!supportState.adminPoll) {
    supportState.adminPoll = setInterval(()=>{
      const interval=supportState.adminSocket?.readyState===WebSocket.OPEN?120000:30000;
      if(Date.now()-supportAdminLastRefresh>=interval)void refreshSupportAdmin();
    },15000);
    queueSupportAdminRefresh();
  }
  if (!supportState.adminHeartbeat) {
    supportState.adminHeartbeat = setInterval(refreshAgentAvailability, 40000);
    void refreshAgentAvailability();
  }
  if (!networkAvailable() || supportState.adminReconnect || (supportState.adminSocket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(supportState.adminSocket.readyState))) return;
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(scheme + "://" + location.host + "/api/admin/live-chat/ws");
  supportState.adminSocket = ws;
  ws.onopen = () => {
    if (supportState.adminSocket !== ws) return;
    supportAdminRetryDelay=1000;
    queueSupportAdminRefresh();
    supportState.adminPing = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("authping"); }, 30000);
  };
  ws.onmessage = event => {
    if (supportState.adminSocket!==ws || event.data === "pong") return;
    try {
      const payload = JSON.parse(event.data);
      if(payload.type==="support_inbox_update"&&(payload.presenceChanged || (payload.agentId&&payload.agentStatus))&&
          !payload.conversationId&&!Array.isArray(payload.conversationIds)&&
          (conversationWindow||state.page!=="livechat"))return;
      if(conversationWindow&&payload.conversationId&&payload.conversationId!==state.supportSelected?.id)return;
      if(conversationWindow&&Array.isArray(payload.conversationIds)&&!payload.conversationIds.includes(state.supportSelected?.id))return;
      if (payload.type === "support_started") portalNotifications.onNotice(payload.conversationId);
      const had = state.supportInbox.some(c => c.id === payload.conversationId);
      queueSupportAdminRefresh();
      if (!document.hidden && state.page === "livechat" && payload.type === "support_started" && !had) {
        toast("Chat baru masuk dari Vendor.");
      }
    } catch (err) { console.error(err); }
  };
  ws.onclose = event => {
    if (supportState.adminSocket !== ws) return;
    clearInterval(supportState.adminPing);
    supportState.adminPing = null;
    if (event.code === 1008) { void refreshSupportAdmin(); return; }
    const delay=retryDelay(supportAdminRetryDelay);
    supportAdminRetryDelay=Math.min(supportAdminRetryDelay*2,30000);
    supportState.adminReconnect = setTimeout(() => {
      supportState.adminReconnect=null;
      if (isProc() && !state.passwordChangeRequired) connectSupportAdmin();
    }, delay);
  };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

function closeSupportAdmin() {
  clearTimeout(supportAdminTimer);supportAdminTimer=null;
  clearInterval(supportState.adminPoll);
  clearInterval(supportState.adminHeartbeat);
  clearInterval(supportState.adminPing);
  clearTimeout(supportState.adminReconnect);
  supportState.adminPoll = null;
  supportState.adminHeartbeat = null;
  supportState.adminPing = null;
  supportState.adminReconnect = null;
  if (supportState.adminSocket) {
    supportState.adminSocket.onclose = null;
    try { supportState.adminSocket.close(); } catch {}
  }
  supportState.adminSocket = null;
}

async function openSupportAdminConversation(conversationId) {
  try {
    await loadSupportConversation(conversationId);
    render();
  } catch (err) { toast(err.message, "error"); }
}

async function claimSupportConversation(conversationId) {
  const wasClosed=state.supportSelected?.id===conversationId&&state.supportSelected.status==="closed";
  try {
    await api("/api/admin/live-chat/conversations/" + encodeURIComponent(conversationId) + "/claim", {method:"POST", body:{}});
    if(!conversationWindow)await loadSupportInbox();
    await loadSupportConversation(conversationId);
    render();
    toast(wasClosed?"Percakapan dilanjutkan.":"Chat diambil.");
  } catch (err) {
    toast(err.message, "error");
    await refreshSupportAdmin();
  }
}

async function closeSupportConversation(conversationId) {
  try {
    await api("/api/admin/live-chat/conversations/" + encodeURIComponent(conversationId) + "/close", {method:"POST", body:{}});
    if(conversationWindow)await loadSupportConversation(conversationId);
    else {clearSupportSelection();await loadSupportInbox();}
    render();
    toast("Percakapan ditutup.");
  } catch (err) { toast(err.message, "error"); }
}

async function sendSupportMessage(form, procurementView = false) {
  const user = state.user;
  const conversation = procurementView ? state.supportSelected : supportState.conversation;
  if (!conversation) return;
  const input = form.elements.namedItem("body");
  const draft = input?.value || "";
  const body = draft.trim();
  if (!body) return;
  const button = form.querySelector("button");
  if (button) button.disabled = true;
  try {
    await api("/api/live-chat/conversations/" + encodeURIComponent(conversation.id) + "/messages", {method:"POST", body:{body}});
    if (state.user !== user) return;
    const currentForm = $(`form[data-form="${procurementView ? "admin-support-message" : "support-message"}"]`);
    const currentConversation = procurementView ? state.supportSelected : supportState.conversation;
    if (currentConversation?.id === conversation.id) {
      const currentInput = currentForm?.elements.namedItem("body");
      if (currentInput?.value === draft) {currentInput.value = ""; resizeChatInput(currentInput)}
    }
    if (procurementView) {
      await refreshSupportAdmin();
    } else {
      await loadVendorSupport();
    }
  } catch (err) {
    if (state.user !== user) return;
    if (err.status === 401) expireSupportSession();
    else {
      toast(err.message, "error");
      if (procurementView) await refreshSupportAdmin();
      else if (err.code === "SUPPORT_INACTIVE") await loadVendorSupport();
    }
  }
  finally { if (button) button.disabled = false; }
}

async function loadProjects(){
  const user=state.user;
  const data=await api("/api/projects");
  if(state.user!==user)return false;
  state.projects=data.projects||[];
  applyTopicNavTotal(data,user);
  return true;
}
async function openProject(id,changeHash=true,recordOpen=changeHash){
  closeSocket();
  if(changeHash)setHash(`#/project/${encodeURIComponent(id)}`);
  portalNotifications.reportActivity();
  const requestedHash=location.hash;
  const data=await api(`/api/projects/${encodeURIComponent(id)}${recordOpen?"?opened=1":""}`);
  if(location.hash!==requestedHash)return false;
  state.project=data.project;state.topics=data.topics||[];state.context=null;state.page="project";state.topic=null;
  render();
  return true;
}
async function openChat(topicId,changeHash=true){
  const topic=state.topics.find(item=>item.id===topicId);
  if(!topic)throw new Error("Topik tidak ditemukan.");
  const hash=`#/chat/${encodeURIComponent(state.project.id)}/${encodeURIComponent(topicId)}`;
  if(!state.user){state.loginReturn=hash;go("login",topicAuthHash("login",hash));return}
  if(state.project.status==="closed"&&!isProc()){
    if(conversationWindow){showConversationUnavailable("Project telah ditutup. Riwayat percakapan hanya dapat diakses oleh Procurement.");return}
    history.replaceState(null,"",`#/project/${encodeURIComponent(state.project.id)}`);
    go("project");return;
  }
  closeSocket();
  state.topic=topic;
  state.context=null;
  state.chatHistory=null;
  state.messages=[];state.selectedFiles=[];state.replyTo=null;
  if(changeHash)setHash(hash);
  portalNotifications.reportActivity();
  const requestedHash=location.hash;
  let data;
  try{
    data=await api(`/api/topics/${encodeURIComponent(topicId)}/messages`);
  }catch(error){
    if(location.hash!==requestedHash||state.topic!==topic)return;
    if(error.code!=="TOPIC_LOCKED")throw error;
    go("locked");return;
  }
  if(location.hash!==requestedHash||state.topic!==topic)return;
  state.page="chat";
  if(data.context.projectId && data.context.projectId!==state.project.id)syncChatProject(data.context);
  state.context=data.context;state.messages=data.messages;
  state.chatHistory={olderBefore:data.older_before,loadedEarlier:false,loading:false,epoch:0,latestRequest:0,readQueue:Promise.resolve(),latestCursor:data.read_cursor,nextCursor:data.next_cursor};
  state.project.status=data.context.projectStatus;state.topic.status=data.context.topicStatus;
  render();
  renderMessages();
  markMessagesRead(data.read_cursor);
}
async function sendMessage(form){
  const actor=state.user, topicId=state.topic.id;
  const draft=form.elements.namedItem("body")?.value||"";
  const body=draft.trim(), files=state.selectedFiles, replyTo=state.replyTo;
  if(!body&&!files.length)return;
  const fd=new FormData();fd.append("body",body);
  if(replyTo)fd.append("replyTo",replyTo);
  files.forEach(file=>fd.append("files",file,file.name));
  const send=form.querySelector("button.send");send.disabled=true;send.textContent="…";
  try{
    const saved=await api(`/api/topics/${encodeURIComponent(topicId)}/messages`,{method:"POST",body:fd});
    if(state.user!==actor||state.page!=="chat"||state.topic?.id!==topicId)return;
    const currentInput=$("#message-input");
    if(currentInput?.value===draft)currentInput.value="";
    if(state.selectedFiles===files){state.selectedFiles=[];$("#selected-files")?.replaceChildren()}
    if(state.replyTo===replyTo){state.replyTo=null;$("#reply-bar")?.replaceChildren()}
    await loadMessages({incremental:true,messageId:saved.message?.id});
  }catch(err){toast(err.message,"error")}
  finally{if(send){send.disabled=false;send.textContent="➤"}}
}
function openModal(title,sub,body){
  $("#modal-root").innerHTML=`<div class="modal-backdrop"><section class="modal"><div class="row between"><h2>${esc(title)}</h2><button class="btn btn-ghost btn-small" data-action="close-modal">Tutup</button></div>${sub?`<p>${esc(sub)}</p>`:""}${body}</section></div>`;
}
function closeModal(){
  $("#modal-root").innerHTML="";
  if(announcementEditor.open)announcementEditor.close();
}
function projectModal(project=null){
  if(!isProc())return;
  const categories=state.categories.filter(category=>category.is_active).map(category=>category.name);
  if(!categories.length)categories.push("Lainnya");
  if(project?.category&&!categories.includes(project.category))categories.push(project.category);
  openModal(project?"Edit Project":"Buat Project",project?"":"Project akan langsung tampil di homepage dengan status Open.",`
    <form data-form="${project?"edit-project":"create-project"}" ${project?`data-id="${esc(project.id)}"`:""}>
      <div class="field"><label for="project-name">Nama project</label><input class="input" id="project-name" name="name" value="${esc(project?.name||"")}" required minlength="5" maxlength="160"></div>
      <div class="field"><label for="project-description">Keterangan project</label><textarea class="input" id="project-description" name="description" required maxlength="2000" rows="3">${esc(project?.description||"")}</textarea></div>
      <div class="field"><label for="project-category">Kategori</label><select class="input" id="project-category" name="category">${categories.map(category=>`<option ${category===project?.category?"selected":""}>${esc(category)}</option>`).join("")}</select></div>
      <div class="field"><label for="project-period">Periode</label><input class="input" id="project-period" name="period" value="${esc(project?.period||"")}" required placeholder="Nov – Des 2026"></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-primary">${project?"Simpan Perubahan":"Buat Project"}</button></div>
    </form>`);
}
async function topicModal(topic=null){
  if(!isProc())return;
  const hash=location.hash;
  if(!await loadProjects()||location.hash!==hash)return;
  const projects=topic?state.projects:state.projects.filter(project=>project.status==="open");
  if(!projects.length){toast("Buat atau buka project terlebih dahulu untuk menambahkan topik.","error");return}
  const currentId=topic?.project_id||(state.page==="project"?state.project?.id:"");
  const options=projects.map(project=>{
    const status=[project.is_hidden?"Tersembunyi":"",project.status==="closed"?"Closed":""].filter(Boolean).join(", ");
    return `<option value="${esc(project.id)}" ${project.id===currentId?"selected":""}>${esc(project.name)}${status?" ("+status+")":""}</option>`;
  }).join("");
  openModal(topic?"Edit Topik":"Buat Topik Diskusi","",`
    <form data-form="${topic?"edit-topic":"create-topic"}" ${topic?`data-id="${esc(topic.id)}" data-project-id="${esc(currentId)}"`:""}>
      <div class="field"><label for="topic-title">Judul topik</label><input class="input" id="topic-title" name="title" value="${esc(topic?.title||"")}" required minlength="4" maxlength="160"></div>
      <div class="field"><label for="topic-description">Keterangan topik</label><textarea class="input" id="topic-description" name="description" rows="3" required maxlength="1200">${esc(topic?.description||"")}</textarea></div>
      <div class="field"><label for="topic-project">Project</label><select id="topic-project" class="input" name="project_id" required><option value="">Pilih project</option>${options}</select>${topic?"<small>Pilih project lain untuk memindahkan topik beserta riwayatnya. Akses vendor mengikuti pengaturan project tujuan dan topik.</small>":""}</div>
      ${topic?"":`<div class="field"><label for="topic-visibility">Akses topik</label><select id="topic-visibility" class="input" name="visibility"><option value="public">Public</option><option value="private">Privat</option></select></div>
      <div class="field" id="topic-password-field" hidden><label for="topic-password">Password topik (opsional)</label><input class="input" id="topic-password" name="password" type="password" minlength="8" maxlength="128" autocomplete="off" disabled><small>Kosongkan untuk membuat password unik otomatis. Judul dan deskripsi tetap terlihat di daftar topik dan hasil pencarian.</small></div>`}
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-primary">${topic?"Simpan Perubahan":"Buat Topik"}</button></div>
    </form>`);
}
function deleteProjectModal(id){
  const project=state.project;
  if(state.user?.role!=="admin"||state.page!=="project"||project?.id!==id)return;
  openModal("Hapus Project",project.name,`
    <p class="alert">Semua topik beserta riwayatnya akan dipindahkan ke project yang memenuhi syarat dan paling lama tidak dibuka. Jika topik belum memiliki project tujuan, penghapusan dibatalkan.</p>
    <form data-form="delete-project" data-id="${esc(id)}">
      <div class="field"><label for="delete-project-reason">Alasan penghapusan</label><textarea class="input" id="delete-project-reason" name="reason" rows="3" required maxlength="300"></textarea></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-danger">Hapus Project</button></div>
    </form>`);
}
function deleteTopicModal(id){
  if(state.user?.role!=="admin")return;
  const topic=findListedTopic(id);
  if(!topic)return;
  openModal("Hapus Topik",topic.title,`
    <p class="alert error">Topik, percakapan, dan lampirannya akan hilang dari portal. Penghapusan ini tidak dapat dipulihkan lewat portal.</p>
    <form data-form="delete-topic" data-id="${esc(topic.id)}">
      <div class="field"><label for="delete-topic-reason">Alasan penghapusan</label><textarea class="input" id="delete-topic-reason" name="reason" rows="3" required maxlength="300"></textarea></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-danger">Hapus Topik</button></div>
    </form>`);
}
function topicReferenceModal(){
  if(!isProc()||state.page!=="chat"||!state.topic)return;
  const url=httpsReferenceUrl(state.context?.referenceUrl);
  openModal(url?"Edit Link Reffensi":"Tambah Link Reffensi",state.topic.title,`
    <form data-form="edit-topic-reference" data-id="${esc(state.topic.id)}">
      <div class="field"><label for="topic-reference-url">URL HTTPS</label><input id="topic-reference-url" class="input" name="url" type="url" maxlength="2048" value="${esc(url||"")}" placeholder="https://contoh.com/dokumen" aria-describedby="topic-reference-help">
      <p id="topic-reference-help">Peserta yang bisa membuka topik juga bisa melihat link ini. Kosongkan kolom lalu simpan untuk menghapus link.</p></div>
      <div id="form-error" role="alert"></div>
      <div class="form-actions">${url?'<button type="button" class="btn btn-ghost" data-action="clear-topic-reference">Kosongkan</button>':""}<button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button><button type="submit" class="btn btn-primary">Simpan Link</button></div>
    </form>`);
}
async function publishSanitized(fileId){
  state.publishFileId=fileId;$("#sanitize-picker").value="";$("#sanitize-picker").click();
}
async function handleForm(form){
  const kind=form.dataset.form;
  if(state.passwordChangeRequired&&kind!=="change-password")return;
  const values=Object.fromEntries(new FormData(form).entries());
  const err=$("#form-error",form);
  try{
    if(kind==="edit-announcement"){await saveAnnouncement(form);return}
    if(kind==="setup"){
      await api("/api/setup",{method:"POST",body:values});
      const session=await api("/api/session");resetSessionRequestPool();state.captchaSiteKey=session.captchaSiteKey;state.localChallenge=session.localChallenge;state.user=session.user;state.needsSetup=session.needsSetup;scheduleSessionExpiry(session.sessionExpiresAt,session.serverTime);
      await loadProjects();if(isProc())await loadCategories();state.page="timeline";history.replaceState(null,"","#/timeline");toast("Super Admin berhasil dibuat.");render();return;
    }
    if(kind==="recover"){
      const data=await api("/api/recover",{method:"POST",body:values});
      openModal("Verifikasi Berhasil","Simpan kredensial ini sebelum menutup halaman.",credentialLine("Username",data.username)+credentialLine("Password sementara",data.temporaryPassword)+'<button class="btn btn-primary" data-action="close-modal">Kembali ke Login</button>');
      return;
    }
    if(kind==="enroll-recovery"){const profile=await api("/api/vendor/recovery-profile",{method:"POST",body:values});state.vendorProfile=profile;form.reset();render();toast("Profil dan data pemulihan tersimpan.");return}
    if(kind==="login"){
      const submit=form.querySelector('button:not([type]),button[type="submit"]');
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        const data=await api("/api/login",{method:"POST",body:values});
        if(data.passwordChangeRequired){
          const destination=topicDestination(state.loginReturn);
          form.reset();
          clearSessionView();
          state.loginReturn=destination;
          state.passwordChangeRequired=true;
          scheduleSessionExpiry(data.sessionExpiresAt,data.serverTime);
          go("change-password");
          return;
        }
        resetSessionRequestPool();state.user=data.user;
        scheduleSessionExpiry(data.sessionExpiresAt,data.serverTime);
        const supportLogin=location.hash===SUPPORT_LOGIN_HASH;
        const destination=state.loginReturn||defaultPostLoginHash(data.user);state.loginReturn=null;
        if(!conversationWindow){await loadProjects();if(isProc())await loadCategories();}
        const resumeSupport=supportLogin&&location.hash===SUPPORT_LOGIN_HASH;
        if(resumeSupport)history.replaceState(null,"",destination);
        else if(!supportLogin)setHash(destination);
        await route();
        if(resumeSupport&&state.user===data.user&&data.user.role==="vendor"&&location.hash===destination)void openVendorSupport();
        toast(`Selamat datang, ${data.user.name}.`);
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="change-password"){
      if(!state.passwordChangeRequired||passwordChangePending)return;
      const {password,confirmPassword}=values;
      if(password.length<12||password.length>128)throw new Error("Password baru harus 12–128 karakter.");
      if(password!==confirmPassword)throw new Error("Ulangan password baru tidak cocok.");
      setPasswordChangePending(true);
      try{
        const data=await api("/api/change-password",{method:"POST",body:{password}});
        form.reset();
        state.passwordChangeRequired=false;
        resetSessionRequestPool();state.user=data.user;
        scheduleSessionExpiry(data.sessionExpiresAt,data.serverTime);
        const destination=topicDestination(state.loginReturn)||topicDestination(location.hash);
        state.loginReturn=null;
        history.replaceState(null,"",destination||defaultPostLoginHash(data.user));
        await route();
        toast("Password berhasil diganti.");
      }catch(error){
        if(error.code!=="PASSWORD_RESET_SESSION_REQUIRED")throw error;
        clearSessionView();
        history.replaceState(null,"","#/login");
        go("login");
        toast(error.message,"error");
      }finally{setPasswordChangePending(false)}
      return;
    }
    if(kind==="register"){
      const button=form.querySelector("[data-register-submit]");
      if(button.disabled)throw new Error("Selesaikan reCAPTCHA sebelum mendaftar.");
      const consent=Object.fromEntries(registrationTerms.map(({key})=>[key,values[key]==="on"]));
      if(registrationTerms.some(({key})=>!consent[key]))throw new Error("Centang ketiga persetujuan sebelum mendaftar.");
      if(!(await showRegistrationTerms(true))||!form.isConnected)return;
      if(button.disabled)throw new Error("Verifikasi kedaluwarsa. Selesaikan reCAPTCHA kembali.");
      button.disabled=true;
      try{
        const {username,company,password}=values;
        const data=await api("/api/register",{method:"POST",body:{
          username,company,password,email:values.email,phone:values.phone,pin:values.pin,"g-recaptcha-response":values["g-recaptcha-response"],consent:{...consent,version:REGISTRATION_CONSENT_VERSION},
          localChallengeId:values.localChallengeId,localAnswer:values.localAnswer,
        }});
        resetSessionRequestPool();state.user=data.user;
        scheduleSessionExpiry(data.sessionExpiresAt,data.serverTime);
        const destination=state.loginReturn||defaultPostLoginHash(data.user);state.loginReturn=null;
        await loadProjects();setHash(destination);await route();toast("Akun vendor aktif. Selamat bergabung.");
      }finally{button.disabled=false}
      return;
    }
    if(kind==="create-project"){
      await api("/api/projects",{method:"POST",body:values});closeModal();await loadProjects();render();toast("Project berhasil dibuat.");return;
    }
    if(kind==="create-topic"){
      if(!isProc()||!values.project_id)return;
      const submit=form.querySelector('button[type="submit"]');
      if(submit.disabled)return;
      const actor=state.user, page=state.page, hash=location.hash, projectId=state.project?.id;
      const is_private=values.visibility==="private";
      submit.disabled=true;
      try{
        const {topic}=await api(`/api/projects/${encodeURIComponent(values.project_id)}/topics`,{method:"POST",body:{title:values.title,description:values.description,is_private,...(is_private&&values.password?{password:values.password}:{})}});
        if(state.user!==actor||location.hash!==hash)return;
        if(form.isConnected)closeModal();
        await refreshTopicList(page,hash,projectId);
        if(state.user!==actor||location.hash!==hash)return;
        toast("Topik berhasil dibuat.");
        if(is_private)await showTopicPassword(topic.id);
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="edit-project"||kind==="edit-topic"){
      const project=kind==="edit-project";
      const {id}=form.dataset;
      const projectId=state.project?.id;
      const page=state.page;
      const hash=location.hash;
      const userId=state.user.id;
      const submit=form.querySelector('button[type="submit"]');
      submit.disabled=true;
      try{
        const body=project?values:{...values,expected_project_id:form.dataset.projectId};
        await api(`/api/${project?"projects":"topics"}/${encodeURIComponent(id)}`,{method:"PATCH",body});
        if(state.user?.id===userId){
          if(form.isConnected)closeModal();
          if(project)await loadProjects();
          if(location.hash===hash&&state.user?.id===userId)await refreshTopicList(page,hash,projectId);
          toast(`${project?"Project":"Topik"} berhasil diperbarui.`);
        }
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="delete-project"){
      const actor=state.user;
      const id=form.dataset.id;
      if(actor?.role!=="admin"||state.project?.id!==id||state.page!=="project")return;
      const reason=values.reason.trim();
      if(!reason)throw new Error("Isi alasan penghapusan.");
      const submit=form.querySelector('button[type="submit"]');
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        const result=await api(`/api/projects/${encodeURIComponent(id)}`,{method:"DELETE",body:{reason}});
        if(state.user!==actor)return;
        if(state.page==="project"&&state.project?.id===id){
          state.project=null;state.topic=null;state.topics=[];
          state.projects=state.projects.filter(project=>project.id!==id);
          state.searchResults=null;
          go("projects","#/projects");
          await loadProjects();
          if(state.user===actor&&state.page==="projects")render();
        }
        toast(result.movedTopics?`Project dihapus. ${result.movedTopics} topik dipindahkan ke ${result.destination.name}.`:"Project berhasil dihapus.");
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="delete-topic"){
      const actor=state.user;
      if(actor?.role!=="admin")return;
      const reason=values.reason.trim();
      if(!reason)throw new Error("Isi alasan penghapusan.");
      const {id}=form.dataset;
      const projectId=state.project?.id;
      const page=state.page;
      const hash=location.hash;
      const submit=form.querySelector('button[type="submit"]');
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        await api(`/api/topics/${encodeURIComponent(id)}`,{method:"DELETE",body:{reason}});
        if(state.user!==actor)return;
        if(state.topic?.id===id){await leaveDeletedTopic(id);return}
        forgetTopic(id);
        if(form.isConnected)closeModal();
        if(location.hash===hash&&state.page===page)await refreshTopicList(page,hash,projectId);
        toast("Topik berhasil dihapus.");
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="edit-topic-reference"){
      const actor=state.user;
      const topic=state.topic;
      if(!isProc()||state.page!=="chat"||topic?.id!==form.dataset.id)return;
      const value=values.url.trim();
      const url=value?httpsReferenceUrl(value):null;
      if(value&&!url)throw new Error("Masukkan URL HTTPS yang valid.");
      const submit=form.querySelector('button[type="submit"]');
      if(submit.disabled)return;
      submit.disabled=true;
      try{
        const data=await api(`/api/topics/${encodeURIComponent(topic.id)}/reference`,{method:"PATCH",body:{url}});
        if(state.user===actor&&state.topic===topic&&state.page==="chat"){
          if(form.isConnected)closeModal();
          state.context.referenceUrl=data.referenceUrl;
          updateChatReference();
          toast(data.referenceUrl?"Link berhasil disimpan.":"Link berhasil dihapus.");
        }
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="unlock-topic"){
      const id=state.topic.id;
      await api(`/api/topics/${encodeURIComponent(id)}/unlock`,{method:"POST",body:{password:values.password}});
      if(state.page==="locked"&&state.topic.id===id)await openChat(id,false);
      return;
    }
    if(kind==="regenerate-topic-password"){
      if(!confirm("Buat password baru? Password lama dan akses vendor yang sudah dibuka akan langsung berakhir."))return;
      const submit=form.querySelector('button[type="submit"]');
      submit.disabled=true;
      try{
        const {password}=await api(`/api/topics/${encodeURIComponent(values.topicId)}/password`,{method:"POST"});
        if(form.isConnected&&isProc()){
          $("#current-topic-password").textContent=password;
          err.replaceChildren();
          toast("Password baru berhasil dibuat.");
        }
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="bulk-remove"){
      const submit=form.querySelector('button.btn-danger');
      submit.disabled=true;
      try{
        const ids=new FormData(form).getAll("userId");
        const data=await api("/api/admin/users/bulk-delete",{method:"POST",body:{ids,reason:values.reason}});
        ids.forEach(id=>state.selectedUsers.delete(id));
        if(form.isConnected)closeModal();
        if(state.user?.role==="admin"){await loadUsers();if(state.page==="users")render()}
        toast(`${data.deleted} akun vendor dihapus.`);
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="edit-account-name"){
      const actor=state.user;
      if(actor?.role!=="admin")return;
      // Omit unchanged mappings, including legacy codes, when editing the name.
      const supplier=form.elements.namedItem("supplier_code");
      if(supplier && values.supplier_code===supplier.defaultValue)delete values.supplier_code;
      else if(values.supplier_code && !/^(?!0+$)[0-9]{1,10}$/.test(values.supplier_code.trim())){
        throw new Error("Kode supplier SAP harus 1–10 digit dan tidak boleh semuanya nol.");
      }
      const submit=form.querySelector('button[type="submit"]');
      submit.disabled=true;
      try{
        const {user}=await api(`/api/admin/users/${encodeURIComponent(form.dataset.id)}`,{method:"PATCH",body:values});
        if(state.user===actor){
          state.users=state.users.map(account=>account.id===user.id?{...account,...user}:account);
          if(form.isConnected)closeModal();
          if(state.page==="users")render();
          toast("Akun berhasil diperbarui.");
        }
      }finally{submit.disabled=false}
      return;
    }
    if(kind==="create-procurement"){
      await api("/api/admin/users",{method:"POST",body:values});closeModal();await loadUsers();render();toast("Akun Procurement berhasil dibuat.");return;
    }
    if(kind==="create-category"){
      await api("/api/admin/categories",{method:"POST",body:values});closeModal();await loadCategories();render();toast("Kategori berhasil ditambahkan.");return;
    }
    if(kind==="update-category"){
      const active=form.querySelector("[name=is_active]")?.checked ?? true;
      await api("/api/admin/categories/"+encodeURIComponent(values.id),{method:"PATCH",body:{name:values.name,is_active:active}});closeModal();await loadCategories();render();toast("Kategori berhasil diperbarui.");return;
    }
    if(kind==="delete-category"){
      await api("/api/admin/categories/"+encodeURIComponent(values.id),{method:"DELETE",body:{replacementId:values.replacementId||""}});closeModal();await loadCategories();render();toast("Kategori berhasil dihapus.");return;
    }
    if(kind==="support-message"){await sendSupportMessage(form,false);return}
    if(kind==="admin-support-message"){await sendSupportMessage(form,true);return}
    if(kind==="start-procurement-chat"){
      const submit=form.querySelector("button[type=submit]");
      if (submit.disabled || form.dataset.sending) return;
      const body = values.body.trim(), vendorId = values.vendorId;
      if (!body) throw new Error("Isi pesan wajib diisi.");
      const payload = JSON.stringify([vendorId, body]);
      if (form.dataset.payload !== payload) {
        form.dataset.requestId = crypto.randomUUID();
        form.dataset.payload = payload;
      }
      const user = state.user;
      form.dataset.sending = "true";
      submit.disabled = true;
      try {
        const data = await api("/api/admin/live-chat/conversations", {method:"POST",body:{vendorId, body, requestId:form.dataset.requestId}});
        if (user !== state.user || !form.isConnected) return;
        closeModal();
        toast("Pesan terkirim ke vendor.");
        state.supportTab = data.conversation.status === "closed" ? "history" : "open";
        await loadSupportInbox();
        if (user === state.user && state.page === "livechat") {
          await loadSupportConversation(data.conversation.id);
          if (user === state.user && state.page === "livechat") render();
        }
      } finally {
        delete form.dataset.sending;
        submit.disabled = false;
      }
      return;
    }
    if(kind==="message"){await sendMessage(form);return}
  }catch(error){
    if(err){err.innerHTML=`<div class="alert error">${esc(error.message)}</div>`}else toast(error.message,"error");
  }
}
async function showTopicPassword(id){
  const user=state.user;
  const hash=location.hash;
  const {password}=await api(`/api/topics/${encodeURIComponent(id)}/password`);
  if(state.user!==user||location.hash!==hash||!isProc())return;
  openModal("Password Topik Privat","Bagikan hanya kepada peserta yang diizinkan.",`
    <div class="alert info topic-password-value" aria-live="polite"><strong id="current-topic-password">${esc(password)}</strong></div>
    <form data-form="regenerate-topic-password">
      <input type="hidden" name="topicId" value="${esc(id)}">
      <div id="form-error" role="alert"></div>
      <div class="form-actions"><button type="submit" class="btn btn-primary">Regenerasi Password</button></div>
    </form>`);
}
async function toggleVisibility(button){
  const {type,id,hidden:wasHidden}=button.dataset;
  const hidden=wasHidden!=="true";
  const label=type==="project"?"Project":"Topik";
  if(hidden&&!confirm(`Sembunyikan ${label.toLowerCase()} dari vendor? Akses melalui tautan langsung juga akan ditutup.`))return;
  const hash=location.hash;
  const page=state.page;
  const actor=state.user;
  const projectId=state.project?.id;
  button.disabled=true;
  try{
    await api(`/api/${type==="project"?"projects":"topics"}/${encodeURIComponent(id)}/visibility`,{method:"PATCH",body:{hidden}});
    if(state.user!==actor)return;
    if(type==="project")await loadProjects();
    if(location.hash===hash){
      if(type==="topic"||page==="project")await refreshTopicList(page,hash,projectId);
      else render();
    }
    toast(`${label} ${hidden?"disembunyikan":"ditampilkan kembali"}.`);
  }finally{button.disabled=false}
}
const pendingPins=new Set();
async function togglePin(button){
  if(!isProc()||button.disabled)return;
  const {id,type,pinned:previous}=button.dataset;
  if(pendingPins.has(id))return;
  const pinned=previous!=="true";
  const hash=location.hash;
  const actor=state.user;
  const topic=type==="topic";
  const kind=topic?"Topik":"Project";
  pendingPins.add(id);
  button.disabled=true;
  try{
    const {is_pinned,pinned_at}=await api(`/api/${topic?"topics":"projects"}/${encodeURIComponent(id)}/pin`,{method:"PATCH",body:{pinned}});
    if(state.user!==actor)return;
    if(topic&&location.hash===hash){
      if(state.page==="workspace"){
        const item=state.workspaceTopics.find(row=>row.topic_id===id);
        if(item)Object.assign(item,{is_pinned,pinned_at});
        updateDirectoryMarkup($("#workspace-results"),workspaceRows());
      }else if(state.page==="project"&&state.project)await openProject(state.project.id,false);
    }else if(!topic){
      for(const project of [state.project,...state.projects,...(state.searchResults?.projects||[])]){
        if(project?.id===id)Object.assign(project,{is_pinned,pinned_at});
      }
      if(location.hash===hash)render();
    }
    toast(is_pinned?`${kind} disematkan.`:`Sematan ${kind.toLowerCase()} dilepas.`);
    queueDirectoryRefresh();
  }finally{
    pendingPins.delete(id);
    button.disabled=false;
  }
}
async function togglePriority(button){
  if(!isProc()||button.disabled)return;
  const id=button.dataset.id, next=button.dataset.priority!=="true";
  const actor=state.user,page=state.page,hash=location.hash,projectId=state.project?.id;
  button.disabled=true;
  try{
    await api(`/api/topics/${encodeURIComponent(id)}/priority`,{method:"PATCH",body:{priority:next}});
    if(state.user!==actor)return;
    await refreshTopicList(page,hash,projectId);
    toast(next?"Topik ditandai Priority.":"Priority topik dihapus.");
  }
  finally{button.disabled=false}
}
const pendingFormSubmissions=new Set();
document.addEventListener("submit",async event=>{
  const form=event.target.closest("form[data-form]");if(!form)return;
  event.preventDefault();
  const kind=form.dataset.form;
  let key=form;
  if(kind==="message")key=`topic:${state.user?.id}:${state.topic?.id}`;
  if(kind==="support-message"||kind==="admin-support-message"){
    const conversation=kind==="support-message"?supportState.conversation:state.supportSelected;
    key=`support:${state.user?.id}:${conversation?.id}`;
  }
  if(pendingFormSubmissions.has(key))return;
  pendingFormSubmissions.add(key);
  try{await handleForm(form)}
  finally{pendingFormSubmissions.delete(key);if(form.isConnected && ["login","recover","register"].includes(kind))resetCaptcha(form)}
});
document.addEventListener("click",async event=>{
  const control=event.target.closest("[data-action]");
  const action=control?.dataset.action;
  if(action){
    event.preventDefault();
    if(action==="retry-page-load"){location.reload();return}
    if(state.passwordChangeRequired&&action!=="logout"&&action!=="theme")return;
    try{
      if(action==="home"){await loadProjects();go("projects","#/projects")}
      if(action==="chat-back"){if(conversationWindow){window.close();if(!window.closed)location.replace("/#/livechat")}else location.hash=state.user?.role==="vendor"?"#/workspace":"#/livechat"}


      if(action==="conversation-window")openConversationWindow(control.dataset.destination);
      if(action==="close-window")window.close();
      if(action==="homepage")go("home","#/");
      if(action==="auction" && state.user)location.hash="/auction";
      if(action==="timeline")go("timeline","#/timeline");
      if(action==="theme")toggleTheme();
      if(action==="notification-sound")await portalNotifications.toggleSound();
      if(action==="notification-push"){
        const message=await portalNotifications.togglePush();
        if(message)toast(message);
      }
      if(action==="notification-help")showNotificationHelp();
      if(action==="edit-announcement")editAnnouncement();
      if(action==="close-announcement")announcementEditor.close();
      if(action==="registration-terms")void showRegistrationTerms();
      if(action==="workspace"&&state.user){
        const hash=location.hash;
        if(await loadWorkspace()&&location.hash===hash)go("workspace","#/workspace");
      }
      if(action==="livechat"&&state.user){
        if(state.user.role==="vendor")openConversationWindow("#/livechat");
        else{setHash("#/livechat");await route()}
      }
      if(action==="categories"&&state.user?.role==="admin"){await loadCategories();go("categories","#/categories")}
      if(action==="preview-mode"){state.previewMode=control.dataset.mode;renderPortalPreview()}
      if(action==="project-status-filter"){
        state.projectStatusFilter=control.dataset.status;
        document.querySelectorAll('[data-action="project-status-filter"]').forEach(button=>button.setAttribute("aria-pressed",String(button===control)));
        renderDirectoryResults();
      }
      if(action==="save-directory-view"){
        localStorage.setItem("vdp-directory-view",JSON.stringify({status:state.projectStatusFilter||"all",sort:state.projectSort||"new"}));
        toast("Tampilan project disimpan di browser ini.");
      }
      if(action==="workspace-filter"){
        state.workspaceStatus=control.dataset.status;
        document.querySelectorAll('[data-action="workspace-filter"]').forEach(button=>button.setAttribute("aria-pressed",String(button===control)));
        updateDirectoryMarkup($("#workspace-results"),workspaceRows());
      }
      if(action==="save-workspace-view"){
        localStorage.setItem("vdp-workspace-view",JSON.stringify({status:state.workspaceStatus||"all",sort:state.workspaceSort||"new"}));
        toast("Tampilan Topik disimpan di browser ini.");
      }
      if(action==="login")go("login","#/login");
      if(action==="profile")go("profile","#/profile");
      if(action==="copy-credential"){await navigator.clipboard.writeText(control.previousElementSibling.textContent);toast("Disalin.")}
      if(action==="export-users"){
        const response=await fetch("/api/admin/users/export",{method:"POST"});if(!response.ok)throw Error("Ekspor gagal.");
        const link=document.createElement("a");link.href=URL.createObjectURL(await response.blob());link.download=response.headers.get("content-disposition").split("filename=")[1];link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }
      if(action==="remove-procurement"){
        const account=state.users.find(u=>u.id===control.dataset.id && u.role==="procurement");
        if(account && confirm("Hapus akun "+account.name+" (@"+account.username+") secara permanen? Riwayat diskusi tetap tersimpan.")){
          await api("/api/admin/users/"+encodeURIComponent(account.id),{method:"DELETE"});await loadUsers();render();
        }
      }
      if(action==="forgot-password")forgotPasswordInfo();
      if(action==="register")go("register","#/register");
      if(action==="logout"){
        const restricted=state.passwordChangeRequired;
        if(restricted&&passwordChangePending)return;
        if(restricted)setPasswordChangePending(true);
        try{
          await api("/api/logout",{method:"POST"});
          clearSessionView();
          if(restricted){
            history.replaceState(null,"","#/login");
            go("login");
          }else{
            await loadProjects();
            go("home","#/");
          }
          toast("Anda telah keluar.");
        }finally{if(restricted)setPasswordChangePending(false)}
        return;
      }
      if(action==="create-project"){await loadCategories();projectModal()}
      if(action==="create-topic")await topicModal();
      if(action==="edit-project"&&state.project)projectModal(state.project);
      if(action==="delete-project")deleteProjectModal(control.dataset.id);
      if(action==="edit-topic"){
        const topic=findListedTopic(control.dataset.id);
        if(topic)await topicModal(topic);
      }
      if(action==="delete-topic")deleteTopicModal(control.dataset.id);
      if(action==="edit-topic-reference")topicReferenceModal();
      if(action==="clear-topic-reference"){
        const input=control.form.elements.namedItem("url");
        input.value="";
        input.focus();
      }
      if(action==="topic-password")await showTopicPassword(control.dataset.id);
      if(action==="toggle-visibility")await toggleVisibility(control);
      if(action==="toggle-pin")await togglePin(control);
      if(action==="toggle-priority")await togglePriority(control);
      if(action==="users"){await loadUsers();go("users","#/users")}
      if(action==="bulk-remove")removeAccountsModal(state.selectedUsers);
      if(action==="remove-account")removeAccountsModal(new Set([control.dataset.id]));
      if(action==="filter-supplier"){
        state.supplierFilter=control.dataset.filter;
        for(const button of $("#supplier-filters").querySelectorAll("button"))button.setAttribute("aria-pressed",String(button===control));
        updateDirectoryMarkup($("#user-results"),userRows());
      }
      if(action==="edit-account-name"||action==="edit-supplier-code"){
        editAccountNameModal(control.dataset.id);
        if(action==="edit-supplier-code")$('#modal-root input[name="supplier_code"]')?.focus();
      }
      if(action==="reset-procurement-password")await resetProcurementPassword(control);
      if(action==="create-procurement")procurementModal();
      if(action==="close-modal")closeModal();
      if(action==="load-older-messages")await loadOlderMessages(control);
      if(action==="pick-files")$("#message-files")?.click();
      if(action==="open-project"){await openProject(event.target.closest("[data-id]")?.dataset.id||state.project.id)}
      if(action==="toggle-project"){
        const project=state.project,actor=state.user,hash=location.hash;
        if(!isProc()||!project||control.disabled)return;
        const next=project.status==="open"?"closed":"open";
        if(!confirm(next==="closed"?"Tutup project? Vendor tidak dapat membaca histori setelah project ditutup.":"Buka kembali project?"))return;
        control.disabled=true;
        try{
          await api(`/api/projects/${encodeURIComponent(project.id)}/status`,{method:"PATCH",body:{status:next}});
          if(state.user!==actor)return;
          await loadProjects();
          if(state.user===actor&&state.page==="project"&&state.project?.id===project.id&&location.hash===hash){
            await openProject(project.id,false);
            toast(`Project ${next==="closed"?"ditutup":"dibuka kembali"}.`);
          }
        }finally{control.disabled=false}
      }
      if(action==="toggle-topic"){
        const topic=state.topic,actor=state.user,hash=location.hash;
        if(!isProc()||!topic||control.disabled)return;
        const next=topic.status==="open"?"closed":"open";
        control.disabled=true;
        try{
          await api(`/api/topics/${encodeURIComponent(topic.id)}/status`,{method:"PATCH",body:{status:next}});
          if(state.user!==actor||state.page!=="chat"||state.topic?.id!==topic.id||location.hash!==hash)return;
          state.topic.status=next;
          state.context.topicStatus=next;
          const toggle=$('[data-action="toggle-topic"]');
          if(toggle)toggle.textContent=next==="open"?"Tutup Topik":"Buka Topik";
          const badge=$("[data-chat-topic-status]");
          if(badge){
            badge.classList.remove("open","closed");badge.classList.add(next);
            badge.textContent=next==="open"?"Open":"Topik Ditutup";
          }
          toast(`Topik ${next==="closed"?"ditutup":"dibuka kembali"}.`);
        }finally{control.disabled=false}
      }
    }catch(err){toast(err.message,"error")}
  }
  const discussionLink=event.target.closest('a[target="_blank"][href^="?view=conversation#/chat/"]');
  if(discussionLink && !event.defaultPrevented && event.button===0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey){
    event.preventDefault();
    openConversationWindow(discussionLink.hash);
    return;
  }
  const topic=event.target.closest("[data-topic]");
  if(topic&&!event.target.closest("a,button")){
    topic.querySelector('a[target="_blank"]')?.click();
  }
  const topicStatus=event.target.closest("[data-topic-status]");
  if(topicStatus){
    event.stopPropagation();
    if(!isProc()||topicStatus.disabled)return;
    const actor=state.user,page=state.page,hash=location.hash,projectId=state.project?.id;
    topicStatus.disabled=true;
    try{
      const next=topicStatus.dataset.status==="open"?"closed":"open";
      await api(`/api/topics/${encodeURIComponent(topicStatus.dataset.topicStatus)}/status`,{method:"PATCH",body:{status:next}});
      if(state.user!==actor)return;
      await refreshTopicList(page,hash,projectId);toast(`Topik ${next==="closed"?"ditutup":"dibuka kembali"}.`);
    }catch(err){toast(err.message,"error")}
    finally{topicStatus.disabled=false}
  }
  const userStatus=event.target.closest("[data-user-status]");
  if(userStatus){
    event.stopPropagation();
    const next=userStatus.dataset.status;
    if(!confirm(next==="blocked"?"Blokir akun ini? Sesi aktif akan dicabut.":"Aktifkan kembali akun ini?"))return;
    try{
      await api(`/api/admin/users/${encodeURIComponent(userStatus.dataset.userStatus)}/status`,{method:"PATCH",body:{status:next}});
      await loadUsers();render();toast(`Status akun diperbarui menjadi ${next}.`);
    }catch(err){toast(err.message,"error")}
  }
  const info=event.target.closest("[data-info-panel]");
  if(info){const panel=document.getElementById(info.dataset.infoPanel);if(panel){openModal("Informasi percakapan","",panel.innerHTML);$("#modal-root #chat-reference-slot")?.removeAttribute("id");}return}
  const mod=event.target.closest("[data-moderate]");
  if(mod){
    event.stopPropagation();
    const visibility=mod.dataset.visibility;
    if(visibility==="deleted"){
      openModal("Hapus pesan ini secara permanen?","Tindakan ini tidak dapat dibatalkan.",'<button class="btn" data-action="close-modal">Batal</button> <button class="btn btn-primary" id="confirm-delete-message">Hapus Permanen</button>');
      $("#confirm-delete-message").onclick=async function(){this.disabled=true;try{await api("/api/messages/"+encodeURIComponent(mod.dataset.moderate)+"/moderate",{method:"POST",body:{visibility}});closeModal();await loadMessages({resetHistory:true})}catch(err){this.disabled=false;toast(err.message,"error")}};
      return;
    }
    const reason=visibility==="visible"?"":prompt("Alasan menyembunyikan pesan:");
    if(visibility!=="visible"&&!reason)return;
    try{await api(`/api/messages/${encodeURIComponent(mod.dataset.moderate)}/moderate`,{method:"POST",body:{visibility,reason}});await loadMessages({resetHistory:true});toast("Moderasi pesan tersimpan.")}catch(err){toast(err.message,"error")}
  }
  const reply=event.target.closest("[data-reply]");
  if(reply){
    state.replyTo=reply.dataset.reply;
    const m=state.messages.find(x=>x.id===state.replyTo);
    const bar=$("#reply-bar");if(bar&&m)bar.innerHTML=`<div class="reply-preview">Membalas <b>${esc(m.senderLabel)}</b>: ${esc(m.body.slice(0,100))} <button type="button" data-action="cancel-reply">Batal</button></div>`;
    $("#message-input")?.focus();
  }
  if(action==="cancel-reply"){state.replyTo=null;$("#reply-bar").innerHTML=""}
  const publish=event.target.closest("[data-publish-file]");
  if(publish){event.stopPropagation();publishSanitized(publish.dataset.publishFile)}
  const backdrop=event.target.closest(".modal-backdrop");
  if(backdrop&&event.target===backdrop)closeModal();
});
let searchTimer;
let searchRequest;
document.addEventListener("click", async event => {
  const control = event.target.closest("[data-support-action]");
  if (!control) return;
  event.preventDefault();
  const action = control.dataset.supportAction;
  if (action === "open") {
    if (state.passwordChangeRequired || state.needsSetup) return;
    if (!state.user) {
      state.loginReturn=null;
      go("login", SUPPORT_LOGIN_HASH);
      $('#app form[data-form="login"] input[name="username"]')?.focus({preventScroll:true});
    } else await openVendorSupport();
    return;
  }
  if (action === "minimize" || action === "close") {
    supportState.minimized = action === "minimize";
    if (action === "close") supportState.open = false;
    renderSupportWidget();
    return;
  }
  if (action === "start") { supportState.open = true; supportState.minimized = false; await startVendorSupport(); return; }
});

document.addEventListener("click", async event => {
  const workspaceButton = event.target.closest("[data-workspace-open]");
  if (workspaceButton) {
    event.preventDefault();
    try {
      openConversationWindow("#/chat/"+encodeURIComponent(workspaceButton.dataset.projectId)+"/"+encodeURIComponent(workspaceButton.dataset.topicId));
    } catch (err) { toast(err.message, "error"); }
    return;
  }

  const supportButton = event.target.closest("[data-support-admin]");
  if (supportButton) {
    event.preventDefault();
    const action = supportButton.dataset.supportAdmin;
    const id = supportButton.dataset.id;
    if (action === "start") { await startProcurementConversationModal(); return; }
    if (action === "tab" && id !== state.supportTab) {
      state.supportTab = id;
      render();
      $('[data-support-admin="tab"][aria-pressed="true"]')?.focus({preventScroll:true});
    }
    if (action === "open") openConversationWindow("#/livechat/" + encodeURIComponent(id));
    if (action === "claim") await claimSupportConversation(id);
    if (action === "close") await closeSupportConversation(id);
    return;
  }

  const categoryButton = event.target.closest("[data-category-action]");
  if (categoryButton) {
    event.preventDefault();
    const action = categoryButton.dataset.categoryAction;
    const id = categoryButton.dataset.id;
    try {
      if (action === "create") categoryModal();
      if (action === "edit") categoryModal(id);
      if (action === "delete") deleteCategoryModal(id);
      if (action === "toggle") {
        const active = categoryButton.dataset.active === "1";
        await api("/api/admin/categories/" + encodeURIComponent(id), {method:"PATCH", body:{is_active:!active}});
        await loadCategories();
        render();
        toast("Status kategori diperbarui.");
      }
      if (action === "move-up" || action === "move-down") {
        const ids = state.categories.map(c => c.id);
        const index = ids.indexOf(id);
        const next = action === "move-up" ? index - 1 : index + 1;
        if (index >= 0 && next >= 0 && next < ids.length) {
          [ids[index], ids[next]] = [ids[next], ids[index]];
          await api("/api/admin/categories/reorder", {method:"POST", body:{ids}});
          await loadCategories();
          render();
        }
      }
    } catch (err) { toast(err.message, "error"); }
  }
});

document.addEventListener("input",event=>{
  if(event.target.id==="support-conversation-search"){
    state.supportSearch=event.target.value;
    updateSupportInboxSearch();
  }
  if(event.target.id==="workspace-search"){
    state.workspaceSearch=event.target.value;
    updateDirectoryMarkup($("#workspace-results"),workspaceRows());
  }
  if(event.target.id==="project-search"){
    state.search=event.target.value;
    state.searchResults=null;
    state.searchError=null;
    clearTimeout(searchTimer);
    searchRequest?.abort();
    renderDirectoryResults();
    const term=state.search.trim();
    if(!term)return;
    const actor=state.user;
    searchTimer=setTimeout(async()=>{
      if(state.user!==actor||state.search.trim()!==term)return;
      const controller=new AbortController();
      searchRequest=controller;
      try{
        const result=await api(`/api/search?q=${encodeURIComponent(term)}`,{signal:controller.signal});
        if(!controller.signal.aborted&&state.user===actor&&state.search.trim()===term){state.searchResults=result;applyTopicNavTotal(result,actor);}
      }catch(error){
        if(!controller.signal.aborted&&state.user===actor&&state.search.trim()===term)state.searchError=error.message;
      }
      if(!controller.signal.aborted&&state.page==="projects")renderDirectoryResults();
    },200);
  }
  if(event.target.id==="user-search"){
    state.userSearch=event.target.value;
    $("#user-results").innerHTML=userRows();
  }
});
document.addEventListener("change",event=>{
  if(event.target.id==="workspace-sort"){
    state.workspaceSort=event.target.value;
    updateDirectoryMarkup($("#workspace-results"),workspaceRows());
  }
  if(event.target.id==="project-sort"){
    state.projectSort=event.target.value;
    renderDirectoryResults();
  }
  if(event.target.id==="topic-visibility"){
    const isPrivate=event.target.value==="private";
    $("#topic-password-field").hidden=!isPrivate;
    $("#topic-password").disabled=!isPrivate;
  }
  if(event.target.dataset.selectUser){
    const {selectUser}=event.target.dataset;
    if(event.target.checked&&state.selectedUsers.size>=40){
      event.target.checked=false;
      toast("Pilih maksimal 40 akun vendor.","error");
      return;
    }
    if(event.target.checked)state.selectedUsers.add(selectUser);
    else state.selectedUsers.delete(selectUser);
    const button=$("#bulk-remove-button");
    button.disabled=state.selectedUsers.size===0;
    button.textContent=`Hapus Akun Terpilih (${state.selectedUsers.size})`;
  }
  if(event.target.id==="message-files"){
    state.selectedFiles=[...event.target.files].slice(0,3);
    if([...event.target.files].length>3)toast("Maksimal 3 file per pesan.","error");
    if(state.selectedFiles.some(f=>f.size>2*1024*1024)){toast("Setiap file maksimal 2 MB.","error");state.selectedFiles=state.selectedFiles.filter(f=>f.size<=2*1024*1024)}
    const box=$("#selected-files");if(box)box.innerHTML=state.selectedFiles.map(f=>`<span class="selected-file">${esc(f.name)} · ${fmtSize(f.size)}</span>`).join("");
  }
  if(event.target.id==="sanitize-picker"){
    const file=event.target.files?.[0],id=state.publishFileId;
    if(!file||!id)return;
    if(file.size>2*1024*1024){toast("File sanitasi maksimal 2 MB.","error");return}
    const fd=new FormData();fd.append("file",file,file.name);
    api(`/api/files/${encodeURIComponent(id)}/publish`,{method:"POST",body:fd})
      .then(async()=>{await loadMessages();toast("Salinan sanitasi dipublikasikan ke seluruh vendor.")})
      .catch(err=>toast(err.message,"error"))
      .finally(()=>{state.publishFileId=null;event.target.value=""});
  }
});
document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!event.defaultPrevented&&!event.isComposing&&!document.querySelector("dialog[open]")){
    const modal=$("#modal-root .modal");
    if(modal&&!modal.querySelector("form,input,textarea,select,[contenteditable]")){
      event.preventDefault();
      closeModal();
      return;
    }
  }
  if(event.target.matches?.('#message-input, form[data-form="support-message"] textarea, form[data-form="admin-support-message"] textarea')&&event.key==="Enter"&&!matchMedia("(pointer: coarse)").matches&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){
    event.preventDefault();event.target.closest("form")?.requestSubmit();
  }
});
function resizeChatInput(input){
  if(!input?.matches?.('#message-input, form[data-form="support-message"] textarea, form[data-form="admin-support-message"] textarea'))return;
  input.style.height="auto";
  const box=getComputedStyle(input);
  const edges=parseFloat(box.borderTopWidth)+parseFloat(box.borderBottomWidth);
  const max=8*parseFloat(box.lineHeight)+parseFloat(box.paddingTop)+parseFloat(box.paddingBottom)+edges;
  input.style.height=Math.min(input.scrollHeight+edges,max)+"px";
  input.style.overflowY=input.scrollHeight>max?"auto":"hidden";
}
document.addEventListener("input",event=>resizeChatInput(event.target));
function syncChatViewport(){
  document.documentElement.style.setProperty("--chat-viewport-height",`${window.visualViewport?.height||window.innerHeight}px`);
}
syncChatViewport();
window.addEventListener("resize",syncChatViewport,{passive:true});
window.visualViewport?.addEventListener("resize",syncChatViewport,{passive:true});
setInterval(()=>{if(state.page==="livechat")updateSupportWaitLabels()},30000);
async function route(){
  if(location.hash==="#/")history.replaceState(null,"",location.pathname+location.search);
  portalNotifications.reportActivity();
  if(state.passwordChangeRequired){go("change-password");return}
  const requestedHash=location.hash;
  const topicTarget=topicDestination(requestedHash);
  const parts=requestedHash.replace(/^#\//,"").split("/");
  closeModal();
  try{
    if(parts[0]==="project"&&parts[1]){await openProject(decodeURIComponent(parts[1]),false,true);return}
    if(parts[0]==="chat"&&parts[1]&&parts[2]){
      if(!state.user&&topicTarget){
        state.loginReturn=topicTarget;
        history.replaceState(null,"",topicAuthHash("login",topicTarget));
        go("login");return;
      }
      const projectId=decodeURIComponent(parts[1]), topicId=decodeURIComponent(parts[2]);
      try{
        if(!await openProject(projectId,false))return;
        if(state.topics.some(topic=>topic.id===topicId)){
          await openChat(topicId,false);
          return;
        }
      }catch(error){
        if(error.status!==404)throw error;
      }
      if(location.hash!==requestedHash)return;
      const current=await api(`/api/topics/${encodeURIComponent(topicId)}/location`);
      if(location.hash!==requestedHash)return;
      if(current.project_id===projectId)throw new Error("Topik tidak ditemukan.");
      history.replaceState(null,"",`#/chat/${encodeURIComponent(current.project_id)}/${encodeURIComponent(topicId)}`);
      await route();
      return;
    }
    if(parts[0]==="workspace"){
      if(!state.user){state.loginReturn=requestedHash;go("login","#/login");return}
      if(await loadWorkspace()&&location.hash===requestedHash)go("workspace");
      return;
    }
    if(parts[0]==="livechat"){
      if(!state.user){state.loginReturn=requestedHash;go("login","#/login");return}
      if(state.user.role==="vendor"){
        if (parts[1]) {
          if (conversationWindow) showConversationUnavailable("Live Chat Vendor tidak mendukung tautan percakapan Procurement.");
          else { history.replaceState(null,"","#/livechat"); await route(); }
          return;
        }
        const user = state.user;
        await loadVendorSupport();
        if(state.user===user && location.hash===requestedHash) {
          supportState.unread = 0;
          go("livechat");
        }
        return;
      }
      if(!isProc()){
        if(conversationWindow)showConversationUnavailable("Percakapan ini hanya dapat dibuka oleh Procurement atau Super Admin.");
        else go("projects","#/projects");
        return;
      }
      if(!conversationWindow)await loadSupportInbox();
      const vendorTarget=new URLSearchParams(location.search).get("vendor");
      if(vendorTarget && !parts[1]){
        const existing=[...state.supportInbox,...state.supportHistory,...state.supportUnanswered].find(row=>row.vendor_id===vendorTarget);
        if(existing){await loadSupportConversation(existing.id);go("livechat");}
        else{go("livechat");startProcurementConversationModal(vendorTarget);}
        return;
      }
      if(parts[1])await loadSupportConversation(decodeURIComponent(parts[1]));
      if(location.hash===requestedHash)go("livechat");return;
    }
    if(parts[0]==="categories"&&state.user?.role==="admin"){await loadCategories();go("categories");return}
    if(parts[0]==="login"){
      if(topicTarget){
        if(state.user){
          history.replaceState(null,"",topicTarget);
          await route();
        }else{
          state.loginReturn=topicTarget;
          go("login");
        }
      }else if(requestedHash===SUPPORT_LOGIN_HASH&&state.user){
        history.replaceState(null,"","#/projects");
        await route();
      }else go("login");
      return;
    }
    if(parts[0]==="change-password"){
      if(topicTarget)state.loginReturn=topicTarget;
      go("login",topicAuthHash("login",topicTarget));return;
    }
    if(parts[0]==="register"){go("register");return}
    if(parts[0]==="profile"){
      if(!state.user){state.loginReturn="#/profile";go("login","#/login");return}
      const session=await api("/api/session");state.vendorProfile=session.vendorProfile;go("profile");return;
    }
    if(/^(faq|team|custom-[1-4])$/.test(parts[0])){
      const destination=parts[0]==="custom-1"?"reverse-auction":parts[0]==="team"?"timeline":"";
      window.top.location.replace("/#/"+destination);return;
    }
    if(parts.length===1 && parts[0]==="auction"){
      if(!state.user){state.loginReturn="#/auction";go("login","#/login");return}
      if(state.user.role==="vendor" || isProc()){go("auction");return}
    }
    if(parts[0]==="timeline"){
      if(!state.user){state.loginReturn="#/timeline";go("login","#/login");return}
      go("timeline");return
    }
    if(parts[0]==="users"&&isProc()){await loadUsers();if(location.hash===requestedHash)go("users");return}
    if(parts[0]==="projects"){
      // The announcement modal only needs the announcement first. Its
      // project backdrop can refresh via the existing directory queue.
      if(window.frameElement?.dataset?.portalFeature==="announcement"&&isProc()&&
        new URLSearchParams(location.search).get("panel")==="announcement"){
        const owner=state.user;
        await firstAnnouncement;
        if(state.user!==owner||location.hash!==requestedHash)return;
        go("projects");
        queueDirectoryRefresh();
        return;
      }
      if(!notificationPanel())await loadProjects();
      if(location.hash===requestedHash)go("projects");
      return;
    }
    if(conversationWindow){showConversationUnavailable("Buka jendela ini dari topik atau percakapan yang ingin Anda lihat.");return}
    if(location.hash===requestedHash)go("home",parts[0]?"#/":null);
  }catch(err){
    if(location.hash!==requestedHash)return;
    if(err.status>=500||err.status===429||err instanceof TypeError){
      console.error("Gagal memuat halaman portal",err);
      state.pageLoadError=err;
      go("load-error");
      return;
    }
    if(conversationWindow){showConversationUnavailable(err.message);return}
    toast(err.message,"error");go("projects","#/projects");queueDirectoryRefresh();
  }
}
window.addEventListener("hashchange",route);
const cardShineEnabled = matchMedia("(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)");
$("#app").addEventListener("pointermove", event => {
  if (event.pointerType === "touch" || !cardShineEnabled.matches) return;
  const card = event.target.closest(".crystal-project-grid .portal-project-card, .directory-topic");
  if (!card) return;
  const bounds = card.getBoundingClientRect();
  card.style.setProperty("--card-x", (event.clientX - bounds.left) + "px");
  card.style.setProperty("--card-y", (event.clientY - bounds.top) + "px");
}, {passive: true});

document.addEventListener("visibilitychange",()=>{
  if(document.hidden)return;
  void refreshPortalPresence();
  void refreshAnnouncement();
  void refreshVendorPresence(true);
  if(isProc()){void refreshAgentAvailability();void refreshSupportAdmin();}
  if(state.page==="chat"){
    const history=state.chatHistory;
    markMessagesRead(history?.earlierCursor);
    if(history)history.earlierCursor=null;
    markMessagesRead(history?.latestCursor);
  }
  queueDirectoryRefresh();
});
window.addEventListener("online", queueDirectoryRefresh);
window.addEventListener("online", refreshPortalPresence);
window.addEventListener("online",()=>void refreshAnnouncement());
window.addEventListener("online",()=>{
  clearTimeout(directoryLive.retry);directoryLive.retry=null;
  syncDirectorySocket();
  if(state.page==="chat"&&state.topic&&state.socket?.readyState!==WebSocket.OPEN){
    const topic=state.topic;
    void loadMessages({resetHistory:true}).then(()=>{
      if(state.page==="chat"&&state.topic===topic)connectSocket(topic.id);
    }).catch(error=>{
      if(error.code==="TOPIC_LOCKED"||error.status===404)refreshChatAccess();
    });
  }
  if(isProc()){
    clearTimeout(supportState.adminReconnect);supportState.adminReconnect=null;
    connectSupportAdmin();queueSupportAdminRefresh();void refreshAgentAvailability();
  }
  void refreshVendorPresence(true);
});
for (const eventType of ["pointerdown", "keydown", "input", "scroll"]) {
  document.addEventListener(eventType, () => void reportSessionActivity(), {passive:true});
}
setInterval(() => {
  if (!directoryConnected()) queueDirectoryRefresh();
},30000);
setInterval(()=>{
  if(!directoryConnected())void refreshAnnouncement();
},30000);
// Keep the online total live with one throttled heartbeat. Vendor support's
// healthy WebSocket already renews its presence, so HTTP is only a fallback.
setInterval(()=>void refreshPortalPresence(),30000);
setInterval(()=>{
  if(supportState.socket?.readyState!==WebSocket.OPEN)void refreshVendorPresence();
},40000);
async function init(){
  if(conversationWindow){
    document.documentElement.dataset.conversationWindow="true";
    document.querySelectorAll('.music-player,.portal-header,#portal-sidebar,#portal-menu,#announcement-editor,#portal-footer,#support-root').forEach(element=>element.remove());
    const resizeConversation=()=>document.documentElement.style.setProperty("--conversation-height",`${window.visualViewport?.height||window.innerHeight}px`);
    resizeConversation();
    window.visualViewport?.addEventListener("resize",resizeConversation);
  }else initAnnouncement();
  const footer = $("#portal-footer");
  if (footer) {
    footer.hidden = !footerVisible();
    footer.innerHTML = footerVisible() ? portalFooter() : "";
  }
  try{
    const view=JSON.parse(localStorage.getItem("vdp-directory-view"));
    if(["all","open","closed"].includes(view?.status))state.projectStatusFilter=view.status;
    if(["new","active","name"].includes(view?.sort))state.projectSort=view.sort;
    const topicView=JSON.parse(localStorage.getItem("vdp-workspace-view"));
    if(workspaceFilters.some(([value])=>value===topicView?.status))state.workspaceStatus=topicView.status;
    if(workspaceSorts.some(([value])=>value===topicView?.sort))state.workspaceSort=topicView.sort;
  }catch{}
  try{
    const session=await readStartupSession();
    state.captchaSiteKey=session.captchaSiteKey;state.localChallenge=session.localChallenge;state.user=session.user;state.vendorProfile=session.vendorProfile;state.needsSetup=session.needsSetup;
    state.passwordChangeRequired=session.passwordChangeRequired===true;
    syncAccountTheme();
    scheduleSessionExpiry(session.sessionExpiresAt,session.serverTime);
    void refreshPortalPresence();
    if(state.passwordChangeRequired){await route();return}
    if(state.needsSetup)render();
    else await route();
  }catch(err){
    console.error("Gagal membuka portal",err);
    $("#app").innerHTML=pageLoadErrorView(err);
  }
}
async function readStartupSession(){
  try{
    return await api("/api/session");
  }catch(err){
    if(!networkAvailable()||!(err instanceof TypeError||[502,503,504].includes(err.status)))throw err;
    await new Promise(resolve=>setTimeout(resolve,1000));
    return api("/api/session");
  }
}
function pageLoadErrorView(err){
  const message=networkAvailable()
    ?"Silakan coba lagi untuk membuka halaman ini."
    :"Periksa koneksi internet Anda, lalu coba lagi.";
  const status=Number.isInteger(err.status)?` (HTTP ${err.status})`:"";
  return `<section class="card empty" role="alert"><strong>Halaman belum dapat dimuat${status}</strong><p>${message}</p><button type="button" class="btn btn-primary" data-action="retry-page-load">Coba lagi</button></section>`;
}
for(const eventType of ["copy","cut","dragstart"]){
  document.addEventListener(eventType,event=>{
    if(isProc()||event.target.closest?.("input,textarea,[contenteditable='true']"))return;
    event.preventDefault();
  });
}
setInterval(()=>{
  const clock=$("#jakarta-clock");
  if(clock)clock.textContent=jakartaClock.format(new Date());
},1000);
init();
