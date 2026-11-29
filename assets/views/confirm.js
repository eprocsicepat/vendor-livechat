window.uiConfirm = function (options) {
  return new Promise(resolve=>{
    const box=document.createElement('dialog');
    function append(tag,text){const el=document.createElement(tag);el.textContent=text;box.append(el);return el}
    append('h2',options.title);append('p',options.message);
    if(options.amount)append('strong',options.amount+' · '+options.amountNote);
    for(const [label,value] of options.rows||[])append('p',label+' · '+value);
    append('button',options.cancelText||'Batal').onclick=()=>box.close();
    append('button',options.confirmText||'Konfirmasi').onclick=()=>box.close('ok');
    box.onclose=()=>{resolve(box.returnValue==='ok');box.remove()};
    document.body.append(box);box.showModal();
  });
};
