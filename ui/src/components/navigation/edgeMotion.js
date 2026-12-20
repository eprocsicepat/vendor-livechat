// Gerakan tepi dari SPM-RFQ. Hanya tombol yang sedang terlipat yang digerakkan.
// Gambar dan interaksi maskot selalu milik komponen SiGesit yang sudah ada.
import './edgeMotion.css';

// Koordinat menggunakan detik dan piksel CSS. Posisi dapat dihitung pada laju bingkai apa pun.
function makeTrip(start,bounds,dir,friend){
  const radius=12,top=bounds.top+28,base=bounds.bottom-28,floor=bounds.bottom-radius;
  start=Math.max(top+1,Math.min(bounds.bottom-(friend?24:28),start));
  const drop=floor-top;
  const fall=Math.max(.54,Math.min(1.55,Math.sqrt(2*drop/1470)));
  const distance=Math.min(124,bounds.width*.235,bounds.width/2-46);
  const loss=.56,hops=[];
  let end=fall;
  for(let i=1;i<=4;i++){
    const ratio=loss**i,span=2*fall*ratio,contact=[.138,.107,.086,.069][i-1];
    hops.push({start:end,contact,span,height:drop*ratio*ratio,ratio});
    end+=contact+span;
  }
  // Langkah memakai jarak nyata. Tidak ada percepatan khusus saat pertama dibuka.
  const mobile=bounds.width<=680||(bounds.width<=999&&bounds.height<=500);
  const size=mobile ? .68 : .91,ledge=mobile?4.5:10;
  const speed=friend?11:12, stride=mobile?16:18;
  const climbTime=d=>d>0?d/speed+1.18:0;
  const rise=climbTime(base-top),firstRise=climbTime(start-top);
  const hold=.76,release=.48,settle=.48,rollTime=.78+distance/245;
  const length=hold+release+end+rollTime+settle;
  return {start,dir,friend,top,base,floor,radius,drop,fall,distance,hops,end,rise,firstRise,
    stride,size,ledge,hold,release,settle,rollTime,firstEnd:firstRise+length,period:rise+length};
}
function tripPose(p,elapsed){
  const {start,dir,top,base,floor,radius,drop,fall,distance,hops,end,rise,rollTime,hold,release,settle}=p;
  const clamp=t=>Math.min(1,Math.max(0,t)), smooth=t=>t*t*(3-2*t);
  const pose=(x,y,shape,roll,press,phase)=>({x:dir*x,y,shape,roll:dir*roll,press,phase});
  let t=elapsed,origin=start,duration=p.firstRise;
  if(elapsed>=p.firstEnd){
    t=(elapsed-p.firstEnd)%p.period;origin=base;duration=rise;
  }
  const ledge=p.ledge;
  if(t<duration+hold){
    const spread=1-clamp((t-duration)/hold);
    const span=duration-.46,u=clamp((t-.46)/span);
    const travel=origin-top,d=travel*glide(u,Math.min(.50,.72/span));
    // Gerak badan mengikuti pijakan kaki depan dan kaki belakang yang berseberangan.
    const progress=d/p.stride;
    const cycle=progress+(p.friend?.27:0);
    const phase=cycle-Math.floor(cycle);
    const beat=2*phase%1;
    const pull=softStep((beat-.035)/.735),push=softStep((beat-.18)/.82);
    const weight=softStep(d/11)*softStep((travel-d)/11);
    // Bagian linier menjaga momentum saat beban berpindah ke pasangan berikutnya.
    const advance=(p.stride/2)*weight*(.27*(pull-beat)+.21*(push-beat));
    const lean=-Math.cos(2*Math.PI*(phase-.155))*weight;
    const shift=-Math.cos(2*Math.PI*(phase-.219))*weight;
    const x=ledge+p.size*.66*shift;
    const f=pose(x,origin-d-advance,0,.047*lean,0,t<duration?'climb':'top');
    f.spread=spread;f.progress=progress;f.track=origin-d;
    return f;
  }
  t-=duration+hold;
  const launch=ledge+2;
  if(t<release){
    const q=smooth(t/release);
    return pose(ledge+2*q,top-1.65*Math.sin(q*Math.PI),q,0,0,'release');
  }
  t-=release;
  if(t<end){
    // Jatuh di tepi. Pantulan dan gerak kembali ke tepi mengikuti ruang kosong.
    const u=clamp((t-fall)/(end-fall)),x=launch+(distance-launch)*smooth(u);
    let y=top+drop*(t/fall)**2,press=0;
    for(const hop of hops){
      const since=t-hop.start;
      if(since<0)break;
      if(since<hop.contact){
        // Kompresi dan pelepasan terpisah. Sisi bawah tetap menyentuh lantai.
        const f=since/hop.contact;
        press=.235*hop.ratio/.56*Math.sin(Math.PI*f)**2;
        y=floor+radius*press;
        break;
      }
      const a=clamp((since-hop.contact)/hop.span);
      y=floor-4*hop.height*a*(1-a);
    }
    // Satu putaran penuh saat jatuh, lalu rotasi mengikuti jarak gulir aktual.
    return pose(x,y,1,t<fall?2*Math.PI*smooth(t/fall):0,press,t<fall?'drop':'bounce');
  }
  t-=end;
  if(t<rollTime){
    const x=distance-(distance-launch)*smooth(t/rollTime);
    return pose(x,floor,1,0,0,'roll');
  }
  const q=smooth(clamp((t-rollTime)/settle));
  // Bola kembali langsung ke bentuk laba-laba untuk langkah selanjutnya.
  const f=pose(launch-2*q,floor+(base-floor)*q,1-q,0,0,'settle');
  f.spread=q;f.progress=0;f.track=f.y;
  return f;
}
// Percepatan nol di kedua ujung. Bagian tengah berpindah dengan laju hampir tetap.
function softStep(v){
  const u=Math.max(0,Math.min(1,v));
  return u*u*u*(10+u*(-15+6*u));
}
function glide(u,r){
  const a=Math.min(u,1-u),b=a/r;
  const s=a<r?r*b*b*b*(1-.5*b):a-.5*r;
  return u<.5?s/(1-r):1-s/(1-r);
}
// Dua ruas kaku dengan bidang tekukan yang mengikuti perubahan beban.
function bendJoint(root,ankle,side,sign,long,lift,fold,room){
  const upper=long?15.9:11.4,lower=long?15.5:10.9;
  const dx=ankle[0]-root[0],dy=ankle[1]-root[1],dz=ankle[2]-root[2];
  const d=Math.hypot(dx,dy,dz),ux=dx/d,uy=dy/d,uz=dz/d;
  const poleX=side*(long?1.23+.35*fold:.25+.25*fold);
  // Saat mendekati batas layar, tekuk lutut ke atas permukaan kaca.
  const poleY=sign*(long?.12+(1.49+.5*fold)*room:.73);
  const poleZ=(long?2.72-(1.33+.09*fold)*room:1.15)+.25*lift;
  const dot=ux*poleX+uy*poleY+uz*poleZ;
  const bx=poleX-ux*dot,by=poleY-uy*dot,bz=poleZ-uz*dot;
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  const h=Math.sqrt(Math.max(0,upper*upper-along*along))/Math.hypot(bx,by,bz);
  return [root[0]+ux*along+bx*h,root[1]+uy*along+by*h,root[2]+uz*along+bz*h];
}
function spiderFeet(p,f){
  const legs=[],cx=9+Math.abs(f.x),cy=f.y,k=p.size;
  const ceiling=p.top-28,ground=p.base+28;
  const tilt=f.roll*p.dir,cs=Math.cos(tilt),sn=Math.sin(tilt);
  const mix=(a,b,t)=>a+(b-a)*t;
  function inside(y){
    const low=y-ceiling,high=ground-y;
    if(low<16*k)return ceiling+k*(3+13*Math.exp((low/k-16)/13));
    if(high<16*k)return ground-k*(3+13*Math.exp((high/k-16)/13));
    return y;
  }
  // Baris depan meraih dan menekuk. Kaki belakang terdorong lurus setelah telapak mengunci.
  const times=[0,.69,.131,.58],duration=[.56,.55,.57,.62];
  for(let row=3;row>=0;row--)for(const side of [-1,1]){
    const front=row===0,rear=row===3,long=front||rear,sign=row<2?-1:1;
    const cycle=f.progress+(p.friend?.27:0)+times[row]+(side>0?.5:0);
    const step=Math.floor(cycle),phase=cycle-step,duty=duration[row];
    const u=Math.min(1,Math.max(0,(phase-duty)/(1-duty)));
    const swing=glide(u,rear?.208:.24);
    const lift=64*(u*(1-u))**3;
    const grip=softStep((phase-.018)/.385)*(1-softStep((phase-duty)/.28));
    const extend=softStep((phase-.17)/.41)*(1-softStep(u/.8));
    const fold=front?grip:rear?1-extend:.36+.35*lift;
    const seed=1.67*step+row*2.3+side*.87;
    // Titik tumpu dalam piksel layar, terpisah dari ayunan bahu dan pinggul.
    const base=f.track+p.stride*(phase-duty/2)+sign*(long?36.7:10.15)*k;
    const y0=inside(base+.40*k*Math.sin(seed)),y1=inside(base-p.stride+.40*k*Math.sin(seed+1.67));
    const span=front?13.2:rear?14.2:21.1;
    const x0=span+.46*Math.cos(seed),x1=span+.46*Math.cos(seed+1.67);
    // Kaki depan mengayun keluar sebelum mengait. Kaki belakang terangkat ke arah pinggul.
    const arc=front?2.95-.86*u:rear?-2.45:-(1.9+.22*sign);
    const reach=softStep((f.spread-row*.067)/.799);
    const foothold=9+p.ledge;
    const toeX=(foothold-cx)/k+side*(mix(x0,x1,swing)+arc*lift);
    const toeY=(mix(y0,y1,swing)-cy)/k;
    const rx=side*7.85,ry=sign*(long?13.55:3.4);
    const root=[rx*cs-ry*sn,ry*cs+rx*sn,4.2+.46*(1-fold)];
    const tip=[toeX,toeY,(front?4.7:rear?3.8:3.25)*lift];
    const ankle=[toeX+side*(long?1.6+1.28*fold:.48),toeY-sign*(long?2.5+1.36*fold:2.05),
      1.65+tip[2]+.55*fold];
    const clearance=(sign>0?ground-cy:cy-ceiling)/k;
    const knee=bendJoint(root,ankle,side,sign,long,lift,fold,softStep((clearance-25)/14));
    const hip=[mix(root[0],knee[0],.38)+.58*side,mix(root[1],knee[1],.38)-.48*sign];
    const shin=[mix(knee[0],ankle[0],.54)+side*(.65+.48*fold),mix(knee[1],ankle[1],.54)-.28*sign];
    const hook=[toeX-side*(long?1.24:1.5)*(1-.48*lift),toeY+sign*(long?1.72:1.14)-.88*lift];
    const joints=[root,hip,knee,shin,ankle,tip,hook];
    for(let i=joints.length-1;i>=0;i--){
      const a=reach*(1-.10*i*(1-reach)),pt=joints[i];
      pt[0]=cx+k*mix(root[0],pt[0],a);
      pt[1]=cy+k*mix(root[1],pt[1],a);
      if(pt.length===3)pt[2]*=k;
    }
    legs.push({joints,reach,lift,phase,side,row,duty});
  }
  return legs;
}
function drawSpider(g,p,f){
  const legs=spiderFeet(p,f),ink=.22+.78*p.size;
  // Satu bidang putih untuk kedua sisi dan kedua tombol, termasuk ujung yang melengkung.
  // Lipatan mengikuti geometri langkah. Kaki yang terangkat tidak berubah warna.
  const radii=[1.45,1.33,1.09,.93,.76,.63,.38];
  g.save();
  g.globalAlpha=1;
  g.lineJoin='round';g.lineCap='round';
  g.beginPath();
  for(const {joints:j,reach} of legs){
    if(reach<.003)continue;
    const nx=[],ny=[];
    for(let i=0;i<7;i++){
      const a=j[Math.max(i-1,0)],b=j[Math.min(i+1,6)];
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const r=Math.max(i===6?.37:.52,radii[i]*ink)/Math.max(.001,Math.hypot(dx,dy));
      nx.push(dy*r);ny.push(-dx*r);
    }
    for(const k of [1,-1]){
      const x=i=>j[i][0]+nx[i]*k,y=i=>j[i][1]+ny[i]*k;
      let i=k>0?0:6;
      if(k>0)g.moveTo(x(i),y(i));
      else g.quadraticCurveTo(j[i][0]-ny[i],j[i][1]+nx[i],x(i),y(i));
      for(i+=k;i>0&&i<6;i+=k){
        const a=i===2?.13:i===4?.24:.46;
        g.lineTo(x(i)*(1-a)+x(i-k)*a,y(i)*(1-a)+y(i-k)*a);
        g.quadraticCurveTo(x(i),y(i),x(i)*(1-a)+x(i+k)*a,y(i)*(1-a)+y(i+k)*a);
      }
      g.lineTo(x(i),y(i));
    }
    g.closePath();
  }
  // Gambar tepi netral dahulu agar tidak menimpa putih di sendi atau persilangan.
  g.lineWidth=.8;g.strokeStyle='rgba(54,54,54,.49)';g.stroke();
  g.fillStyle='#ffffff';g.fill();
  g.restore();
}
// Pose yang sama tetap terlihat saat kontrol lain aktif atau gerak dinonaktifkan.
// Kanvas ini mengikuti tombol asli tanpa menjalankan animasi di latar.
export function attachSpider(button,friend,scale=2){
  const legs=document.createElement('canvas');
  legs.className='pv-spider-rest';
  legs.setAttribute('aria-hidden','true');
  legs.width=64*scale;legs.height=80*scale;
  const ctx=legs.getContext('2d');
  if(ctx){
    ctx.scale(scale,scale);
    drawSpider(ctx,{top:28,base:52,dir:1,friend,stride:16,size:.7,ledge:23},
      {x:23,y:40,track:40,progress:0,roll:0,spread:1});
  }
  button.prepend(legs);
  return legs;
}
function drawMotion(g,p,f){
  if(f.spread>0)drawSpider(g,p,f);
  if(!f.shape)return;
  const near=Math.max(0,Math.min(1,1-(p.floor-f.y)/68));
  if(!near)return;
  // Hanya bayangan kontak netral, tanpa jejak.
  g.save();
  g.globalAlpha=.17*f.shape*near*near;
  g.fillStyle='#233552';g.beginPath();
  g.ellipse(9+Math.abs(f.x),p.floor+p.radius-1.8,7+near*3+f.press*6,1.7,0,0,2*Math.PI);
  g.fill();g.restore();
}

