// Decorative snowfall is clipped to the sidebar. Nothing here handles input.
export function startSnow(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)return ()=>{};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let width=0,height=0,frame=0,last=0;
  const flakes=[];
  function createFlake(){
    const r=1+Math.random()*2.8;
    return {
      x:Math.random()*width, y:Math.random()*height, r,
      vy:24+22*r+Math.random()*16, drift:9+Math.random()*19,
      angle:Math.random()*Math.PI*2, spin:(Math.random()-.5)*.6,
      phase:Math.random()*Math.PI*2, alpha:.55+Math.random()*.45,
      star:r>2.6&&Math.random()<.55
    };
  }
  function draw(f){
    ctx.save();
    ctx.translate(f.x,f.y);
    ctx.globalAlpha=f.alpha;
    ctx.beginPath();
    if(f.star){
      ctx.rotate(f.angle);
      const size=2.3*f.r;
      for(let i=0;i<6;i++){
        ctx.moveTo(0,0);ctx.lineTo(0,-size);
        ctx.moveTo(-.3*size,-.85*size);ctx.lineTo(0,-.55*size);ctx.lineTo(.3*size,-.85*size);
        ctx.rotate(Math.PI/3);
      }
      ctx.stroke();
    }else{
      ctx.arc(0,0,f.r,0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  function paint(now){
    const dt=last?Math.min((now-last)/1000,.04):0;
    last=now;
    ctx.clearRect(0,0,width,height);
    for(const f of flakes){
      f.angle+=dt*f.spin;
      f.y+=dt*f.vy;
      f.phase+=dt*.72;
      f.x+=dt*(f.drift*Math.sin(f.phase)+20*Math.sin(now/2600));
      if(f.y>height+10)Object.assign(f,createFlake(),{y:-10});
      if(f.x>width+10)f.x=-10;
      if(f.x< -10)f.x=width+10;
      draw(f);
    }
    if(!reduced.matches&&!document.hidden)frame=requestAnimationFrame(paint);
  }
  function resize(){
    cancelAnimationFrame(frame);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h||document.hidden)return;
    if(width!==w||height!==h){
      for(const f of flakes){f.x*=w/width;f.y*=h/height}
      width=w;height=h;
      const ratio=Math.min(window.devicePixelRatio||1,2);
      canvas.width=Math.round(w*ratio);
      canvas.height=Math.round(h*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.fillStyle=ctx.strokeStyle='white';
      ctx.lineCap='round';
      const count=Math.max(36,Math.min(190,Math.floor(w*h/2800)));
      flakes.length=Math.min(flakes.length,count);
      while(flakes.length<count)flakes.push(createFlake());
    }
    last=0;
    paint(performance.now());
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  reduced.addEventListener('change',resize);
  document.addEventListener('visibilitychange',resize);
  resize();
  return ()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    reduced.removeEventListener('change',resize);
    document.removeEventListener('visibilitychange',resize);
    ctx.clearRect(0,0,width,height);
  };
}
