(() => {
  const params = new URLSearchParams(location.search);
  if (window.parent !== window && params.has('workspace')) {
    document.documentElement.classList.add('in-workspace');
    if (params.get('settings') === 'drive') document.documentElement.classList.add('drive-settings');
  }
  const picker=document.querySelector('#picker'),tabs=document.querySelector('#room-tabs');
  const thread=document.querySelector('#discussion-thread'),status=document.querySelector('#discussion-status');
  let active='summary',generation=0;
  const role=document.querySelector('#role');
  function make(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
  function form(label, action, field, extra, auction){
    const f=document.createElement('form'),input=document.createElement('textarea');
    input.required=true;input.maxLength=2000;input.placeholder=label;input.setAttribute('aria-label',label);
    const button=make('button',label);button.type='submit';f.append(input,button);
    f.onsubmit=async e=>{
      e.preventDefault();button.disabled=true;
      try{
        const r=await fetch('/api/auctions/'+encodeURIComponent(auction)+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...extra,[field]:input.value})});
        if(!r.ok)throw Error((await r.json()).error||'Gagal menyimpan pesan.');
        await load();
      }catch(err){status.textContent=err.message}finally{button.disabled=false}
    };return f;
  }
  async function load(){
    const seq=++generation,id=picker.value;if(!id)return;
    status.textContent='Memuat diskusi…';thread.replaceChildren();
    try{
      const r=await fetch('/api/auctions/'+encodeURIComponent(id)+'/operations');
      if(!r.ok)throw Error((await r.json()).error||'Gagal membaca diskusi.');
      const data=await r.json();if(seq!==generation||picker.value!==id)return;
      for(const q of data.questions){
        const entry=document.createElement('article');entry.append(make('strong',q.vendor_name),make('p',q.question));
        if(q.answer)entry.append(make('strong','Jawaban Procurement'),make('p',q.answer));
        else if(!/vendor/i.test(role.textContent))entry.append(form('Kirim jawaban','answer','answer',{questionId:q.id},id));
        thread.append(entry);
      }
      if(!data.questions.length)thread.append(make('p','Belum ada pertanyaan.'));
      if(data.canAsk)thread.append(form('Kirim pertanyaan','questions','question',{},id));
      status.textContent='';
    }catch(err){if(seq===generation)status.textContent=err.message}
  }
  function show(panel){
    active=panel;for(const el of document.querySelectorAll('[data-room-panel]'))el.classList.toggle('inactive-panel',el.dataset.roomPanel!==panel);
    for(const btn of tabs.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn.dataset.panel===panel));
    if(panel==='discussion')void load();
  }
  tabs.addEventListener('click',e=>{const btn=e.target.closest('button');if(btn)show(btn.dataset.panel)});
  const participants=document.querySelector('#participants');
  function vendorAccess(){tabs.querySelector('[data-panel="vendors"]').hidden=participants.hidden;if(active==='vendors'&&participants.hidden)show('summary')}
  new MutationObserver(vendorAccess).observe(participants,{attributes:true,attributeFilter:['hidden']});
  vendorAccess();picker.addEventListener('change',()=>show('summary'));show('summary');
})();
