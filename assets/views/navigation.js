(() => {
  const panel = new URLSearchParams(location.search).get('panel');
  if (panel === 'notifications' && window.frameElement?.hasAttribute('data-portal-contact')) {
    document.getElementById('support-root').hidden = true;
  }
  const guestRegistration=location.hash==='#/register';
  let initialized = false;
  let prior = location.hash;
  // Tabel dan kartu menggunakan baris DOM yang sama, dengan tinggi yang berbeda.
  // Simpan posisi relatif di baris teratas selama daftar itu masih terpasang.
  let reading=null;
  const cards=matchMedia('(max-width: 1024px)');
  function rememberUsers(table){
    const rows=table.querySelector('tbody')?.rows;
    if(!rows?.length)return;
    let low=0,high=rows.length;
    while(low<high){
      const mid=(low+high)>>1;
      if(rows[mid].getBoundingClientRect().bottom>0)high=mid;
      else low=mid+1;
    }
    const row=rows[low],rect=row?.getBoundingClientRect();
    // Jangan menarik halaman ke tabel saat pengguna masih di judul atau filter.
    const anchored=rect?.height>0 && (low>0 || rect.top<=0);
    const left=reading?.table===table?reading.left:0;
    reading={table,width:innerWidth,row:anchored?row:null,
      fraction:anchored?Math.max(0,-rect.top/rect.height):0,
      left:cards.matches || table.scrollWidth<=table.clientWidth?left:table.scrollLeft};
  }
  document.addEventListener('scroll',event=>{
    if(state.page!=='users')return;
    const table=document.querySelector('#user-results .user-table');
    if(!table || (event.target!==document && event.target!==table))return;
    // Scroll otomatis dari browser bisa mendahului resize.
    if(reading?.table===table && reading.width!==innerWidth)return;
    rememberUsers(table);
  },{capture:true,passive:true});
  window.addEventListener('resize',()=>{
    if(!reading || reading.width===innerWidth)return;
    const {table,row,fraction,left}=reading;
    if(!table.isConnected || (row && !table.contains(row))){reading=null;return}
    if(!cards.matches)table.scrollLeft=left;
    if(row){
      const rect=row.getBoundingClientRect();
      const offset=Math.min(rect.height-1,rect.height*fraction);
      document.scrollingElement.scrollTop+=rect.top+offset;
    }
    rememberUsers(table);
  });
  function update(){
    if(reading && !reading.table.isConnected)reading=null;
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
              const themeLabel=control.querySelector('#portal-theme-label')?.textContent;
              button.textContent=themeLabel ? 'Beralih ke '+themeLabel.toLowerCase() : control.textContent;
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



