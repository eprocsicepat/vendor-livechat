import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react';

export const CaptchaContext = createContext({captchaSiteKey:'', localChallenge:false});

type TurnstileWidget={
  render:(element:HTMLElement, options:Record<string, unknown>)=>string;
  remove:(id:string)=>void;
};
declare global {
  interface Window {turnstile?:TurnstileWidget; portalReactCaptchaReady?:()=>void}
}
let pending:Promise<TurnstileWidget>|undefined;
function loadTurnstile(){
  if(window.turnstile?.render)return Promise.resolve(window.turnstile);
  if(pending)return pending;
  pending=new Promise<TurnstileWidget>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=portalReactCaptchaReady&render=explicit';
    script.async=true;
    const fail=()=>{
      clearTimeout(timeout); script.remove(); pending=undefined;
      reject(new Error('Turnstile gagal dimuat. Periksa koneksi Anda.'));
    };
    const timeout=window.setTimeout(fail,30000);
    window.portalReactCaptchaReady=()=>{
      if(!window.turnstile?.render){fail();return;}
      clearTimeout(timeout); resolve(window.turnstile);
    };
    script.onerror=fail;
    document.head.append(script);
  });
  return pending;
}
export function Captcha({children,action}:{children:ReactNode;action:'login'|'recover'}){
  const {captchaSiteKey,localChallenge}=useContext(CaptchaContext);
  const host=useRef<HTMLDivElement>(null);
  const [attempt,retry]=useState(0);
  const [token,setToken]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!captchaSiteKey||!host.current)return;
    let current=true;
    let widget:string|undefined;
    const element=document.createElement('div');
    host.current.append(element);
    setToken('');setError('');
    loadTurnstile().then(turnstile=>{
      if(!current)return;
      widget=turnstile.render(element,{
        sitekey:captchaSiteKey, action, language:'id', size:'compact', 'response-field':false,
        callback:(value:string)=>{if(current){setError('');setToken(value);}},
        'expired-callback':()=>{if(current)setToken('');},
        'error-callback':()=>{if(current){setToken('');setError('Verifikasi gagal. Silakan coba lagi.');}},
      });
    }).catch(err=>{if(current)setError(err.message);});
    return ()=>{
      current=false;
      if(widget!==undefined)window.turnstile?.remove(widget);
      element.remove();
    };
  },[captchaSiteKey,attempt,action]);
  if(!captchaSiteKey)return localChallenge ? <>{children}</> : <p className="login-error" role="alert">Verifikasi keamanan belum tersedia.</p>;
  return <div><div ref={host}/><input type="hidden" name="portalCaptchaToken" value={token}/>
    {error&&<p role="alert">{error} <button type="button" onClick={()=>retry(v=>v+1)}>Coba lagi</button></p>}
  </div>;
}
export function hasVerification(data:Record<string,FormDataEntryValue>){
  if(data.portalCaptchaToken){data['cf-turnstile-response']=data.portalCaptchaToken;delete data.portalCaptchaToken;return true;}
  return Boolean(data.localChallengeId && data.localAnswer);
}
