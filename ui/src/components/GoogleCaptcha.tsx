import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react';

export const CaptchaContext = createContext({captchaSiteKey:'', localChallenge:false});

type GoogleWidget={
  render:(element:HTMLElement, options:Record<string, unknown>)=>number;
  reset:(id:number)=>void;
};
declare global {
  interface Window {grecaptcha?:GoogleWidget; portalReactCaptchaReady?:()=>void}
}
let pending:Promise<GoogleWidget>|undefined;
function loadGoogle(){
  if(window.grecaptcha?.render)return Promise.resolve(window.grecaptcha);
  if(pending)return pending;
  pending=new Promise<GoogleWidget>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://www.google.com/recaptcha/api.js?onload=portalReactCaptchaReady&render=explicit&hl=id';
    script.async=true;
    const fail=()=>{
      clearTimeout(timeout); script.remove(); pending=undefined;
      reject(new Error('reCAPTCHA gagal dimuat. Periksa koneksi Anda.'));
    };
    const timeout=window.setTimeout(fail,30000);
    window.portalReactCaptchaReady=()=>{
      if(!window.grecaptcha?.render){fail();return;}
      clearTimeout(timeout); resolve(window.grecaptcha);
    };
    script.onerror=fail;
    document.head.append(script);
  });
  return pending;
}
export function Captcha({children}:{children:ReactNode}){
  const {captchaSiteKey,localChallenge}=useContext(CaptchaContext);
  const host=useRef<HTMLDivElement>(null);
  const [attempt,retry]=useState(0);
  const [token,setToken]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!captchaSiteKey||!host.current)return;
    let current=true;
    let widget:number|undefined;
    const element=document.createElement('div');
    host.current.append(element);
    setToken('');setError('');
    loadGoogle().then(google=>{
      if(!current)return;
      widget=google.render(element,{
        sitekey:captchaSiteKey, size:'compact',
        callback:(value:string)=>{if(current){setError('');setToken(value);}},
        'expired-callback':()=>{if(current)setToken('');},
        'error-callback':()=>{if(current){setToken('');setError('Verifikasi gagal. Silakan coba lagi.');}},
      });
    }).catch(err=>{if(current)setError(err.message);});
    return ()=>{
      current=false;
      if(widget!==undefined && element.isConnected)window.grecaptcha?.reset(widget);
      element.remove();
    };
  },[captchaSiteKey,attempt]);
  if(!captchaSiteKey)return localChallenge ? <>{children}</> : <p className="login-error" role="alert">Verifikasi keamanan belum tersedia.</p>;
  return <div><div ref={host}/><input type="hidden" name="portalCaptchaToken" value={token}/>
    {error&&<p role="alert">{error} <button type="button" onClick={()=>retry(v=>v+1)}>Coba lagi</button></p>}
  </div>;
}
export function hasVerification(data:Record<string,FormDataEntryValue>){
  if(data.portalCaptchaToken){data['g-recaptcha-response']=data.portalCaptchaToken;delete data.portalCaptchaToken;return true;}
  return Boolean(data.localChallengeId && data.localAnswer);
}