// Ukur tulisan, ikon dan kolom yang dekat dengan lintasan hanya saat tampilan berubah.
function obstacles(root,box){
  const blocks=[],range=document.createRange();
  const depth=Math.min(180,box.width*.32+42);
  function add(r){
    if(!r.width||!r.height||r.bottom<box.top||r.top>box.bottom)return;
    if(r.left-box.left<depth||box.right-r.right<depth)blocks.push(r);
  }
  // Cukup telusuri cabang yang terlihat. Tabel PO dan daftar percakapan bisa panjang.
  function scan(el){
    if(el.hidden||el.matches('script,style,template'))return;
    const r=el.getBoundingClientRect();
    if(r.height&&(r.bottom<box.top||r.top>box.bottom))return;
    if(r.width&&r.left-box.left>depth&&box.right-r.right>depth)return;
    if(el.matches('iframe')){
      // Jangan masuk ke dokumen bingkai atau memotong seluruh gambar kaki.
      add({left:r.left+22,right:r.right-22,top:r.top,bottom:r.bottom,width:r.width-44,height:r.height});
      return;
    }
    if(el.matches('input,select,textarea,img,svg,canvas,video,[contenteditable=true]')){
      add(r);return;
    }
    for(const child of el.childNodes){
      if(child.nodeType===1)scan(child);
      else if(child.nodeType===3&&child.textContent.trim()){
        range.selectNodeContents(child);
        for(const line of range.getClientRects())add(line);
      }
    }
  }
  scan(root);
  return blocks;
}

