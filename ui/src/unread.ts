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
export function chatReadKey(accountId:string){return 'vdp-lc-read:'+accountId;}
export function chatReadAt(accountId=badgeAccount):Record<string,number>{
  if(!accountId)return {};
  try{
    const raw=JSON.parse(localStorage.getItem(chatReadKey(accountId))||'{}');
    return raw && typeof raw==='object' && !Array.isArray(raw) ? raw : {};
  }catch{return {};}
}
export function markChatRead(accountId:string, seen:Record<string,number>){
  const next=chatReadAt(accountId);
  let changed=false;
  for(const [thread,at] of Object.entries(seen)){
    if(Number.isSafeInteger(at) && at>(next[thread]||0)){next[thread]=at;changed=true;}
  }
  if(accountId && changed){
    try{localStorage.setItem(chatReadKey(accountId),JSON.stringify(next));}catch{/* Use the in-memory result if storage is unavailable. */}
  }
  return next;
}

