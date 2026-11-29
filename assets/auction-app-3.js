
(() => {
'use strict';
const cv = document.getElementById('auctionRain');
if (!cv) return;
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;uniform float T,rain,fog,foc,dark,wipe,fl,th;uniform vec3 W[16];uniform sampler2D tex;
uniform vec3 C[5];uniform vec4 Q,Z;
float S(float a,float b,float t){float d=b-a;d=abs(d)<1e-5?1e-5:d;float x=clamp((t-a)/d,0.,1.);return x*x*(3.-2.*x);}
float N(float t){return fract(sin(t*12345.564)*7658.76);}
vec3 N13(float p){vec3 q=fract(vec3(p)*vec3(.1031,.11369,.13787));q+=dot(q,q.yzx+19.19);return fract(vec3((q.x+q.y)*q.z,(q.x+q.z)*q.y,(q.y+q.z)*q.x));}
float Saw(float b,float t){return S(0.,b,t)*S(1.,b,t);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(N(i.x+i.y*57.),N(i.x+1.+i.y*57.),f.x),mix(N(i.x+(i.y+1.)*57.),N(i.x+1.+(i.y+1.)*57.),f.x),f.y);}
vec3 fx(vec3 col,vec2 p,float b){
  float rc=floor(p.x*70.);float ry=fract(p.y*1.4+T*(.5+N(rc)*.9)+N(rc*1.7)*9.);
  col+=vec3(.75,.85,1.)*S(0.,.03,ry)*S(.16,.03,ry)*S(.16,0.,abs(fract(p.x*70.)-.5))*step(.72,N(rc*3.1))*(.1+.12*dark)/(1.+.25*b);
  col+=vec3(.5,.58,.8)*fl*(.3+.7*S(.15,1.,p.y));
  return col;
}
vec3 world(vec2 p,float b){
  float hy=.34,s=.0035*b,asp=R.x/R.y;
  float du=(th>.5&&th<1.5)?1.:0.;
  vec3 col=mix(mix(vec3(.5,.24,.36),vec3(1.,.58,.3),du),mix(vec3(.03,.04,.12),vec3(.2,.23,.46),du),S(hy,.9,p.y));
  col*=.8+.4*vn(p*vec2(1.6,3.)+T*.01);
  col+=vec3(.55,.3,.4)*exp(-abs(p.y-hy)*6.)*.3;
  col+=vec3(1.,.72,.4)*du*exp(-length((p-vec2(asp*.55,hy+.1))*vec2(1.,1.7))*3.2)*.8;
  float br=1./(1.+.1*b);
  for(int i=0;i<3;i++){
    float f=float(i),sc=9.-f*3.,x=p.x*sc+f*7.3,id=floor(x);
    float h=hy+.04+(.2+.08*f)*N(id*5.1+f*3.);
    float m=S(h+s,h-s,p.y)*S(hy-.01,hy+.01,p.y);
    col=mix(col,mix(vec3(.035,.04,.075),vec3(.12,.08,.16),du)*(1.+.7*(2.-f)),m);
    vec2 g=vec2(x*4.,p.y*sc*4.),gi=floor(g),gf=fract(g)-.5;
    float lit=step(.5+.25*du,N(dot(gi,vec2(1.7,5.3))+f*9.))*m;
    float win=S(.46+.02*b,.28,abs(gf.x))*S(.46+.02*b,.28,abs(gf.y));
    col+=mix(vec3(1.,.78,.45),vec3(.65,.85,1.),N(dot(gi,vec2(3.1,2.3))))*win*lit*(.5+.25*f)*br;
    float sg=S(.3,.2,abs(fract(x)-.5))*S(.03+s,.015,abs(p.y-(hy+.08+.12*N(id*2.3))))*step(.84,N(id*9.1+f))*m;
    col+=mix(vec3(1.,.2,.5),vec3(.2,.8,1.),step(.5,N(id*4.4)))*sg*.9*br;
  }
  for(int k=0;k<2;k++){
    float kk=float(k),x=p.x*4.+(1.-2.*kk)*T*(.18+.05*kk)+kk*11.7,id=floor(x),u=fract(x)-.5;
    float v=(p.y-(hy+.03+.025*kk))*4.,r=.1+.025*b;
    float d=min(length(vec2(u-.2,v)),length(vec2(u+.2,v)));
    col+=mix(vec3(1.,.12,.1),vec3(1.,.9,.7),kk)*S(r,r*.4,d)*step(.45,N(id*3.3+kk*7.))*1.1*br;
  }
  float lx=p.x*2.2+3.1,lu=fract(lx)-.5;
  col+=vec3(1.,.72,.4)*S(.16+.04*b,.02,length(vec2(lu,(p.y-hy-.16)*2.2)))*step(.35,N(floor(lx)*6.1))*.9*br;
  return col;
}
vec3 city(vec2 p,float b){
  float hy=.34;
  if(p.y>=hy)return world(p,b);
  vec3 r=world(vec2(p.x+.006*sin(p.y*90.+T*.7),hy+(hy-p.y)*.38),b+1.8);
  float wet=.5+.3*vn(p*vec2(5.,30.)+vec2(0.,T*.08));
  return (vec3(.02,.025,.04)+r*wet*.8)*(.55+.45*S(0.,hy,p.y));
}
vec3 park(vec2 p,float b){
  vec3 col=mix(vec3(.07,.16,.08),vec3(.64,.75,.8),S(.15,1.,p.y)*.85+.1*vn(p*3.));
  for(int i=0;i<3;i++){
    float f=float(i);vec2 q=p*(4.+f*4.)+f*9.1;q.y+=T*.01*(f+1.);vec2 id=floor(q);vec3 n=N13(id.x*71.3+id.y*13.7+f*3.);
    vec2 c=fract(q)-.5-(n.xy-.5)*.6;float r=.2+.2*n.z+.02*b;
    vec3 lc=mix(vec3(.1,.34,.08),vec3(.75,.88,.3),n.x*n.y*1.6);
    col=mix(col,lc*(.55+.45*n.z),S(r,r-.06-.03*b,length(c))*.6*step(.3,n.z));
  }
  float tx=p.x*2.6+.7;
  col=mix(col,vec3(.06,.045,.035),S(.1+.025*b,.05,abs(fract(tx)-.5))*step(.62,N(floor(tx)*4.1))*S(.95,.35,p.y));
  return col;
}
float rb(vec2 q,vec2 h,float r){q=abs(q)-h+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec3 nat(vec2 p,float b){
  float hy=Q.w,s=.0035*b,asp=R.x/R.y,k=Q.x;
  float t=clamp(.8*p.y+.2*p.x/asp,0.,1.);
  vec3 col=mix(mix(C[1],C[3],S(0.,.55,t)),C[0],S(.45,1.,t));
  vec2 g=(p-vec2(asp*Q.z,hy+Z.z))*vec2(1.,1.1);
  col+=C[2]*(exp(-length(g)*3.)*.4+S(Z.y+.02*b,Z.y,length(g))*Z.x);
  vec2 q=p*45.,id=floor(q);vec3 n=N13(id.x*91.3+id.y*17.7);
  col+=S(.2+.05*b,0.,length(fract(q)-.5-(n.xy-.5)*.5))*step(.92,n.z)*Q.y*S(hy+.05,hy+.4,p.y)/(1.+.4*b);
  if(Z.w>0.){
    float av=(p.y-hy-.4-.1*sin(p.x*3.+T*.12)-.04*sin(p.x*9.-T*.2))*5.;
    col+=mix(C[2],vec3(.6,.3,1.),S(.3,1.,p.y))*exp(-av*av)*(.6+.4*vn(vec2(p.x*7.,T*.1)))*Z.w;
  }
  if(k>5.5)return col+(N(p.x*91.7+p.y*57.3)-.5)*.014;
  if(k>3.5){
    for(int i=0;i<6;i++){
      float f=float(i),sd=Z.y,a=N(f*3.7+sd),e=N(f*7.3+sd*2.),u=N(f*5.1+sd*3.),d,m,hl;
      vec2 c=vec2(asp*(.08+.84*a),.1+.8*e+.02*sin(T*.25+f*2.)),v;
      if(k<4.5){
        vec2 h=vec2(min(.1+.2*u,asp*.45),.04+.05*N(f*9.9+sd));
        d=rb(p-c,h,h.y*(.35+.65*u));v=(p-c)/h;
        m=S(s,-s,d);hl=.5+.5*clamp(dot(v,vec2(.6,.8)),-1.,1.);
        col*=1.-.14*S(.06,0.,d)*(1.-m);
        col=mix(col,C[3],m*.22)+C[2]*(m*.1*hl+S(.006+s*2.,0.,abs(d))*(.2+.8*hl*hl)*.8);
      }else{
        float rr=.06+.09*u;d=length(p-c)-rr;v=(p-c)/rr;m=S(s,-s,d);
        vec3 rim=mix(C[2],C[4],.5+.5*dot(normalize(v+1e-4),vec2(.7,.7)));
        float ed=S(-.45*rr,0.,d)*m;
        col=mix(col,C[3],m*.55)+rim*ed*ed*.9+C[2]*S(.3,0.,length(v-vec2(-.35,.45)))*.3*m;
      }
    }
    return col;
  }
  if(k>1.5&&k<2.5){
    float y=max(hy-p.y,0.),z=1./(y+.04);
    vec3 sea=mix(C[3],C[4],exp(-y*4.))*(.8+.35*vn(vec2(p.x*z*.7,z*2.+T*.15)));
    sea+=C[2]*exp(-abs(p.x-asp*Q.z)*(4.+25.*y))*(.3+.7*vn(vec2(p.x*z*2.,z*5.+T*.4)))*exp(-y*2.5);
    return mix(col,sea,S(hy+s,hy-s,p.y));
  }
  for(int i=0;i<4;i++){
    float f=float(i),x=p.x*(1.5+.7*f)+f*5.3,r=vn(vec2(x*2.,f*9.)),h=hy+.22-.045*f+.16*(k>.5?1.-abs(2.*r-1.):r),m;
    if(k>2.5){
      h=hy+.22-.045*f+.18*N(floor(x)*5.1+f*3.);
      float d=max(h-p.y,0.),w=d*2.*(.65+.35*fract(d*14.));
      m=max(S(w+.01+s*3.,w,abs(fract(x)-.5))*step(p.y,h),S(hy*.5+s,hy*.5-s,p.y));
    }else m=S(h+s,h-s,p.y);
    col=mix(col,mix(C[4],C[3],f/3.),m);
  }
  return col;
}
vec3 scene(vec2 p,float b){
   vec3 col;
   if(th>2.5)col=nat(p,b);
  else if(th>1.5)col=park(p,b);
  else col=city(p,b);
  return fx(col,p,b);
}
vec3 sceneOld(vec2 p,float b){
  float s=.0035*b;
  vec3 col=mix(mix(vec3(.66,.72,.79),vec3(.09,.11,.22),dark),mix(vec3(.46,.54,.64),vec3(.03,.045,.11),dark),S(0.,1.,p.y));
  col+=vec3(.35,.22,.45)*dark*exp(-abs(p.y-.3)*7.)*.5;
  for(int i=0;i<3;i++){
    float f=float(i);float x=p.x*(5.+f*4.)+f*19.;float id=floor(x);
    float h=.1+.2*N(id*3.7+f*11.)+(2.-f)*.06;
    float m=S(h+s,h-s,p.y);
    col=mix(col,mix(vec3(.34,.38,.44),vec3(.025,.03,.06),dark)*(1.-.18*f),m*.9);
  }
  float br=mix(.35,1.,dark)/(1.+.12*b);
  for(int i=0;i<2;i++){
    float f=float(i);vec2 q=p*(7.+f*5.)+f*13.1;q.x+=f*T*.3;vec2 id=floor(q);vec3 n=N13(id.x*91.3+id.y*17.7+f*5.);
    vec2 c=fract(q)-.5-(n.xy-.5)*.5;
    float r=.14+.12*n.z+.02*b;
    float disc=S(r,r-.05-.025*b,length(c));
    float vis=step(.5,n.z+f*.05)*S(0.,.12,p.y)*S(.75,.35,p.y);
    vec3 lc=mix(vec3(1.,.74,.4),vec3(.5,.76,1.),n.x);lc=mix(lc,vec3(1.,.35,.42),step(.82,n.y));
    col+=lc*disc*vis*br*(.6+.4*n.y);
  }
  float rc=floor(p.x*70.);float ry=fract(p.y*1.4+T*(.5+N(rc)*.9)+N(rc*1.7)*9.);
  col+=vec3(.75,.85,1.)*S(0.,.03,ry)*S(.16,.03,ry)*S(.16,0.,abs(fract(p.x*70.)-.5))*step(.72,N(rc*3.1))*(.1+.12*dark)/(1.+.25*b);
  col+=vec3(.5,.58,.8)*fl*(.3+.7*S(.15,1.,p.y));
  return col;
}
vec2 Layer(vec2 uv,float t){
  vec2 UV=uv;uv.y+=t*.75;
  vec2 a=vec2(6.,1.);vec2 grid=a*2.;
  vec2 id=floor(uv*grid);
  uv.y+=N(id.x);id=floor(uv*grid);
  vec3 n=N13(id.x*35.2+id.y*2376.1);
  vec2 st=fract(uv*grid)-vec2(.5,0.);
  float x=n.x-.5;float y=UV.y*20.;
  x+=sin(y+sin(y))*(.5-abs(x))*(n.z-.5);x*=.7;
  float ti=fract(t+n.z);
  y=(Saw(.85,ti)-.5)*.9+.5;
  float d=length((st-vec2(x,y))*a.yx);
  float md=S(.4,0.,d);
  float r=sqrt(S(1.,y,st.y));
  float cd=abs(st.x-x);
  float tf=S(-.02,.02,st.y-y);
  float trail=S(.23*r,.15*r*r,cd)*tf*r*r;
  y=fract(UV.y*10.)+(st.y-.5);
  float dr=S(.3,0.,length(st-vec2(x,y)));
  return vec2(md+dr*r*tf,trail);
}
float Static(vec2 uv,float t){
  uv*=40.;vec2 id=floor(uv);uv=fract(uv)-.5;
  vec3 n=N13(id.x*107.45+id.y*3543.654);
  float d=length(uv-(n.xy-.5)*.7);
  return S(.3,0.,d)*fract(n.z*10.)*Saw(.025,fract(t+n.z));
}
vec2 Drops(vec2 uv,float t,float l0,float l1,float l2){
  float s=Static(uv,t)*l0;
  vec2 m1=Layer(uv,t)*l1;vec2 m2=Layer(uv*1.85,t)*l2;
  float c=S(.3,1.,s+m1.x+m2.x);
  return vec2(c,max(m1.y*l0,m2.y*l1));
}
void main(){
  float asp=R.x/R.y;vec2 UV=gl_FragCoord.xy/R;
  vec2 uv=(gl_FragCoord.xy-.5*R)/R.y*.7;
  float t=T*.2;
  float sd=S(-.5,1.,rain)*2.,l1=S(.25,.75,rain),l2=S(0.,.5,rain);
  vec2 c=Drops(uv,t,sd,l1,l2);
  vec2 e=vec2(.001,0.);
  vec2 n=vec2(Drops(uv+e,t,sd,l1,l2).x-c.x,Drops(uv+e.yx,t,sd,l1,l2).x-c.x);
  float clr=0.;
  for(int i=0;i<16;i++){vec3 w=W[i];clr=max(clr,w.z*S(.13,.04,length((UV-w.xy)*vec2(asp,1.))));}
  float fk=fog*(1.-clr)*(1.-S(0.,1.,wipe));
  fk*=(1.-.85*S(0.,.6,c.y))*(1.-S(.1,.2,c.x));
  fk*=.7+.6*vn(UV*vec2(asp,1.)*5.+T*.03);
  float blur=max(mix(5.,1.,foc)*(.35+.9*fk),.6);
  vec2 P=vec2(UV.x*asp,UV.y);
  vec3 col=scene(P+n*2.5,blur);
  if(length(n)>.0005){col.r=scene(P+n*3.2,blur).r;col.b=scene(P+n*1.9,blur).b;}
  col=mix(col,vec3(.85,.9,.95)*mix(1.,.2,dark),fk*.3);
  float ln=length(n);vec2 nn=n/(ln+1e-5);float rim=clamp(ln*30.,0.,1.);
  col+=vec3(.9,.95,1.)*pow(max(0.,dot(nn,vec2(-.6,.8))),3.)*rim*.45;
  col*=1.-.3*max(0.,dot(nn,vec2(.6,-.8)))*rim;
  col*=1.-.4*length(UV-.5);
  col+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+T)*43758.5453)-.5)*.035;
  gl_FragColor=vec4(col,1.);
}`;
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
function createRenderer() {
  const gl = cv.getContext('webgl', {antialias:false, alpha:false});
  if (!gl) return;
  function shader(type, text) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {console.warn('Rain shader:', gl.getShaderInfoLog(s)); return null;}
    return s;
  }
  const v = shader(gl.VERTEX_SHADER, VS), f = shader(gl.FRAGMENT_SHADER, FS);
  if (!v || !f) return;
  const p = gl.createProgram();
  gl.attachShader(p,v); gl.attachShader(p,f); gl.linkProgram(p);
  if (!gl.getProgramParameter(p,gl.LINK_STATUS)) return;
  gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const a = gl.getAttribLocation(p,'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const U = {};
  ['R','T','rain','fog','foc','dark','wipe','W','fl','th'].forEach(k => U[k] = gl.getUniformLocation(p,k));
  U.C = gl.getUniformLocation(p,'C[0]');
  U.Q = gl.getUniformLocation(p,'Q');
  U.Z = gl.getUniformLocation(p,'Z');
  const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([20,30,50,255]));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  function resize() {
    const d = Math.min(devicePixelRatio || 1,1.5);
    cv.width = Math.round(innerWidth*d); cv.height = Math.round(innerHeight*d);
    gl.viewport(0,0,cv.width,cv.height);
  }
  addEventListener('resize',resize); resize();
  return {gl,U};
}
const renderer = createRenderer();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const start = performance.now();
const trails = [], marks = new Float32Array(48);
const weather = {rain:.6, fog:.55, foc:.5, dark:1, th:0, wipe:0};
const NG = [
['Abu arang','#8c919d','#1a1b1f','#aeb2bd','#4b4e56',.55],
['Biru tua','#264b8f','#050b20','#3b66c0','#142c63',.7],
['Hijau tua','#2a6b49','#04130b','#3fa874','#13432d',.3],
['Merah tua','#8f2028','#170407','#d4454c','#5c101a',.75],
['Ungu tua','#5b378f','#0b0519','#8758d8','#32195f',.3],
['Toska tua','#1c767a','#031316','#34b3ae','#0d4650',.6],
['Cokelat tua','#74492f','#120905','#b57545','#40231a',.7],
['Indigo','#3f3eaa','#06061b','#6a69e0','#232370',.4],
['Biru baja','#546e88','#0b1118','#8fadc8','#304257',.65],
['Zaitun','#697732','#0e1109','#9aaa4c','#3b4419',.35],
['Anggur','#852660','#150310','#c74a86','#4d1139',.7],
['Hitam','#33363d','#000000','#5c616d','#14161a',.5]
];
const sceneNames = NG.map(r=>r[0]);
let custom2 = new URLSearchParams(location.search).get('embed') === 'cards';
try { custom2 ||= parent !== window && parent.location.hash === '#/custom-2'; } catch {}
if (custom2) {
  Object.assign(weather,{rain:0,fog:0,foc:1,dark:1,th:3,wipe:0});
  let themeIndex = NG.findIndex(row => row[0] === 'Hitam');
  const controls = document.createElement('details');
  controls.className = 'card rain-settings';
  controls.innerHTML = `<summary>Atur latar dan cuaca</summary><div class="card-b">
    <div class="rain-themes">${sceneNames.map((name,i)=>`<button type="button" data-scene="${i}" aria-pressed="${i===themeIndex}">${name}</button>`).join('')}</div>
    <label>Hujan <output id="weather-rain-value">Sedang</output><input type="range" data-weather="rain" min="0" max="100" value="60"></label>
    <label>Embun <output id="weather-fog-value">55%</output><input type="range" data-weather="fog" min="0" max="100" value="55"></label>
    <label>Fokus latar <output id="weather-foc-value">50%</output><input type="range" data-weather="foc" min="0" max="100" value="50"></label>
  </div>`;
  document.getElementById('app')?.append(controls);
  function applyTheme(index) {
    if (!Number.isInteger(index) || index < 0 || index >= NG.length) return;
    themeIndex = index;
    const palette = NG[themeIndex];
    const [,top,bottom,glow,middle,glowX] = palette;
    cv.parentElement.style.background = `radial-gradient(ellipse at ${glowX*100}% 5%, ${glow}66, transparent 65%), linear-gradient(25deg, ${bottom}, ${middle} 55%, ${top})`;
    if (!renderer || renderer.gl.isContextLost()) return;
    const {gl,U} = renderer;
    const colors = palette.slice(1,5).concat('#000000').flatMap(hex => [1,3,5].map(j => parseInt(hex.slice(j,j+2),16)/255));
    gl.uniform3fv(U.C,colors);
    gl.uniform4f(U.Q,6,0,palette[5],0);
    gl.uniform4f(U.Z,0,0,.95,0);
  }
  function sync() {
    document.documentElement.dataset.theme = weather.dark ? 'dark' : 'light';
    controls.querySelectorAll('[data-weather]').forEach(input => {
      const key = input.dataset.weather;
      input.value = Math.round(weather[key]*100);
      input.style.setProperty('--range-progress', input.value+'%');
      controls.querySelector('#weather-'+key+'-value').textContent = key === 'rain' ? (weather.rain < .25 ? 'Ringan' : weather.rain < .75 ? 'Sedang' : 'Lebat') : input.value+'%';
    });
    controls.querySelectorAll('[data-scene]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.scene) === themeIndex)));
  }
  controls.addEventListener('input', e => { if(e.target.dataset.weather) { weather[e.target.dataset.weather] = Number(e.target.value)/100; sync(); } });
  controls.addEventListener('click', e => {
    const button = e.target.closest('button'); if(!button) return;
    if(button.dataset.scene !== undefined) applyTheme(Number(button.dataset.scene));
    sync();
  });
  applyTheme(themeIndex);
  sync();
}
if (!renderer) {
  cv.style.visibility = 'hidden';
  return;
}
const {gl,U} = renderer;
cv.addEventListener('webglcontextlost', () => { cv.style.visibility = 'hidden'; });
addEventListener('pointermove', e => {
  if (reduced.matches) return;
  trails.push({x:e.clientX/innerWidth,y:1-e.clientY/innerHeight,t:performance.now()});
  if (trails.length > 16) trails.shift();
}, {passive:true});
function frame(now) {
  if (gl.isContextLost()) return;
  marks.fill(0);
  trails.forEach((m,i) => {marks[i*3]=m.x; marks[i*3+1]=m.y; marks[i*3+2]=Math.max(0,1-(now-m.t)/7000);});
  gl.uniform2f(U.R,cv.width,cv.height);
  gl.uniform1f(U.T,reduced.matches ? 40 : (now-start)/1000+40);
gl.uniform1f(U.rain,weather.rain); gl.uniform1f(U.fog,weather.fog); gl.uniform1f(U.foc,weather.foc);
   gl.uniform1f(U.dark,weather.dark); gl.uniform1f(U.wipe,weather.wipe); gl.uniform1f(U.fl,0); gl.uniform1f(U.th,weather.th);
  gl.uniform3fv(U.W,marks); gl.drawArrays(gl.TRIANGLES,0,3);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