// Hanya kaki dan bayangan digambar di kanvas. Tombol asli tetap menangani sentuhan.
function layer(){
  const canvas=document.createElement('canvas');
  canvas.className='pv-edge-fx no-print';
  canvas.setAttribute('aria-hidden','true');
  const ratio=Math.max(1,Math.min(3,devicePixelRatio));
  canvas.width=64*ratio;canvas.height=100*ratio;
  const ctx=canvas.getContext('2d');
  if(ctx)document.body.append(canvas);
  return {canvas,paint(p,f,edge,blocks){
    if(!ctx)return;
    const visible=f.spread>0||f.shape&&f.y>p.floor-68;
    canvas.hidden=!visible;
    if(!visible)return;
    const x=9+Math.abs(f.x),left=Math.max(0,x-32);
    const top=f.y-50,dir=p.dir;
    canvas.style.transform='translate3d('+(edge+dir*left-(dir<0?64:0))+'px,'+top+'px,0)';
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(dir*ratio,0,0,ratio,(dir<0?canvas.width:0)-dir*left*ratio,-top*ratio);
    drawMotion(ctx,p,f);
    if(f.spread)for(const r of blocks){
      if(r.top>top+100||r.bottom<top)continue;
      const a=dir>0?r.left-edge:edge-r.right;
      if(a<left+64)ctx.clearRect(a-1,r.top-1,r.width+2,r.height+2);
    }
  }};
}

