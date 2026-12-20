import markup from './rail.html?raw';
import redMark from './spm-red.png';
import whiteMark from './spm-white.webp';
import './rail.css';
import {attachSpider,edgeMotion} from './edgeMotion';

/* Animasi hanya untuk kontrol yang aktif dan baris yang terlihat. */
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
let reduced=motionQuery.matches;
const easeOut='cubic-bezier(.2,.78,.22,1)';
const animations=new WeakMap();
function playMotion(el,frames,options={}){
  if(!el||!el.animate||reduced)return;
  animations.get(el)?.cancel();
  const anim=el.animate(frames,{duration:250,easing:easeOut,fill:'backwards',...options});
  animations.set(el,anim);
  return anim;
}
motionQuery.addEventListener('change',e=>{reduced=e.matches});
/* Pertahankan umpan balik pada ketukan yang sangat singkat, termasuk lewat papan ketik. */
document.addEventListener('click',e=>{
  const button=e.target.closest('.pv-rail button:not(:disabled)');
  if(!button||reduced||button.closest('[data-dragging]'))return;
  playMotion(button,[
    {scale:'.96',easing:'ease-out'},
    {scale:'1.009',offset:.58,easing:'ease-out'},
    {scale:'.999',offset:.84},{scale:'1'}
  ],{duration:260});
},true);

