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
type DirectorySignal='connected'|'directory_changed'|'announcement_changed'|'support_changed'|
  {type:'portal_notice';noticeId:string}|{type:'topic_notification';topicId:string;messageId:string};
type EmbeddedFeed={
  connected:()=>boolean;
  recentAvailability:()=>boolean;
  listen:(receiver:(signal:DirectorySignal)=>void)=>()=>void;
};
declare global {interface Window{
  portalFeed?:(account:string,frame:HTMLIFrameElement)=>EmbeddedFeed|undefined;
}}
let availability:{account:string;at:number}|undefined;
// Share only a successful heartbeat timestamp, never the vendor roster.
export function publishAgentAvailability(account:string,data:{vendors:unknown[]},start:number){
  if(Array.isArray(data.vendors))availability={account,at:start};
}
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
    const receivers=new Set<(signal:DirectorySignal)=>void>();
    let ping=0;
    function signalPages(signal:DirectorySignal){
      for(const receiver of receivers){
        try{receiver(signal)}catch{receivers.delete(receiver)}
      }
    }
    // Only the authenticated, same-origin feature iframe may reuse this stream.
    // The iframe still checks its own session and reads its own authorized data.
    const feed:NonNullable<Window['portalFeed']>=(account,frame)=>{
      if(stopped||account!==id||!frame?.matches('iframe[data-portal-feature]')||
         frame.ownerDocument!==document||!frame.contentDocument)return;
      const child=frame.contentDocument;
      const current=()=>!stopped&&frame.isConnected&&frame.contentDocument===child;
      return {
        connected:()=>current()&&socket?.readyState===WebSocket.OPEN,
        recentAvailability:()=>current()&&staff&&availability?.account===id&&
          Date.now()>=availability.at&&Date.now()-availability.at<50000,
        listen(receiver){
          const forward=(signal:DirectorySignal)=>{
            if(!current()){receivers.delete(forward);return;}
            receiver(signal);
          };
          receivers.add(forward);
          return ()=>{receivers.delete(forward)};
        }
      };
    };
    window.portalFeed=feed;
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
      let awaitingPong=false;
      socket.onopen=()=>{
        if(stopped)return;
        retryDelay=1500;schedule();signalPages('connected');
        ping=window.setInterval(()=>{
          if(!receivers.size){awaitingPong=false;return;}
          if(awaitingPong)socket?.close();
          else if(socket?.readyState===WebSocket.OPEN){awaitingPong=true;socket.send('ping');}
        },30000);
      };
      socket.onmessage=event=>{
        if(stopped)return;
        if(event.data==='pong'){awaitingPong=false;return;}
        let notice:PortalNotice;
        try{notice=JSON.parse(event.data)}catch{return}
        if(notice.type==='portal_notice'&&notice.noticeId){
          native?.onNotice(notice.noticeId);
          signalPages({type:'portal_notice',noticeId:notice.noticeId});
        }
        if(notice.type==='topic_notification'){
          native?.onTopicMessage(notice);
          if(notice.topicId&&notice.messageId)signalPages({type:'topic_notification',topicId:notice.topicId,messageId:notice.messageId});
        }
        if(notice.type==='directory_changed'||notice.type==='announcement_changed'||notice.type==='support_changed')signalPages(notice.type);
        if(['portal_notice','topic_notification','directory_changed','support_changed'].includes(notice.type||'')){
          const support=notice.type==='support_changed'||notice.scope==='support';
          schedule(!support,support);
        }
      };
      socket.onclose=()=>{window.clearInterval(ping);socket=undefined;if(!stopped){timer=window.setTimeout(connect,retryDelay);retryDelay=Math.min(30000,retryDelay*2);}};
    }
    schedule();connect();
    // Poll berkala agar badge chat & topik tetap segar walau event WS terlewat/koneksi putus.
    const pollTimer=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)schedule();},30000);
    function resume(){if(!document.hidden){connect();schedule();}}
    window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
    return ()=>{
      stopped=true;controller.abort();receivers.clear();window.clearInterval(ping);
      if(window.portalFeed===feed)delete window.portalFeed;
      if(availability?.account===id)availability=undefined;
      window.clearTimeout(timer);window.clearTimeout(refreshTimer);window.clearInterval(pollTimer);
      socket?.close();native?.setAccount(null);
      window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);
    };
  },[id,staff]);
}
export function notifyNativeChat(id:string){native?.onNotice(id);}

