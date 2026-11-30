type Counts={topic:number;chat:number};
declare global {interface Window {portalUnread?:Counts}}
let badgeAccount='';
export function updateUnread(topic:number,chat:number){
  if(!Number.isSafeInteger(topic)||topic<0||!Number.isSafeInteger(chat)||chat<0)return;
  if(window.portalUnread?.topic===topic && window.portalUnread?.chat===chat)return;
  window.portalUnread={topic,chat};window.dispatchEvent(new Event('portal-unread'));
  const total=topic+chat;
  document.title=(total?'('+total+') ':'')+'Portal Vendor | SiCepat Ekspres';
  const icon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if(icon)icon.href=total?'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="13" fill="#ac1738"/><text x="20" y="27" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="18" fill="white">'+(total>99?'99+':total)+'</text></svg>'):'/media/sicepat-favicon.png';
  if(total)void navigator.setAppBadge?.(total).catch(()=>{});else void navigator.clearAppBadge?.().catch(()=>{});
}
export function setBadgeAccount(id:string){if(id!==badgeAccount){badgeAccount=id;updateUnread(0,0);}}
const CHAT_READ_KEY='vdp-lc-read';
export function chatReadAt():Record<string,number>{
  try{const raw=JSON.parse(localStorage.getItem(CHAT_READ_KEY)||'{}');return raw&&typeof raw==='object'?raw:{};}catch{return{};}
}
export function markChatRead(ids:string[]){
  if(!ids.length)return;
  const next={...chatReadAt()};const at=Date.now();
  for(const id of ids)next[id]=at;
  try{localStorage.setItem(CHAT_READ_KEY,JSON.stringify(next));}catch{/* penyimpanan lokal penuh — abaikan */}
}