// Only static, bundled markup goes through the template. Account labels use textContent.
function createRail(){
  const template=document.createElement('template');
  template.innerHTML=markup;
  const content=document.getElementById('root');
  const fragment=template.content;
  fragment.querySelector('.pv-mark-red img').src=redMark;
  fragment.querySelector('.pv-mark-white').src=whiteMark;
  const shade=fragment.querySelector('.rail-shade');
  const rail=fragment.querySelector('.pv-rail'), handle=rail.querySelector('.pv-rail-brand');
  content.before(fragment);
  const nav=rail.querySelector('nav'), profile=rail.querySelector('.pv-rail-profile');
  const menus=[...nav.querySelectorAll('[data-menu]')];
  const avatar=profile.querySelector('.pv-rail-avatar');
  let session=null, allowed=new Set(), owner=null;
  // Posisi yang disimpan adalah pusat logo saat terlipat, relatif terhadap layar.
  // Dengan begitu, tinggi daftar dan jumlah menu tidak memengaruhi arah masuk.
  const clamp01=n=>Math.max(0,Math.min(1,n));
  const logo=handle.querySelector('img');
  let anchor=null,drag=null,suppressClick=false,ghost=null;
  const isOpen=()=>rail.dataset.pvMenu==='open';
  const bottom=()=>rail.dataset.edge==='bottom';
  const right=()=>rail.dataset.side==='right';
  const rectCenter=r=>({x:r.left+r.width/2,y:r.top+r.height/2});
  // Dua tombol berbagi tepi layar. Hanya satu yang dapat dibuka atau digeser.
  // Kedua jeda sidebar dihitung dari interaksi terakhir. SiGesit punya waktu sendiri.
  const menuIdleDelay=15000,menuDockDelay=30000,petDockDelay=10000;
  let dock={x:0,y:.5},dockTimer=0,companion=null;
  // Touch ditangani oleh pointerup. Hentikan klik kompatibilitas pada sumbernya,
  // termasuk jika kontrol sudah berpindah dan titik lama kini berada di iframe.
  function ownTouch(node,signal){
    const cancel=e=>{if(e.cancelable)e.preventDefault()};
    for(const type of ['touchstart','touchend'])
      node.addEventListener(type,cancel,{passive:false,signal});
  }
  ownTouch(handle);
  // Animasi hanya pada pembungkus kontrol. Gerak kaki dan karakter tetap asli.
  const changes=new Map();
  function cancelChange(node){
    const a=changes.get(node);
    if(a){changes.delete(node);a.motion.cancel();a.art?.cancel()}
  }
  function transfer(node,from){
    cancelChange(node);
    if(!from?.width||!from.height||reduced||!node.animate)return;
    const to=node.getBoundingClientRect();
    if(!to.width||!to.height)return;
    const a=rectCenter(from),b=rectCenter(to),x=a.x-b.x,y=a.y-b.y;
    const scale=Math.max(.22,Math.min(1.5,Math.sqrt(from.width*from.height/(to.width*to.height))));
    const distance=Math.hypot(x,y);
    if(distance<2&&Math.abs(scale-1)<.05)return;
    const timing={duration:Math.min(440,255+distance*.38),easing:'cubic-bezier(.34,0,.19,1)'};
    // Jangan skala bidang sentuh yang dipakai SiGesit untuk menghitung ukuran.
    const stage=node.querySelector('.stage svg');
    const art=stage?.animate([{scale:String(scale)},{scale:'1'}],timing);
    const motion=node.animate([
      {transform:'translate3d('+x+'px,'+y+'px,0) scale('+(stage?1:scale)+')',opacity:stage ? .6 : 1},
      {transform:'translate3d(0,0,0) scale(1)',opacity:1}
    ],timing);
    changes.set(node,{motion,art});
    const done=()=>{
      if(changes.get(node)?.motion!==motion)return;
      changes.delete(node);
      coordinate();
    };
    motion.finished.then(done,done);
  }
  function clearChanges(){
    for(const node of changes.keys())cancelChange(node);
  }
  attachSpider(handle,false);
  const travel=edgeMotion({
    rail,handle,root:content,pet:()=>companion,motionQuery,
    available:()=>session&&!rail.hidden&&!isOpen()&&!anchor&&!drag&&!ghost&&!changes.size
  });
  // Kontrol pasif tetap bisa diketuk. Hanya panelnya yang ditutup.
  function coordinate(){
    companion?.align();
    travel.update();
  }
  // Simpan kedua posisi sebelum melepas transformasi lintasan. Tombol pasif
  // tetap pada ketinggian terakhir ketika pasangannya dibuka.
  function rememberTrip(){
    if(!handle.dataset.edgeMotion)return;
    const view=screenBox();
    const fraction=el=>clamp01((rectCenter(el.getBoundingClientRect()).y-view.y-24)/Math.max(1,view.h-48));
    dock={x:right()?1:0,y:fraction(handle)};
    if(companion?.launcher.dataset.edgeMotion)companion.remember(fraction(companion.launcher));
  }
  function useMenu(){
    if(companion?.active)companion.stow();
  }
  function usePet(){
    if(!session||drag)return;
    if(anchor||isOpen()||ghost){
      clearTimeout(dockTimer);
      const from=handle.getBoundingClientRect();
      const view=screenBox();
      // Saat beralih ke SiGesit, lanjutkan dari lokasi logo yang terlihat,
      // termasuk jika menu masih dalam animasi pembukaan.
      dock={x:right()?1:0,y:clamp01((rectCenter(from).y-view.y-24)/Math.max(1,view.h-48))};
      anchor=null;
      setOpen(false);
      transfer(handle,from);
    }
  }
  function armDock(){
    clearTimeout(dockTimer);
    if(!session||!anchor||drag||pressed.size||document.hidden)return;
    dockTimer=setTimeout(()=>{
      if(!session||!anchor||isOpen()||pressed.size||drag||document.hidden)return;
      const from=handle.getBoundingClientRect();
      dock={x:anchor.x>.5?1:0,y:anchor.y};
      anchor=null;
      layout();
      transfer(handle,from);
    },menuDockDelay);
  }
  function bindPet(el,signal,positionPet,saved){
    const root=el.shadowRoot;
    const style=document.createElement('style');
    style.textContent=`
      :host([data-spm-edge]){width:24px!important;height:48px!important;top:var(--spm-y)!important;
        bottom:auto!important;left:var(--spm-x)!important;right:auto!important}
      .pv-spider-rest{display:none}
      :host([data-spm-edge]) .launcher{
        position:absolute;left:50%;top:50%;translate:-50% -50%;overflow:visible;
        width:var(--edge-w,15px);height:var(--edge-h,28px);padding:0;border:0;
        background:none;box-shadow:none;border-radius:16px}
      :host([data-spm-edge]) .launcher:not([data-edge-motion]) .pv-spider-rest{
        display:block;position:absolute;left:50%;top:50%;translate:-50% -50%;
        width:64px;height:80px;max-width:none;pointer-events:none}
      :host([data-spm-edge]) .launcher::before{
        content:"";position:absolute;inset:0;background:#cd1434;
        border-radius:16px;border:1px solid white;box-shadow:0 2px 4px #1c477431}
      :host([data-spm-edge]) .launcher::after{
        content:"";position:absolute;left:50%;top:50%;width:var(--edge-hit,24px);height:44px;
        transform:translate(-50%,-50%)}
      :host([data-spm-edge]) .launcher img{
        position:absolute;max-width:none;left:50%;top:50%;translate:-50% -50%;
        width:var(--edge-icon,14px);height:var(--edge-icon,14px);rotate:var(--edge-turn,0rad)}
      :host([data-spm-edge]) .launcher:focus-visible{outline:2px solid #9c1630;outline-offset:-2px}
    `;
    root.append(style);
    let timer=0,press=null,source=null;
    let rest=saved?{x:saved[0]>.5?1:0,y:clamp01(saved[1])}:{x:1,y:.78};
    const minimized=()=>el.dataset.mode==='minimized';
    const parked=()=>el.hasAttribute('data-spm-edge');
    const launcher=root.querySelector('.launcher'),bubble=root.querySelector('.bubble');
    const legs=attachSpider(launcher,true);
    const panel=root.querySelector('.panel');
    ownTouch(launcher,signal);
    ownTouch(root.querySelector('.character'),signal);
    const self={el,active:false,align,launcher,stow,remember:y=>{rest.y=y}};
    // Tombol minus mengubah mode sebelum MutationObserver berjalan.
    root.querySelector('.reduce')?.addEventListener('click',()=>{
      source=panel.getBoundingClientRect();
    },{capture:true,signal});
    function stow(){
      press=null;
      park();
    }
    companion=self;
    function alignMenu(){
      if(!session||isOpen()||drag||anchor||rail.hidden)return;
      // Pindahkan pegangan menu jika badan SiGesit atau dialog mencapai tepi.
      const view=window.visualViewport;
      const w=view?.width||innerWidth,h=view?.height||innerHeight;
      const x0=view?.offsetLeft||0,y0=view?.offsetTop||0;
      const obstacles=[el.getBoundingClientRect()];
      if(bubble&&!bubble.hidden&&getComputedStyle(bubble).visibility!=='hidden')
        obstacles.push(bubble.getBoundingClientRect());
      const width=Math.max(24,rail.offsetWidth),height=rail.offsetHeight;
      const clear=(side,y)=>{
        const x=x0+(side?w-width:0);
        const top=y0+Math.max(12,Math.min(h-height-12,(h-height)*y));
        return obstacles.every(r=>!r.width||!r.height||r.right+6<=x||r.left>=x+width+6||
          r.bottom+6<=top||r.top>=top+height+6);
      };
      for(const y of [dock.y,.12,.88,.32,.68,0,1]){
        for(const x of [dock.x,1-dock.x]){
          if(!clear(x,y))continue;
          const side=x?'right':'left';
          if(rail.dataset.side!==side)rail.dataset.side=side;
          if(rail.style.getPropertyValue('--dock-y')!==String(y))rail.style.setProperty('--dock-y',String(y));
          return;
        }
      }
    }
    function align(){
      if(el.hidden||!el.isConnected)return;
      if(!parked()){if(self.active)alignMenu();return}
      if(press||launcher.dataset.edgeMotion)return;
      const view=window.visualViewport;
      const w=view?.width||innerWidth,h=view?.height||innerHeight;
      const x0=view?.offsetLeft||0,y0=view?.offsetTop||0;
      const top=Math.min(Math.max(8,h-56),Math.max(8,rest.y*(h-48)));
      // Saat memilih tepi yang sama, sisakan jarak di atas dan bawah kedua area sentuh.
      const rr=rail.getBoundingClientRect();
      let side=rest.x;
      // Saat kedua tombol bergerak, masing-masing memakai tepi yang berbeda.
      if(isOpen()||anchor||drag||ghost||(!reduced&&session)){
        side=right()?0:1;
      }else if(top+y0<rr.bottom+16&&top+y0+48>rr.top-16&&
          (side?rr.right>x0+w-32:rr.left<x0+32))side=1-side;
      const edge=side?'right':'left';
      if(el.dataset.spmEdge!==edge)el.dataset.spmEdge=edge;
      el.style.setProperty('--spm-x',side?'calc('+Math.round(x0+w-24)+'px - env(safe-area-inset-right,0px))':
        'calc('+Math.round(x0)+'px + env(safe-area-inset-left,0px))');
      el.style.setProperty('--spm-y',Math.round(y0+top)+'px');
    }
    function park(initial=false){
      clearTimeout(timer);
      const from=source||(minimized()?launcher:panel).getBoundingClientRect();
      source=null;
      cancelChange(panel);
      cancelChange(launcher);
      if(!initial&&!parked()&&from.width&&from.height){
        const view=window.visualViewport;
        rest={x:from.left+from.width/2>(view?.offsetLeft||0)+(view?.width||innerWidth)/2?1:0,
          y:clamp01((from.top+from.height/2-(view?.offsetTop||0)-24)/Math.max(1,(view?.height||innerHeight)-48))};
      }
      if(!isOpen()&&!drag&&!anchor)place();
      el.dataset.spmEdge=rest.x?'right':'left';
      if(!minimized())el.minimize();
      self.active=false;
      coordinate();
      if(!initial&&!el.hidden)transfer(launcher,from);
    }
    function timeout(){
      if(press||!self.active||document.hidden||signal.aborted)return;
      const info=el.info();
      // Biarkan dialog interaktif dan kalimat yang sedang disampaikan selesai.
      if(!el.hidden&&!minimized()&&(info.companion.open||
          (!info.suspended&&!el.hasAttribute('data-no-room')&&
          !['idle','gap','waiting'].includes(info.story.phase)))){
        timer=setTimeout(timeout,250);
        return;
      }
      park();
    }
    function arm(){
      clearTimeout(timer);
      if(!press&&self.active&&!document.hidden)timer=setTimeout(timeout,petDockDelay);
    }
    function activate(){
      self.active=true;usePet();coordinate();arm();
    }
    function wake(){
      const other=handle.dataset.edgeMotion?handle.getBoundingClientRect():null;
      cancelChange(launcher);
      travel.stop();
      el.removeAttribute('data-spm-edge');
      el.style.removeProperty('--spm-x');el.style.removeProperty('--spm-y');
      activate();
      if(other)transfer(handle,other);
    }
    const observe=new MutationObserver(changes=>{
      if(changes.some(c=>c.attributeName==='data-mode')){
        if(!minimized()){
          const from=source;
          source=null;
          wake();positionPet();
          if(!el.hidden)transfer(panel,from);
        }
        else if(!parked()&&!press)park();
      }
      coordinate();
    });
    observe.observe(el,{attributes:true,attributeFilter:['hidden','data-mode','data-no-room']});
    // Ikuti gerakan maskot, termasuk saat panel percakapan berganti ukuran.
    const placement=new MutationObserver(()=>{
      if(self.active&&!parked())alignMenu();
    });
    placement.observe(el,{attributes:true,attributeFilter:['style']});
    if(bubble)placement.observe(bubble,{attributes:true,attributeFilter:['style','hidden','data-side']});
    const sizes=new ResizeObserver(()=>{if(self.active&&!parked())alignMenu()});
    sizes.observe(el);
    if(bubble)sizes.observe(bubble);
    const on=(target,type,fn)=>target.addEventListener(type,fn,{capture:true,signal});
    on(el,'pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      rememberTrip();
      if(e.composedPath().includes(launcher))source=launcher.getBoundingClientRect();
      press={id:e.pointerId,x:e.clientX,y:e.clientY};activate();
    });
    on(el,'pointermove',e=>{
      if(!press||press.id!==e.pointerId||Math.hypot(e.clientX-press.x,e.clientY-press.y)<7)return;
      source=null;
      cancelChange(panel);
      if(parked())wake();
    });
    function release(){
      if(!press)return;
      press=null;
      if(minimized())source=null;
      if(parked()&&minimized()){
        self.active=false;
        if(!isOpen()&&!anchor&&!drag)place();
        coordinate();
      }
      else arm();
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture']){
      document.addEventListener(type,e=>{if(press?.id===e.pointerId)release()},{signal});
    }
    // Moving focus from the menu to the launcher must not end a drag.
    on(window,'blur',event=>{if(event.target===window)release()});
    on(el,'pet-position-change',()=>{if(parked())wake();else activate()});
    on(el,'keydown',e=>{
      if(parked()&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))wake();
      else if(!parked())arm();
    });
    on(el,'click',()=>{if(!parked())arm()});
    on(document,'visibilitychange',()=>{if(document.hidden)release();arm()});
    signal.addEventListener('abort',()=>{
      cancelChange(panel);cancelChange(launcher);
      observe.disconnect();placement.disconnect();sizes.disconnect();clearTimeout(timer);legs.remove();style.remove();
      if(companion===self){travel.stop();companion=null;coordinate()}
    },{once:true});
    // Mulai sebagai laba-laba tanpa membuka percakapan.
    travel.stop();
    park(true);
  }

  const track=new Set();
  function stopSequence(){
    for(const a of track)a.cancel();
    track.clear();
    ghost?.remove();ghost=null;rail.removeAttribute('data-returning');
  }
  function animateTile(node,frames,options){
    const a=playMotion(node,frames,options);
    if(a){
      track.add(a);
      const done=()=>track.delete(a);
      a.finished.then(done,done);
    }
    return a;
  }
  motionQuery.addEventListener('change',()=>{if(reduced)stopSequence()});
  // Pinch zoom dan pan mengubah bagian layar yang terlihat tanpa mengubah innerWidth.
  function screenBox(){
    const view=window.visualViewport;
    return {
      w:Math.min(innerWidth,view?.width||innerWidth),
      h:Math.min(innerHeight,view?.height||innerHeight),
      x:Math.max(0,view?.offsetLeft||0),y:Math.max(0,view?.offsetTop||0)
    };
  }
  function pan({x,y}){
    rail.style.setProperty('--visible-x',x+'px');
    rail.style.setProperty('--visible-y',y+'px');
  }
  function place(){
    rail.dataset.side=(anchor||dock).x>.5?'right':'left';
    rail.dataset.edge=anchor?.y>.5?'bottom':'top';
    if(!anchor){
      rail.removeAttribute('data-floating');
      rail.style.setProperty('--dock-y',String(dock.y));
      for(const key of ['--x','--y','--w','--h'])rail.style.removeProperty(key);
      return;
    }
    rail.setAttribute('data-floating','');
    const w=rail.offsetWidth,h=rail.offsetHeight;
    const halfX=handle.offsetWidth/2,halfY=handle.offsetHeight/2;
    const view=screenBox();
    const cx=halfX+anchor.x*(view.w-2*halfX),cy=halfY+anchor.y*(view.h-2*halfY);
    rail.style.setProperty('--w',w+'px');
    rail.style.setProperty('--h',h+'px');
    rail.style.setProperty('--x',(cx-(right()?w-halfX:halfX))+'px');
    rail.style.setProperty('--y',(cy-(bottom()?h-halfY:halfY))+'px');
  }
  // Kartu utama dan profil diberi ruang sebelum memperkecil huruf.
  let pageIndex=0,totalPages=1,previousCapacity=0;
  const pager=rail.querySelector('.pv-pager'), indicator=pager.querySelector('.pv-count');
  function allowedMenus(){
    return menus.filter(item=>allowed.has(item.dataset.menu));
  }
  function cards(){
    return [...menus.filter(el=>!el.hidden),profile];
  }
  function sequence(){
    const items=cards();
    return bottom()?items.reverse():items;
  }
  function planMenu(height,width,count){
    const capacity=Math.max(1,Math.floor(height)-2);
    const maxCols=Math.max(1,Math.min(4,Math.floor((width+4)/136)));
    const minRow=width<116?38:30;
    const n=count;
    for(let cols=1;cols<=maxCols;cols++){
      const fullRows=Math.ceil(n/cols);
      const limit=Math.floor((capacity-minRow)/(minRow+4));
      if(fullRows>limit&&cols<maxCols)continue;
      const rows=Math.min(fullRows,Math.max(Math.ceil(2/cols),limit));
      const step=capacity/(rows+1);
      const widthGap=cols===1?10:Math.floor((width-cols*132)/(cols-1));
      const gap=Math.max(4,Math.min(10,widthGap,Math.floor(step*.155),Math.floor((capacity-minRow*(rows+1))/rows)));
      const row=Math.max(1,Math.min(50,Math.floor(4*(capacity-rows*gap)/(rows+1))/4));
      const tileWidth=Math.min(242,(width-gap*(cols-1))/cols);
      const slim=tileWidth<215;
      const size=slim ? Math.min(13,Math.max(11.5,tileWidth*.084),row*.39) : Math.min(15.5,Math.max(14,row*.44));
      return {cols,rows,gap,row,slim,size,slots:rows*cols-1};
    }
  }
  function fit(){
    const view=screenBox();
    const px=(k,n)=>rail.style.setProperty(k,n+'px');
    pan(view);
    px('--visible-w',view.w);
    px('--visible-h',view.h);
    // Hitung ruang untuk pegangan SiGesit di sisi seberang sebelum memilih kolom.
    rail.dataset.side=(anchor||dock).x>.5?'right':'left';
    const css=getComputedStyle(rail);
    const inset=Math.max(14,Math.min(26,view.w*.0165));
    const h=parseFloat(css.maxHeight)||(view.h-2*inset);
    const w=parseFloat(css.maxWidth)||(view.w-2*inset);
    const list=allowedMenus();
    const p=planMenu(h,w,list.length+1);
    const perPage=p.slots;
    totalPages=Math.ceil(list.length/perPage);
    const selected=list.findIndex(b=>b.hasAttribute('aria-current'));
    if(previousCapacity!==perPage||pageIndex<0){
      pageIndex=Math.floor(Math.max(0,selected)/perPage);
    }
    pageIndex=Math.max(0,Math.min(totalPages-1,pageIndex));
    previousCapacity=perPage;
    const shown=new Set(list.slice(pageIndex*perPage,(pageIndex+1)*perPage));
    for(const item of menus)item.hidden=!shown.has(item);
    pager.hidden=totalPages<2;
    if(pager.hidden){
      nav.style.removeProperty('min-height');
    }else{
      // Tombol halaman tidak berpindah saat halaman terakhir berisi lebih sedikit tab.
      nav.style.setProperty('min-height',(p.rows*p.row+(p.rows-1)*p.gap)+'px');
      const count=(pageIndex+1)+' / '+totalPages;
      if(indicator.textContent!==count)indicator.textContent=count;
      indicator.setAttribute('aria-label','Halaman '+(pageIndex+1)+' dari '+totalPages);
    }
    px('--gap',p.gap);px('--row',p.row);
    px('--type',Math.floor(Math.min(p.size,w*.135)*10)/10);
    px('--lip',Math.min(15,Math.max(9,p.row*.307)));
    px('--art',Math.min(p.slim?17:21,Math.floor(p.row*.55),w*.17));
    px('--badge',Math.min(p.slim?16:20,Math.floor(p.row*.53)));
    px('--avatar',Math.min(p.slim?21:30,Math.floor(p.row*.7),w*.21));
    rail.style.setProperty('--cols',String(p.cols));
    rail.style.setProperty('--deck',p.cols===1?'var(--rail-width)':(p.cols*236+(p.cols-1)*p.gap)+'px');
    rail.toggleAttribute('data-slim',p.slim);
    rail.toggleAttribute('data-narrow',w<144);
    rail.toggleAttribute('data-compact',w<112 && isOpen());
    rail.toggleAttribute('data-wide',p.cols>1);
    rail.toggleAttribute('data-dense',p.row<38);
  }
  function layout(){
    rail.toggleAttribute('data-floating',!!anchor);
    fit();
    // Menu selalu berada di atas halaman, termasuk dalam mode desktop di HP.
    const open=isOpen();
    if(open===shade.hidden){
      shade.toggleAttribute('data-keep-gutter',open&&window.innerWidth>document.documentElement.clientWidth);
      shade.hidden=!open;
      content.inert=open;
    }
    place();coordinate();
  }
  function enterTiles(wait=0){
    if(reduced||!handle.animate)return;
    const origin=rectCenter(logo.getBoundingClientRect());
    // Ukur semua posisi akhir sebelum mulai memindahkan ikon.
    const tiles=sequence().map(button=>{
      const tile=button.querySelector(".pv-tile-face");
      const mark=tile.querySelector('svg')||tile.querySelector('.pv-rail-avatar');
      return {tile,box:tile.getBoundingClientRect(),icon:mark?.getBoundingClientRect()};
    });
    tiles.forEach(({tile,box,icon},i)=>{
      const delay=wait+i*60;
      if(icon){
        animateFlight(tile,box,icon,origin,i,true,wait);
      }else{
        // Judul dan pilihan peran hanya berisi teks.
        animateTile(tile,[{opacity:0,transform:'translateX('+(right()?18:-18)+'px)'},{opacity:1,transform:'none'}],
          {duration:240,delay,fill:'backwards'});
      }
    });
  }
  function moveHandle(from,opening){
    if(reduced||!handle.animate)return;
    const to=rectCenter(logo.getBoundingClientRect());
    const dx=from.x-to.x,dy=from.y-to.y;
    if(Math.abs(dx)+Math.abs(dy)<.5)return;
    animateTile(handle,[
      {transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate(0,0)'}
    ],{duration:Math.min(415,(opening?245:215)+Math.hypot(dx,dy)*.26),easing:'cubic-bezier(.34,0,.19,1)'});
  }
  // Satu lintasan untuk kedua arah. Saat membuka, putar balik gerak auto-hide.
  function animateFlight(tile,box,icon,dest,index,opening=false,wait=0){
    const r=box.height/2;
    const x=icon?Math.max(r,Math.min(box.width-r,icon.left+icon.width/2-box.left)):box.width/2;
    const dx=dest.x-box.left-x,dy=dest.y-box.top-r;
    const clipped='inset(0px '+Math.max(0,box.width-x-r)+'px 0px '+Math.max(0,x-r)+'px round '+r+'px)';
    const pos=(a,b,k)=>'translate3d('+a.toFixed(2)+'px,'+b.toFixed(2)+'px,0) scale('+k+')';
    const arc=(right()?-1:1)*Math.min(18,Math.abs(dy)*.06);
    const duration=430,labelDuration=105,delay=wait+index*60;
    const origin=x+'px 50%';
    const timing=opening?{direction:'reverse',fill:'backwards'}:{direction:'normal',fill:'forwards'};
    if(opening){
      tile.style.setProperty('--shine-at',(delay+duration-labelDuration)+'ms');
    }else{
      tile.style.transformOrigin=origin;
      tile.style.zIndex=String(20+index);
      tile.removeAttribute('data-lit');tile.removeAttribute('data-near');
    }
    // Ikon sudah terlihat saat kartu masih bulat. Tulisan dan angka muncul paling akhir.
    const labelDelay=opening?delay+duration-labelDuration:delay;
    for(const label of tile.querySelectorAll('span')){
      if(label.classList.contains('pv-rail-avatar'))continue;
      animateTile(label,[{opacity:1},{opacity:0}],{delay:labelDelay,duration:labelDuration,...timing});
    }
    const frames=[
      {opacity:1,clipPath:'inset(0px 0px 0px 0px round '+(r*.62)+'px)',transform:pos(0,0,1),easing:'cubic-bezier(.24,.02,.36,1)'},
      {offset:.38,opacity:1,clipPath:clipped,transform:pos(dx*.7+arc,dy*.025,.92),easing:'cubic-bezier(.32,.03,.6,.53)'},
      {offset:.74,opacity:.76,clipPath:clipped,transform:pos(dx*.96+arc*.6,dy*.56,.54),easing:'cubic-bezier(.19,.37,.32,1)'},
      {offset:.93,opacity:.46,clipPath:clipped,transform:pos(dx,dy*.99,.24)},
      {opacity:0,clipPath:clipped,transform:pos(dx,dy,.08)}
    ];
    if(opening)frames.forEach((frame,n)=>{
      frame.transformOrigin=origin;
      frame.zIndex=String(20+index);
      frame.pointerEvents='none';
    });
    return animateTile(tile,frames,{duration,delay,easing:'linear',...timing});
  }
  function prepareExit(automatic){
    // Simpan geometri sebelum sidebar ditutup. Logo boleh berpindah saat daftar menciut.
    const bounds=rail.getBoundingClientRect();
    const tiles=sequence().reverse().map(item=>item.querySelector(".pv-tile-face"));
    const states=tiles.map(node=>{
      if(automatic){
        const icon=node.querySelector('svg')||node.querySelector('.pv-rail-avatar');
        return {box:node.getBoundingClientRect(),icon:icon?.getBoundingClientRect()};
      }
      const style=getComputedStyle(node);
      return {opacity:style.opacity,transform:style.transform,clipPath:style.clipPath,
        transformOrigin:style.transformOrigin,labels:[...node.querySelectorAll('span')].map(el=>getComputedStyle(el).opacity)};
    });
    const copy=rail.cloneNode(true);
    for(const node of copy.querySelectorAll('[id]'))node.removeAttribute('id');
    copy.removeAttribute('aria-label');copy.setAttribute('aria-hidden','true');copy.inert=true;
    Object.assign(copy.style,{position:'fixed',pointerEvents:'none',left:bounds.left+'px',top:bounds.top+'px',
      width:bounds.width+'px',height:bounds.height+'px',zIndex:'79'});
    copy.querySelector('.pv-rail-brand').style.visibility='hidden';
    copy.dataset.screen=innerWidth+'x'+innerHeight;
    document.body.appendChild(copy);ghost=copy;
    const originals=[...rail.querySelectorAll('.pv-tile-face')];
    const replicas=[...copy.querySelectorAll('.pv-tile-face')];
    const clear=()=>{
      copy.remove();
      if(ghost!==copy)return;
      ghost=null;rail.removeAttribute('data-returning');
      coordinate();
    };
    if(automatic)rail.setAttribute('data-returning','');
    return dest=>{
      let last;
      tiles.forEach((tile,i)=>{
        const target=replicas[originals.indexOf(tile)];
        const state=states[i];
        if(automatic){
          last=animateFlight(target,state.box,state.icon,dest,i);
        }else{
          // Tutup cepat tanpa memunculkan nama yang belum terlihat.
          target.style.clipPath=state.clipPath;target.style.transformOrigin=state.transformOrigin;
          [...target.querySelectorAll('span')].forEach((el,j)=>el.style.opacity=state.labels[j]);
          last=animateTile(target,[{opacity:state.opacity,transform:state.transform},
            {opacity:0,transform:'translateX('+(right()?40:-40)+'px)'}],
            {duration:145,delay:9*i,easing:'cubic-bezier(.42,0,.74,.53)',fill:'both'});
        }
      });
      if(last)last.finished.then(clear,clear);else clear();
    };
  }
  const pressed=new Set();
  let idleTimer=null;
  function resetIdle(event){
    // Mengembalikan fokus saat menu menutup otomatis tidak mengulang waktu ke tepi.
    if(!event||event.type!=='focusin'||isOpen())armDock();
    clearTimeout(idleTimer);
    idleTimer=null;
    if(!isOpen()||pressed.size||document.hidden)return;
    idleTimer=setTimeout(()=>{
      if(!isOpen()||pressed.size||document.hidden)return;
      const restoreFocus=rail.contains(document.activeElement);
      setOpen(false,true,true);
      if(restoreFocus)handle.focus({preventScroll:true});
    },menuIdleDelay);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)pressed.clear();
    resetIdle();
  });
  rail.addEventListener('pointerdown',e=>{
    if(!isOpen())return;
    pressed.add(e.pointerId);
    resetIdle();
  },true);
  // Pelepasan bisa terjadi di luar kartu tempat sentuhan dimulai.
  for(const type of ['pointerup','pointercancel']){
    document.addEventListener(type,e=>{
      if(pressed.delete(e.pointerId))resetIdle();
    },true);
  }
  window.addEventListener('blur',()=>{
    if(pressed.size){pressed.clear();resetIdle()}
  });
  for(const type of ['pointermove','click','wheel','keydown','focusin']){
    rail.addEventListener(type,resetIdle,{capture:true,passive:true});
  }
  function changePage(step){
    if(!isOpen()||pager.hidden)return;
    stopSequence();resetLight();
    pageIndex=(pageIndex+step+totalPages)%totalPages;
    layout();enterTiles();resetIdle();
  }
  pager.querySelector('.pv-prev').addEventListener('click',()=>changePage(-1));
  pager.querySelector('.pv-next').addEventListener('click',()=>changePage(1));
  function setOpen(open,animate=true,automatic=false,origin=null){
    if(open)useMenu();
    const moving=animate&&!reduced&&!!rail.animate&&open!==isOpen();
    const from=origin||rectCenter(logo.getBoundingClientRect());
    const spider=open&&!rail.hasAttribute('data-floating')?handle.getBoundingClientRect():null;
    const partner=companion?.launcher.dataset.edgeMotion?companion.launcher.getBoundingClientRect():null;
    cancelChange(handle);
    travel.stop();
    const exit=moving&&!open?prepareExit(automatic):null;
    if(!exit)stopSequence();
    for(const item of [handle,...menus,profile,...nav.querySelectorAll('span')])animations.get(item)?.cancel();
    rail.dataset.pvMenu=open?'open':'icon';
    if(!open)pressed.clear();
    if(!automatic)resetIdle();
    handle.setAttribute('aria-expanded',String(open));
    handle.setAttribute('aria-label',open?'Tutup menu SiCepat':'Buka menu SiCepat');
    resetLight();
    layout();
    if(moving){
      // Ukur posisi akhir sebelum animasi tombol dimulai.
      const target=rectCenter(logo.getBoundingClientRect());
      if(exit)exit(target);
      if(open){
        // Saat logo digeser ke tengah, beri waktu untuk menempati sisi daftar.
        const moved=Math.hypot(target.x-from.x,target.y-from.y);
        enterTiles(moved>4?240:0);
      }
      if(spider)transfer(handle,spider);
      else if(anchor)moveHandle(from,open);
      if(partner)transfer(companion.launcher,partner);
    }
  }
  // Sorotan mengikuti jari. Tetangga ikut terangkat sedikit, tanpa menggeser tata letak.
  let touch=null,point=null,pulse=0,swiped=false;
  function resetLight(){
    point=null;
    for(const tile of [...menus,profile]){
      tile.removeAttribute('data-lit');tile.removeAttribute('data-near');
    }
  }
  function light(){
    pulse=0;
    if(!point||!isOpen()||reduced)return;
    const row=cards(),boxes=row.map(el=>el.getBoundingClientRect());
    const {x,y}=point;
    let closest=-1,best=Infinity;
    boxes.forEach((b,i)=>{
      const dx=Math.max(0,b.left-x,x-b.right),dy=Math.max(0,b.top-y,y-b.bottom);
      const d=dx*dx+dy*dy;
      if(d<=64&&d<best){best=d;closest=i}
    });
    row.forEach((tile,i)=>{
      tile.toggleAttribute('data-near',closest>=0&&Math.abs(i-closest)===1);
      tile.toggleAttribute('data-lit',i===closest);
      if(i!==closest)return;
      const b=boxes[i];
      tile.style.setProperty('--hot-x',(clamp01((x-b.left)/b.width)*100).toFixed(1)+'%');
      tile.style.setProperty('--hot-y',(clamp01((y-b.top)/b.height)*100).toFixed(1)+'%');
    });
  }
  function follow(e){
    if(!e.isPrimary||reduced||!isOpen())return;
    point={x:e.clientX,y:e.clientY};
    if(!pulse)pulse=requestAnimationFrame(light);
  }
  function reveal(button){
    if(!button)return;
    for(const layer of button.querySelectorAll('span'))animations.get(layer)?.cancel();
  }
  nav.addEventListener('pointerdown',e=>{
    if(!e.isPrimary)return;
    reveal(e.target.closest('button'));
    swiped=false;touch={x:e.clientX,y:e.clientY};
    follow(e);
  });
  nav.addEventListener('pointermove',e=>{
    if(touch&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>12)swiped=true;
    follow(e);
  });
  for(const type of ['pointerleave','pointercancel','pointerup']){
    nav.addEventListener(type,()=>{touch=null;resetLight()});
  }
  nav.addEventListener('click',e=>{
    if(swiped&&e.detail){e.preventDefault();e.stopPropagation()}
    swiped=false;
  },true);
  motionQuery.addEventListener('change',()=>{if(reduced)clearChanges();resetLight();coordinate()});
  function toggle(origin){
    if(!isOpen()&&!anchor){
      // Buka dari posisi laba-laba saat disentuh, tanpa singgah di posisi awal.
      const view=screenBox(),center=origin||rectCenter(handle.getBoundingClientRect());
      anchor={x:right()?1:0,y:clamp01((center.y-view.y)/view.h)};
    }
    setOpen(!isOpen(),true,false,origin);
  }
  for(const item of menus)item.addEventListener('click',()=>{
    const key=item.dataset.menu;
    if(!session||!allowed.has(key)||item.hidden||!isOpen())return;
    setOpen(false);handle.focus({preventScroll:true});
    session.onNavigate(key);
  });
  shade.addEventListener('click',()=>{setOpen(false);handle.focus({preventScroll:true})});
  profile.addEventListener('click',()=>{
    if(!session||!isOpen())return;
    setOpen(false);handle.focus({preventScroll:true});
    session.onProfile();
  });
  // Bila pengguna berpindah lewat Tab, fokus tidak perlu menunggu giliran animasi.
  rail.addEventListener('focusin',e=>{
    if(e.target!==handle&&e.target.matches(':focus-visible')){
      animations.get(e.target)?.cancel();
      reveal(e.target);
    }
  });
  handle.addEventListener('click',event=>{
    // Mouse dan aktivasi lewat keyboard tetap menggunakan click.
    if(event.detail&&(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents))return;
    if(!suppressClick||!event.detail)toggle();
    suppressClick=false;
  });
  handle.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    const c=rectCenter(logo.getBoundingClientRect());
    rememberTrip();
    suppressClick=false;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,cx:c.x,cy:c.y,open:isOpen(),previous:anchor};
    clearTimeout(dockTimer);useMenu();coordinate();
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!suppressClick){
      if(Math.hypot(dx,dy)<5)return;
      cancelChange(handle);
      travel.stop();
      suppressClick=true;rail.setAttribute('data-dragging','');
      if(drag.open)setOpen(false,false);
      else{stopSequence();animations.get(handle)?.cancel()}
    }
    const side=handle.offsetWidth;
    const view=screenBox();
    anchor={x:clamp01((drag.cx+dx-side/2-view.x)/Math.max(1,view.w-side)),
            y:clamp01((drag.cy+dy-side/2-view.y)/Math.max(1,view.h-side))};
    place();coordinate();
  });
  function endDrag(type,event){
    if(!drag||event.pointerId!==drag.id)return;
    const last=drag;drag=null;
    if(!suppressClick){
      if(type==='pointerup'&&event.pointerType==='touch')toggle({x:last.cx,y:last.cy});
      else{coordinate();armDock()}
      return;
    }
    if(type==='pointercancel'){anchor=last.previous;suppressClick=false}
    else{
      const view=screenBox();
      if(anchor.x*(view.w-handle.offsetWidth)<33&&anchor.y*(view.h-handle.offsetWidth)<33)anchor=null;
    }
    rail.removeAttribute('data-dragging');
    layout();
    if(last.open)setOpen(true);else armDock();
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    handle.addEventListener(type,event=>endDrag(type,event));
  }
  window.addEventListener('blur',()=>{
    touch=null;swiped=false;resetLight();
    if(drag)endDrag('pointercancel',{pointerId:drag.id});
  });
  document.addEventListener('keydown',event=>{
    if(!session||event.defaultPrevented||document.querySelector('dialog[open]'))return;
    if(isOpen()&&!pager.hidden&&rail.contains(document.activeElement)&&['PageDown','PageUp'].includes(event.key)){
      event.preventDefault();
      changePage(event.key==='PageDown'?1:-1);
      pager.querySelector(event.key==='PageDown'?'.pv-next':'.pv-prev').focus({preventScroll:true});
      return;
    }
    if(event.key==='Escape'){
      if(isOpen()){event.preventDefault();event.stopPropagation();setOpen(false);handle.focus({preventScroll:true})}
    }
    if(event.key==='Tab'&&!shade.hidden){
      const other=companion?.launcher;
      const reachable=other&&other.getClientRects().length&&!companion.el.hasAttribute('data-no-room');
      const current=document.activeElement;
      if(reachable&&current===companion.el){
        event.preventDefault();(event.shiftKey?profile:handle).focus({preventScroll:true});
      }else if(event.shiftKey&&current===handle){
        event.preventDefault();(reachable?other:profile).focus({preventScroll:true});
      }else if(!event.shiftKey&&current===profile){
        event.preventDefault();(reachable?other:handle).focus({preventScroll:true});
      }
    }
  });
  function reflow(){
    if(!session)return;
    clearChanges();travel.stop();
    const before=[innerWidth,innerHeight].join('x');
    const focused=document.activeElement;
    const wasInside=rail.contains(focused);
    const geometry=()=>['--row','--gap','--art','--cols','--deck'].map(k=>rail.style.getPropertyValue?.(k)||rail.style[k]).join('/');
    const previous=geometry();
    layout();
    if((ghost&&ghost.dataset.screen!==before)||previous!==geometry()){
      stopSequence();resetLight();coordinate();
    }
    if(wasInside&&(focused.hidden||(!focused.getClientRects().length)))handle.focus({preventScroll:true});
  }
  window.visualViewport?.addEventListener('resize',reflow);
  window.visualViewport?.addEventListener('scroll',()=>{
    if(!session)return;
    pan(screenBox());
    coordinate();
  },{passive:true});
  window.addEventListener('resize',reflow);
  if(document.fonts)document.fonts.ready.then(reflow);
  // Satu sidebar untuk semua rute. Penggantian komponen di React tidak mengatur ulang posisi logo.
  function sync(token,props,permissions){
    const first=!session;
    const nextPage=props.activePage==='project'?'projects':props.activePage;
    const changed=first||session.role!==props.role||session.activePage!==props.activePage||
      permissions.length!==allowed.size||permissions.some(key=>!allowed.has(key));
    const pictureChanged=first||session.userAvatarUrl!==props.userAvatarUrl||session.initials!==props.initials;
    const refresh=changed||pictureChanged||session.userName!==props.userName||
      session.profileOpen!==props.profileOpen||session.unread!==props.unread;
    session=props;owner=token;
    if(!refresh)return;
    allowed=new Set(permissions);
    if(first){
      rail.hidden=false;content.classList.add('spm-view');
    }
    const unread={'reverse-auction':props.unread.auction,workspace:props.unread.topic,'live-chat':props.unread.chat};
    for(const item of menus){
      const key=item.dataset.menu;
      if(key===nextPage)item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
      const badge=item.querySelector('.pv-rail-badge');
      if(!badge)continue;
      const n=Number(unread[key])||0;
      badge.hidden=n<1;
      badge.setAttribute('aria-label',n+' belum dibaca');
      const label=n>99?'99+':String(n);
      if(badge.textContent!==label)badge.textContent=label;
    }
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
    if(changed){travel.stop();pageIndex=-1;}
    if(first){
      setOpen(false,false);
      requestAnimationFrame(()=>rail.setAttribute('data-ready',''));
    }else if(changed)layout();
  }
  function detach(token){
    queueMicrotask(()=>{
      if(owner!==token)return;
      stopSequence();setOpen(false,false);clearTimeout(idleTimer);
      session=owner=anchor=drag=null;
      travel.stop();
      clearTimeout(dockTimer);dock={x:0,y:.5};
      rail.hidden=true;rail.removeAttribute('data-ready');rail.removeAttribute('data-dragging');
      content.classList.remove('spm-view');
      avatar.replaceChildren();profile.removeAttribute('aria-label');
      for(const item of menus){
        item.removeAttribute('aria-current');
        const badge=item.querySelector('.pv-rail-badge');
        if(badge){badge.textContent='';badge.removeAttribute('aria-label');badge.hidden=true}
      }
      pageIndex=-1;allowed.clear();
    });
  }
  return {sync,detach,bindPet};
}


// One controller per app. React can replace AppSidebar between pages without
// losing the dragged position or restarting either timeout.
let instance;
export function navigation(){
  return instance ??= createRail();
}