function traveler(node,button,friend,box){
  const r=node.getBoundingClientRect(),origin=r.top+r.height/2;
  const dir=r.left+r.width/2<box.left+box.width/2?1:-1;
  const edge=dir===1?r.left:r.right;
  const plan=makeTrip(origin,box,dir,friend);
  const fx=layer();
  const style=button.style;
  const set=(name,value)=>style.setProperty('--edge-'+name,value);
  let previous='',lastSize='',lastRoll=0,elapsed=0;
  function draw(dt,blocks){
    elapsed+=dt;
    const f=tripPose(plan,elapsed);
    if(previous!==f.phase){
      button.dataset.edgeMotion=f.phase;
      previous=f.phase;
    }
    const shape=f.shape,walk=1-shape;
    // Batas menyempit secara bertahap sebelum melintasi tulisan.
    let space=box.width/2-12;
    for(const block of blocks){
      const gap=Math.max(0,f.y-block.bottom,block.top-f.y);
      if(gap>135)continue;
      const inset=dir>0?block.left-edge:edge-block.right;
      space=Math.min(space,inset-2+Math.max(0,gap-20));
    }
    // Diameter maksimum 24 px. Di tepi yang padat beri ruang bagi teks.
    const diameter=Math.min(plan.radius*2,Math.max(18,space));
    const w=21*plan.size*walk+diameter*shape;
    const h=(friend?40:44)*plan.size*walk+diameter*shape*(1-f.press);
    const desired=9+Math.abs(f.x);
    const travel=Math.max(w/2,Math.min(desired,space-w/2));
    const y=f.y+(plan.radius-diameter/2)*shape*Math.max(0,1-(plan.floor-f.y)/38)*(1-f.press);
    const dx=dir*(travel-r.width/2);
    node.style.translate=dx.toFixed(2)+'px '+(y-origin).toFixed(2)+'px';
    // Pertahankan posisi kaki, gambar dan bayangan pada satu lintasan.
    f.x=dir*(travel-9);
    const roll=f.roll+dir*(travel-9-plan.ledge-2)/plan.radius*shape;
    if(lastRoll!==roll){set('turn',roll.toFixed(4)+'rad');lastRoll=roll}
    const hit=Math.min(44,Math.max(24,space));
    const size=[w,h,hit,shape].map(n=>n.toFixed(3)).join('/');
    if(lastSize!==size){
      set('w',w.toFixed(2)+'px');set('h',h.toFixed(2)+'px');
      set('hit',hit.toFixed(2)+'px');
      set('icon',(20*plan.size*walk+diameter*.76*shape).toFixed(2)+'px');
      lastSize=size;
    }
    fx.paint(plan,f,edge,blocks);
  }
  function stop(){
    fx.canvas.remove();
    node.style.removeProperty('translate');
    delete button.dataset.edgeMotion;
    for(const prop of ['w','h','icon','turn','hit'])style.removeProperty('--edge-'+prop);
  }
  return {node,draw,stop,hoverUntil:0};
}

