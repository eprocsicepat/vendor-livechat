(() => {
  const panel = new URLSearchParams(location.search).get('panel');
  if (panel === 'notifications' && window.frameElement?.hasAttribute('data-portal-contact')) {
    document.getElementById('support-root').hidden = true;
  }
  const guestRegistration=location.hash==='#/register';
  let initialized = false;
  let prior = location.hash;
  function update(){
    if(guestRegistration && state.user && parent!==window){parent.postMessage({signedIn:true},location.origin);return;}
    if(!state.user && !['register','faq','projects','home','project','locked'].includes(state.page)){
      if(parent!==window)parent.postMessage({login:true},location.origin);
      return;
    }
    if(!initialized && state.user && panel && !['load-error','login'].includes(state.page)){
      initialized=true;
      if(panel==='announcement')document.querySelector('[data-action="edit-announcement"]')?.click();
      if(panel==='notifications'){
        const group=document.querySelector('#stage-settings');group.hidden=false;
        const heading=document.createElement('h2');heading.textContent='Notifikasi';group.append(heading);
        for(const action of ['theme','notification-sound','notification-push','notification-help']){
          const control=document.querySelector('#portal-menu-content [data-action="'+action+'"]');
          if(control){
            const button=document.createElement('button');
            button.dataset.setting=action;
            const sync=()=>{
              button.textContent=control.querySelector('#portal-theme-label')?.textContent ?? control.textContent;
              button.disabled=control.disabled;
            };
            sync();
            button.onclick=()=>control.click();
            new MutationObserver(sync).observe(control,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled']});
            group.append(button);
          }
        }
        document.querySelector('#app').hidden=true;
      }
    }
    if(location.hash!==prior){
      prior=location.hash;
      if(parent!==window)parent.postMessage({route:prior||'#/timeline'},location.origin);
    }
  }
  new MutationObserver(update).observe(document.querySelector('#app'),{childList:true});
  window.addEventListener('hashchange',update);
  if(window===parent)location.replace('/'+location.search+(location.hash||'#/projects'));
})();



