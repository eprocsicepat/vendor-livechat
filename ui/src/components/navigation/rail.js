import markup from './rail.html?raw';
import './rail.css';
import {startSnow} from './snow';

// One instance across React routes. Only the mobile drawer blocks page interaction.
function createRail(){
  const content=document.getElementById('root');
  const template=document.createElement('template');
  template.innerHTML=markup;
  const rail=template.content.querySelector('.pv-rail');
  const shade=template.content.querySelector('.rail-shade');
  content.before(template.content);
  const handle=rail.querySelector('.pv-rail-brand');
  const nav=rail.querySelector('nav');
  const section=rail.querySelector('.pv-section');
  const group=rail.querySelector('.pv-menu-group');
  const total=section.querySelector('.pv-rail-badge');
  const menus=[...group.querySelectorAll('[data-menu]')];
  const profile=rail.querySelector('.pv-rail-profile');
  const avatar=profile.querySelector('.pv-rail-avatar');
  const canvas=rail.querySelector('.pv-snow');
  let snowLayer=null,stopSnow=null;
  function updateSnow(){
    const target=session?.profileOpen?content.querySelector('#portal-settings .pv-snow'):
      desktop.matches||drawer?canvas:null;
    const next=session?.snow?target:null;
    if(snowLayer===next)return;
    stopSnow?.();
    if(snowLayer)snowLayer.hidden=true;
    snowLayer=next;
    if(next)next.hidden=false;
    stopSnow=next?startSnow(next):null;
  }
  const desktop=matchMedia('(min-width: 768px)');
  let session=null, owner=null, allowed=new Set();
  let collapsed=false, drawer=false, expanded=true;
  for(const item of menus)item.title=item.querySelector('.pv-rail-name').textContent;
  profile.title='Profil dan pengaturan';

  function fitMobile(){
    if(!session||desktop.matches)return;
    const view=window.visualViewport;
    rail.style.setProperty('--view-w',(view?.width||innerWidth)+'px');
    rail.style.setProperty('--view-h',(view?.height||innerHeight)+'px');
    rail.style.setProperty('--view-x',(view?.offsetLeft||0)+'px');
    rail.style.setProperty('--view-y',(view?.offsetTop||0)+'px');
  }
  function showActive(){
    if(group.hidden||rail.dataset.pvMenu==='closed')return;
    const current=group.querySelector('[aria-current=page]:not([hidden])');
    if(!current)return;
    const box=current.getBoundingClientRect(), frame=nav.getBoundingClientRect();
    if(box.top<frame.top)nav.scrollTop=0;
    if(box.bottom>frame.bottom)nav.scrollTop+=box.bottom-frame.bottom+7;
  }
  function layout(){
    if(!session)return;
    const wide=desktop.matches;
    rail.dataset.page=session.activePage;
    const mini=wide&&collapsed;
    const modal=!wide&&drawer;
    const open=wide?!mini:modal;
    rail.dataset.pvMenu=wide?(mini?'mini':'open'):(modal?'open':'closed');
    rail.dataset.layout=wide?'desktop':'mobile';
    const label=wide?(mini?'Perluas sidebar':'Ciutkan sidebar'):(modal?'Tutup menu':'Buka menu');
    handle.title=label;
    handle.setAttribute('aria-label',label);
    handle.setAttribute('aria-expanded',String(open));
    section.hidden=mini;
    section.setAttribute('aria-expanded',String(expanded));
    group.hidden=!mini&&!expanded;
    if(modal){
      rail.setAttribute('role','dialog');
      rail.setAttribute('aria-modal','true');
    }else{
      rail.removeAttribute('role');
      rail.removeAttribute('aria-modal');
    }
    content.inert=modal;
    shade.hidden=!modal;
    fitMobile();
    updateSnow();
    showActive();
  }
  function closeDrawer(){
    if(!drawer)return;
    drawer=false;
    layout();
    handle.focus({preventScroll:true});
  }
  handle.addEventListener('click',()=>{
    if(desktop.matches)collapsed=!collapsed;
    else drawer=!drawer;
    layout();
    handle.focus({preventScroll:true});
  });
  shade.addEventListener('click',closeDrawer);
  section.addEventListener('click',()=>{
    expanded=!expanded;
    layout();
    nav.scrollTop=0;
  });
  for(const item of menus)item.addEventListener('click',()=>{
    const key=item.dataset.menu;
    if(!session||!allowed.has(key)||item.hidden||group.hidden||(!desktop.matches&&!drawer))return;
    closeDrawer();
    session.onNavigate(key);
  });
  profile.addEventListener('click',()=>{
    if(!session||(!desktop.matches&&!drawer))return;
    closeDrawer();
    session.onProfile();
  });
  rail.addEventListener('keydown',event=>{
    if(!drawer||event.defaultPrevented)return;
    if(event.key==='Escape'){
      event.preventDefault();
      closeDrawer();
    }else if(event.key==='Tab'){
      if(event.shiftKey&&document.activeElement===handle){
        event.preventDefault();profile.focus();
      }else if(!event.shiftKey&&document.activeElement===profile){
        event.preventDefault();handle.focus();
      }
    }else if(['PageDown','PageUp'].includes(event.key)){
      event.preventDefault();
      nav.scrollBy(0,(event.key==='PageDown'?1:-1)*nav.clientHeight);
    }
  });
  desktop.addEventListener('change',()=>{
    drawer=false;
    layout();
    if(rail.contains(document.activeElement)&&!document.activeElement.getClientRects().length)handle.focus();
  });
  window.addEventListener('resize',fitMobile);
  window.visualViewport?.addEventListener('resize',fitMobile);
  window.visualViewport?.addEventListener('scroll',fitMobile,{passive:true});

  function sync(token,props,permissions){
    const first=!session;
    const nextPage=props.activePage==='project'?'projects':props.activePage;
    const changed=first||session.role!==props.role||session.activePage!==props.activePage||
      permissions.length!==allowed.size||permissions.some(key=>!allowed.has(key));
    const pictureChanged=first||session.userAvatarUrl!==props.userAvatarUrl||session.initials!==props.initials;
    const refresh=changed||pictureChanged||session.snow!==props.snow||session.userName!==props.userName||
      session.profileOpen!==props.profileOpen||session.unread!==props.unread;
    session=props;owner=token;
    if(!refresh)return;
    allowed=new Set(permissions);
    if(first){
      rail.hidden=false;content.classList.add('spm-view');
    }
    const unread={'reverse-auction':props.unread.auction,workspace:props.unread.topic,'live-chat':props.unread.chat};
    let count=0;
    for(const item of menus){
      const key=item.dataset.menu;
      item.hidden=!allowed.has(key);
      if(key===nextPage)item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
      const badge=item.querySelector('.pv-rail-badge');
      if(!badge)continue;
      const n=Number(unread[key])||0;
      if(!item.hidden&&n>0)count+=n;
      badge.hidden=n<1;
      badge.setAttribute('aria-label',n+' belum dibaca');
      const label=n>99?'99+':String(n);
      if(badge.textContent!==label)badge.textContent=label;
    }
    total.hidden=!count;
    total.textContent=count>99?'99+':String(count);
    total.setAttribute('aria-label',count+' belum dibaca');
    profile.setAttribute('aria-expanded',String(!!props.profileOpen));
    profile.setAttribute('aria-label','Profil dan pengaturan '+props.userName);
    if(pictureChanged){
      avatar.textContent=props.initials;
      if(props.userAvatarUrl){
        const photo=new Image();
        photo.alt='';photo.referrerPolicy='no-referrer';
        photo.onerror=()=>{if(photo.parentElement===avatar)avatar.textContent=props.initials};
        photo.src=props.userAvatarUrl;avatar.replaceChildren(photo);
      }
    }
    if(changed){
      drawer=false;
      expanded=true;
      layout();
    }else updateSnow();
  }
  function detach(token){
    queueMicrotask(()=>{
      if(owner!==token)return;
      session=owner=null;
      updateSnow();
      drawer=collapsed=false;
      expanded=true;
      rail.hidden=shade.hidden=true;
      content.inert=false;
      content.classList.remove('spm-view');
      rail.removeAttribute('aria-modal');
      rail.removeAttribute('role');
      avatar.replaceChildren();
      profile.removeAttribute('aria-label');
      for(const item of menus)item.removeAttribute('aria-current');
      for(const badge of rail.querySelectorAll('.pv-rail-badge')){
        badge.textContent='';
        badge.removeAttribute('aria-label');
        badge.hidden=true;
      }
      allowed.clear();
    });
  }
  return {sync,detach};
}

let instance;
export function navigation(){
  return instance ??= createRail();
}