// Satu penjadwal untuk dua kontrol. Tidak ada animasi saat dialog, formulir,
// menu, atau SiGesit aktif. Saat disentuh, bekukan posisi untuk drag asli.
export function edgeMotion({rail,handle,root,pet,available,motionQuery}){
  let running=[],frame=0,last=0,held=null,dirty=true,blocks=[],box,measureAfter=0;
  const forced=matchMedia('(forced-colors: active)');
  const safe=document.createElement('div');
  safe.className='pv-edge-bounds no-print';
  safe.setAttribute('aria-hidden','true');
  document.body.append(safe);
  const edits='input,select,textarea,[contenteditable=true],[role=textbox]';
  const focused=()=>document.activeElement;
  function ready(){
    const buddy=pet();
    return available()&&!document.hidden&&!motionQuery.matches&&!forced.matches&&
      !focused()?.matches(edits)&&!handle.matches(':focus-visible')&&
      !buddy?.launcher.matches(':focus-visible')&&
      !document.querySelector('dialog[open],[aria-modal=true]:not([hidden])')&&
      (!buddy||(!buddy.active&&!buddy.el.hidden&&buddy.el.hasAttribute('data-spm-edge')))&&
      (!window.visualViewport||window.visualViewport.scale===1);
  }
  function stop(){
    cancelAnimationFrame(frame);
    frame=last=0;
    for(const item of running)item.stop();
    running=[];blocks=[];measureAfter=0;
  }
  function tick(time){
    frame=0;
    if(!running.length||held!==null)return;
    if(dirty&&time>=measureAfter){
      if(!ready()){stop();return}
      blocks=obstacles(root,box);dirty=false;measureAfter=time+120;
    }
    const dt=last?Math.max(0,Math.min(.05,(time-last)/1000)):0;last=time;
    for(const item of running)if(time>=item.hoverUntil)item.draw(dt,blocks);
    frame=requestAnimationFrame(tick);
  }
  function start(){
    frame=0;
    if(held!==null||!ready())return;
    box=safe.getBoundingClientRect();
    if(box.width<208||box.height<165)return;
    const buddy=pet();
    running.push(traveler(rail,handle,false,box));
    if(buddy)running.push(traveler(buddy.el,buddy.launcher,true,box));
    dirty=true;frame=requestAnimationFrame(tick);
  }
  function update(){
    if(held!==null)return;
    if(!ready()){stop();return}
    if(running.some(i=>!i.node.isConnected))stop();
    if(running.length){dirty=true;return}
    if(!frame)frame=requestAnimationFrame(start);
  }
  function restart(){stop();update()}
  function hover(e){
    if(!running.length||e.pointerType!=='mouse'||e.buttons)return;
    const item=running.find(i=>e.composedPath().includes(i.node));
    if(item)item.hoverUntil=performance.now()+1150;
  }
  for(const kind of ['pointerover','pointermove'])
    document.addEventListener(kind,hover,{capture:true,passive:true});
  function resume(){
    held=null;last=0;
    update();
    if(running.length&&!frame)frame=requestAnimationFrame(tick);
  }
  function release(e){
    if(e.pointerId===held)queueMicrotask(resume);
  }
  document.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||!running.some(i=>e.composedPath().includes(i.node)))return;
    held=e.pointerId;
    cancelAnimationFrame(frame);frame=0;
  },true);
  for(const kind of ['pointerup','pointercancel','lostpointercapture'])
    // Lepas pembekuan setelah tombol memproses pointerup. Pada fase capture,
    // posisi bisa berubah sebelum pengguna selesai mengetuk.
    document.addEventListener(kind,release);
  window.addEventListener('blur',()=>{held=null;stop()});
  window.addEventListener('focus',update);
  document.addEventListener('visibilitychange',restart);
  document.addEventListener('focusin',update);
  document.addEventListener('focusout',()=>queueMicrotask(update));
  motionQuery.addEventListener('change',restart);
  forced.addEventListener('change',restart);
  document.addEventListener('scroll',()=>{dirty=true},{capture:true,passive:true});
  const changed=new MutationObserver(changes=>{
    dirty=true;
    if(!running.length&&!frame&&changes.some(c=>c.type==='attributes'))update();
  });
  changed.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['hidden','open','aria-modal']});
  return {update,stop};
}
