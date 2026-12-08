import {topicUnreadFromDirectory} from './topicUnreadSource';
import {useEffect} from 'react';
import {updateUnread,chatReadAt} from './unread';

type ApiOptions={method?:string;body?:unknown;signal?:AbortSignal};
type PortalNotice={type?:string;noticeId?:string;topicId?:string;messageId?:string;scope?:'support'};
type Notifications={setAccount:(id:string|null)=>void;onNotice:(id:string)=>void;onTopicMessage:(notice:PortalNotice)=>void};
declare global {interface Window{createPortalNotifications?:(settings:{
  api:(path:string,options?:ApiOptions)=>Promise<unknown>;activeTopic:()=>string|null;onChange:()=>void;onHelp:()=>void;
})=>Notifications;}}
let native:Notifications|undefined;
async function api(path:string,{method,body,signal}:ApiOptions={}){
  const response=await fetch(path,{method,signal,cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  if(!response.ok)throw new Error('Gagal memuat notifikasi.');
  return response.json();
}
export function useNativeNotifications(id:string|undefined,staff:boolean){
  useEffect(()=>{
    if(!id)return;
    native ||= window.createPortalNotifications?.({api,activeTopic:()=>document.querySelector<HTMLElement>('[data-active-topic]')?.dataset.activeTopic||null,onChange:()=>{},onHelp:()=>{}});
    native?.setAccount(id);
    let stopped=false;
    let retryDelay=1500;
    let socket:WebSocket|undefined;
    let timer=0;
    let refreshTimer=0;
    let refreshing=false;
    let dirty=false;
    let needsTopic=false;
    let needsChat=false;
    const controller=new AbortController();
    async function refresh(){
      refreshTimer=0;
      if(stopped || document.hidden || !navigator.onLine)return;
      if(refreshing){dirty=true;return;}
      refreshing=true;
      const readTopics=needsTopic;
      const readChat=needsChat;
      needsChat=false;
      needsTopic=false;
      try{
        const vendorReadSince=()=>{
          let cleared:Record<string,number>={};
          try{cleared=JSON.parse(localStorage.getItem('vdp-lc-cleared')||'{}');}catch{/* abaikan */}
          return Math.max(0, Number(chatReadAt(id)[id??'']) || 0, Number(cleared?.[id??'']) || 0);
        };
        const since=staff?0:vendorReadSince();
        const [topic,chat]=await Promise.allSettled([
          readTopics ? (topicUnreadFromDirectory(id!)?.then(unread_count=>({unread_count})) ?? api('/api/topics/unread',{signal:controller.signal})) : Promise.resolve(null),
          !readChat ? Promise.resolve(null) : staff?api('/api/admin/live-chat/conversations?status=unanswered&fields=timestamps',{signal:controller.signal}):api('/api/live-chat/current?unreadSince='+since,{signal:controller.signal})
        ]);
        if(readTopics && topic.status==='rejected')needsTopic=true;
        let chatCount=window.portalUnread?.chat||0;
        if(chat.status==='fulfilled'&&chat.value){
          if(staff){
            const readMap=chatReadAt(id);
            const rows=((chat.value as {conversations?:{vendor_id:string;last_message_at?:number;created_at?:number}[]}).conversations)||[];
            chatCount=rows.filter(row=>(row.last_message_at??row.created_at??0)>(readMap[row.vendor_id]??0)).length;
          }else if(vendorReadSince()===since){
            chatCount=chat.value.unread;
          }else{
            needsChat=true;dirty=true;
          }
        }
        if(!stopped)updateUnread(topic.status==='fulfilled' && topic.value ? topic.value.unread_count : (window.portalUnread?.topic||0),chatCount);
      }finally{refreshing=false;if(dirty&&!stopped){dirty=false;schedule(false,false);}}
    }
    function schedule(includeTopics=true,includeChat=true){
      if(stopped)return;
      needsTopic ||= includeTopics;
      needsChat ||= includeChat;
      if(!refreshTimer)refreshTimer=window.setTimeout(refresh,500);
    }
    function connect(){
      if(stopped||!navigator.onLine||socket)return;
      const target=new URL('/api/directory/ws',location.href);
      target.protocol=location.protocol==='https:'?'wss:':'ws:';
      socket=new WebSocket(target);
      socket.onopen=()=>{retryDelay=1500;schedule();};
      socket.onmessage=event=>{
        let notice:PortalNotice;
        try{notice=JSON.parse(event.data)}catch{return}
        if(notice.type==='portal_notice'&&notice.noticeId)native?.onNotice(notice.noticeId);
        if(notice.type==='topic_notification')native?.onTopicMessage(notice);
        if(['portal_notice','topic_notification','directory_changed','support_changed'].includes(notice.type||'')){
          const support=notice.type==='support_changed'||notice.scope==='support';
          schedule(!support,support);
        }
      };
      socket.onclose=()=>{socket=undefined;if(!stopped){timer=window.setTimeout(connect,retryDelay);retryDelay=Math.min(30000,retryDelay*2);}};
    }
    schedule();connect();
    // Poll berkala agar badge chat & topik tetap segar walau event WS terlewat/koneksi putus.
    const pollTimer=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)schedule();},30000);
    function resume(){if(!document.hidden){connect();schedule();}}
    window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
    return ()=>{stopped=true;controller.abort();window.clearTimeout(timer);window.clearTimeout(refreshTimer);window.clearInterval(pollTimer);socket?.close();native?.setAccount(null);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
  },[id,staff]);
}
export function notifyNativeChat(id:string){native?.onNotice(id);}

