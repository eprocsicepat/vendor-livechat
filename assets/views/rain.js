const canvas=document.querySelector('canvas'), context=canvas.getContext('2d');
const drops=Array.from({length:65},()=>[Math.random(),Math.random()]);
function draw(time){
 const w=canvas.width=canvas.clientWidth,h=canvas.height=canvas.clientHeight;
 context.strokeStyle='#b6c4d4';context.beginPath();
 for(const [x,y] of drops){const top=((y+time/2600)%1)*h;context.moveTo(x*w,top);context.lineTo(x*w-2,top+12)}
 context.stroke();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
