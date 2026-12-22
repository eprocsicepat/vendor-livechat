import {updateUnread} from '../unread';
import {useEffect,useRef,useState} from 'react';
import HubungiProcurementWidget from './HubungiProcurementWidget';
function viewPath(page:string){
  const hash=location.hash.slice(2)||page;
  const [part,params]=hash.split('?');
  const route=part.replace(/^workspace-full$/,'workspace').replace(/^live-chat-full$/,'livechat').replace(/^live-chat(?=\/|$)/,'livechat');
  const search=new URLSearchParams(location.search);
  if(params){for(const [k,v] of new URLSearchParams(params))search.set(k,v);}
  if(page==='announcement'||page==='notifications')search.set('panel',page);
  return '/views/features?'+search+'#/'+(['announcement','notifications'].includes(page)?'projects':route);
}
export default function FeatureView({page,onOpenLiveChat,onRegistered}:{page:string;onOpenLiveChat?:()=>void;onRegistered?:()=>void}){
  const frame=useRef<HTMLIFrameElement>(null);
  const [src,setSrc]=useState(()=>viewPath(page));
  useEffect(()=>{
    function sync(){
      const target=viewPath(page);
      if(frame.current?.contentWindow?.location.href!==new URL(target,location.href).href)setSrc(target);
    }
    sync();window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[page]);
  useEffect(()=>{
    function message(event:MessageEvent){
      if(event.origin!==location.origin||event.source!==frame.current?.contentWindow)return;
      if(event.data?.portalUnread){
        // Settings do not load the directory, so the native badges own the count.
        if(page!=='notifications')updateUnread(event.data.portalUnread.topic,window.portalUnread?.chat||0);
        return;
      }
      if(event.data?.signedIn){
        if(page==='register' && onRegistered)onRegistered();
        else {history.replaceState(null,'','#/login');location.reload();}
        return;
      }
      if(event.data?.login){
        const childHash=frame.current?.contentWindow?.location.hash || '';
        const target=/^#\/login\/(?:support|topic\/[\w-]{1,100}\/[\w-]{1,100})$/.test(childHash) ? childHash : '#/login';
        history.pushState(null,'',target);
        location.reload();
        return;
      }
      const path=event.data?.route;
      if(typeof path!=='string'||!/^#\/[\w%/-]*$/.test(path))return;
      const hostRoute=location.hash;
      if(path!==frame.current?.contentWindow?.location.hash || path===new URL(viewPath(page),location.href).hash)return;
      if(hostRoute.split(/[/?]/)[1]!==page && !((page==='live-chat' && hostRoute.startsWith('#/livechat')) || (page==='reverse-auction' && hostRoute==='#/auction')))return;
      const route=path.replace(/^#\/livechat/,'#/live-chat');
      if(route!==location.hash)location.hash=route;
    }
    window.addEventListener('message',message);
    return ()=>window.removeEventListener('message',message);
  },[page,onRegistered]);
  return <>
    <iframe ref={frame} title="Fitur portal" className="w-full h-dvh border-0" src={src}
      data-portal-feature={page}
      data-portal-contact={onOpenLiveChat ? 'true' : undefined}/>
    {onOpenLiveChat && <div className="relative z-0">
      <HubungiProcurementWidget mode="portal" onOpenLiveChat={onOpenLiveChat}/>
    </div>}
  </>;
}


