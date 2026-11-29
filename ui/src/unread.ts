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

