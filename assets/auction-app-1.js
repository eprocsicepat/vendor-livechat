
"use strict";
/* ==================================================================
   SiCepat Live Reverse Auction — front-end prototype (2 halaman)
   Semua aturan mengikuti BRD v4.0: lumpsum IDR Exclude PPN,
   bid harus < bid terakhir vendor sendiri, masking server-side,
   append-only history, audit evidence, lifecycle & report versioning.
   ================================================================== */

/* ---------------- utils ---------------- */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const set=(id,html)=>{const e=document.getElementById(id); if(e) e.innerHTML=html;};
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NF=new Intl.NumberFormat('id-ID');
const idr=n=>'Rp'+NF.format(Math.round(n||0));
const short=n=>{n=n||0;if(n>=1e12)return 'Rp'+(n/1e12).toFixed(2).replace('.',',')+' T';if(n>=1e9)return 'Rp'+(n/1e9).toFixed(2).replace('.',',')+' M';if(n>=1e6)return 'Rp'+(n/1e6).toFixed(1).replace('.',',')+' jt';return idr(n);};
const pct=(a,b)=>b?((a-b)/b*100):0;
const fmtPct=v=>(v>0?'+':'')+v.toFixed(2).replace('.',',')+'%';
const TF=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const DF=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'});
const tw=ts=>TF.format(new Date(ts)).replace(/\./g,':');
const dw=ts=>DF.format(new Date(ts));
const dtw=ts=>dw(ts)+' '+tw(ts);
const utc=ts=>new Date(ts).toISOString().replace('T',' ').slice(0,19)+' UTC';
const cdms=ms=>{ms=Math.max(0,ms);const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;
  return (h?h+':'+String(m).padStart(2,'0'):String(m).padStart(2,'0'))+':'+String(x).padStart(2,'0');};
const rand=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n;};
const pick=a=>a[rand(a.length)];
const SLUGC='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const makeSlug=(l=16)=>{const a=new Uint32Array(l);crypto.getRandomValues(a);let s='';for(const v of a)s+=SLUGC[v%SLUGC.length];return s;};
const tmpPass=(l=14)=>{const c='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';const a=new Uint32Array(l);crypto.getRandomValues(a);let s='';for(const v of a)s+=c[v%c.length];return s;};
const uid=p=>p+'-'+Date.now().toString(36).slice(-4).toUpperCase()+Math.random().toString(36).slice(2,5).toUpperCase();
const fnv=str=>{let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};
const clone=o=>JSON.parse(JSON.stringify(o));
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
const download=(name,content,mime)=>{const b=new Blob([content],{type:mime||'text/plain;charset=utf-8'});const u=URL.createObjectURL(b);
  const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);};
const csv=rows=>rows.map(r=>r.map(c=>{const s=String(c==null?'':c);return /[",;\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(';')).join('\n');
const uaShort=ua=>{const m=/(Chrome|Firefox|Safari|Edg)\/(\d+)/.exec(ua||'');const os=/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Mac/.test(ua)?'macOS':'Linux';
  return (m?(m[1]==='Edg'?'Edge':m[1])+' '+m[2]:'Browser')+' / '+os;};

const SERIES=['#FF2D3B','#2E7BFF','#C6F53A','#FFB020','#FF3DA6','#22D3EE','#8B5CF6','#35E08A'];
const DASH=['0','6 4','2 4','10 4','4 3 1 3','1 4','12 3 2 3','8 2'];
const STATUS={Draft:['draft','Draft'],Upcoming:['upcoming','Upcoming'],Live:['live','Live'],Paused:['paused','Paused'],Closed:['closed','Closed'],Cancelled:['cancelled','Cancelled']};
const chip=s=>`<span class="chip ${STATUS[s][0]}"><i></i>${STATUS[s][1]}</span>`;
const ICON={
  ok:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 6L9 17l-5-5"/></svg>',
  err:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  warn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/></svg>',
  info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg>',
  dl:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12M7 11l5 5 5-5M4 21h16"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 5v14M5 12h14"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
  pdf:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L20 8l-4-4L4 16z"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  key:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="14" r="4"/><path d="M11 11l9-9 2 2-2 2 2 2-3 3-2-2-2 2"/></svg>',
  sndOn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 8.5a5 5 0 010 7"/><path d="M19.5 6a8.5 8.5 0 010 12"/></svg>',
  sndOff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  refresh:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 10-2 6"/><path d="M20 4v7h-7"/></svg>',
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 4v6c0 4.5-3.4 7.4-8 8-4.6-.6-8-3.5-8-8V7z"/></svg>',
  bolt:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>'
};

/* ---------------- audio (synth, tied to visible events) ---------------- */
const Audio_={ctx:null,on:store.get('sce.sound',true),master:null,
  init(){if(this.ctx)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;this.ctx=new C();
    this.master=this.ctx.createGain();this.master.gain.value=.13;this.master.connect(this.ctx.destination);}catch(e){}},
  tone(f,d,type,vol,delay){if(!this.on||!this.ctx)return;const t=this.ctx.currentTime+(delay||0);
    const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,t);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol==null?.5:vol,t+.012);g.gain.exponentialRampToValueAtTime(.0008,t+d);
    o.connect(g);g.connect(this.master);o.start(t);o.stop(t+d+.03);},
  accept(){this.tone(660,.14,'triangle',.5);this.tone(990,.22,'triangle',.42,.08);},
  soft(){this.tone(420,.07,'sine',.16);},
  reject(){this.tone(180,.18,'square',.28);this.tone(120,.22,'square',.2,.06);},
  rank(){this.tone(520,.1,'sine',.3);this.tone(780,.14,'sine',.3,.07);this.tone(1040,.2,'sine',.26,.14);},
  extend(){[0,.11,.22].forEach((d,i)=>this.tone(880+i*110,.1,'triangle',.34,d));},
  pause(){this.tone(400,.16,'sine',.3);this.tone(260,.24,'sine',.26,.1);},
  close(){[523,659,784,1046].forEach((f,i)=>this.tone(f,.5,'sine',.24,i*.06));},
  tick(){this.tone(1400,.035,'sine',.16);},
  ui(){this.tone(700,.04,'sine',.12);}
};
document.addEventListener('pointerdown',()=>{Audio_.init();if(Audio_.ctx&&Audio_.ctx.state==='suspended')Audio_.ctx.resume();},{passive:true});
document.addEventListener('keydown',()=>{Audio_.init();if(Audio_.ctx&&Audio_.ctx.state==='suspended')Audio_.ctx.resume();});

/* ---------------- seed data ---------------- */
const PROC={name:'Andini Prasetyo',username:'procurement.andini',role:'Procurement',ip:'103.28.148.22',ua:navigator.userAgent};
const AUDITOR={name:'Bagas Wicaksono',username:'auditor.bagas',role:'Auditor',ip:'103.28.148.40',ua:navigator.userAgent};
const M=60000;

function seed(){
  const t=Date.now();
  const V=[
    ['100021','PT Karya Nusantara Logistik','vendor.100021','Rizal Hamdani','rizal.hamdani@karyanusantara.co.id','0811-2233-4455','114.125.44.18','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0.0.0 Safari/537.36',2462000000],
    ['100023','PT Sinar Abadi Teknika','vendor.100023','Maya Kusuma','maya.k@sinarabadi.co.id','0812-8899-1200','182.253.90.77','Mozilla/5.0 (Linux; Android 15; SM-S921B) Chrome/141.0.0.0 Mobile Safari/537.36',2478000000],
    ['100025','PT Global Mitra Sentosa','vendor.100025','Deniarto Wijaya','deniarto@gms.co.id','0813-7766-5511','103.94.12.205','Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Chrome/140.0.0.0 Safari/537.36',2556000000],
    ['100028','PT Cakra Data Andalan','vendor.100028','Sari Ramadhani','sari.r@cakradata.id','0857-1122-3344','36.85.221.14','Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1',2441000000],
    ['100031','PT Buana Teknologi Prima','vendor.100031','Anton Salim','anton.salim@buanatek.co.id','0821-4455-6677','125.164.7.90','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/141.0.0.0 Safari/537.36',2624000000],
    ['100034','PT Anugerah Rantai Pasok','vendor.100034','Fitri Handayani','fitri@anugerahrantai.co.id','0878-9900-1122','180.244.55.31','Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/141.0.0.0 Mobile Safari/537.36',2512000000],
    ['100037','PT Delta Kargo Sejahtera','vendor.100037','Hendra Gunawan','hendra@deltakargo.co.id','0811-9090-7788','112.215.66.4','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0.0.0 Safari/537.36',0],
    ['100040','PT Mitra Ekspres Andalan','vendor.100040','Lina Marlina','lina@mitraekspres.co.id','0899-3344-2211','202.152.44.19','Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0',0]
  ].map((v,i)=>({code:v[0],name:v[1],username:v[2],pic:v[3],email:v[4],phone:v[5],ip:v[6],ua:v[7],floor:v[8],
    status:i===7?'Suspended':'Aktif',mustChange:false,createdAt:t-86400000*(9-i),lastLogin:t-(20+i)*M}));

  const rfqs=[
    {id:'RFQ1',number:'RFQ/SCE/XI/2026/0472',date:t-3*86400000,pr:'PR/IT-OPS/2026/1187',pic:PROC.name,
     title:'Pengadaan 300 Unit Handheld Scanner Android + Docking Station',
     desc:'Handheld scanner Android 11+, IP65, 2D imager long-range, baterai hot-swap 6000 mAh, docking 4-slot, MDM siap pakai, termasuk instalasi & pelatihan operator di 2 site.',
     qty:'300 unit + 75 docking station',delivery:'Gudang Sortir Cikarang & Marunda — paling lambat 15 Januari 2027',
     payment:'NET 45 hari setelah BAST & invoice lengkap',warranty:'Garansi onsite 24 bulan, SLA replacement 3×24 jam, spare unit 2%',
     att:[{n:'Spesifikasi-Teknis-Scanner-v2.pdf',s:'1,8 MB'},{n:'Form-Harga-Lumpsum.xlsx',s:'246 KB'},{n:'Draft-Klausul-SLA.docx',s:'312 KB'}],
     version:2,revisions:[
       {v:1,ts:t-3*86400000,editor:PROC.name,reason:'Penerbitan RFQ awal',changes:'Dokumen RFQ awal diterbitkan ke 6 vendor peserta.',material:false},
       {v:2,ts:t-12*M,editor:PROC.name,reason:'Penambahan kuantitas & pergeseran jadwal kirim',changes:'Quantity 280 → 300 unit; docking 70 → 75 unit; delivery 10 Jan → 15 Jan 2027. Dasar harga berubah material.',material:true}
     ]},
    {id:'RFQ2',number:'RFQ/SCE/X/2026/0455',date:t-9*86400000,pr:'PR/GA/2026/0902',pic:PROC.name,
     title:'Pengadaan 12.000 Set Seragam Kurir (Kemeja + Celana) 2027',
     desc:'Seragam kurir bahan american drill, bordir logo, ukuran S–3XL, packing per nama.',
     qty:'12.000 set',delivery:'Gudang Cakung — 20 Desember 2026',payment:'NET 30 hari',warranty:'Retur cacat produksi 60 hari',
     att:[{n:'Size-Chart-Seragam.pdf',s:'880 KB'}],version:1,
     revisions:[{v:1,ts:t-9*86400000,editor:PROC.name,reason:'Penerbitan RFQ awal',changes:'RFQ awal.',material:false}]},
    {id:'RFQ3',number:'RFQ/SCE/XI/2026/0489',date:t-2*86400000,pr:'PR/FLEET/2026/1204',pic:PROC.name,
     title:'Sewa 40 Unit Truk Wingbox 20 CBM — Line Haul Jawa (12 Bulan)',
     desc:'Sewa truk wingbox termasuk driver, maintenance, asuransi, dan telematika GPS.',
     qty:'40 unit × 12 bulan',delivery:'Pool Cikarang, Marunda, Semarang, Surabaya — 1 Feb 2027',payment:'NET 30 hari bulanan',warranty:'SLA ketersediaan unit 97%/bulan',
     att:[{n:'Rute-Line-Haul.xlsx',s:'410 KB'}],version:1,
     revisions:[{v:1,ts:t-2*86400000,editor:PROC.name,reason:'Penerbitan RFQ awal',changes:'RFQ awal.',material:false}]},
    {id:'RFQ4',number:'RFQ/SCE/XI/2026/0496',date:t-86400000,pr:'PR/GA/2026/1211',pic:PROC.name,
     title:'Jasa Keamanan Gudang Marunda 2027 (24 Titik Jaga)',
     desc:'Penyediaan tenaga keamanan bersertifikat Gada Pratama, 3 shift, termasuk peralatan patroli.',
     qty:'24 titik jaga × 12 bulan',delivery:'Gudang Marunda — 1 Jan 2027',payment:'NET 30 hari',warranty:'SLA kehadiran 99%',
     att:[],version:1,revisions:[{v:1,ts:t-86400000,editor:PROC.name,reason:'Penerbitan RFQ awal',changes:'RFQ awal.',material:false}]}
  ];

  const auctions=[
    {id:'A1',code:'AUC-2026-0472',slug:makeSlug(),title:rfqs[0].title,rfqId:'RFQ1',pic:PROC.name,status:'Live',
     startMode:'Manual',scheduledAt:null,startTime:t-18*M,endTime:t+6*M+40000,duration:30*M,closeMethod:'auto',
     ext:{window:120,duration:120,max:3,used:0},participants:['100028','100021','100023','100034','100025','100031'],
     acks:{'100021':2,'100023':2,'100025':2,'100028':2,'100031':2,'100034':2},pausedRemaining:0,pauseReason:'',cancelReason:'',
     sessions:[{n:1,start:t-18*M,end:null,reason:'Manual start oleh Procurement'}],createdAt:t-2*86400000},
    {id:'A2',code:'AUC-2026-0455',slug:makeSlug(),title:rfqs[1].title,rfqId:'RFQ2',pic:PROC.name,status:'Closed',
     startMode:'Scheduled',scheduledAt:t-86400000-45*M,startTime:t-86400000-45*M,endTime:t-86400000,duration:45*M,closeMethod:'auto',
     ext:{window:120,duration:120,max:3,used:1},participants:['100034','100021','100023','100025'],
     acks:{'100021':1,'100023':1,'100025':1,'100034':1},pausedRemaining:0,pauseReason:'',cancelReason:'',
     sessions:[{n:1,start:t-86400000-45*M,end:t-86400000,reason:'Scheduled start'}],createdAt:t-8*86400000},
    {id:'A3',code:'AUC-2026-0489',slug:makeSlug(),title:rfqs[2].title,rfqId:'RFQ3',pic:PROC.name,status:'Upcoming',
     startMode:'Scheduled',scheduledAt:t+86400000,duration:45*M,startTime:null,endTime:null,closeMethod:'auto',
     ext:{window:180,duration:120,max:2,used:0},participants:['100021','100025','100028','100031'],acks:{},
     pausedRemaining:0,pauseReason:'',cancelReason:'',sessions:[],createdAt:t-2*86400000},
    {id:'A4',code:'AUC-2026-0496',slug:makeSlug(),title:rfqs[3].title,rfqId:'RFQ4',pic:PROC.name,status:'Draft',
     startMode:'Manual',scheduledAt:null,duration:30*M,startTime:null,endTime:null,closeMethod:'hard',
     ext:{window:120,duration:120,max:3,used:0},participants:['100034','100037'],acks:{},
     pausedRemaining:0,pauseReason:'',cancelReason:'',sessions:[],createdAt:t-86400000}
  ];

  const st={rev:1,seq:0,attSeq:0,vendors:V,deleted:[],rfqs,auctions,bids:[],attempts:[],events:[],extensions:[],audit:[],reports:[],batches:[],idem:{}};

  const A1B=[[-17.2,'100025',2720000000],[-16.6,'100023',2690000000],[-16.0,'100031',2780000000],[-15.3,'100021',2655000000],
    [-14.7,'100034',2675000000],[-14.0,'100028',2610000000],[-13.1,'100023',2612000000],[-12.4,'100025',2640000000],
    [-9.8,'100021',2588000000],[-9.1,'100028',2566000000],[-8.2,'100034',2631000000],[-7.4,'100023',2548000000],
    [-6.1,'100031',2705000000],[-4.6,'100021',2530000000],[-3.2,'100028',2505000000],[-1.4,'100034',2596000000]];
  const day=t-86400000;
  const A2B=[[-44,'100023',498000000],[-41,'100021',492000000],[-38,'100025',505000000],[-34,'100034',489000000],
    [-28,'100023',476000000],[-22,'100021',468000000],[-16,'100025',481000000],[-9,'100034',452500000],[-3,'100021',459500000]];
  const mk=(auc,arr,base)=>arr.forEach(([min,code,price])=>{
    const v=V.find(x=>x.code===code);st.seq++;
    st.bids.push({id:'BID-'+auc.code.slice(-4)+'-'+String(st.seq).padStart(4,'0'),seq:st.seq,auctionId:auc.id,session:1,
      vendorCode:code,vendorName:v.name,username:v.username,price,ts:base+min*M,ip:v.ip,ua:v.ua,idem:uid('IDEM')});
  });
  mk(auctions[0],A1B,t); mk(auctions[1],A2B,day);
  const mkAtt=(auc,min,code,price,reason)=>{const v=V.find(x=>x.code===code);st.attSeq++;
    st.attempts.push({id:'ATT-'+String(st.attSeq).padStart(4,'0'),auctionId:auc.id,vendorCode:code,vendorName:v.name,username:v.username,
      price,ts:(auc.id==='A1'?t:day)+min*M,reason,ip:v.ip,ua:v.ua});};
  mkAtt(auctions[0],-11.5,'100034',2675000000,'Auction berstatus Paused — RFQ Revision v2. Submit ditolak oleh server.');
  mkAtt(auctions[0],-5.5,'100025',2640000000,'Nominal harus lebih rendah minimal Rp1 dari harga terakhir Anda (Rp2.640.000.000).');
  mkAtt(auctions[0],-2.1,'100031',2720000000,'Nominal harus lebih rendah minimal Rp1 dari harga terakhir Anda (Rp2.705.000.000).');

  const ev=(auc,type,minsAgo,detail,actor)=>st.events.push({id:uid('EV'),auctionId:auc,ts:(auc==='A2'?day:t)+minsAgo*M,type,detail,actor:actor||PROC.name});
  ev('A1',-18*0+(-18),'Auction Started','Manual start oleh Procurement. Durasi 30 menit, Auto Extension aktif (3×120s).');
  st.events.length=0;
  ev('A1','Auction Published',-120,'Auction dipublikasikan ke 6 vendor peserta. Shared random URL diterbitkan.');
  ev('A1','Auction Started',-18,'Manual start. Server menetapkan end time. Basis: Lumpsum IDR Exclude PPN.');
  ev('A1','RFQ Revision',-12,'RFQ v2 — quantity 280 → 300 unit (material). Auction otomatis Paused.');
  ev('A1','Auction Paused',-12,'Paused – RFQ Revision v2. Countdown dibekukan pada 18:20.');
  ev('A1','Auction Resumed',-10.3,'Seluruh 6 vendor telah acknowledge v2. Countdown dilanjutkan.');
  ev('A1','Bid Accepted',-1.4,'Bid terakhir diterima — ranking diperbarui.','vendor.100034');
  ev('A2','Auction Closed',0,'Hard stop setelah 1× auto extension. Final ranking terkunci.');
  ev('A2','Report Generated',2,'Final Auction Report v1 dibuat otomatis setelah Closed.');

  st.reports.push({id:'RPT/SCE/2026/0001',version:1,auctionId:'A2',scope:'full',generatedAt:day+2*M,generatedBy:PROC.name,
    checksum:fnv('A2'+day),data:null});

  /* audit trail seeded from actual records */
  const push=(ts,type,actor,role,vcode,ip,ua,detail,price,status,reason)=>{
    const prev=st.audit.length?st.audit[st.audit.length-1].hash:'GENESIS';
    const core={id:'AUD-'+String(st.audit.length+1).padStart(5,'0'),ts,type,actor,role,vendorCode:vcode||'',ip,ua,detail,price:price||null,status:status||'',reason:reason||''};
    st.audit.push(Object.assign(core,{prevHash:prev,hash:fnv(prev+JSON.stringify(core))}));
  };
  push(t-9*86400000,'VENDOR_IMPORT',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'Batch IMP-001: 8 vendor divalidasi & dibuat (8 sukses, 0 gagal).','','Accepted','');
  V.forEach(v=>push(v.createdAt,'ACCOUNT_CREATED',PROC.name,'Procurement',v.code,'103.28.148.22',PROC.ua,'Temporary password diterbitkan (hash disimpan, plaintext tidak dicatat).','','Accepted',''));
  push(auctions[0].startTime-2*M,'AUCTION_PUBLISHED',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'AUC-2026-0472 dipublikasikan; slug acak 16 karakter.','','Accepted','');
  push(auctions[0].startTime,'AUCTION_STARTED',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'Manual start; end time ditetapkan server.','','Accepted','');
  st.bids.filter(b=>b.auctionId==='A1').sort((a,b)=>a.ts-b.ts).forEach(b=>{
    push(b.ts,'BID_SUBMIT',b.username,'Vendor',b.vendorCode,b.ip,b.ua,'Bid '+b.id+' · seq #'+b.seq+' · Lumpsum Exclude PPN',b.price,'Accepted','');
  });
  push(t-12*M,'RFQ_REVISED',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'RFQ/SCE/XI/2026/0472 → v2 (material). Auction auto-pause.','','Accepted','');
  st.attempts.sort((a,b)=>a.ts-b.ts).forEach(a=>push(a.ts,'BID_SUBMIT',a.username,'Vendor',a.vendorCode,a.ip,a.ua,'Attempt '+a.id,a.price,'Rejected',a.reason));
  ['100021','100023','100025','100028','100031','100034'].forEach((c,i)=>{const v=V.find(x=>x.code===c);
    push(t-(11.6-i*.18)*M,'RFQ_ACKNOWLEDGED',v.username,'Vendor',c,v.ip,v.ua,'Acknowledge RFQ v2 sebelum bidding dilanjutkan.','','Accepted','');});
  push(t-10.3*M,'AUCTION_RESUMED',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'Resume setelah 6/6 vendor acknowledge.','','Accepted','');
  push(day+2*M,'REPORT_GENERATED',PROC.name,'Procurement','','103.28.148.22',PROC.ua,'RPT/SCE/2026/0001 v1 untuk AUC-2026-0455.','','Accepted','');
  st.audit.sort((a,b)=>a.ts-b.ts);
  st.audit.forEach((e,i)=>{e.id='AUD-'+String(i+1).padStart(5,'0');});
  rechain(st);
  st.reports[0].data=snapshot(st,'A2');
  st.reports[0].checksum=fnv(JSON.stringify(st.reports[0].data));
  return st;
}
function rechain(st){let prev='GENESIS';st.audit.forEach(e=>{const core={id:e.id,ts:e.ts,type:e.type,actor:e.actor,role:e.role,vendorCode:e.vendorCode,ip:e.ip,ua:e.ua,detail:e.detail,price:e.price,status:e.status,reason:e.reason};
  e.prevHash=prev;e.hash=fnv(prev+JSON.stringify(core));prev=e.hash;});}

/* ---------------- state / ui ---------------- */
let S=seed();
const UI={
  page:(location.hash.replace('#','')==='vendor')?'vendor':'proc',
  tab:'ops',aucId:'A1',vAucId:'A1',vCode:'100021',
  bidInput:'',pending:false,receipt:null,rankChanged:0,prevRank:{},deltas:{},
  venQ:'',venStatus:'all',venSort:'code',venSel:new Set(),viewId:'all',
  aucQ:'',aucStatus:'all',aucSort:'created',
  audQ:'',audType:'all',audStatus:'all',
  simOn:true,activity:52,latency:420,anonPreview:false,
  views:store.get('sce.views',[{id:'all',name:'Semua vendor',q:'',status:'all',sort:'code'},
    {id:'active',name:'Aktif & peserta',q:'',status:'Aktif',sort:'name'},
    {id:'reset',name:'Perlu ganti password',q:'',status:'must',sort:'code'}]),
  decisions:store.get('sce.decisions',{}),
  session:{start:Date.now(),last:Date.now()},
  locked:false,lockMsg:'',dragCode:null,nextBot:Date.now()+6000,botAck:{},
  chartPts:[],reportOpen:null,reportScope:'full'
};
const TAB_ID=uid('TAB');
let isLeader=true;

/* ---------------- broadcast (simulasi WebSocket lintas tab) ---------------- */
let BC=null;
try{BC=new BroadcastChannel('sicepat-auction-v4');}catch(e){BC=null;}
if(BC){
  BC.onmessage=ev=>{const m=ev.data;
    if(m.t==='hello'&&isLeader){BC.postMessage({t:'sync',to:m.from,state:S});}
    else if(m.t==='sync'&&m.to===TAB_ID&&m.state.rev>=S.rev){S=m.state;render();}
    else if(m.t==='state'&&m.from!==TAB_ID&&m.state.rev>S.rev){S=m.state;render();}
  };
  BC.postMessage({t:'hello',from:TAB_ID});
}
const broadcast=()=>{S.rev++;if(BC)BC.postMessage({t:'state',from:TAB_ID,state:S});};
function claimLeader(){
  const l=store.get('sce.leader',null),n=Date.now();
  if(!l||l.id===TAB_ID||n-l.ts>2600){store.set('sce.leader',{id:TAB_ID,ts:n});isLeader=true;}
  else isLeader=false;
}

/* ---------------- derived helpers ---------------- */
const auc=id=>S.auctions.find(a=>a.id===(id||UI.aucId));
const rfqOf=a=>S.rfqs.find(r=>r.id===a.rfqId);
const vendor=c=>S.vendors.find(v=>v.code===c)||S.deleted.find(v=>v.code===c)||null;
const vName=c=>{const v=vendor(c);if(v)return v.name;const b=S.bids.find(x=>x.vendorCode===c);return b?b.vendorName:c;};
const activeAuc=()=>auc(UI.aucId)||S.auctions[0];
const myAuc=()=>auc(UI.vAucId)||S.auctions[0];
const bidsOf=(id,code)=>S.bids.filter(b=>b.auctionId===id&&(!code||b.vendorCode===code)).sort((a,b)=>a.seq-b.seq);
const lastBid=(id,code)=>{const b=bidsOf(id,code);return b.length?b[b.length-1]:null;};
const firstBid=(id,code)=>{const b=bidsOf(id,code);return b.length?b[0]:null;};
function ranking(id){
  const a=auc(id),last=new Map();
  bidsOf(id).forEach(b=>last.set(b.vendorCode,b));
  const arr=Array.from(last.values()).sort((x,y)=>x.price-y.price||x.seq-y.seq)
    .map((b,i)=>({rank:i+1,code:b.vendorCode,name:vName(b.vendorCode),price:b.price,seq:b.seq,ts:b.ts,count:bidsOf(id,b.vendorCode).length}));
  (a?a.participants:[]).forEach(c=>{if(!last.has(c))arr.push({rank:null,code:c,name:vName(c),price:null,seq:0,ts:null,count:0});});
  return arr;
}
function remaining(a){if(!a)return 0;
  if(a.status==='Live')return Math.max(0,a.endTime-Date.now());
  if(a.status==='Paused')return a.pausedRemaining;
  if(a.status==='Upcoming')return Math.max(0,(a.scheduledAt||Date.now())-Date.now());
  return 0;}
const ackPending=(a,code)=>a&&rfqOf(a)&&((a.acks||{})[code]||0)<rfqOf(a).version;
function snapshot(st,id){
  const a=st.auctions.find(x=>x.id===id),r=st.rfqs.find(x=>x.id===a.rfqId);
  const bids=st.bids.filter(b=>b.auctionId===id).sort((x,y)=>x.seq-y.seq);
  const last=new Map();bids.forEach(b=>last.set(b.vendorCode,b));
  const rank=Array.from(last.values()).sort((x,y)=>x.price-y.price||x.seq-y.seq).map((b,i)=>({rank:i+1,code:b.vendorCode,name:b.vendorName,price:b.price,ts:b.ts,seq:b.seq}));
  return {auction:clone(a),rfq:clone(r),
    participants:a.participants.map(c=>{const vb=bids.filter(b=>b.vendorCode===c);
      return {code:c,name:(st.vendors.find(v=>v.code===c)||{name:vb[0]?vb[0].vendorName:c}).name,
        status:vb.length?'Menawar':'Tidak menawar',count:vb.length,first:vb[0]?vb[0].ts:null,last:vb.length?vb[vb.length-1].ts:null,
        ack:(a.acks||{})[c]||0};}),
    ranking:rank,bids:clone(bids),attempts:clone(st.attempts.filter(x=>x.auctionId===id)),
    events:clone(st.events.filter(x=>x.auctionId===id).sort((x,y)=>x.ts-y.ts)),
    extensions:clone(st.extensions.filter(x=>x.auctionId===id)),
    evidence:clone(st.audit.filter(e=>e.detail&&e.detail.includes(a.code.slice(-4))||e.vendorCode&&a.participants.includes(e.vendorCode)))};
}

/* ---------------- audit ---------------- */
function logAudit(type,o){
  o=o||{};const prev=S.audit.length?S.audit[S.audit.length-1].hash:'GENESIS';
  const actor=o.actor||PROC.name;const v=o.vendorCode?vendor(o.vendorCode):null;
  const core={id:'AUD-'+String(S.audit.length+1).padStart(5,'0'),ts:Date.now(),type,actor,role:o.role||(v?'Vendor':'Procurement'),
    vendorCode:o.vendorCode||'',ip:o.ip||(v?v.ip:PROC.ip),ua:o.ua||(v?v.ua:PROC.ua),detail:o.detail||'',
    price:o.price==null?null:o.price,status:o.status||'',reason:o.reason||''};
  const e=Object.assign(core,{prevHash:prev,hash:fnv(prev+JSON.stringify(core))});
  S.audit.push(e);return e;
}
function logEvent(auctionId,type,detail,actor){S.events.push({id:uid('EV'),auctionId,ts:Date.now(),type,detail,actor:actor||PROC.name});}

/* ---------------- server ops ---------------- */
function commit(fn){const r=fn();broadcast();render();return r;}
function vendorPayload(id,code){
  const a=auc(id),r=rfqOf(a),rk=ranking(id),me=rk.find(x=>x.code===code)||{rank:null,price:null,count:0};
  const fb=firstBid(id,code);
  return {
    auction:{code:a.code,title:a.title,status:a.status,rfqVersion:r.version,ackRequired:ackPending(a,code),
      serverTime:utc(Date.now()),endTime:a.endTime?utc(a.endTime):null,remainingMs:remaining(a),
      currency:'IDR',basis:'Lumpsum · Exclude PPN',participantCount:a.participants.length,closeMethod:a.closeMethod},
    me:{vendorCode:code,vendorName:vName(code),rank:me.rank,lastPrice:me.price,firstPrice:fb?fb.price:null,acceptedBids:me.count},
    ranking:rk.map(x=>({rank:x.rank,vendorCode:x.code,vendorName:x.code===code?x.name:'xxxx',price:x.code===code?x.price:'xxxx',isMe:x.code===code})),
    myHistory:bidsOf(id,code).slice(-30).map(b=>({bidId:b.id,seq:b.seq,price:b.price,ts:utc(b.ts),status:'Accepted'}))
      .concat(S.attempts.filter(x=>x.auctionId===id&&x.vendorCode===code).map(x=>({attemptId:x.id,price:x.price,ts:utc(x.ts),status:'Rejected',reason:x.reason})))
      .sort((p,q)=>p.ts<q.ts?1:-1)
  };
}
function payloadLeaks(p,id,code){
  const s=JSON.stringify(p),leaks=[];
  ranking(id).forEach(r=>{if(r.code!==code&&r.price!=null){if(s.includes(r.name))leaks.push('nama '+r.code);if(s.includes(String(r.price)))leaks.push('harga '+r.code);}});
  return leaks;
}
function validateBid(a,code,price){
  if(!a)return 'Auction tidak ditemukan.';
  if(!a.participants.includes(code))return 'Anda bukan peserta auction ini (participant authorization ditolak).';
  if(a.status==='Paused')return 'Auction sedang Paused'+(a.pauseReason?' — '+a.pauseReason:'')+'. Submit ditolak oleh server.';
  if(a.status==='Upcoming'||a.status==='Draft')return 'Auction belum Live. Submit ditolak oleh server.';
  if(a.status==='Closed')return 'Auction sudah Closed. Bid baru ditolak (hard close).';
  if(a.status==='Cancelled')return 'Auction dibatalkan. Bid tidak dapat diterima.';
  if(ackPending(a,code))return 'Anda wajib acknowledge RFQ v'+rfqOf(a).version+' sebelum bidding dilanjutkan.';
  if(a.closeMethod==='hard'&&Date.now()>a.endTime)return 'Waktu server telah melewati end time. Bid ditolak (hard close).';
  if(!Number.isFinite(price)||price<=0||Math.floor(price)!==price)return 'Nominal harus bilangan bulat positif (IDR, Exclude PPN).';
  const lb=lastBid(a.id,code);
  if(lb&&price>=lb.price)return 'Nominal harus lebih rendah minimal Rp1 dari harga terakhir Anda ('+idr(lb.price)+').';
  return null;
}
function commitBid(a,code,price,idem,opts){
  opts=opts||{};
  if(idem&&S.idem[idem])return {ok:true,bid:S.bids.find(b=>b.id===S.idem[idem]),duplicate:true};
  const reason=validateBid(a,code,price);
  const v=vendor(code);
  if(reason){
    S.attSeq++;
    const at={id:'ATT-'+String(S.attSeq).padStart(4,'0'),auctionId:a.id,vendorCode:code,vendorName:vName(code),
      username:v?v.username:code,price,ts:Date.now(),reason,ip:v?v.ip:PROC.ip,ua:v?v.ua:PROC.ua};
    S.attempts.push(at);
    logAudit('BID_SUBMIT',{vendorCode:code,actor:v?v.username:code,detail:'Attempt '+at.id+' ditolak server.',price,status:'Rejected',reason});
    return {ok:false,reason,attempt:at};
  }
  const before={};ranking(a.id).forEach(r=>before[r.code]=r.rank);
  S.seq++;
  const b={id:'BID-'+a.code.slice(-4)+'-'+String(S.seq).padStart(4,'0'),seq:S.seq,auctionId:a.id,session:a.sessions.length||1,
    vendorCode:code,vendorName:vName(code),username:v?v.username:code,price,ts:Date.now(),ip:v?v.ip:PROC.ip,ua:v?v.ua:PROC.ua,idem:idem||uid('IDEM')};
  S.bids.push(b);if(idem)S.idem[idem]=b.id;
  logAudit('BID_SUBMIT',{vendorCode:code,actor:b.username,detail:'Bid '+b.id+' · seq #'+b.seq+' · commit D1 berhasil · Lumpsum Exclude PPN',price,status:'Accepted'});
  logEvent(a.id,'Bid Accepted',vName(code)+' menawar '+idr(price)+' (seq #'+b.seq+').',b.username);
  const after={};ranking(a.id).forEach(r=>after[r.code]=r.rank);
  UI.deltas={};Object.keys(after).forEach(c=>{if(before[c]&&after[c]&&before[c]!==after[c])UI.deltas[c]={d:before[c]-after[c],ts:Date.now()};});
  /* auto extension */
  if(a.status==='Live'&&a.closeMethod==='auto'&&a.ext.used<a.ext.max){
    const rem=a.endTime-Date.now();
    if(rem<=a.ext.window*1000&&rem>-1000){
      const prev=a.endTime;a.endTime=prev+a.ext.duration*1000;a.ext.used++;
      const ex={id:uid('EXT'),auctionId:a.id,seq:a.ext.used,bidId:b.id,prevEnd:prev,newEnd:a.endTime,ts:Date.now()};
      S.extensions.push(ex);
      logEvent(a.id,'Auto Extension','Extension #'+ex.seq+' dipicu Bid '+b.id+' · +'+a.ext.duration+'s · end '+tw(prev)+' → '+tw(a.endTime)+'.','system');
      logAudit('AUCTION_EXTENDED',{actor:'system',role:'Procurement',detail:'Auto extension #'+ex.seq+' dipicu '+b.id+'; prev '+utc(prev)+' → new '+utc(a.endTime),status:'Accepted'});
      if(!opts.silent){Audio_.extend();toast('warn','Auto Extension #'+ex.seq,'Bid di trigger window '+a.ext.window+'s. Countdown +'+a.ext.duration+'s → '+tw(a.endTime)+'.');}
    }
  }
  return {ok:true,bid:b};
}
function submitBidAsync(code,price,idem){
  return new Promise(res=>{setTimeout(()=>{const a=myAuc();const r=commitBid(a,code,price,idem);broadcast();render();res(r);},UI.latency+rand(180));});
}
function doPause(a,reason,auto){
  if(a.status!=='Live')return;
  a.pausedRemaining=Math.max(0,a.endTime-Date.now());a.status='Paused';a.pauseReason=reason;
  logEvent(a.id,'Auction Paused',reason+' · countdown dibekukan pada '+cdms(a.pausedRemaining)+'.',auto?'system':PROC.name);
  logAudit('AUCTION_PAUSED',{actor:auto?'system':PROC.name,detail:reason,status:'Accepted'});
  Audio_.pause();if(!auto)toast('warn','Auction di-pause',reason+' Countdown dibekukan; seluruh submit ditolak.');
}
function doResume(a){
  if(a.status!=='Paused')return;
  a.endTime=Date.now()+a.pausedRemaining;a.status='Live';a.pausedRemaining=0;
  const pend=a.participants.filter(c=>ackPending(a,c)).length;
  logEvent(a.id,'Auction Resumed','Countdown dilanjutkan dari '+cdms(a.endTime-Date.now())+'. '+(pend?pend+' vendor belum acknowledge.':'Semua vendor telah acknowledge.'));
  logAudit('AUCTION_RESUMED',{detail:'Resume; sisa waktu '+cdms(a.endTime-Date.now()),status:'Accepted'});
  a.pauseReason='';toast('ok','Auction kembali Live',pend?pend+' vendor belum acknowledge dan tetap tidak bisa submit.':'Countdown dilanjutkan.');
}
function doStart(a){
  a.startTime=Date.now();a.endTime=Date.now()+a.duration;a.status='Live';a.ext.used=0;
  a.sessions.push({n:a.sessions.length+1,start:a.startTime,end:null,reason:'Manual start oleh Procurement'});
  a.participants.forEach(c=>{if(!a.acks[c])a.acks[c]=rfqOf(a).version;});
  logEvent(a.id,'Auction Started','Manual start. End time '+dtw(a.endTime)+'.');
  logAudit('AUCTION_STARTED',{detail:'Manual start '+a.code+'; end '+utc(a.endTime),status:'Accepted'});
  Audio_.rank();toast('ok','Auction Live','Server menetapkan end time '+tw(a.endTime)+' WIB.');
}
function doClose(a,auto){
  if(a.status!=='Live'&&a.status!=='Paused')return;
  a.status='Closed';a.endTime=a.endTime||Date.now();
  if(a.sessions.length)a.sessions[a.sessions.length-1].end=Date.now();
  logEvent(a.id,'Auction Closed',(auto?'Hard stop oleh server. ':'Ditutup manual oleh Procurement. ')+'Final ranking terkunci.');
  logAudit('AUCTION_CLOSED',{actor:auto?'system':PROC.name,detail:'Closed; final ranking terkunci.',status:'Accepted'});
  genReport(a.id,'full',auto?'system':PROC.name,true);
  Audio_.close();toast('info','Auction Closed','Final Auction Report dibuat otomatis. Ranking #1 bukan penetapan pemenang.');
}
function doCancel(a,reason){
  a.status='Cancelled';a.cancelReason=reason;
  if(a.sessions.length)a.sessions[a.sessions.length-1].end=Date.now();
  logEvent(a.id,'Auction Cancelled','Alasan: '+reason);
  logAudit('AUCTION_CANCELLED',{detail:'Cancel: '+reason,status:'Accepted'});
  toast('warn','Auction dibatalkan','Vendor peserta diberi notifikasi. Seluruh history tetap tersimpan.');
}
function doReopen(a,reason,mins){
  a.status='Live';a.startTime=Date.now();a.endTime=Date.now()+mins*M;a.duration=mins*M;a.ext.used=0;a.pausedRemaining=0;a.pauseReason='';
  a.sessions.push({n:a.sessions.length+1,start:a.startTime,end:null,reason:'Reopen: '+reason});
  logEvent(a.id,'Auction Reopened','Sesi #'+a.sessions.length+' · alasan: '+reason+' · durasi '+mins+' menit. Bid lama dipertahankan.');
  logAudit('AUCTION_REOPENED',{detail:'Reopen sesi #'+a.sessions.length+': '+reason,status:'Accepted'});
  Audio_.rank();toast('ok','Auction di-reopen','Sesi lanjutan #'+a.sessions.length+' berjalan '+mins+' menit. Report lama tidak di-overwrite.');
}
function reviseRFQ(a,data){
  const r=rfqOf(a);r.version++;
  if(data.qty)r.qty=data.qty;if(data.delivery)r.delivery=data.delivery;if(data.desc)r.desc=data.desc;
  r.revisions.push({v:r.version,ts:Date.now(),editor:PROC.name,reason:data.reason,changes:data.changes,material:data.material});
  logEvent(a.id,'RFQ Revision','RFQ '+r.number+' → v'+r.version+(data.material?' (material)':'')+'. '+data.reason);
  logAudit('RFQ_REVISED',{detail:'v'+r.version+' · '+data.reason+(data.material?' · MATERIAL':''),status:'Accepted'});
  if(a.status==='Live'){
    doPause(a,'RFQ Revision v'+r.version,true);
    a.acks={};a.participants.forEach(c=>{if(c!==UI.vCode)UI.botAck[c]=Date.now()+4000+rand(9000);});
    toast('mag','Auction auto-pause','Revisi RFQ v'+r.version+' bersifat '+(data.material?'material':'non-material')+'. Semua peserta wajib acknowledge.',null,'mag');
  }else{a.acks={};toast('info','RFQ direvisi','Versi v'+r.version+' tersimpan. Peserta wajib acknowledge sebelum bidding.');}
  if(data.material)toast('warn','Perlu kebijakan bid lama','Revisi material terdeteksi. Tetapkan perlakuan bid lama di tab Pertanyaan Terbuka (Q1).');
}
function genReport(id,scope,by,silent){
  const a=auc(id);const ver=S.reports.filter(r=>r.auctionId===id&&r.scope===scope).length+1;
  const data=snapshot(S,id);
  const rep={id:'RPT/SCE/2026/'+String(S.reports.length+1).padStart(4,'0'),version:ver,auctionId:id,scope,
    generatedAt:Date.now(),generatedBy:by||PROC.name,checksum:fnv(JSON.stringify(data)),data};
  S.reports.push(rep);
  logEvent(id,'Report Generated',rep.id+' v'+ver+' ('+(scope==='full'?'Procurement/Auditor':'Vendor masked')+').',by||PROC.name);
  logAudit('REPORT_GENERATED',{actor:by||PROC.name,detail:rep.id+' v'+ver+' scope '+scope+' · checksum '+rep.checksum,status:'Accepted'});
  if(!silent)toast('ok','Report dibuat',rep.id+' v'+ver+' siap diunduh.');
  return rep;
}

/* ---------------- toast / modal / drawer ---------------- */
let toastN=0;
function toast(kind,title,msg,action,ttl){
  const root=$('#toastRoot');const id='t'+(++toastN);const life=ttl||(action?9000:5200);
  const el=document.createElement('div');el.className='toast '+kind;el.id=id;
  el.innerHTML=`<div class="ic">${ICON[kind==='ok'?'ok':kind==='err'?'err':kind==='warn'?'warn':'info']}</div>
    <div class="grow"><b>${esc(title)}</b>${msg?`<p>${esc(msg)}</p>`:''}
    ${action?`<button class="btn xs b" style="margin-top:8px" data-act="toast-undo" data-id="${id}">${esc(action.label)}</button>`:''}</div>
    <button class="ibtn" style="width:26px;height:26px;border:0;background:none" data-act="toast-close" data-id="${id}">${ICON.err}</button>
    <div class="bar" style="animation-duration:${life}ms"></div>`;
  if(action)el._undo=action.fn;
  root.appendChild(el);
  while(root.children.length>4)root.firstChild.remove();
  el._timer=setTimeout(()=>closeToast(id),life);
}
function closeToast(id){const e=document.getElementById(id);if(!e)return;clearTimeout(e._timer);e.classList.add('out');setTimeout(()=>e.remove(),240);}
function undoable(title,msg,fn){toast('warn',title,msg,{label:'Urungkan',fn});}

let modalStack=[];
function openModal(o){
  const wrap=document.createElement('div');wrap.className='modal-wrap';wrap.dataset.locked=o.locked?'1':'';
  wrap.innerHTML=`<div class="scrim" data-act="modal-close"></div>
    <div class="modal ${o.wide?'wide':''}" role="dialog" aria-modal="true">
      <div class="modal-h"><div class="grow"><div class="eyebrow ${o.tone||''}"><i></i>${esc(o.eyebrow||'Konfirmasi')}</div>
        <h3 style="font-size:18px;margin-top:8px">${esc(o.title)}</h3>${o.sub?`<p class="sub" style="margin-top:5px">${esc(o.sub)}</p>`:''}</div>
        ${o.locked?'':`<button class="ibtn" data-act="modal-close">${ICON.err}</button>`}</div>
      <div class="modal-b">${o.body||''}</div>
      ${o.footer?`<div class="modal-f">${o.footer}</div>`:''}</div>`;
  $('#modalRoot').appendChild(wrap);document.body.classList.add('locked');
  modalStack.push(wrap);Audio_.ui();
  if(o.onMount)o.onMount(wrap);
  const f=wrap.querySelector('input,textarea,select,button.btn');if(f)setTimeout(()=>f.focus(),60);
  wrap.addEventListener('keydown',e=>{if(e.key==='Escape'&&!o.locked)closeModal();});
  return wrap;
}
function closeModal(){const w=modalStack.pop();if(w)w.remove();if(!modalStack.length&&!$('.drawer'))document.body.classList.remove('locked');}
function closeAllModals(){modalStack.forEach(w=>w.remove());modalStack=[];if(!$('.drawer'))document.body.classList.remove('locked');}
let drawerEl=null;
function openDrawer(o){
  closeDrawer();
  const root=$('#drawerRoot');
  root.innerHTML=`<div class="scrim" data-act="drawer-close"></div>
  <aside class="drawer" role="dialog" aria-modal="true">
    <div class="drawer-h"><div class="grow"><div class="eyebrow ${o.tone||''}"><i></i>${esc(o.eyebrow||'Detail')}</div>
      <h3 style="font-size:17px;margin-top:7px">${esc(o.title)}</h3>${o.sub?`<p class="sub" style="margin-top:4px">${esc(o.sub)}</p>`:''}</div>
      <button class="ibtn" data-act="drawer-close">${ICON.err}</button></div>
    <div class="drawer-b">${o.body}</div>${o.footer?`<div class="drawer-f">${o.footer}</div>`:''}</aside>`;
  drawerEl=root;document.body.classList.add('locked');Audio_.ui();
  if(o.onMount)o.onMount(root);
}
function closeDrawer(){$('#drawerRoot').innerHTML='';drawerEl=null;if(!modalStack.length)document.body.classList.remove('locked');}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(modalStack.length){const top=modalStack[modalStack.length-1];if(!top.dataset.locked)closeModal();}else if(drawerEl)closeDrawer();}});

/* ---------------- session ---------------- */
const SESSION_MS=30*60000;
function touchSession(){UI.session.last=Date.now();}
document.addEventListener('pointerdown',touchSession,{passive:true});
document.addEventListener('keydown',touchSession);
function sessionLeft(){return Math.max(0,SESSION_MS-(Date.now()-UI.session.last));}
function lockScreen(msg){
  UI.locked=true;UI.lockMsg=msg;document.body.classList.add('locked');
  $('#lockRoot').innerHTML=`<div class="lock"><div class="card hot" style="max-width:430px;padding:26px;text-align:center">
    <div class="mark" style="margin:0 auto 16px;width:48px;height:48px"><svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M4 16L12 5l3.4 4.6L10 17z" fill="#fff"/><path d="M14.5 19L21 10" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg></div>
    <h3 style="font-size:19px">Sesi berakhir</h3><p class="sub" style="margin:10px 0 18px;line-height:1.6">${esc(msg)}</p>
    <button class="btn p lg w" data-act="relogin">Masuk kembali</button>
    <p class="hint" style="margin-top:14px">Satu session aktif per vendor · timeout 30 menit tidak aktif · Secure / HttpOnly / SameSite cookie.</p></div></div>`;
  logAudit('SESSION_REVOKED',{actor:UI.page==='vendor'?(vendor(UI.vCode)||{}).username:PROC.name,vendorCode:UI.page==='vendor'?UI.vCode:'',detail:msg,status:'Accepted'});
  broadcast();
}
function relogin(){
  UI.locked=false;UI.session={start:Date.now(),last:Date.now()};$('#lockRoot').innerHTML='';document.body.classList.remove('locked');
  logAudit('LOGIN_SUCCESS',{actor:UI.page==='vendor'?(vendor(UI.vCode)||{}).username:PROC.name,vendorCode:UI.page==='vendor'?UI.vCode:'',detail:'Login ulang; sesi lama dicabut.',status:'Accepted'});
  broadcast();render();toast('ok','Login berhasil','Sesi baru diterbitkan. Sesi perangkat lain dicabut.');
  maybeForcePassword();
}
function maybeForcePassword(){
  if(UI.page!=='vendor')return;const v=vendor(UI.vCode);if(!v||!v.mustChange)return;
  openModal({locked:true,eyebrow:'Keamanan Akun',tone:'a',title:'Wajib ganti password',sub:'Login pertama dengan temporary password. Anda tidak dapat masuk Bidding Room sebelum mengganti password.',
    body:`<div class="field"><label>Password baru (min. 12 karakter)</label><input class="inp" type="password" id="np1" placeholder="Masukkan password baru" autocomplete="new-password">
      <div class="strength"><b id="npbar" style="width:0"></b></div><p class="hint" id="nphint">Gunakan kombinasi huruf besar, kecil, angka, dan simbol.</p></div>
      <div class="field" style="margin-top:14px"><label>Ulangi password baru</label><input class="inp" type="password" id="np2" placeholder="Ulangi password" autocomplete="new-password"></div>
      <p class="hint" style="margin-top:14px">Password disimpan sebagai hash. Temporary password tidak dicatat dalam audit log.</p>`,
    footer:`<button class="btn p" data-act="pwd-save">Simpan & masuk Bidding Room</button>`,
    onMount(w){w.querySelector('#np1').addEventListener('input',e=>{const s=e.target.value;
      let sc=0;if(s.length>=12)sc++;if(/[A-Z]/.test(s))sc++;if(/[a-z]/.test(s))sc++;if(/[0-9]/.test(s))sc++;if(/[^A-Za-z0-9]/.test(s))sc++;
      const bar=w.querySelector('#npbar');bar.style.width=(sc/5*100)+'%';
      bar.style.background=sc<=2?'var(--danger)':sc<=3?'var(--amber)':'var(--ok)';
      w.querySelector('#nphint').textContent=['Sangat lemah','Lemah','Cukup','Baik','Kuat','Sangat kuat'][sc]+' · '+s.length+' karakter';});}});
}

/* ==================================================================
   RENDER — HEADER
   ================================================================== */
function renderHeader(){
  $$('#pageSeg button').forEach(b=>b.classList.toggle('on',b.dataset.page===UI.page));
  const sb=$('#sndBtn');sb.innerHTML=Audio_.on?ICON.sndOn:ICON.sndOff;sb.classList.toggle('on',Audio_.on);
  sb.title=Audio_.on?'Suara aktif — klik untuk mute':'Suara mati — klik untuk aktifkan';
  const v=vendor(UI.vCode);
  const idn=UI.page==='proc'?{n:PROC.name,r:'Procurement',i:'AP',c:''}:{n:v?v.name:UI.vCode,r:'Vendor · '+UI.vCode,i:(v?v.name.replace(/^PT\s+/,''):'VC').slice(0,2).toUpperCase(),c:'v'};
  $('#identBtn').innerHTML=`<div class="av ${idn.c}">${esc(idn.i)}</div><div><b>${esc(idn.n)}</b><span>${esc(idn.r)}</span></div>`;
}
function updateClock(){$('#clock').innerHTML=`<b>${tw(Date.now())}</b>WIB · Server`;
  const c=$('#conn');if(c)c.innerHTML=`<i></i>${isLeader?'WS AKTIF':'WS SYNC'}`;}

/* ==================================================================
   PAGE 1 — PROCUREMENT CONSOLE
   ================================================================== */
const TABS=[['ops','Live Ops','bolt'],['auction','Auction & RFQ',''],['vendor','Vendor Master',''],['audit','Audit & Evidence',''],['report','Laporan',''],['q','Pertanyaan Terbuka','']];
function mountProc(){
  const app=$('#app');app.dataset.mount='proc:'+UI.tab;
  const a=activeAuc();
  app.innerHTML=`
  <div class="stack enter">
    <div class="row" style="gap:12px">
      <div class="grow">
        <div class="eyebrow"><i></i>Procurement Console · PT SiCepat Ekspres Indonesia</div>
        <h1 style="font-size:24px;margin-top:8px">Kendali Auction Real-Time</h1>
      </div>
      <div class="row" style="gap:8px">
        <select class="inp" id="aucPick" data-act="auc-pick" style="min-width:230px;max-width:340px"></select>
        <button class="btn b sm" data-act="open-vendor-room">${ICON.shield} Buka Bidding Room</button>
      </div>
    </div>
    <div class="tabs" id="procTabs">${TABS.map(t=>`<button data-act="tab" data-tab="${t[0]}" class="${UI.tab===t[0]?'on':''}">${t[1]}${t[0]==='q'?`<span class="n" id="qBadge">${QUESTIONS.length-Object.keys(UI.decisions).filter(k=>UI.decisions[k]&&UI.decisions[k].opt!=null).length}</span>`:''}</button>`).join('')}</div>
    <div id="tabBody"></div>
  </div>`;
  const body=$('#tabBody');
  if(UI.tab==='ops')body.innerHTML=opsSkeleton();
  if(UI.tab==='auction')body.innerHTML=auctionSkeleton();
  if(UI.tab==='vendor')body.innerHTML=vendorSkeleton();
  if(UI.tab==='audit')body.innerHTML=auditSkeleton();
  if(UI.tab==='report')body.innerHTML=reportSkeleton();
  if(UI.tab==='q'){body.innerHTML=questionsSkeleton();paintQuestions();}
  syncAucPick();
  if(UI.tab==='ops'){mountRail();mountChartHover();}
}
function syncAucPick(){
  const s=$('#aucPick');if(!s)return;
  const sig=S.auctions.map(a=>a.id+a.status).join('|');
  if(s.dataset.sig!==sig){s.dataset.sig=sig;
    s.innerHTML=S.auctions.map(a=>`<option value="${a.id}">${esc(a.code)} · ${STATUS[a.status][1]} — ${esc(a.title.slice(0,42))}${a.title.length>42?'…':''}</option>`).join('');}
  s.value=UI.aucId;
}
function opsSkeleton(){
  return `<div class="ops">
    <div class="col">
      <div class="card hot"><div class="hero" id="opsHero"></div><div style="padding:0 20px 18px" id="opsCd"></div></div>
      <div class="kpis" id="opsKpis"></div>
      <div class="card"><div class="card-h"><div class="eyebrow l"><i></i>Live Ranking Board</div><div class="grow"></div><div id="opsRankMeta" class="sub"></div></div>
        <div class="tbl-wrap" id="opsRank"></div></div>
      <div class="card"><div class="card-h"><div class="eyebrow b"><i></i>Kurva Penurunan Harga</div><div class="grow"></div>
          <span class="sub">Lumpsum IDR · Exclude PPN</span></div>
        <div class="chartbox" id="opsChart"></div><div class="legend" id="opsLegend"></div>
        <div class="card-h" style="border-top:1px solid var(--line-soft);border-bottom:0"><div class="eyebrow a"><i></i>Aktivitas Bid / 2 Menit</div></div>
        <div class="histo" id="opsHisto"></div></div>
      <div class="two">
        <div class="card"><div class="card-h"><div class="eyebrow"><i></i>Activity Feed</div><div class="grow"></div><span class="sub">Accepted & Rejected</span></div><div class="feed" id="opsFeed"></div></div>
        <div class="card"><div class="card-h"><div class="eyebrow m"><i></i>Auction Lifecycle</div></div><div class="card-b"><div class="tl" id="opsTl"></div></div></div>
      </div>
    </div>
    <div class="rail">
      <div class="card"><div class="card-h"><div class="eyebrow a"><i></i>Control Rail · Live</div></div><div class="card-b" id="railBody"></div></div>
      <div class="card"><div class="card-h"><div class="eyebrow c"><i></i>Peserta & Acknowledgment</div></div><div class="card-b" id="opsParts"></div></div>
      <div class="card"><div class="card-h"><div class="eyebrow v"><i></i>Payload Vendor (server-masked)</div><div class="grow"></div>
        <button class="btn xs ghost" data-act="payload-copy">${ICON.copy} Salin</button></div>
        <div id="opsPayloadScan" style="padding:10px 16px 0"></div><pre class="json" id="opsPayload"></pre></div>
    </div>
  </div>`;
}
function paintOps(){
  const a=activeAuc(),r=rfqOf(a),rk=ranking(a.id),bs=bidsOf(a.id),at=S.attempts.filter(x=>x.auctionId===a.id);
  const leader=rk.find(x=>x.rank===1);
  const firstMax=bs.length?Math.max.apply(null,a.participants.map(c=>{const f=firstBid(a.id,c);return f?f.price:0;})):0;
  const url='https://auction.sicepat.com/auction/'+a.slug;
  set('opsHero',`<div>
      <div class="row" style="gap:8px;margin-bottom:10px">${chip(a.status)}<span class="tag">${esc(a.code)}</span>
        <span class="tag info">RFQ v${r.version}</span><span class="tag">Lumpsum · IDR · Exclude PPN</span>
        ${a.ext.used?`<span class="tag warn">Extension ${a.ext.used}/${a.ext.max}</span>`:''}</div>
      <h1>${esc(a.title)}</h1>
      <p class="sub" style="margin-top:8px">${esc(r.number)} · ${esc(r.qty)} · PIC ${esc(a.pic)}</p>
      <div class="urlbar" style="margin-top:12px"><code>${esc(url)}</code>
        <button class="btn xs ghost" data-act="copy" data-copy="${esc(url)}">${ICON.copy}</button></div>
      <p class="hint" style="margin-top:7px">Slug acak 16 karakter (CSPRNG) · bukan autentikasi · backend tetap memeriksa login, role & participant assignment.</p>
    </div>
    <div class="cd" id="opsCdBox"><div class="lbl">${a.status==='Upcoming'?'Mulai dalam':a.status==='Paused'?'Dibekukan':'Sisa waktu'}</div>
      <div class="val mono" id="opsCdVal">--:--</div>
      <div class="sub mono" id="opsCdSub" style="margin-top:6px"></div></div>`);
  const total=a.duration+(a.ext.used*a.ext.duration);
  set('opsCd',`<div class="cdbar ${a.status==='Paused'?'frozen':''}"><b id="opsCdBar" style="width:0%"></b></div>
    <div class="row" style="justify-content:space-between;margin-top:8px">
      <span class="hint">Start ${a.startTime?dtw(a.startTime):'—'} · End ${a.endTime?dtw(a.endTime):'—'}</span>
      <span class="hint">${a.closeMethod==='auto'?`Auto Extension: trigger ${a.ext.window}s · +${a.ext.duration}s · maks ${a.ext.max}`:'Hard Close · tanpa perpanjangan'}</span>
    </div>
    <div class="row" style="margin-top:12px;gap:8px">${lifecycleButtons(a)}</div>
    ${a.status==='Paused'?`<div class="ackbar" style="margin-top:12px"><b style="font-size:13px">Paused — ${esc(a.pauseReason)}</b><div class="grow"></div><span class="hint">Countdown dibekukan ${cdms(a.pausedRemaining)}</span></div>`:''}
    ${a.status==='Cancelled'?`<div class="valid err" style="margin-top:12px">${ICON.warn}<span>Dibatalkan: ${esc(a.cancelReason)}</span></div>`:''}`);
  const red=firstMax&&leader?pct(leader.price,firstMax):0;
  set('opsKpis',[
    ['','Peserta Aktif',a.participants.length,rk.filter(x=>x.rank).length+' sudah menawar'],
    ['b','Accepted Bids',bs.length,'append-only · seq terakhir #'+(bs.length?bs[bs.length-1].seq:0)],
    ['l','Harga Terendah',leader?short(leader.price):'—',leader?leader.code+' · '+idr(leader.price):'belum ada bid'],
    ['c','Penurunan',firstMax?fmtPct(red):'—',firstMax?'vs penawaran awal tertinggi '+short(firstMax):'—'],
    ['m','Rejected',at.length,'attempt log terpisah'],
    ['a','Extension',a.ext.used+'/'+a.ext.max,a.closeMethod==='auto'?'trigger '+a.ext.window+'s':'hard close']
  ].map(k=>`<div class="kpi ${k[0]}"><div class="k">${k[1]}</div><div class="v">${esc(k[2])}</div><div class="s">${esc(k[3])}</div></div>`).join(''));
  set('opsRankMeta',UI.anonPreview?'Pratinjau mode vendor — pesaing disamarkan':'Tampilan penuh Procurement · '+rk.length+' baris');
  set('opsRank',rankTable(a,rk,UI.anonPreview?'100021':null,UI.anonPreview));
  paintChart(a);
  paintHisto(a);
  const feed=bs.map(b=>({ts:b.ts,ok:true,code:b.vendorCode,price:b.price,id:b.id,seq:b.seq}))
    .concat(at.map(x=>({ts:x.ts,ok:false,code:x.vendorCode,price:x.price,id:x.id,reason:x.reason})))
    .sort((p,q)=>q.ts-p.ts).slice(0,14);
  set('opsFeed',feed.length?feed.map(f=>`<div class="fitem"><span class="fdot ${f.ok?'':'rej'}"></span>
    <div class="grow"><b style="font-size:12.5px">${esc(vName(f.code))}</b>
      <p class="hint">${f.ok?'Bid diterima · seq #'+f.seq:esc(f.reason)}</p></div>
    <div style="text-align:right"><div class="money" style="font-size:12.5px;color:${f.ok?'var(--lime)':'#FF8A92'}">${idr(f.price)}</div>
      <div class="hint mono">${tw(f.ts)}</div></div></div>`).join(''):'<div class="empty">Belum ada aktivitas.</div>');
  const evs=S.events.filter(e=>e.auctionId===a.id).sort((p,q)=>q.ts-p.ts);
  const tone=t=>/Paused|Revision/.test(t)?'m':/Extension/.test(t)?'a':/Started|Resumed/.test(t)?'l':/Closed|Cancelled/.test(t)?'d':'b';
  set('opsTl',evs.length?evs.map(e=>`<div class="tli ${tone(e.type)}"><b>${esc(e.type)}</b><span>${dtw(e.ts)} · ${esc(e.actor)}</span><p>${esc(e.detail)}</p></div>`).join(''):'<div class="empty">Belum ada event.</div>');
  const rv=r.version,acked=a.participants.filter(c=>(a.acks||{})[c]>=rv).length;
  set('opsParts',`<div class="row" style="justify-content:space-between;margin-bottom:10px">
      <span class="hint">Acknowledge RFQ v${rv}</span><span class="tag ${acked===a.participants.length?'ok':'warn'}">${acked}/${a.participants.length}</span></div>
    <div class="plist">${a.participants.map(c=>{const ok=(a.acks||{})[c]>=rv;const lb=lastBid(a.id,c);
      return `<div class="pitem"><div class="grow"><div class="vname" style="font-size:12.5px">${esc(vName(c))}</div>
        <div class="vcode">${c} · ${lb?lb.count||bidsOf(a.id,c).length+' bid · '+idr(lb.price):'belum menawar'}</div></div>
        <span class="tag ${ok?'ok':'mag'}">${ok?'Ack v'+rv:'Belum ack'}</span></div>`;}).join('')}</div>
    ${acked<a.participants.length?`<button class="btn sm w" style="margin-top:11px" data-act="rfq-remind">Kirim pengingat acknowledge</button>`:''}`);
  const p=vendorPayload(a.id,UI.vCode),leaks=payloadLeaks(p,a.id,UI.vCode);
  set('opsPayloadScan',`<div class="tag ${leaks.length?'err':'ok'}" style="width:100%;justify-content:center;padding:7px">${leaks.length?'KEBOCORAN: '+esc(leaks.join(', ')):'Lolos — 0 nama/harga pesaing dalam payload vendor'}</div>`);
  const js=JSON.stringify(p,null,1).replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/"([^"]+)":/g,'<span class="k">"$1"</span>:').replace(/: "([^"]*)"/g,': <span class="s">"$1"</span>')
    .replace(/: (-?\d+\.?\d*)/g,': <span class="n">$1</span>').replace(/: (true|false|null)/g,': <span class="b">$1</span>');
  set('opsPayload',js);
  updateOpsCountdown();
}
function lifecycleButtons(a){
  const b=[];
  if(a.status==='Draft'||a.status==='Upcoming')b.push(`<button class="btn p sm" data-act="lc-start">${ICON.play} Start Sekarang</button>`);
  if(a.status==='Live')b.push(`<button class="btn sm" data-act="lc-pause">${ICON.pause} Pause</button>`);
  if(a.status==='Paused')b.push(`<button class="btn g sm" data-act="lc-resume">${ICON.play} Resume</button>`);
  if(a.status==='Live'||a.status==='Paused')b.push(`<button class="btn sm" data-act="lc-close">Tutup Sekarang</button>`);
  if(a.status==='Closed'||a.status==='Cancelled')b.push(`<button class="btn b sm" data-act="lc-reopen">${ICON.refresh} Reopen Sesi</button>`);
  if(a.status!=='Cancelled'&&a.status!=='Draft')b.push(`<button class="btn d sm" data-act="lc-cancel">Cancel</button>`);
  if(a.status==='Closed')b.push(`<button class="btn p sm" data-act="rep-gen" data-scope="full">${ICON.pdf} Generate Report</button>`);
  b.push(`<button class="btn ghost sm" data-act="auc-detail" data-id="${a.id}">${ICON.edit} Konfigurasi</button>`);
  return b.join('');
}
function rankTable(a,rk,meCode,mask){
  if(!rk.length)return '<div class="empty">Belum ada peserta.</div>';
  const now=Date.now();
  return `<table class="tbl"><thead><tr><th style="width:56px">Rank</th><th>Vendor</th><th class="r">Harga Terakhir<span style="display:block;font-size:8px;letter-spacing:.1em;color:var(--dim)">EXCLUDE PPN</span></th>
    <th class="r hide-sm">Δ Awal</th><th class="c hide-sm">Bid</th><th class="r hide-sm">Waktu</th></tr></thead><tbody>
    ${rk.map(x=>{
      const me=meCode===x.code,hide=mask&&!me&&x.rank;
      const fb=firstBid(a.id,x.code);const d=fb&&x.price?pct(x.price,fb.price):0;
      const dl=UI.deltas[x.code]&&now-UI.deltas[x.code].ts<9000?UI.deltas[x.code].d:0;
      const fresh=x.ts&&now-x.ts<2400;
      return `<tr class="${me?'me':''} ${x.rank===1?'top':''} ${fresh?'flash':''} clickable" data-act="ven-open" data-code="${x.code}">
        <td><div class="rk ${x.rank?'r'+Math.min(x.rank,3):''}">${x.rank||'—'}</div></td>
        <td><div class="row" style="gap:8px;flex-wrap:nowrap"><div><div class="vname">${hide?'<span class="masked">xxxx</span>':esc(x.name)}${me?' <span class="tag err" style="font-size:9px;padding:2px 6px">ANDA</span>':''}</div>
          <div class="vcode">${x.code}</div></div>${dl?`<span class="delta ${dl>0?'up':'down'}">${dl>0?'▲'+dl:'▼'+Math.abs(dl)}</span>`:''}</div></td>
        <td class="r money" style="font-size:13.5px;color:${x.rank===1&&!hide?'var(--lime)':'var(--text)'}">${hide?'<span class="masked">xxxx</span>':x.price?idr(x.price):'—'}</td>
        <td class="r hide-sm"><span class="delta ${d<0?'up':'flat'}">${hide||!fb?'—':fmtPct(d)}</span></td>
        <td class="c num hide-sm">${x.count}</td>
        <td class="r num hide-sm" style="color:var(--dim);font-size:11.5px">${x.ts?tw(x.ts):'—'}</td></tr>`;}).join('')}
    </tbody></table>`;
}
function paintChart(a){
  const box=$('#opsChart');if(!box)return;
  const bs=bidsOf(a.id);
  if(!bs.length){box.innerHTML='<div class="empty">Belum ada bid untuk dipetakan.</div>';set('opsLegend','');return;}
  const W=820,H=280,L=64,R=96,T=18,B=34;
  const t0=a.startTime||bs[0].ts,t1=Math.max(a.endTime||0,Date.now(),bs[bs.length-1].ts);
  const prices=bs.map(b=>b.price);let lo=Math.min.apply(null,prices),hi=Math.max.apply(null,prices);
  const pad=(hi-lo)*.18||hi*.02;lo-=pad;hi+=pad;
  const X=t=>L+(t-t0)/Math.max(1,t1-t0)*(W-L-R),Y=p=>T+(hi-p)/Math.max(1,hi-lo)*(H-T-B);
  const codes=a.participants.filter(c=>bs.some(b=>b.vendorCode===c));
  UI.chartPts=[];
  let g='';
  for(let i=0;i<=4;i++){const p=lo+(hi-lo)*i/4,y=Y(p);
    g+=`<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="#1E2739" stroke-width="1"/>
        <text x="${L-8}" y="${y+4}" text-anchor="end" fill="#61708C" font-size="10" font-family="IBM Plex Mono">${short(p).replace('Rp','')}</text>`;}
  for(let i=0;i<=4;i++){const t=t0+(t1-t0)*i/4,x=X(t);
    g+=`<line x1="${x}" y1="${T}" x2="${x}" y2="${H-B}" stroke="#161E2C" stroke-width="1"/>
        <text x="${x}" y="${H-B+16}" text-anchor="middle" fill="#61708C" font-size="10" font-family="IBM Plex Mono">${tw(t).slice(0,5)}</text>`;}
  if(a.endTime&&a.endTime>t0&&a.endTime<t1){const x=X(a.endTime);
    g+=`<line x1="${x}" y1="${T}" x2="${x}" y2="${H-B}" stroke="#FFB020" stroke-width="1.5" stroke-dasharray="4 4"/>
        <text x="${x-5}" y="${T+12}" text-anchor="end" fill="#FFB020" font-size="9" font-family="IBM Plex Mono">END</text>`;}
  S.extensions.filter(e=>e.auctionId===a.id).forEach(e=>{const x=X(e.prevEnd);
    g+=`<line x1="${x}" y1="${T}" x2="${x}" y2="${H-B}" stroke="#FF3DA6" stroke-width="1" stroke-dasharray="2 4"/>`;});
  codes.forEach((c,i)=>{
    const col=SERIES[i%SERIES.length],dash=DASH[i%DASH.length];
    const vb=bs.filter(b=>b.vendorCode===c);
    let d='',px=X(t0),py=Y(vb[0].price);d+=`M ${px} ${py}`;
    vb.forEach(b=>{const x=X(b.ts),y=Y(b.price);d+=` L ${x} ${py} L ${x} ${y}`;py=y;px=x;
      UI.chartPts.push({x,y,code:c,name:vName(c),price:b.price,ts:b.ts,col});});
    const endX=X(Math.min(t1,Date.now()));d+=` L ${endX} ${py}`;
    g+=`<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-dasharray="${dash}" stroke-linejoin="round" opacity=".95"/>`;
    vb.forEach(b=>{g+=`<circle cx="${X(b.ts)}" cy="${Y(b.price)}" r="3" fill="#0B0E15" stroke="${col}" stroke-width="2"/>`;});
    g+=`<rect x="${endX+4}" y="${py-9}" width="62" height="18" rx="5" fill="${col}" opacity=".16"/>
        <text x="${endX+10}" y="${py+4}" fill="${col}" font-size="10.5" font-family="IBM Plex Mono" font-weight="600">${c}</text>`;
  });
  box.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kurva penurunan harga per vendor">${g}
    <line x1="${L}" y1="${H-B}" x2="${W-R}" y2="${H-B}" stroke="#2A3550"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H-B}" stroke="#2A3550"/></svg>
    <div class="ctip" id="ctip"></div>`;
  set('opsLegend',codes.map((c,i)=>`<span><i style="background:${SERIES[i%SERIES.length]};${DASH[i%DASH.length]!=='0'?'background-image:repeating-linear-gradient(90deg,'+SERIES[i%SERIES.length]+' 0 4px,transparent 4px 7px)':''}"></i>${c} · ${esc(vName(c).replace(/^PT\s+/,''))}</span>`).join(''));
  box._geom={W,H,L,R,T,B,t0,t1};
}
function mountChartHover(){
  const box=$('#opsChart');if(!box||box._hover)return;if(box)box._hover=true;
  document.addEventListener('mousemove',e=>{
    const b=$('#opsChart');if(!b||!b._geom)return;
    const tip=$('#ctip');if(!tip)return;
    const r=b.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){tip.style.opacity=0;return;}
    const gx=(e.clientX-r.left)/r.width*b._geom.W;
    let best=null,bd=1e9;
    UI.chartPts.forEach(p=>{const d=Math.abs(p.x-gx);if(d<bd){bd=d;best=p;}});
    if(!best||bd>40){tip.style.opacity=0;return;}
    tip.style.opacity=1;tip.innerHTML=`<span style="color:${best.col}">${esc(best.code)}</span> · ${esc(best.name)}<b>${idr(best.price)}</b><span style="color:var(--dim);font-size:10.5px">${dtw(best.ts)} · Exclude PPN</span>`;
    const px=best.x/b._geom.W*r.width;
    tip.style.left=Math.min(r.width-190,Math.max(6,px+12))+'px';
    tip.style.top=Math.max(4,(best.y/b._geom.H*r.height)-10)+'px';
  },{passive:true});
}
function paintHisto(a){
  const el=$('#opsHisto');if(!el)return;
  const bs=bidsOf(a.id);if(!bs.length){el.innerHTML='';return;}
  const t0=a.startTime||bs[0].ts,t1=Math.max(Date.now(),a.endTime||0);
  const N=14,step=(t1-t0)/N,buckets=new Array(N).fill(0);
  bs.forEach(b=>{const i=Math.min(N-1,Math.max(0,Math.floor((b.ts-t0)/step)));buckets[i]++;});
  const mx=Math.max.apply(null,buckets)||1;
  el.innerHTML=buckets.map((v,i)=>`<div style="height:${Math.max(6,v/mx*100)}%" title="${tw(t0+i*step)} — ${v} bid"><span>${v||''}</span></div>`).join('');
}
function updateOpsCountdown(){
  const a=activeAuc();const box=$('#opsCdBox');if(!box)return;
  const rem=remaining(a);
  box.className='cd '+(a.status==='Paused'?'frozen':rem<=10000&&a.status==='Live'?'crit':rem<=60000&&a.status==='Live'?'warn':'');
  const v=$('#opsCdVal');if(v)v.textContent=(a.status==='Closed'||a.status==='Cancelled')?'00:00':cdms(rem);
  const s=$('#opsCdSub');if(s)s.textContent=a.status==='Live'?'End '+tw(a.endTime)+' WIB':a.status==='Paused'?'Menunggu resume':a.status==='Upcoming'?'Start '+dtw(a.scheduledAt):'Sesi berakhir';
  const bar=$('#opsCdBar');
  if(bar){const total=a.duration+(a.ext.used*a.ext.duration)||1;
    bar.style.width=Math.max(0,Math.min(100,(1-rem/total)*100))+'%';}
}
/* control rail — permanent, live */
function mountRail(){
  const a=activeAuc();
  set('railBody',`
    <div class="ctrl-row"><div><b>Metode penutupan</b><div class="hint">Berlaku untuk auction terpilih</div></div>
      <select class="inp" data-act="rail-close" style="width:150px"><option value="hard">Hard Close</option><option value="auto">Auto Extension</option></select></div>
    <div class="ctrl" style="margin-top:10px"><div class="top"><b>Trigger window</b><span id="rwv">${a.ext.window}s</span></div>
      <input type="range" min="30" max="300" step="10" value="${a.ext.window}" data-act="rail-window"></div>
    <div class="ctrl"><div class="top"><b>Durasi extension</b><span id="rdv">${a.ext.duration}s</span></div>
      <input type="range" min="30" max="300" step="10" value="${a.ext.duration}" data-act="rail-dur"></div>
    <div class="ctrl-row"><div><b>Maksimum extension</b><div class="hint">Terpakai ${a.ext.used}×</div></div>
      <div class="step"><button data-act="rail-max" data-d="-1">−</button><span id="rmv">${a.ext.max}</span><button data-act="rail-max" data-d="1">+</button></div></div>
    <div class="divider"></div>
    <div class="ctrl"><div class="top"><b>Aktivitas vendor simulator</b><span id="rav">${UI.activity}%</span></div>
      <input type="range" min="0" max="100" value="${UI.activity}" data-act="rail-activity"></div>
    <div class="ctrl"><div class="top"><b>Latensi commit server</b><span id="rlv">${UI.latency} ms</span></div>
      <input type="range" min="0" max="1500" step="20" value="${UI.latency}" data-act="rail-latency"></div>
    <div class="ctrl-row"><div><b>Simulator berjalan</b><div class="hint">Vendor lain menawar otomatis</div></div>
      <button class="sw" role="switch" aria-checked="${UI.simOn}" data-act="rail-sim"><i></i></button></div>
    <div class="ctrl-row"><div><b>Pratinjau masking vendor</b><div class="hint">Ranking board ikut disamarkan</div></div>
      <button class="sw" role="switch" aria-checked="${UI.anonPreview}" data-act="rail-anon"><i></i></button></div>
    <div class="divider"></div>
    <div class="row" style="gap:7px">
      <button class="btn sm grow" data-act="rail-random">${ICON.bolt} Randomize</button>
      <button class="btn sm grow" data-act="rail-export">${ICON.dl} Export JSON</button>
      <button class="btn d sm" data-act="rail-reset">${ICON.refresh} Reset</button>
    </div>
    <p class="hint" style="margin-top:10px">Semua kontrol diterapkan langsung ke konfigurasi auction. Di produksi, nilai ini tersimpan di D1 dan diotorisasi per role.</p>`);
  const sel=$('[data-act="rail-close"]');if(sel)sel.value=a.closeMethod;
  $$('[data-act^="rail-"]').forEach(el=>{if(el.type==='range')el.style.setProperty('--p',((el.value-el.min)/(el.max-el.min)*100)+'%');});
}
function syncRail(){
  const a=activeAuc();
  const s=(id,v)=>{const e=document.getElementById(id);if(e&&e.textContent!==String(v))e.textContent=v;};
  s('rwv',a.ext.window+'s');s('rdv',a.ext.duration+'s');s('rmv',a.ext.max);s('rav',UI.activity+'%');s('rlv',UI.latency+' ms');
  const sel=$('[data-act="rail-close"]');if(sel&&document.activeElement!==sel)sel.value=a.closeMethod;
  [['rail-window',a.ext.window],['rail-dur',a.ext.duration]].forEach(([k,v])=>{const e=$(`[data-act="${k}"]`);
    if(e&&document.activeElement!==e){e.value=v;e.style.setProperty('--p',((v-e.min)/(e.max-e.min)*100)+'%');}});
  const sw1=$('[data-act="rail-sim"]');if(sw1)sw1.setAttribute('aria-checked',UI.simOn);
  const sw2=$('[data-act="rail-anon"]');if(sw2)sw2.setAttribute('aria-checked',UI.anonPreview);
}

/* ---------------- tab: Auction & RFQ ---------------- */
function auctionSkeleton(){
  return `<div class="two">
    <div class="col">
      <div class="card"><div class="card-h">
        <div class="search">${ICON.search}<input class="inp" data-act="auc-q" placeholder="Cari judul / kode / RFQ…" value="${esc(UI.aucQ)}"></div>
        <select class="inp" data-act="auc-status" style="width:140px"><option value="all">Semua status</option>${Object.keys(STATUS).map(s=>`<option value="${s}">${s}</option>`).join('')}</select>
        <select class="inp" data-act="auc-sort" style="width:150px"><option value="created">Terbaru dibuat</option><option value="end">Waktu berakhir</option><option value="title">Judul A–Z</option><option value="bids">Jumlah bid</option></select>
        <button class="btn p sm" data-act="auc-new">${ICON.plus} Auction</button></div>
        <div class="tbl-wrap" id="aucRows"></div></div>
      <div class="card"><div class="card-h"><div class="eyebrow c"><i></i>Catatan Sesi & Extension</div></div><div class="card-b" id="aucSessions"></div></div>
    </div>
    <div class="col"><div class="card"><div class="card-h"><div class="eyebrow m"><i></i>RFQ Utama & Revision History</div><div class="grow"></div>
      <button class="btn sm b" data-act="rfq-revise">${ICON.edit} Revisi RFQ</button></div><div class="card-b" id="rfqPanel"></div></div></div>
  </div>`;
}
function paintAuctionTab(){
  const q=UI.aucQ.toLowerCase();
  let list=S.auctions.filter(a=>{
    const r=rfqOf(a);
    return (!q||(a.title+a.code+r.number).toLowerCase().includes(q))&&(UI.aucStatus==='all'||a.status===UI.aucStatus);});
  const cmp={created:(x,y)=>y.createdAt-x.createdAt,end:(x,y)=>(y.endTime||y.scheduledAt||0)-(x.endTime||x.scheduledAt||0),
    title:(x,y)=>x.title.localeCompare(y.title),bids:(x,y)=>bidsOf(y.id).length-bidsOf(x.id).length};
  list.sort(cmp[UI.aucSort]);
  set('aucRows',list.length?`<table class="tbl"><thead><tr><th>Auction</th><th>Status</th><th class="c hide-sm">Peserta</th><th class="c hide-sm">Bid</th><th class="r hide-sm">Jadwal / End</th><th></th></tr></thead><tbody>
    ${list.map(a=>`<tr class="${a.id===UI.aucId?'me':''}"><td><div class="vname">${esc(a.title)}</div><div class="vcode">${esc(a.code)} · ${esc(rfqOf(a).number)}</div></td>
      <td>${chip(a.status)}</td><td class="c num hide-sm">${a.participants.length}</td><td class="c num hide-sm">${bidsOf(a.id).length}</td>
      <td class="r num hide-sm" style="font-size:11.5px;color:var(--dim)">${a.endTime?dtw(a.endTime):a.scheduledAt?dtw(a.scheduledAt):'—'}</td>
      <td><div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
        <button class="btn xs ghost" data-act="auc-setactive" data-id="${a.id}">Pilih</button>
        <button class="btn xs ghost" data-act="auc-detail" data-id="${a.id}">${ICON.edit}</button>
        <button class="btn xs d" data-act="auc-del" data-id="${a.id}">${ICON.trash}</button></div></td></tr>`).join('')}
    </tbody></table>`:'<div class="empty">Tidak ada auction yang cocok dengan filter.</div>');
  const a=activeAuc();
  set('aucSessions',`<div class="plist">${a.sessions.length?a.sessions.map(s=>`<div class="pitem"><div class="grow">
      <b style="font-size:12.5px">Sesi #${s.n}</b><div class="vcode">${dtw(s.start)} → ${s.end?dtw(s.end):'berjalan'}</div>
      <p class="hint">${esc(s.reason)}</p></div></div>`).join(''):'<div class="empty">Belum ada sesi.</div>'}</div>
    ${S.extensions.filter(e=>e.auctionId===a.id).length?`<div class="divider"></div><div class="eyebrow a"><i></i>Auto Extension Log</div>
      <div class="plist" style="margin-top:10px">${S.extensions.filter(e=>e.auctionId===a.id).map(e=>`<div class="pitem"><div class="grow">
        <b style="font-size:12.5px">Extension #${e.seq}</b><div class="vcode">Trigger ${esc(e.bidId)} · ${tw(e.prevEnd)} → ${tw(e.newEnd)}</div></div>
        <span class="tag warn">+${Math.round((e.newEnd-e.prevEnd)/1000)}s</span></div>`).join('')}</div>`:''}`);
  const r=rfqOf(a),acked=a.participants.filter(c=>(a.acks||{})[c]>=r.version).length;
  set('rfqPanel',`
    <div class="row" style="gap:7px;margin-bottom:12px"><span class="tag info">${esc(r.number)}</span><span class="tag">v${r.version}</span>
      <span class="tag ${acked===a.participants.length?'ok':'warn'}">Ack ${acked}/${a.participants.length}</span></div>
    <h3 style="font-size:16px;line-height:1.35">${esc(r.title)}</h3>
    <p class="hint" style="margin-top:9px;line-height:1.65">${esc(r.desc)}</p>
    <div class="divider"></div>
    ${[['RFQ Date',dw(r.date)],['PR Reference',r.pr],['Procurement PIC',r.pic+' (otomatis, read-only)'],['Quantity',r.qty],
       ['Delivery',r.delivery],['Payment Terms',r.payment],['Warranty / SLA',r.warranty],['Basis Harga','Lumpsum · IDR · Exclude PPN']]
      .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${f[0]}</b><span style="font-size:12.5px;text-align:right;max-width:62%">${esc(f[1])}</span></div>`).join('')}
    <div class="divider"></div>
    <div class="eyebrow c"><i></i>Attachment References</div>
    <div class="row" style="gap:7px;margin-top:9px">${r.att.length?r.att.map(x=>`<span class="tag">${ICON.pdf} ${esc(x.n)} · ${esc(x.s)}</span>`).join(''):'<span class="hint">Belum ada attachment.</span>'}</div>
    <div class="divider"></div>
    <div class="eyebrow m"><i></i>Revision History</div>
    <div class="tl" style="margin-top:12px">${r.revisions.slice().reverse().map(v=>`<div class="tli ${v.material?'m':'b'}">
      <b>Versi ${v.v}${v.material?' · MATERIAL':''}</b><span>${dtw(v.ts)} · ${esc(v.editor)}</span><p>${esc(v.changes)}</p>
      <p style="color:var(--dim)">Alasan: ${esc(v.reason)}</p></div>`).join('')}</div>
    <div class="divider"></div>
    <div class="eyebrow l"><i></i>Acknowledgment Matrix</div>
    <div class="plist" style="margin-top:10px">${a.participants.map(c=>{const v=(a.acks||{})[c]||0;
      return `<div class="pitem"><div class="grow"><div class="vname" style="font-size:12.5px">${esc(vName(c))}</div><div class="vcode">${c}</div></div>
      <span class="tag ${v>=r.version?'ok':'mag'}">${v>=r.version?'Ack v'+v:'Pending v'+r.version}</span></div>`;}).join('')}</div>`);
  const asel=$('[data-act="auc-status"]');if(asel)asel.value=UI.aucStatus;
  const ssel=$('[data-act="auc-sort"]');if(ssel)ssel.value=UI.aucSort;
}

/* ---------------- tab: Vendor Master ---------------- */
function vendorSkeleton(){
  return `<div class="stack">
    <div class="card"><div class="card-h">
      <div class="search">${ICON.search}<input class="inp" data-act="ven-q" placeholder="Cari vendor code / nama / username / PIC…" value="${esc(UI.venQ)}"></div>
      <select class="inp" data-act="ven-status" style="width:160px"><option value="all">Semua status</option><option value="Aktif">Aktif</option><option value="Suspended">Suspended</option><option value="must">Wajib ganti password</option><option value="part">Peserta auction aktif</option></select>
      <select class="inp" data-act="ven-sort" style="width:150px"><option value="code">Vendor Code</option><option value="name">Nama A–Z</option><option value="bids">Bid terbanyak</option><option value="created">Terbaru</option></select>
      <button class="btn sm" data-act="ven-import">${ICON.dl} Import XLSX/CSV</button>
      <button class="btn p sm" data-act="ven-new">${ICON.plus} Vendor</button></div>
      <div class="card-b" style="padding:12px 16px;border-bottom:1px solid var(--line-soft)">
        <div class="row"><span class="hint">Saved views</span><div class="views grow" id="viewChips"></div>
          <button class="btn xs ghost" data-act="view-save">${ICON.plus} Simpan tampilan</button></div>
        <div id="bulkBar" style="margin-top:10px"></div></div>
      <div class="tbl-wrap" id="venRows"></div></div>
    <div class="card"><div class="card-h"><div class="eyebrow v"><i></i>Import Batch & Provisioning</div></div><div class="card-b" id="batchList"></div></div>
  </div>`;
}
function filteredVendors(){
  const q=UI.venQ.toLowerCase(),a=activeAuc();
  let l=S.vendors.filter(v=>{
    const okQ=!q||(v.code+v.name+v.username+v.pic+v.email).toLowerCase().includes(q);
    const okS=UI.venStatus==='all'||(UI.venStatus==='must'?v.mustChange:UI.venStatus==='part'?a.participants.includes(v.code):v.status===UI.venStatus);
    return okQ&&okS;});
  const cmp={code:(x,y)=>x.code.localeCompare(y.code),name:(x,y)=>x.name.localeCompare(y.name),
    created:(x,y)=>y.createdAt-x.createdAt,bids:(x,y)=>bidsOf(a.id,y.code).length-bidsOf(a.id,x.code).length};
  return l.sort(cmp[UI.venSort]);
}
function paintVendorTab(){
  const a=activeAuc(),list=filteredVendors();
  set('viewChips',UI.views.map(v=>`<span class="view ${UI.viewId===v.id?'on':''}"><button data-act="view-apply" data-id="${v.id}">${esc(v.name)}</button>${v.id!=='all'?`<b data-act="view-del" data-id="${v.id}" role="button" title="Hapus">×</b>`:''}</span>`).join(''));
  const sel=Array.from(UI.venSel);
  set('bulkBar',sel.length?`<div class="bulkbar"><b style="font-size:12.5px">${sel.length} vendor dipilih</b><div class="grow"></div>
    <button class="btn xs g" data-act="bulk-active">Aktifkan</button><button class="btn xs" data-act="bulk-inactive">Nonaktifkan</button>
    <button class="btn xs d" data-act="bulk-del">${ICON.trash} Hapus</button>
    <button class="btn xs ghost" data-act="bulk-clear">Bersihkan</button></div>`:'');
  set('venRows',list.length?`<table class="tbl"><thead><tr>
    <th style="width:40px"><label class="ck"><input type="checkbox" data-act="ven-selall" ${list.every(v=>UI.venSel.has(v.code))?'checked':''}><i></i></label></th>
    <th>Vendor</th><th class="hide-sm">Username / PIC</th><th class="hide-sm">Kontak</th><th class="c">Status</th>
    <th class="c hide-sm">Bid</th><th></th></tr></thead><tbody>
    ${list.map(v=>`<tr class="${UI.venSel.has(v.code)?'me':''}">
      <td><label class="ck"><input type="checkbox" data-act="ven-sel" data-code="${v.code}" ${UI.venSel.has(v.code)?'checked':''}><i></i></label></td>
      <td class="clickable" data-act="ven-open" data-code="${v.code}"><div class="vname">${esc(v.name)}</div><div class="vcode">${v.code}${a.participants.includes(v.code)?' · peserta':''}</div></td>
      <td class="hide-sm"><div style="font-size:12.5px" class="mono">${esc(v.username)}</div><div class="vcode">${esc(v.pic)}</div></td>
      <td class="hide-sm"><div style="font-size:12px">${esc(v.email)}</div><div class="vcode">${esc(v.phone||'—')}</div></td>
      <td class="c"><span class="tag ${v.status==='Aktif'?'ok':'err'}">${esc(v.status)}</span>${v.mustChange?'<div class="tag warn" style="margin-top:4px;font-size:9px">Ganti pwd</div>':''}</td>
      <td class="c num hide-sm">${bidsOf(a.id,v.code).length}</td>
      <td><div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
        <button class="btn xs ghost" data-act="ven-edit" data-code="${v.code}" title="Edit">${ICON.edit}</button>
        <button class="btn xs ghost" data-act="ven-reset" data-code="${v.code}" title="Reset password">${ICON.key}</button>
        <button class="btn xs d" data-act="ven-del" data-code="${v.code}" title="Hapus">${ICON.trash}</button></div></td></tr>`).join('')}
    </tbody></table>`:'<div class="empty">Tidak ada vendor yang cocok. Ubah filter atau kata kunci.</div>');
  set('batchList',S.batches.length?`<div class="plist">${S.batches.slice().reverse().map(b=>`<div class="pitem"><div class="grow">
    <b style="font-size:12.5px">${esc(b.id)}</b><div class="vcode">${dtw(b.ts)} · ${esc(b.by)}</div></div>
    <span class="tag ok">${b.ok} dibuat</span><span class="tag ${b.fail?'err':''}">${b.fail} ditolak</span></div>`).join('')}</div>`
    :`<p class="hint">Belum ada batch import pada sesi ini. Gunakan <b>Import XLSX/CSV</b> — sistem memvalidasi duplikasi Vendor Code/Username, format email, dan field wajib sebelum akun dibuat. Temporary password dihasilkan CSPRNG, disimpan sebagai hash, dan hanya ditampilkan sekali.</p>`);
  const st=$('[data-act="ven-status"]');if(st)st.value=UI.venStatus;
  const so=$('[data-act="ven-sort"]');if(so)so.value=UI.venSort;
}

/* ---------------- tab: Audit ---------------- */
const AUD_TYPES=['VENDOR_IMPORT','ACCOUNT_CREATED','LOGIN_SUCCESS','SESSION_REVOKED','PASSWORD_RESET','PASSWORD_CHANGED','RFQ_REVISED','RFQ_ACKNOWLEDGED','AUCTION_PUBLISHED','AUCTION_STARTED','AUCTION_PAUSED','AUCTION_RESUMED','AUCTION_EXTENDED','AUCTION_CLOSED','AUCTION_CANCELLED','AUCTION_REOPENED','BID_SUBMIT','REPORT_GENERATED','VENDOR_UPDATED','VENDOR_DELETED','VENDOR_RESTORED'];
function auditSkeleton(){
  return `<div class="stack">
    <div class="kpis" id="audStats"></div>
    <div class="card"><div class="card-h">
      <div class="search">${ICON.search}<input class="inp" data-act="aud-q" placeholder="Cari username / vendor / detail / IP…" value="${esc(UI.audQ)}"></div>
      <select class="inp" data-act="aud-type" style="width:190px"><option value="all">Semua event</option>${AUD_TYPES.map(t=>`<option value="${t}">${t}</option>`).join('')}</select>
      <select class="inp" data-act="aud-status" style="width:130px"><option value="all">Semua status</option><option value="Accepted">Accepted</option><option value="Rejected">Rejected</option></select>
      <button class="btn sm" data-act="aud-verify">${ICON.shield} Verifikasi rantai</button>
      <button class="btn sm b" data-act="aud-export">${ICON.dl} Export CSV</button></div>
      <div class="tbl-wrap" id="audRows" style="max-height:620px"></div></div>
    <div class="card"><div class="card-b"><p class="hint"><b style="color:var(--muted)">Catatan GCG:</b> IP dan browser adalah bukti pendukung aktivitas akun, bukan bukti tunggal identitas individu. Bid history bersifat append-only di lapisan aplikasi; backup, akses administrator, dan arsip terpisah wajib dirancang agar integritas dapat diverifikasi. Retensi bisnis 12 bulan sejak penutupan terakhir, tunduk legal hold dan validasi Legal/Compliance.</p>
      <div class="row" style="margin-top:12px;gap:8px"><span class="tag info">Append-only</span><span class="tag">Hash chain demo (FNV-1a)</span><span class="tag warn">Produksi: SHA-256 + WORM storage</span><span class="tag mag">Legal hold aktif: 0 record</span></div></div></div>
  </div>`;
}
function filteredAudit(){
  const q=UI.audQ.toLowerCase();
  return S.audit.filter(e=>(!q||(e.actor+e.vendorCode+e.detail+e.ip+e.type).toLowerCase().includes(q))
    &&(UI.audType==='all'||e.type===UI.audType)&&(UI.audStatus==='all'||e.status===UI.audStatus)).slice().reverse();
}
function paintAuditTab(){
  const l=filteredAudit();
  const acc=S.audit.filter(e=>e.status==='Accepted').length,rej=S.audit.filter(e=>e.status==='Rejected').length;
  set('audStats',[['','Total Event',S.audit.length,'append-only'],['l','Accepted',acc,'bid & aksi'],['m','Rejected',rej,'dengan alasan wajib'],
    ['b','Vendor Unik',new Set(S.audit.filter(e=>e.vendorCode).map(e=>e.vendorCode)).size,'aktivitas akun'],
    ['c','IP Unik',new Set(S.audit.map(e=>e.ip)).size,'CF-Connecting-IP'],['a','Chain Head',S.audit.length?S.audit[S.audit.length-1].hash:'—','checksum terakhir']]
    .map(k=>`<div class="kpi ${k[0]}"><div class="k">${k[1]}</div><div class="v" style="font-size:${String(k[2]).length>8?'15px':'22px'}">${esc(k[2])}</div><div class="s">${esc(k[3])}</div></div>`).join(''));
  set('audRows',l.length?`<table class="tbl"><thead><tr><th>Waktu (WIB / UTC)</th><th>Event</th><th>Aktor</th><th class="hide-sm">IP / Browser</th>
    <th class="r hide-sm">Harga</th><th class="c">Status</th><th class="hide-sm">Hash</th></tr></thead><tbody>
    ${l.slice(0,300).map(e=>`<tr class="clickable" data-act="aud-open" data-id="${e.id}">
      <td><div class="mono" style="font-size:12px">${tw(e.ts)}</div><div class="vcode">${utc(e.ts).slice(0,19)}</div></td>
      <td><div class="vname" style="font-size:12px">${esc(e.type)}</div><div class="vcode" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.detail)}</div></td>
      <td><div style="font-size:12px" class="mono">${esc(e.actor)}</div><div class="vcode">${esc(e.vendorCode||e.role)}</div></td>
      <td class="hide-sm"><div class="mono" style="font-size:11.5px">${esc(e.ip)}</div><div class="vcode">${esc(uaShort(e.ua))}</div></td>
      <td class="r money hide-sm" style="font-size:12px">${e.price?idr(e.price):'—'}</td>
      <td class="c">${e.status?`<span class="tag ${e.status==='Accepted'?'ok':'err'}">${e.status}</span>`:'<span class="vcode">—</span>'}</td>
      <td class="hide-sm mono" style="font-size:11px;color:var(--cyan)">${esc(e.hash)}</td></tr>`).join('')}
    </tbody></table>`:'<div class="empty">Tidak ada audit event yang cocok.</div>');
  const t=$('[data-act="aud-type"]');if(t)t.value=UI.audType;
  const s=$('[data-act="aud-status"]');if(s)s.value=UI.audStatus;
}

/* ---------------- tab: Reports ---------------- */
function reportSkeleton(){
  return `<div class="stack">
    <div class="card"><div class="card-h"><div class="eyebrow"><i></i>Final Auction Report</div><div class="grow"></div>
      <button class="btn sm" data-act="rep-gen" data-scope="vendor">Generate versi vendor (masked)</button>
      <button class="btn p sm" data-act="rep-gen" data-scope="full">${ICON.pdf} Generate versi lengkap</button></div>
      <div class="card-b" style="padding:12px 16px;border-bottom:1px solid var(--line-soft)">
        <p class="hint">PDF tersedia otomatis setelah status <b>Closed</b> tanpa approval tambahan. Reopen tidak men-overwrite laporan lama — versi baru dibuat setelah penutupan berikutnya. Ranking #1 bukan penetapan pemenang otomatis.</p></div>
      <div class="tbl-wrap" id="repRows"></div></div>
    <div class="card"><div class="card-b"><div class="eyebrow c"><i></i>Isi laporan (BRD §12)</div>
      <div class="row" style="gap:7px;margin-top:11px">${['Report Identification','RFQ Information','Auction Configuration','Vendor Participation','Final Ranking','Complete Bid History','Rejected Attempts','Digital Evidence','Auction Lifecycle','Report Control + Checksum']
        .map(x=>`<span class="tag">${esc(x)}</span>`).join('')}</div></div></div>
  </div>`;
}
function paintReportTab(){
  const a=activeAuc();
  set('repRows',S.reports.length?`<table class="tbl"><thead><tr><th>Report ID</th><th>Auction</th><th class="c">Versi</th><th class="c">Scope</th>
    <th class="hide-sm">Dibuat</th><th class="hide-sm">Checksum</th><th></th></tr></thead><tbody>
    ${S.reports.slice().reverse().map(r=>{const ra=auc(r.auctionId);
      return `<tr><td class="mono" style="font-size:12px">${esc(r.id)}</td>
      <td><div class="vname" style="font-size:12.5px">${esc(ra?ra.title:r.auctionId)}</div><div class="vcode">${esc(ra?ra.code:'')}</div></td>
      <td class="c"><span class="tag info">v${r.version}</span></td>
      <td class="c"><span class="tag ${r.scope==='full'?'':'mag'}">${r.scope==='full'?'Lengkap':'Vendor masked'}</span></td>
      <td class="hide-sm"><div style="font-size:12px">${dtw(r.generatedAt)}</div><div class="vcode">${esc(r.generatedBy)}</div></td>
      <td class="hide-sm mono" style="font-size:11px;color:var(--cyan)">${esc(r.checksum)}</td>
      <td><div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
        <button class="btn xs b" data-act="rep-open" data-id="${r.id}">Lihat</button>
        <button class="btn xs ghost" data-act="rep-pdf" data-id="${r.id}">${ICON.pdf} PDF</button>
        <button class="btn xs ghost" data-act="rep-csv" data-id="${r.id}">${ICON.dl} CSV</button></div></td></tr>`;}).join('')}
    </tbody></table>`:`<div class="empty">Belum ada laporan. Tutup auction ${esc(a.code)} untuk membuat laporan otomatis.</div>`);
}

/* ---------------- tab: Pertanyaan Terbuka ---------------- */
const QUESTIONS=[
 {id:'q1',area:'RFQ · Material',q:'Saat revisi RFQ Live mengubah scope/quantity secara material, apa yang terjadi pada bid yang sudah Accepted?',why:'BRD §6 & §19 belum menetapkan aturan. Sistem tidak boleh membandingkan harga untuk scope berbeda tanpa kontrol.',opts:['Batalkan semua bid, mulai sesi baru','Bid lama tetap, vendor wajib re-confirm harga','Bekukan & putuskan per kasus oleh Procurement'],rec:1},
 {id:'q2',area:'Akun',q:'Melalui saluran apa temporary password dikirim ke PIC vendor?',why:'Password hanya ditampilkan sekali saat penerbitan; saluran distribusi harus aman dan dapat diaudit.',opts:['Email resmi + tautan sekali pakai','WhatsApp Business + OTP','SMS ke nomor terdaftar','Serah terima saat onboarding'],rec:0},
 {id:'q3',area:'RFQ',q:'Batas ukuran & jenis file attachment RFQ yang diizinkan?',why:'Menentukan konfigurasi R2, validasi MIME, dan scanning.',opts:['5 MB — PDF/XLSX/JPG','10 MB — PDF/XLSX/DOCX/JPG/ZIP','25 MB — semua jenis file'],rec:1},
 {id:'q4',area:'Skala',q:'Target concurrency untuk load test & sizing Durable Object?',why:'Satu coordinator per auction; perlu angka nyata untuk uji beban dan biaya.',opts:['10 vendor / 1 auction','50 vendor / 5 auction paralel','200 vendor / 20 auction paralel'],rec:1},
 {id:'q5',area:'Notifikasi',q:'Kanal notifikasi untuk pause, revisi, cancel, reopen, dan pengingat acknowledge?',opts:['In-app saja','In-app + Email','In-app + Email + WhatsApp','In-app + Web Push'],rec:2},
 {id:'q6',area:'Legal',q:'Status validasi Legal/Compliance atas retensi 12 bulan?',why:'Kewajiban perpajakan/audit dapat menuntut penyimpanan 5–10 tahun; legal hold harus dikecualikan.',opts:['Sudah divalidasi Legal','Belum — perlu review','Perpanjang menjadi 5 tahun (pajak)'],rec:1},
 {id:'q7',area:'Reliability',q:'Bila database/WebSocket outage terjadi mendekati closing, apa perilakunya?',opts:['Auto-extend 5 menit + notifikasi','Pause manual oleh Procurement','Hard close tetap berjalan'],rec:0},
 {id:'q8',area:'Ranking',q:'Tie-breaker bila dua vendor menawar harga identik?',opts:['Accepted sequence lebih awal (BRD saat ini)','Timestamp server presisi milidetik','Sesi tie-break tambahan'],rec:0},
 {id:'q9',area:'Anonimitas',q:'Selain rank & kode peserta, apa yang boleh dilihat vendor?',why:'Menentukan isi payload WebSocket dan laporan versi vendor.',opts:['Jumlah peserta saja','Jumlah peserta + selisih harga ke rank di atas (anonim)','Tidak menampilkan keduanya'],rec:0},
 {id:'q10',area:'Harga',q:'Perlu ditampilkan estimasi nilai termasuk PPN 11% sebagai informasi?',opts:['Tidak — konsisten Exclude PPN','Ya — informasional, bukan dasar ranking'],rec:0},
 {id:'q11',area:'Report',q:'Format Report ID & kebutuhan kop/tanda tangan pada PDF?',opts:['RPT/SCE/{yyyy}/{seq} + kop perusahaan','UUID pendek + checksum saja','Nomor dokumen manual dari Procurement'],rec:0},
 {id:'q12',area:'Vendor',q:'Bagaimana verifikasi penggantian PIC vendor & permintaan reset password?',opts:['Surat kuasa + verifikasi telepon','Email domain resmi vendor','Approval Procurement + rekaman audit'],rec:0}
];
function questionsSkeleton(){
  return `<div class="stack">
    <div class="card hot"><div class="card-b" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
      <div class="grow" style="min-width:240px"><div class="eyebrow a"><i></i>Butuh keputusan Anda sebelum production</div>
        <h2 style="font-size:20px;margin-top:9px">12 pertanyaan finalisasi di luar 22 keputusan yang sudah locked</h2>
        <p class="hint" style="margin-top:8px;max-width:70ch">BRD v4.0 mengunci 22 keputusan bisnis. Item di bawah adalah open technical/design items (§19) plus pertanyaan turunan yang直接影响 implementasi. Pilih jawaban, tambahkan catatan, lalu ekspor sebagai lampiran Technical Design Document.</p></div>
      <div style="min-width:210px"><div class="row" style="justify-content:space-between"><span class="hint">Terjawab</span><b class="mono" id="qCount">0/12</b></div>
        <div class="progress" style="margin-top:8px"><b id="qBar" style="width:0%"></b></div>
        <div class="row" style="gap:7px;margin-top:12px"><button class="btn sm b grow" data-act="q-export">${ICON.dl} Ekspor Markdown</button>
        <button class="btn d sm" data-act="q-clear">Reset</button></div></div>
    </div></div>
    <div class="qgrid">${QUESTIONS.map((q,i)=>`<div class="qcard" id="qc-${q.id}">
      <div class="row" style="justify-content:space-between"><span class="tag info">${esc(q.area)}</span><span class="vcode">Q${i+1}</span></div>
      <h4>${esc(q.q)}</h4>${q.why?`<p class="hint">${esc(q.why)}</p>`:''}
      <div class="opts">${q.opts.map((o,j)=>`<button class="opt" data-act="q-opt" data-q="${q.id}" data-i="${j}"><i></i><span>${esc(o)}</span>${q.rec===j?'<span class="rec">REKOMENDASI</span>':''}</button>`).join('')}</div>
      <div class="field" style="margin-top:11px"><label>Catatan / keputusan lain</label>
        <textarea class="inp" data-act="q-note" data-q="${q.id}" rows="2" placeholder="Tulis catatan untuk tim teknis / Legal…"></textarea></div>
    </div>`).join('')}</div>
  </div>`;
}
function paintQuestions(){
  let done=0;
  QUESTIONS.forEach(q=>{
    const d=UI.decisions[q.id]||{};const card=document.getElementById('qc-'+q.id);if(!card)return;
    if(d.opt!=null)done++;
    card.classList.toggle('done',d.opt!=null);
    $$('.opt',card).forEach((b,j)=>b.classList.toggle('on',d.opt===j));
    const ta=$('textarea',card);if(ta&&document.activeElement!==ta)ta.value=d.note||'';
  });
  const c=$('#qCount');if(c)c.textContent=done+'/'+QUESTIONS.length;
  const b=$('#qBar');if(b)b.style.width=(done/QUESTIONS.length*100)+'%';
  const badge=$('#qBadge');if(badge)badge.textContent=QUESTIONS.length-done;
}

/* ---------------- master paint ---------------- */
function paintProc(){
  syncAucPick();
  if(UI.tab==='ops'){paintOps();syncRail();}
  if(UI.tab==='auction')paintAuctionTab();
  if(UI.tab==='vendor')paintVendorTab();
  if(UI.tab==='audit')paintAuditTab();
  if(UI.tab==='report')paintReportTab();
  if(UI.tab==='q')paintQuestions();
}

/* ==================================================================
   PAGE 2 — VENDOR BIDDING ROOM
   ================================================================== */
function mountVendor(){
  const app=$('#app');app.dataset.mount='vendor';
  app.innerHTML=`<div class="stack enter">
    <div class="card"><div class="vhead">
      <div class="av v" style="width:42px;height:42px;border-radius:12px;font-size:14px" id="vAv"></div>
      <div class="grow"><div class="eyebrow"><i></i>Bidding Room · Akses Vendor</div>
        <h2 style="font-size:17px;margin-top:6px" id="vName"></h2><p class="sub" id="vMeta"></p></div>
      <div class="row" style="gap:8px">
        <span class="tag ok" id="vSess">Sesi 30:00</span>
        <select class="inp" data-act="v-account" style="width:210px" title="Mode demo: ganti akun vendor"></select>
      </div></div></div>
    <div class="vauc" id="vAucs"></div>
    <div id="vRoom"></div>
  </div>`;
}
function roomKey(a){const biddable=['Live','Paused'].includes(a.status);return a.id+'|'+(biddable?'bid':a.status);}
function paintVendor(){
  const v=vendor(UI.vCode);if(!v){UI.vCode=S.vendors[0].code;return paintVendor();}
  const mine=S.auctions.filter(a=>a.participants.includes(UI.vCode));
  if(!mine.find(a=>a.id===UI.vAucId))UI.vAucId=(mine.find(a=>a.status==='Live')||mine[0]||S.auctions[0]).id;
  const a=myAuc();
  $('#vAv').textContent=v.name.replace(/^PT\s+/,'').slice(0,2).toUpperCase();
  $('#vName').textContent=v.name;
  $('#vMeta').innerHTML=`${esc(v.code)} · ${esc(v.username)} · PIC ${esc(v.pic)} · <span class="mono">${esc(v.ip)}</span>`;
  const asel=$('[data-act="v-account"]');
  if(asel){const sig=S.vendors.map(x=>x.code).join('|');
    if(asel.dataset.sig!==sig){asel.dataset.sig=sig;asel.innerHTML=S.vendors.map(x=>`<option value="${x.code}">${esc(x.code)} — ${esc(x.name)}</option>`).join('');}
    asel.value=UI.vCode;}
  set('vAucs',mine.map(x=>{const rk=ranking(x.id).find(r=>r.code===UI.vCode);
    return `<button class="vcard ${x.id===UI.vAucId?'on':''}" data-act="v-auc" data-id="${x.id}">
      <div class="row" style="justify-content:space-between">${chip(x.status)}<span class="vcode">${esc(x.code)}</span></div>
      <b>${esc(x.title)}</b>
      <div class="row" style="justify-content:space-between"><span class="hint">${x.status==='Live'?'Sisa '+cdms(remaining(x)):x.status==='Upcoming'?'Mulai '+dtw(x.scheduledAt):x.status==='Paused'?'Dibekukan':'Selesai '+dw(x.endTime||x.startTime)}</span>
        <span class="tag ${rk&&rk.rank===1?'ok':''}">${rk&&rk.rank?'Rank #'+rk.rank:'Belum menawar'}</span></div></button>`;}).join(''));
  const room=$('#vRoom');
  if(room.dataset.key!==roomKey(a)){room.dataset.key=roomKey(a);room.innerHTML=roomSkeleton(a);}
  paintRoom(a);
}
function roomSkeleton(a){
  const biddable=['Live','Paused'].includes(a.status);
  return `<div class="stack">
    <div id="vStatus"></div><div id="vAck"></div>
    <div class="vgrid">
      <div class="col">
        <div id="vRankCard"></div>
        ${biddable?`<div class="bidbox" id="vForm">
          <div class="row" style="justify-content:space-between;margin-bottom:12px">
            <div class="eyebrow"><i></i>Kirim Penawaran Baru</div>
            <span class="tag">Lumpsum · IDR · Exclude PPN</span></div>
          <div class="amount" id="vAmount"><span class="cur">Rp</span>
            <input id="vInput" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="Nominal penawaran rupiah exclude PPN"></div>
          <div class="quick" id="vQuick"></div>
          <div id="vValid"></div>
          <button class="btn p lg w" id="vSubmit" data-act="v-submit" style="margin-top:14px">${ICON.bolt} Kirim Penawaran</button>
          <div class="basis" style="margin-top:11px;justify-content:center">
            <span>Harga tidak termasuk PPN</span><span>·</span><span>Bid diterima tidak dapat diubah atau dibatalkan</span></div>
        </div>`:`<div class="card"><div class="card-b" id="vNonBid"></div></div>`}
        <div id="vReceipt"></div>
      </div>
      <div class="col">
        <div class="card"><div class="card-h"><div class="eyebrow l"><i></i>Ranking Anonim</div><div class="grow"></div>
          <span class="sub" id="vRkMeta"></span></div><div class="tbl-wrap" id="vRanking"></div>
          <div class="card-b" style="border-top:1px solid var(--line-soft);padding:11px 16px">
            <p class="hint">Nama dan harga pesaing disamarkan di server. Payload yang diterima browser Anda tidak memuat identitas maupun harga vendor lain.</p></div></div>
        <div class="card"><div class="card-h"><div class="eyebrow b"><i></i>Bid History Anda</div><div class="grow"></div>
          <span class="sub">Accepted & Rejected</span></div><div class="feed" id="vHistory" style="max-height:400px"></div></div>
      </div>
    </div>
  </div>`;
}
function paintRoom(a){
  const p=vendorPayload(a.id,UI.vCode),r=rfqOf(a),me=p.me;
  const rem=remaining(a);
  set('vStatus',`<div class="card ${a.status==='Live'?'hot':''}"><div class="hero">
    <div><div class="row" style="gap:8px;margin-bottom:9px">${chip(a.status)}<span class="tag">RFQ v${r.version}</span>
      <span class="tag info">${p.auction.participantCount} peserta</span><span class="tag">Exclude PPN</span></div>
      <h1 style="font-size:clamp(17px,2.2vw,23px)">${esc(a.title)}</h1>
      <p class="sub" style="margin-top:7px">${esc(r.number)} · ${esc(r.qty)}</p>
      <p class="hint mono" style="margin-top:6px">Waktu server ${tw(Date.now())} WIB · keputusan submit selalu oleh server</p></div>
    <div class="cd ${a.status==='Paused'?'frozen':rem<=10000&&a.status==='Live'?'crit':rem<=60000&&a.status==='Live'?'warn':''}">
      <div class="lbl">${a.status==='Upcoming'?'Mulai dalam':a.status==='Paused'?'Dibekukan':'Sisa waktu'}</div>
      <div class="val mono" id="vCdVal">${cdms(rem)}</div>
      <div class="sub mono" style="margin-top:6px">${a.endTime?'End '+tw(a.endTime)+' WIB':a.scheduledAt?'Start '+tw(a.scheduledAt)+' WIB':'—'}</div></div>
  </div><div style="padding:0 20px 18px"><div class="cdbar ${a.status==='Paused'?'frozen':''}"><b style="width:${Math.max(0,Math.min(100,(1-rem/(a.duration+a.ext.used*a.ext.duration||1))*100))}%"></b></div>
    ${a.ext.used?`<p class="hint" style="margin-top:8px;color:var(--amber)">Auto extension ${a.ext.used}/${a.ext.max} terjadi — end time diperpanjang oleh server.</p>`:''}</div></div>`);
  set('vAck',p.auction.ackRequired?`<div class="ackbar">${ICON.warn}
    <div class="grow"><b style="font-size:13.5px">Revisi RFQ v${r.version} menunggu acknowledgment Anda</b>
      <p class="hint">Auction di-pause otomatis oleh Procurement. Anda wajib membaca dan menyetujui revisi sebelum bidding dilanjutkan.</p></div>
    <button class="btn p sm" data-act="v-ack-open">Baca & setujui revisi</button></div>`:'');
  const rkMe=p.ranking.find(x=>x.isMe);
  const first=me.firstPrice,drop=first&&me.lastPrice?pct(me.lastPrice,first):0;
  const changed=Date.now()-UI.rankChanged<1400;
  set('vRankCard',`<div class="rankcard">
    <div class="row" style="justify-content:space-between"><div class="eyebrow b"><i></i>Posisi Anda Saat Ini</div>
      <span class="tag ${me.rank===1?'ok':''}">${me.rank===1?'Terendah':'Peringkat '+ (me.rank||'—')}</span></div>
    <div class="bigrank ${me.rank===1?'first':''} ${changed?'changed':''}" style="margin-top:12px">
      <b>${me.rank?'#'+me.rank:'—'}</b>
      <div style="padding-bottom:8px"><div style="font-size:13px;font-weight:700">dari ${p.auction.participantCount} peserta</div>
        <div class="hint">${me.rank?'Ranking berdasarkan harga terakhir yang diterima':'Anda belum mengirim penawaran'}</div></div></div>
    <div class="divider" style="background:rgba(255,255,255,.08)"></div>
    <div class="hint">Harga terakhir Anda (Exclude PPN)</div>
    <div class="money" style="font-size:clamp(24px,4.4vw,34px);margin-top:4px;color:${me.rank===1?'var(--lime)':'#fff'}">${me.lastPrice?idr(me.lastPrice):'Belum ada'}</div>
    <div class="mini">
      <div><div class="k">Penawaran awal</div><div class="v">${first?short(first):'—'}</div></div>
      <div><div class="k">Total turun</div><div class="v" style="color:${drop<0?'var(--lime)':'var(--text)'}">${first?fmtPct(drop):'—'}</div></div>
      <div><div class="k">Bid diterima</div><div class="v">${me.acceptedBids}</div></div>
    </div></div>`);
  if(document.getElementById('vForm')){
    const lb=lastBid(a.id,UI.vCode);
    set('vQuick',[['−Rp1',1],['−Rp1 jt',1000000],['−Rp5 jt',5000000],['−Rp10 jt',10000000],['−Rp25 jt',25000000]]
      .map(q=>`<button data-act="v-chip" data-v="${q[1]}">${q[0]}</button>`).join('')
      +`<button data-act="v-chip" data-p="0.5">−0,5%</button><button data-act="v-chip" data-p="1">−1%</button>`
      +(lb?`<button data-act="v-chip" data-copylast="1">Salin harga terakhir</button>`:''));
    updateBidValidation();
  }else{
    const rk=p.ranking;
    set('vNonBid',a.status==='Upcoming'?`<div class="eyebrow b"><i></i>Menunggu Jadwal Start</div>
      <h3 style="font-size:17px;margin:10px 0 8px">Auction belum dibuka</h3>
      <p class="hint">Server akan membuka bidding pada <b>${dtw(a.scheduledAt)}</b>. Anda sudah terdaftar sebagai peserta. Siapkan penawaran awal — tidak ada ceiling price/HPS untuk bid pertama.</p>
      <div class="divider"></div>${rfqBrief(r)}`
      :`<div class="eyebrow ${a.status==='Closed'?'l':'m'}"><i></i>${a.status==='Closed'?'Auction Selesai':'Auction Dibatalkan'}</div>
      <h3 style="font-size:17px;margin:10px 0 8px">${me.rank?'Peringkat akhir Anda #'+me.rank:'Anda tidak mengirim penawaran'}</h3>
      <p class="hint">${a.status==='Closed'?'Final ranking terkunci. Ranking #1 bukan penetapan pemenang otomatis — keputusan award berada di luar sistem.' :'Alasan pembatalan: '+esc(a.cancelReason||'—')}</p>
      <div class="row" style="margin-top:14px;gap:8px">
        <button class="btn b sm" data-act="v-report">${ICON.pdf} Laporan versi vendor</button>
        <button class="btn sm" data-act="v-export">${ICON.dl} Bid history CSV</button></div>
      <div class="divider"></div>${rfqBrief(r)}`);
  }
  set('vReceipt',UI.receipt&&UI.receipt.auctionId===a.id?`<div class="receipt">
    <div class="row" style="justify-content:space-between"><div class="eyebrow l"><i></i>Bid Diterima Server</div>
      <button class="btn xs ghost" data-act="copy" data-copy="${esc(UI.receipt.text)}">${ICON.copy}</button></div>
    <div class="money" style="font-size:22px;margin-top:8px;color:var(--lime)">${idr(UI.receipt.price)}</div>
    <p class="hint mono" style="margin-top:6px">${esc(UI.receipt.text)}</p></div>`:'');
  set('vRkMeta',p.auction.participantCount+' peserta · masking aktif');
  set('vRanking',`<table class="tbl"><thead><tr><th style="width:52px">Rank</th><th>Kode</th><th>Nama</th><th class="r">Harga</th></tr></thead><tbody>
    ${p.ranking.map(x=>`<tr class="${x.isMe?'me':''} ${x.rank===1?'top':''}">
      <td><div class="rk ${x.rank?'r'+Math.min(x.rank,3):''}">${x.rank||'—'}</div></td>
      <td class="mono" style="font-size:12.5px">${esc(x.vendorCode)}</td>
      <td>${x.isMe?`<b style="font-size:12.5px">${esc(x.vendorName)}</b> <span class="tag err" style="font-size:9px;padding:2px 6px">ANDA</span>`:'<span class="masked">xxxx</span>'}</td>
      <td class="r money" style="color:${x.isMe?'var(--lime)':'var(--dim)'}">${x.isMe?(x.price?idr(x.price):'—'):'<span class="masked">xxxx</span>'}</td></tr>`).join('')}
    </tbody></table>`);
  const hist=p.myHistory;
  set('vHistory',hist.length?hist.map(h=>`<div class="fitem"><span class="fdot ${h.status==='Accepted'?'':'rej'}"></span>
    <div class="grow"><b style="font-size:12.5px">${h.status==='Accepted'?'Bid diterima':'Ditolak server'}</b>
      <p class="hint">${h.status==='Accepted'?esc(h.bidId)+' · seq #'+h.seq:esc(h.reason)}</p></div>
    <div style="text-align:right"><div class="money" style="font-size:12.5px;color:${h.status==='Accepted'?'var(--lime)':'#FF8A92'}">${idr(h.price)}</div>
      <div class="hint mono">${esc(h.ts.slice(11,19))} UTC</div></div></div>`).join(''):'<div class="empty">Belum ada penawaran. Bid pertama bebas tanpa ceiling price.</div>');
  const s=$('#vSess');if(s){const left=sessionLeft();s.textContent='Sesi '+cdms(left);s.className='tag '+(left<5*60000?'warn':'ok');}
}
function rfqBrief(r){
  return `<div class="eyebrow c"><i></i>Ringkasan RFQ v${r.version}</div>
    <p class="hint" style="margin-top:9px;line-height:1.6">${esc(r.desc)}</p>
    ${[['Quantity',r.qty],['Delivery',r.delivery],['Payment',r.payment],['Warranty/SLA',r.warranty]]
      .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${f[0]}</b><span style="font-size:12px;text-align:right;max-width:60%">${esc(f[1])}</span></div>`).join('')}`;
}
function bidValue(){const n=parseInt(String(UI.bidInput).replace(/\D/g,''),10);return isNaN(n)?NaN:n;}
function updateBidValidation(){
  const box=document.getElementById('vForm');if(!box)return;
  const a=myAuc(),lb=lastBid(a.id,UI.vCode),val=bidValue();
  const inp=$('#vInput'),amt=$('#vAmount'),btn=$('#vSubmit');
  if(inp&&document.activeElement!==inp)inp.value=isNaN(val)?'':NF.format(val);
  let msg,tone='idle';
  if(a.status!=='Live'){msg=a.status==='Paused'?'Auction sedang Paused'+(a.pauseReason?' — '+a.pauseReason:'')+'. Submit ditolak server.':'Auction tidak dalam status Live.';tone='err';}
  else if(ackPending(a,UI.vCode)){msg='Anda wajib acknowledge RFQ v'+rfqOf(a).version+' sebelum submit.';tone='err';}
  else if(isNaN(val)){msg=lb?'Masukkan nominal lebih rendah dari '+idr(lb.price)+'.':'Masukkan nominal penawaran pertama Anda (bebas, tanpa ceiling price).';tone='idle';}
  else if(val<=0){msg='Nominal harus bilangan bulat positif.';tone='err';}
  else if(lb&&val>=lb.price){msg='Harus lebih rendah minimal Rp1 dari harga terakhir Anda ('+idr(lb.price)+').';tone='err';}
  else{const d=lb?lb.price-val:0;msg=lb?'Siap dikirim. Turun '+idr(d)+' ('+Math.abs(pct(val,lb.price)).toFixed(2).replace('.',',')+'%) dari penawaran terakhir Anda. Exclude PPN.':'Siap dikirim sebagai penawaran pertama. Lumpsum IDR Exclude PPN.';tone='ok';}
  if(amt){amt.classList.toggle('bad',tone==='err');amt.classList.toggle('good',tone==='ok');}
  set('vValid',`<div class="valid ${tone}">${tone==='ok'?ICON.ok:tone==='err'?ICON.warn:ICON.info}<span>${esc(msg)}</span></div>`);
  if(btn){btn.disabled=tone!=='ok'||UI.pending;
    btn.innerHTML=UI.pending?'<span class="spinner"></span> Menunggu commit database…':ICON.bolt+' Kirim Penawaran';}
}
function openConfirm(){
  const a=myAuc(),val=bidValue(),lb=lastBid(a.id,UI.vCode);
  if(validateBid(a,UI.vCode,val)){updateBidValidation();Audio_.reject();return;}
  const idem=uid('IDEM');
  openModal({eyebrow:'Konfirmasi Wajib',tone:'',title:'Kirim penawaran '+idr(val)+'?',
    sub:'Baca kembali sebelum konfirmasi. Keputusan akhir berada di server.',
    body:`<div class="card" style="background:var(--ink-900)"><div class="card-b">
      ${[['Nominal penawaran',idr(val)],['Basis harga','Lumpsum · IDR · Exclude PPN'],['Harga terakhir Anda',lb?idr(lb.price):'Belum ada (bid pertama)'],
        ['Selisih',lb?'− '+idr(lb.price-val)+' ('+Math.abs(pct(val,lb.price)).toFixed(2).replace('.',',')+'%)':'—'],
        ['Auction',a.code],['Idempotency key',idem]]
        .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${f[0]}</b><span class="money" style="font-size:13px;text-align:right">${esc(f[1])}</span></div>`).join('')}
      </div></div>
      <div class="valid err" style="margin-top:14px">${ICON.warn}<span><b>Bid yang sudah diterima tidak dapat diedit atau dibatalkan oleh vendor.</b> Penawaran mengikat sesuai ketentuan RFQ. Harga tidak termasuk PPN.</span></div>`,
    footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="v-confirm" data-idem="${idem}" data-val="${val}">Konfirmasi & kirim</button>`});
}
async function doConfirm(val,idem){
  closeModal();UI.pending=true;updateBidValidation();
  const res=await submitBidAsync(UI.vCode,val,idem);
  UI.pending=false;
  if(res.ok){
    const b=res.bid,prev=UI.prevRank[UI.vCode],now=ranking(b.auctionId).find(x=>x.code===UI.vCode);
    UI.prevRank[UI.vCode]=now?now.rank:null;
    if(prev&&now&&now.rank<prev){Audio_.rank();toast('ok','Naik ke peringkat #'+now.rank,'Bid '+b.id+' diterima server.');}
    else Audio_.accept();
    UI.rankChanged=Date.now();
    UI.receipt={auctionId:b.auctionId,price:b.price,text:b.id+' · seq #'+b.seq+' · '+dtw(b.ts)+' WIB · Lumpsum Exclude PPN · idem '+b.idem};
    UI.bidInput='';const i=$('#vInput');if(i)i.value='';
    if(!res.duplicate)toast('ok','Bid diterima',idr(b.price)+' · '+b.id+' · commit database berhasil.');
  }else{
    Audio_.reject();toast('err','Bid ditolak server',res.reason);
  }
  render();
}

/* ==================================================================
   REPORT (print-ready PDF)
   ================================================================== */
const REPORT_CSS=`
.rv{position:fixed;inset:0;z-index:110;overflow:auto;background:rgba(4,6,10,.9);backdrop-filter:blur(8px);padding:0 0 60px}
.rv-bar{position:sticky;top:0;z-index:3;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 20px;background:rgba(9,12,18,.96);border-bottom:1px solid #242E42;backdrop-filter:blur(12px)}
.rv-sheet{max-width:900px;margin:24px auto;background:#F7F3EC;color:#161A22;border-radius:12px;padding:44px 46px;box-shadow:0 40px 100px -40px #000;font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:12px;line-height:1.55}
.rv-sheet h1{font-size:22px;margin:0 0 4px;letter-spacing:-.03em;color:#0D1017}
.rv-sheet h2{font-size:13px;margin:26px 0 9px;padding-bottom:6px;border-bottom:2px solid #E01B24;color:#A50E17;letter-spacing:.02em;text-transform:uppercase}
.rv-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:3px solid #161A22;padding-bottom:16px}
.rv-logo{display:flex;gap:10px;align-items:center}
.rv-mark{width:38px;height:38px;border-radius:10px;background:#E01B24;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:15px}
.rv-sheet table{width:100%;border-collapse:collapse;margin-top:6px;font-size:10.5px}
.rv-sheet th{background:#EDE6DA;text-align:left;padding:6px 8px;border:1px solid #D8CEBE;font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#4A4438}
.rv-sheet td{padding:6px 8px;border:1px solid #DED5C6;vertical-align:top}
.rv-sheet tr:nth-child(even) td{background:#FBF8F3}
.rv-kv{display:grid;grid-template-columns:1fr 1fr;gap:4px 22px;margin-top:6px}
.rv-kv div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dotted #C9BFAE;padding:4px 0}
.rv-kv b{color:#5A5346;font-weight:600;font-size:10.5px}
.rv-note{background:#FFF6E4;border-left:3px solid #E0A21B;padding:9px 12px;margin-top:10px;font-size:10.5px;color:#5A4A22}
.rv-mono{font-family:'IBM Plex Mono',monospace}
.rv-r1 td{background:#F0F7DE !important;font-weight:700}
.rv-foot{margin-top:26px;padding-top:12px;border-top:2px solid #161A22;display:flex;justify-content:space-between;font-size:9.5px;color:#5A5346}
@media print{
  body>*{display:none !important}
  #reportRoot{display:block !important}
  .rv{position:static !important;background:#fff !important;padding:0 !important;overflow:visible !important;backdrop-filter:none !important}
  .rv-bar{display:none !important}
  .rv-sheet{box-shadow:none !important;margin:0 !important;max-width:none !important;border-radius:0 !important;padding:0 !important;background:#fff !important}
  .rv-sheet h2{break-after:avoid}
  .rv-sheet table{break-inside:auto}
  .rv-sheet tr{break-inside:avoid}
  @page{size:A4;margin:14mm}
}`;
(function(){const s=document.createElement('style');s.textContent=REPORT_CSS;document.head.appendChild(s);})();

function reportHTML(rep,scope){
  const d=rep.data||snapshot(S,rep.auctionId),a=d.auction,r=d.rfq;
  const mask=scope==='vendor';const me=UI.vCode;
  const nm=(c,n)=>mask&&c!==me?'xxxx':n;
  const pr=(c,p)=>mask&&c!==me?'xxxx':idr(p);
  const tbl=(head,rows,cls)=>`<table class="${cls||''}"><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(rw=>`<tr>${rw.map(c=>`<td>${c}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${head.length}" style="text-align:center;color:#8A8272">Tidak ada data</td></tr>`}</tbody></table>`;
  const kv=pairs=>`<div class="rv-kv">${pairs.map(p=>`<div><b>${p[0]}</b><span>${p[1]}</span></div>`).join('')}</div>`;
  const bids=mask?d.bids.filter(b=>b.vendorCode===me):d.bids;
  const atts=mask?d.attempts.filter(b=>b.vendorCode===me):d.attempts;
  const evid=mask?d.evidence.filter(e=>e.vendorCode===me):d.evidence;
  return `<div class="rv-sheet">
    <div class="rv-head"><div class="rv-logo"><div class="rv-mark">SC</div>
      <div><div style="font-weight:800;font-size:15px;letter-spacing:-.03em">PT SiCepat Ekspres Indonesia</div>
      <div style="font-size:10px;color:#5A5346">Procurement Department · Live Reverse Auction System v4.0</div></div></div>
      <div style="text-align:right;font-size:10px;color:#5A5346">
        <div style="font-weight:800;font-size:13px;color:#0D1017">${rep.id}</div>
        <div>Versi ${rep.version} · ${mask?'Vendor (masked)':'Procurement / Auditor'}</div>
        <div class="rv-mono">Checksum ${rep.checksum}</div></div></div>
    <h1 style="margin-top:18px">Final Auction Report</h1>
    <div style="font-size:13px;font-weight:600;color:#3A3428">${esc(a.title)}</div>
    ${mask?`<div class="rv-note">Laporan versi vendor: identitas dan harga peserta lain disamarkan sesuai kebijakan anonimitas. Ranking #1 bukan penetapan pemenang otomatis.</div>`:''}
    <h2>1. Report Identification</h2>
    ${kv([['Report ID',rep.id],['Version','v'+rep.version],['Auction ID',a.code],['RFQ Number',r.number],
      ['Generated',dtw(rep.generatedAt)+' WIB'],['Generated By',rep.generatedBy],['Scope',mask?'Vendor masked':'Full'],['Checksum (FNV-1a)',rep.checksum]])}
    <h2>2. RFQ Information</h2>
    ${kv([['RFQ Number',r.number],['RFQ Date',dw(r.date)],['PR Reference',r.pr||'—'],['Procurement PIC',r.pic],
      ['Quantity',r.qty],['Delivery',r.delivery],['Payment Terms',r.payment],['Warranty / SLA',r.warranty]])}
    <p style="margin-top:8px">${esc(r.desc)}</p>
    <p style="margin-top:6px;font-size:10.5px;color:#5A5346"><b>Attachment references:</b> ${r.att.length?r.att.map(x=>esc(x.n)+' ('+esc(x.s)+')').join(', '):'—'}</p>
    ${tbl(['Versi','Timestamp (WIB)','Editor','Alasan','Detail Perubahan','Material'],d.rfq.revisions.map(v=>['v'+v.v,dtw(v.ts),esc(v.editor),esc(v.reason),esc(v.changes),v.material?'YA':'Tidak']))}
    <h2>3. Auction Configuration</h2>
    ${kv([['Title',esc(a.title)],['URL Reference','auction.sicepat.com/auction/'+a.slug],['Start',a.startTime?dtw(a.startTime):'—'],
      ['End',a.endTime?dtw(a.endTime):'—'],['Start Method',a.startMode],['Closing Method',a.closeMethod==='auto'?'Auto Extension':'Hard Close'],
      ['Extension Config',a.ext.window+'s trigger / +'+a.ext.duration+'s / max '+a.ext.max+' (terpakai '+a.ext.used+')'],
      ['Participant Count',a.participants.length],['Currency','IDR'],['Price Basis','Lumpsum · Exclude PPN'],['Status',a.status],['Sesi',a.sessions.length]])}
    <h2>4. Vendor Participation</h2>
    ${tbl(['Vendor Code','Vendor Name','Status','Ack RFQ','Accepted Bids','First Bid','Last Bid'],
      d.participants.map(p=>[p.code,nm(p.code,esc(p.name)),p.status,'v'+(p.ack||0),p.count,p.first?dtw(p.first):'—',p.last?dtw(p.last):'—']))}
    <h2>5. Final Ranking</h2>
    ${tbl(['Rank','Vendor Code','Vendor Name','Final Price (Exclude PPN)','Last Accepted'],
      d.ranking.map(x=>[x.rank,x.code,nm(x.code,esc(x.name)),pr(x.code,x.price),dtw(x.ts)]))}
    <h2>6. Complete Bid History</h2>
    ${tbl(['Bid ID','Seq','Vendor','Price (Exclude PPN)','Timestamp (WIB)','Status'],
      bids.map(b=>[b.id,'#'+b.seq,b.vendorCode+' · '+nm(b.vendorCode,esc(b.vendorName)),pr(b.vendorCode,b.price),dtw(b.ts),'Accepted']))}
    <h2>7. Rejected Attempts</h2>
    ${tbl(['Attempt ID','Vendor','Attempted Price','Timestamp','Reason'],
      atts.map(x=>[x.id,x.vendorCode+' · '+nm(x.vendorCode,esc(x.vendorName)),pr(x.vendorCode,x.price),dtw(x.ts),esc(x.reason)]))}
    <h2>8. Digital Evidence</h2>
    ${tbl(['Timestamp (UTC)','Username','Vendor Code','IP (CF-Connecting-IP)','Browser','Event','Price','Status'],
      evid.slice(0,120).map(e=>[utc(e.ts),esc(e.actor),e.vendorCode||'—',mask&&e.vendorCode!==me?'xxxx':e.ip,esc(uaShort(e.ua)),e.type,e.price?pr(e.vendorCode,e.price):'—',e.status||'—']))}
    <div class="rv-note">IP dan browser merupakan bukti pendukung aktivitas akun, bukan bukti tunggal identitas individu. Bid history bersifat append-only pada lapisan aplikasi.</div>
    <h2>9. Auction Lifecycle</h2>
    ${tbl(['Timestamp (WIB)','Event','Actor','Detail'],d.events.map(e=>[dtw(e.ts),e.type,esc(e.actor),esc(e.detail)]))}
    ${d.extensions.length?tbl(['Seq','Triggering Bid','Previous End','New End','Timestamp'],d.extensions.map(e=>['#'+e.seq,e.bidId,dtw(e.prevEnd),dtw(e.newEnd),dtw(e.ts)])):''}
    <h2>10. Report Control</h2>
    ${kv([['Generated By',rep.generatedBy],['Generated At',dtw(rep.generatedAt)+' WIB / '+utc(rep.generatedAt)],
      ['Report Identifier',rep.id],['Version','v'+rep.version],['Checksum',rep.checksum],['Retention','12 bulan sejak penutupan terakhir · tunduk legal hold']])}
    <div class="rv-foot"><span>SiCepat Live Reverse Auction · BRD v4.0 · Dokumen ini dibuat otomatis setelah status Closed tanpa approval tambahan.</span><span>${rep.id} · v${rep.version}</span></div>
  </div>`;
}
function openReport(id,scope){
  const rep=S.reports.find(r=>r.id===id);if(!rep)return;
  UI.reportOpen=id;UI.reportScope=scope||rep.scope;
  $('#reportRoot').innerHTML=`<div class="rv"><div class="rv-bar">
    <div class="grow"><b style="font-size:13.5px">${esc(rep.id)} · v${rep.version}</b>
      <span class="sub" style="margin-left:8px">${UI.reportScope==='vendor'?'Versi vendor (masked)':'Versi lengkap'}</span></div>
    <button class="btn sm ${UI.reportScope==='full'?'b':''}" data-act="rep-scope" data-scope="full">Lengkap</button>
    <button class="btn sm ${UI.reportScope==='vendor'?'b':''}" data-act="rep-scope" data-scope="vendor">Vendor masked</button>
    <button class="btn p sm" data-act="rep-print">${ICON.pdf} Cetak / Simpan PDF</button>
    <button class="btn sm" data-act="rep-html" data-id="${rep.id}">${ICON.dl} HTML</button>
    <button class="btn sm" data-act="rep-csv" data-id="${rep.id}">${ICON.dl} CSV</button>
    <button class="ibtn" data-act="rep-close">${ICON.err}</button></div>
    ${reportHTML(rep,UI.reportScope)}</div>`;
  document.body.classList.add('locked');
  logAudit('REPORT_GENERATED',{detail:'Report '+rep.id+' dibuka (scope '+UI.reportScope+')',status:'Accepted'});
  broadcast();
}
function closeReport(){$('#reportRoot').innerHTML='';UI.reportOpen=null;if(!modalStack.length&&!drawerEl)document.body.classList.remove('locked');}
function reportCSV(rep){
  const d=rep.data||snapshot(S,rep.auctionId);
  const rows=[['FINAL AUCTION REPORT',rep.id,'v'+rep.version],['Auction',d.auction.code,d.auction.title],['Basis','Lumpsum IDR Exclude PPN'],[],
    ['FINAL RANKING'],['Rank','Vendor Code','Vendor Name','Price Exclude PPN','Last Accepted WIB']];
  d.ranking.forEach(x=>rows.push([x.rank,x.code,x.name,x.price,dtw(x.ts)]));
  rows.push([],['BID HISTORY'],['Bid ID','Seq','Vendor Code','Vendor Name','Price','Timestamp WIB','UTC','Status']);
  d.bids.forEach(b=>rows.push([b.id,b.seq,b.vendorCode,b.vendorName,b.price,dtw(b.ts),utc(b.ts),'Accepted']));
  rows.push([],['REJECTED ATTEMPTS'],['Attempt ID','Vendor Code','Price','Timestamp WIB','Reason']);
  d.attempts.forEach(x=>rows.push([x.id,x.vendorCode,x.price,dtw(x.ts),x.reason]));
  rows.push([],['DIGITAL EVIDENCE'],['UTC','Username','Vendor Code','IP','Browser','Event','Price','Status']);
  d.evidence.forEach(e=>rows.push([utc(e.ts),e.actor,e.vendorCode,e.ip,uaShort(e.ua),e.type,e.price||'',e.status]));
  download(rep.id.replace(/\//g,'-')+'.csv',csv(rows),'text/csv;charset=utf-8');
  toast('ok','CSV diunduh',rep.id+' — bid history, ranking, dan evidence.');
}

/* ==================================================================
   DRAWERS / FORMS
   ================================================================== */
function openVendorDrawer(code){
  const v=vendor(code);if(!v)return;const a=activeAuc();
  const bs=bidsOf(a.id,code),lb=bs[bs.length-1];
  const rk=ranking(a.id).find(x=>x.code===code);
  openDrawer({eyebrow:'Vendor Detail',tone:'b',title:v.name,sub:v.code+' · '+v.username,
    body:`<div class="row" style="gap:7px;margin-bottom:14px"><span class="tag ${v.status==='Aktif'?'ok':'err'}">${esc(v.status)}</span>
      ${a.participants.includes(code)?'<span class="tag info">Peserta '+esc(a.code)+'</span>':'<span class="tag">Bukan peserta</span>'}
      ${v.mustChange?'<span class="tag warn">Wajib ganti password</span>':''}</div>
      ${[['PIC Vendor',v.pic],['Email',v.email],['Phone',v.phone||'—'],['Username',v.username],['Dibuat',dtw(v.createdAt)],
        ['Login terakhir',dtw(v.lastLogin)],['IP terakhir',v.ip],['Browser',uaShort(v.ua)],['Session','1 aktif · timeout 30 menit']]
        .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${f[0]}</b><span style="font-size:12.5px;text-align:right;max-width:60%">${esc(f[1])}</span></div>`).join('')}
      <div class="divider"></div>
      <div class="eyebrow l"><i></i>Posisi di ${esc(a.code)}</div>
      <div class="mini" style="margin-top:10px"><div><div class="k">Rank</div><div class="v">${rk&&rk.rank?'#'+rk.rank:'—'}</div></div>
        <div><div class="k">Harga terakhir</div><div class="v">${lb?short(lb.price):'—'}</div></div>
        <div><div class="k">Bid</div><div class="v">${bs.length}</div></div></div>
      <div class="divider"></div>
      <div class="eyebrow"><i></i>Bid History</div>
      <div class="plist" style="margin-top:10px">${bs.length?bs.slice().reverse().map(b=>`<div class="pitem"><div class="grow">
        <b class="money" style="font-size:13px">${idr(b.price)}</b><div class="vcode">${b.id} · seq #${b.seq}</div></div>
        <span class="hint mono">${tw(b.ts)}</span></div>`).join(''):'<p class="hint">Belum ada bid.</p>'}</div>`,
    footer:`<button class="btn sm" data-act="ven-edit" data-code="${code}">${ICON.edit} Edit</button>
      <button class="btn sm" data-act="ven-reset" data-code="${code}">${ICON.key} Reset password</button>
      <button class="btn sm b" data-act="v-switch" data-code="${code}">Masuk sebagai vendor</button>
      <button class="btn d sm" data-act="ven-del" data-code="${code}">${ICON.trash}</button>`});
}
function vendorForm(v){
  const isNew=!v;v=v||{code:'',name:'',username:'',pic:'',email:'',phone:'',status:'Aktif'};
  return `<div class="stack" style="gap:13px">
    <div class="field"><label>Vendor Code *</label><input class="inp" id="f_code" value="${esc(v.code)}" ${isNew?'':'readonly'} placeholder="100041"></div>
    <div class="field"><label>Vendor Name *</label><input class="inp" id="f_name" value="${esc(v.name)}" placeholder="PT Contoh Sejahtera"></div>
    <div class="field"><label>Username * (1 vendor code = 1 username)</label><input class="inp" id="f_user" value="${esc(v.username)}" placeholder="vendor.100041"></div>
    <div class="field"><label>PIC Vendor *</label><input class="inp" id="f_pic" value="${esc(v.pic)}" placeholder="Nama lengkap PIC"></div>
    <div class="field"><label>Email *</label><input class="inp" id="f_email" value="${esc(v.email)}" placeholder="pic@vendor.co.id"></div>
    <div class="field"><label>Phone (opsional)</label><input class="inp" id="f_phone" value="${esc(v.phone||'')}" placeholder="0811-0000-0000"></div>
    <div class="field"><label>Status</label><select class="inp" id="f_status"><option ${v.status==='Aktif'?'selected':''}>Aktif</option><option ${v.status==='Suspended'?'selected':''}>Suspended</option></select></div>
    ${isNew?'<p class="hint">Temporary password acak (CSPRNG) akan dibuat dan ditampilkan satu kali. Password disimpan sebagai hash dan tidak dicatat dalam audit log.</p>':''}
    <div id="f_err"></div></div>`;
}
function saveVendor(code){
  const g=id=>($('#f_'+id)||{}).value;
  const data={code:(g('code')||'').trim(),name:(g('name')||'').trim(),username:(g('user')||'').trim(),pic:(g('pic')||'').trim(),
    email:(g('email')||'').trim(),phone:(g('phone')||'').trim(),status:g('status')};
  const errs=[];
  if(!/^\d{6}$/.test(data.code))errs.push('Vendor Code harus 6 digit angka.');
  if(!data.name||!data.username||!data.pic)errs.push('Vendor Name, Username, dan PIC wajib diisi.');
  if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(data.email))errs.push('Format email tidak valid.');
  if(S.vendors.some(v=>v.code===data.code&&v.code!==code))errs.push('Vendor Code sudah digunakan.');
  if(S.vendors.some(v=>v.username===data.username&&v.code!==code))errs.push('Username sudah digunakan vendor lain.');
  if(errs.length){set('f_err',`<div class="valid err">${ICON.warn}<span>${errs.map(esc).join('<br>')}</span></div>`);Audio_.reject();return;}
  if(code){
    const v=vendor(code);Object.assign(v,data);
    logAudit('VENDOR_UPDATED',{vendorCode:code,detail:'Data vendor diperbarui oleh Procurement.',status:'Accepted'});
    toast('ok','Vendor diperbarui',data.name);
  }else{
    const tp=tmpPass();
    S.vendors.push(Object.assign(data,{ip:'114.125.'+rand(255)+'.'+rand(255),ua:PROC.ua,floor:0,mustChange:true,createdAt:Date.now(),lastLogin:null}));
    logAudit('ACCOUNT_CREATED',{vendorCode:data.code,detail:'Akun dibuat; temporary password diterbitkan (hash disimpan).',status:'Accepted'});
    showTempPass([{code:data.code,name:data.name,username:data.username,pass:tp}]);
  }
  closeDrawer();commit(()=>{});
}
function showTempPass(rows){
  openModal({eyebrow:'Provisioning',tone:'a',title:'Temporary password — tampil satu kali',
    sub:'Salin dan kirim melalui saluran aman. Password tidak dapat ditampilkan ulang dan tidak dicatat dalam audit log.',
    body:`<div class="plist">${rows.map(r=>`<div class="pitem" style="align-items:flex-start"><div class="grow">
      <b style="font-size:12.5px">${esc(r.name)}</b><div class="vcode">${r.code} · ${esc(r.username)}</div>
      <div class="mono" style="margin-top:6px;font-size:14px;color:var(--lime);letter-spacing:.04em">${esc(r.pass)}</div></div>
      <button class="btn xs ghost" data-act="copy" data-copy="${esc(r.pass)}">${ICON.copy}</button></div>`).join('')}</div>
      <div class="valid err" style="margin-top:14px">${ICON.warn}<span>Login pertama mewajibkan penggantian password (min. 12 karakter) sebelum masuk Bidding Room.</span></div>`,
    footer:`<button class="btn" data-act="copy" data-copy="${esc(rows.map(r=>r.username+' : '+r.pass).join('\n'))}">${ICON.copy} Salin semua</button>
      <button class="btn p" data-act="modal-close">Selesai</button>`});
}
function resetPassword(code){
  const v=vendor(code);if(!v)return;
  openModal({eyebrow:'Reset Password',tone:'a',title:'Reset password '+v.name+'?',
    sub:'Verifikasi vendor melalui kontak resmi sebelum reset. Password dan session lama akan dicabut.',
    body:`<div class="field"><label>Metode verifikasi</label><select class="inp" id="rv_met"><option>Telepon ke PIC terdaftar (${esc(v.phone||'—')})</option><option>Email domain resmi (${esc(v.email)})</option><option>Surat kuasa perusahaan</option></select></div>
      <div class="field" style="margin-top:12px"><label>Catatan verifikasi *</label><textarea class="inp" id="rv_note" placeholder="Contoh: Diverifikasi via telepon ke Bpk. Rizal, 21 Nov 2026 14:20 WIB."></textarea></div>
      <div class="valid err" style="margin-top:12px">${ICON.warn}<span>Sesi aktif vendor akan dicabut (single active session). Temporary password baru hanya tampil sekali.</span></div>`,
    footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="ven-reset-do" data-code="${code}">Reset & cabut sesi</button>`});
}
function openImport(){
  const sample='Vendor Code;Vendor Name;Username;PIC Vendor;Email;Phone;Status\n100041;PT Nusantara Prima Kargo;vendor.100041;Ahmad Fauzi;ahmad@nusantaraprima.co.id;0811-2345-6789;Aktif\n100042;PT Cahaya Samudra Logistik;vendor.100042;Dewi Anggraini;dewi@cahayasamudra.co.id;0812-3456-7890;Aktif\n100021;PT Duplikat Uji;vendor.duplikat;Uji Duplikat;duplikat@uji.co.id;;Aktif\n100043;PT Tanpa Email;vendor.100043;Rudi Hartono;email-tidak-valid;;Aktif';
  openDrawer({eyebrow:'Vendor Master',tone:'v',title:'Import XLSX / CSV',sub:'Validasi duplikasi, format, dan field wajib sebelum akun dibuat.',
    body:`<p class="hint">Tempel isi CSV (delimiter <b>;</b> atau <b>,</b>) atau muat contoh. Kolom minimum: Vendor Code, Vendor Name, Username, PIC Vendor, Email, Phone (opsional), Status. Produksi: parser XLSX di Worker + validasi server-side.</p>
      <div class="field" style="margin-top:12px"><label>Data CSV</label><textarea class="inp" id="imp_txt" rows="9" style="font-family:var(--mono);font-size:11.5px">${esc(sample)}</textarea></div>
      <div id="imp_preview" style="margin-top:14px"></div>`,
    footer:`<button class="btn b" data-act="imp-validate">Validasi</button><button class="btn p" data-act="imp-commit" id="impBtn" disabled>Import baris valid</button>`});
}
let impRows=[];
function validateImport(){
  const txt=($('#imp_txt')||{}).value||'';
  const lines=txt.split(/\r?\n/).filter(l=>l.trim());
  if(lines.length<2){set('imp_preview','<div class="valid err">'+ICON.warn+'<span>Minimal header + 1 baris data.</span></div>');return;}
  const delim=(lines[0].match(/;/g)||[]).length>=(lines[0].match(/,/g)||[]).length?';':',';
  const head=lines[0].split(delim).map(h=>h.trim().toLowerCase());
  const idx=n=>head.findIndex(h=>h.includes(n));
  const iC=idx('code'),iN=idx('name'),iU=idx('username'),iP=idx('pic'),iE=idx('email'),iPhone=idx('phone'),iS=idx('status');
  impRows=lines.slice(1).map(l=>{const c=l.split(delim).map(x=>x.trim());
    const r={code:c[iC]||'',name:c[iN]||'',username:c[iU]||'',pic:c[iP]||'',email:c[iE]||'',phone:iPhone>=0?c[iPhone]:'',status:(c[iS]||'Aktif')};
    const e=[];
    if(!/^\d{6}$/.test(r.code))e.push('Vendor Code tidak valid');
    if(!r.name)e.push('Vendor Name kosong');if(!r.username)e.push('Username kosong');if(!r.pic)e.push('PIC kosong');
    if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(r.email))e.push('Email tidak valid');
    if(S.vendors.some(v=>v.code===r.code))e.push('Duplikat Vendor Code');
    if(S.vendors.some(v=>v.username===r.username))e.push('Username sudah dipakai');
    if(impRows&&false)e.push('');
    r.err=e;return r;});
  const seen=new Set();impRows.forEach(r=>{if(seen.has(r.code))r.err.push('Duplikat dalam file');seen.add(r.code);});
  const ok=impRows.filter(r=>!r.err.length).length;
  set('imp_preview',`<div class="row" style="gap:8px;margin-bottom:10px"><span class="tag ok">${ok} valid</span><span class="tag ${impRows.length-ok?'err':''}">${impRows.length-ok} ditolak</span></div>
    <div class="plist">${impRows.map(r=>`<div class="pitem" style="align-items:flex-start"><div class="grow">
      <b style="font-size:12.5px">${esc(r.name||'(tanpa nama)')}</b><div class="vcode">${esc(r.code)} · ${esc(r.username)}</div>
      ${r.err.length?`<p class="hint" style="color:#FF8A92">${r.err.map(esc).join(' · ')}</p>`:'<p class="hint" style="color:var(--ok)">Siap dibuat · temporary password akan diterbitkan</p>'}</div>
      <span class="tag ${r.err.length?'err':'ok'}">${r.err.length?'Ditolak':'OK'}</span></div>`).join('')}</div>`);
  const b=$('#impBtn');if(b){b.disabled=!ok;b.textContent='Import '+ok+' baris valid';}
  Audio_.ui();
}
function commitImport(){
  const ok=impRows.filter(r=>!r.err.length);if(!ok.length)return;
  const made=[];
  ok.forEach(r=>{const tp=tmpPass();
    S.vendors.push(Object.assign({},r,{ip:'114.125.'+rand(255)+'.'+rand(255),ua:PROC.ua,floor:0,mustChange:true,createdAt:Date.now(),lastLogin:null}));
    made.push({code:r.code,name:r.name,username:r.username,pass:tp});
    logAudit('ACCOUNT_CREATED',{vendorCode:r.code,detail:'Import batch: akun dibuat, temporary password diterbitkan.',status:'Accepted'});});
  const batch={id:'IMP-'+String(S.batches.length+2).padStart(3,'0'),ts:Date.now(),by:PROC.name,ok:ok.length,fail:impRows.length-ok.length};
  S.batches.push(batch);
  logAudit('VENDOR_IMPORT',{detail:batch.id+': '+batch.ok+' dibuat, '+batch.fail+' ditolak (validasi duplikasi/format).',status:'Accepted'});
  closeDrawer();commit(()=>{});showTempPass(made);
  toast('ok','Import selesai',batch.ok+' akun dibuat · '+batch.fail+' baris ditolak dan dicatat.');
}
function openAuctionDrawer(id){
  const a=auc(id)||{id:null,code:'AUC-BARU',title:'',rfqId:S.rfqs[0].id,status:'Draft',startMode:'Manual',scheduledAt:Date.now()+3600000,
    duration:30*M,closeMethod:'auto',ext:{window:120,duration:120,max:3,used:0},participants:[],acks:{},sessions:[],slug:makeSlug(),pic:PROC.name,createdAt:Date.now()};
  const isNew=!id;
  openDrawer({eyebrow:isNew?'Auction Baru':'Konfigurasi Auction',tone:'',title:isNew?'Buat auction':a.code,sub:isNew?'Slug acak 16 karakter dibuat otomatis.':a.title,
    body:`<div class="stack" style="gap:13px">
      <div class="field"><label>Judul pengadaan *</label><input class="inp" id="a_title" value="${esc(a.title)}" placeholder="Pengadaan …"></div>
      <div class="field"><label>RFQ utama</label><select class="inp" id="a_rfq">${S.rfqs.map(r=>`<option value="${r.id}" ${r.id===a.rfqId?'selected':''}>${esc(r.number)} — ${esc(r.title.slice(0,44))}</option>`).join('')}</select></div>
      <div class="two" style="gap:12px">
        <div class="field"><label>Start method</label><select class="inp" id="a_mode"><option ${a.startMode==='Manual'?'selected':''}>Manual</option><option ${a.startMode==='Scheduled'?'selected':''}>Scheduled</option></select></div>
        <div class="field"><label>Durasi (menit)</label><input class="inp" id="a_dur" type="number" min="5" max="240" value="${Math.round(a.duration/M)}"></div></div>
      <div class="field"><label>Jadwal start (WIB)</label><input class="inp" id="a_sched" value="${a.scheduledAt?dtw(a.scheduledAt):''}" placeholder="22 Nov 2026 09:00:00"></div>
      <div class="two" style="gap:12px">
        <div class="field"><label>Closing</label><select class="inp" id="a_close"><option value="hard" ${a.closeMethod==='hard'?'selected':''}>Hard Close</option><option value="auto" ${a.closeMethod==='auto'?'selected':''}>Auto Extension</option></select></div>
        <div class="field"><label>Maks extension</label><input class="inp" id="a_max" type="number" min="0" max="5" value="${a.ext.max}"></div></div>
      <div class="two" style="gap:12px">
        <div class="field"><label>Trigger window (detik)</label><input class="inp" id="a_win" type="number" min="30" max="300" value="${a.ext.window}"></div>
        <div class="field"><label>Durasi extension (detik)</label><input class="inp" id="a_ext" type="number" min="30" max="300" value="${a.ext.duration}"></div></div>
      <div class="divider"></div>
      <div class="eyebrow c"><i></i>Peserta — seret untuk mengurutkan tampilan</div>
      <div class="plist" id="aParts">${a.participants.map(c=>partItem(c)).join('')||'<p class="hint">Belum ada peserta.</p>'}</div>
      <div class="row" style="gap:8px"><select class="inp grow" id="a_addsel">${S.vendors.filter(v=>!a.participants.includes(v.code)&&v.status==='Aktif').map(v=>`<option value="${v.code}">${esc(v.code)} — ${esc(v.name)}</option>`).join('')}</select>
        <button class="btn sm b" data-act="a-part-add" data-id="${a.id||''}">${ICON.plus} Tambah</button></div>
      <p class="hint">Vendor nonpeserta tidak dapat masuk meskipun mengetahui URL. URL bukan autentikasi.</p>
      <div id="a_err"></div></div>`,
    footer:`<button class="btn p" data-act="a-save" data-id="${a.id||''}">${isNew?'Buat auction':'Simpan konfigurasi'}</button>
      ${isNew?'':'<button class="btn" data-act="drawer-close">Tutup</button>'}`,
    onMount(root){mountPartDrag(root,a);}});
}
function partItem(c){
  return `<div class="pitem" draggable="true" data-code="${c}"><span class="grip"><i></i><i></i><i></i></span>
    <div class="grow"><div class="vname" style="font-size:12.5px">${esc(vName(c))}</div><div class="vcode">${c}</div></div>
    <button class="btn xs ghost" data-act="a-part-up" data-code="${c}">▲</button>
    <button class="btn xs ghost" data-act="a-part-down" data-code="${c}">▼</button>
    <button class="btn xs d" data-act="a-part-del" data-code="${c}">${ICON.err}</button></div>`;
}
let drawerAucId=null;
function mountPartDrag(root,a){
  drawerAucId=a.id;
  const list=root.querySelector('#aParts');if(!list)return;
  list.addEventListener('dragstart',e=>{const it=e.target.closest('.pitem');if(!it)return;UI.dragCode=it.dataset.code;it.classList.add('drag');e.dataTransfer.effectAllowed='move';});
  list.addEventListener('dragend',e=>{$$('.pitem',list).forEach(x=>x.classList.remove('drag','over'));UI.dragCode=null;});
  list.addEventListener('dragover',e=>{e.preventDefault();const it=e.target.closest('.pitem');if(!it||it.dataset.code===UI.dragCode)return;
    $$('.pitem',list).forEach(x=>x.classList.remove('over'));it.classList.add('over');});
  list.addEventListener('drop',e=>{e.preventDefault();const it=e.target.closest('.pitem');if(!it||!UI.dragCode)return;
    const arr=drawerParts();const from=arr.indexOf(UI.dragCode),to=arr.indexOf(it.dataset.code);
    if(from<0||to<0)return;arr.splice(to,0,arr.splice(from,1)[0]);refreshParts(arr);Audio_.ui();});
}
function drawerParts(){return $$('#aParts .pitem').map(x=>x.dataset.code);}
function refreshParts(arr){const l=$('#aParts');if(!l)return;l.innerHTML=arr.map(c=>partItem(c)).join('')||'<p class="hint">Belum ada peserta.</p>';}
function saveAuction(id){
  const g=i=>($('#a_'+i)||{}).value;
  const title=(g('title')||'').trim();
  if(!title){set('a_err',`<div class="valid err">${ICON.warn}<span>Judul wajib diisi.</span></div>`);return;}
  const parts=drawerParts();
  const data={title,rfqId:g('rfq'),startMode:g('mode'),duration:Math.max(5,parseInt(g('dur'),10)||30)*M,
    closeMethod:g('close'),ext:{window:parseInt(g('win'),10)||120,duration:parseInt(g('ext'),10)||120,max:parseInt(g('max'),10)||0,used:0}};
  const schedTxt=(g('sched')||'').trim();
  let sched=null;
  if(data.startMode==='Scheduled'){
    const m=/(\d{1,2})\s+(\w+)\s+(\d{4})\s+(\d{1,2}):(\d{2})/.exec(schedTxt);
    const months={Jan:0,Feb:1,Mar:2,Apr:3,Mei:4,Jun:5,Jul:6,Agu:7,Sep:8,Okt:9,Nov:10,Des:11};
    if(m&&months[m[2]]!=null)sched=new Date(+m[3],months[m[2]],+m[1],+m[4],+m[5]).getTime();
    else{const p=Date.parse(schedTxt);if(!isNaN(p))sched=p;}
    if(!sched){set('a_err',`<div class="valid err">${ICON.warn}<span>Jadwal start tidak dapat dibaca. Gunakan format: 22 Nov 2026 09:00:00</span></div>`);return;}
    data.scheduledAt=sched;
  }
  if(id){
    const a=auc(id);const extUsed=a.ext.used;Object.assign(a,data);a.ext.used=extUsed;a.participants=parts;
    logAudit('AUCTION_PUBLISHED',{detail:'Konfigurasi '+a.code+' diperbarui.',status:'Accepted'});
    toast('ok','Konfigurasi disimpan',a.code+' · '+parts.length+' peserta.');
  }else{
    const na=Object.assign({id:uid('A'),code:'AUC-2026-'+String(500+S.auctions.length),slug:makeSlug(),pic:PROC.name,status:'Draft',
      startTime:null,endTime:null,acks:{},pausedRemaining:0,pauseReason:'',cancelReason:'',sessions:[],createdAt:Date.now(),participants:parts},data);
    S.auctions.push(na);UI.aucId=na.id;
    logEvent(na.id,'Auction Created','Draft dibuat dengan '+parts.length+' peserta. Slug acak diterbitkan.');
    logAudit('AUCTION_PUBLISHED',{detail:'Auction baru '+na.code+' dibuat (Draft).',status:'Accepted'});
    toast('ok','Auction dibuat',na.code+' tersimpan sebagai Draft.');
  }
  closeDrawer();commit(()=>{});
}
function openRevision(){
  const a=activeAuc(),r=rfqOf(a);
  openDrawer({eyebrow:'RFQ Revision',tone:'m',title:'Revisi '+r.number,sub:'Versi saat ini v'+r.version+' → v'+(r.version+1),
    body:`${a.status==='Live'?`<div class="valid err" style="margin-bottom:14px">${ICON.warn}<span><b>Auction sedang Live.</b> Menyimpan revisi akan otomatis mem-pause auction, membekukan countdown, dan mewajibkan seluruh peserta acknowledge sebelum bidding dilanjutkan.</span></div>`:''}
      <div class="stack" style="gap:13px">
      <div class="field"><label>Alasan revisi *</label><input class="inp" id="rv_reason" placeholder="Contoh: Penyesuaian kuantitas dari requestor"></div>
      <div class="field"><label>Detail perubahan *</label><textarea class="inp" id="rv_changes" placeholder="Contoh: Quantity 300 → 320 unit; delivery 15 Jan → 25 Jan 2027."></textarea></div>
      <div class="field"><label>Quantity baru (opsional)</label><input class="inp" id="rv_qty" value="${esc(r.qty)}"></div>
      <div class="field"><label>Delivery baru (opsional)</label><input class="inp" id="rv_del" value="${esc(r.delivery)}"></div>
      <label class="ck" style="margin-top:4px"><input type="checkbox" id="rv_mat"><i></i><span style="font-size:12.5px">Perubahan <b>material</b> — mengubah dasar harga (scope/quantity/spesifikasi)</span></label>
      <div class="valid idle">${ICON.info}<span>Perlakuan bid lama saat revisi material belum ditetapkan pada BRD. Lihat Pertanyaan Terbuka Q1 — sistem tidak boleh membandingkan harga untuk scope berbeda tanpa kontrol.</span></div>
      <div id="rv_err"></div></div>`,
    footer:`<button class="btn p" data-act="rfq-revise-save">Simpan revisi & notifikasi peserta</button>`});
}
function openAuditDetail(id){
  const e=S.audit.find(x=>x.id===id);if(!e)return;
  openDrawer({eyebrow:'Audit Evidence',tone:'c',title:e.type,sub:e.id+' · '+dtw(e.ts),
    body:`${[['Auction/Bid Ref',e.detail],['Username',e.actor],['Role',e.role],['Vendor Code',e.vendorCode||'—'],
      ['IP (CF-Connecting-IP)',e.ip],['Browser (User-Agent)',e.ua],['Timestamp UTC',utc(e.ts)],['Timestamp WIB',dtw(e.ts)],
      ['Bid Price',e.price?idr(e.price)+' (Exclude PPN)':'—'],['Submit Status',e.status||'—'],['Rejection Reason',e.reason||'—'],
      ['Prev Hash',e.prevHash],['Hash',e.hash]].map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${esc(f[0])}</b><span style="font-size:12px;text-align:right;max-width:62%;word-break:break-word" class="${/Hash|UTC|IP/.test(f[0])?'mono':''}">${esc(f[1])}</span></div>`).join('')}
      <div class="divider"></div><div class="eyebrow v"><i></i>Raw record</div>
      <pre class="json" style="border-radius:12px;margin-top:10px;max-height:260px">${esc(JSON.stringify(e,null,1))}</pre>`,
    footer:`<button class="btn sm" data-act="copy" data-copy="${esc(JSON.stringify(e,null,2))}">${ICON.copy} Salin JSON</button>`});
}

/* ==================================================================
   EVENT DELEGATION
   ================================================================== */
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-act]');if(!t)return;
  const act=t.dataset.act,d=t.dataset;
  const A=activeAuc();
  switch(act){
    case 'page':{UI.page=d.page;location.hash=d.page;closeDrawer();closeAllModals();render();window.scrollTo({top:0,behavior:'smooth'});
      if(d.page==='vendor')maybeForcePassword();break;}
    case 'tab':UI.tab=d.tab;render();window.scrollTo({top:0,behavior:'smooth'});break;
    case 'sound':Audio_.init();Audio_.on=!Audio_.on;store.set('sce.sound',Audio_.on);renderHeader();if(Audio_.on)Audio_.ui();
      toast('info',Audio_.on?'Suara aktif':'Suara dimatikan',Audio_.on?'Feedback bid, extension, dan countdown terdengar.':'Seluruh suara dimatikan.');break;
    case 'ident':openSessionPopover();break;
    case 'relogin':relogin();break;
    case 'second-device':closeDrawer();lockScreen('Login terdeteksi di perangkat lain. Sesuai kebijakan satu session aktif per vendor, sesi ini dicabut.');break;
    case 'logout':closeDrawer();lockScreen('Anda keluar dari sistem. Sesi ditutup dan cookie dihapus.');break;
    case 'toast-close':closeToast(d.id);break;
    case 'toast-undo':{const el=document.getElementById(d.id);if(el&&el._undo){el._undo();toast('ok','Dibatalkan','Perubahan diurungkan.');}closeToast(d.id);break;}
    case 'modal-close':closeModal();break;
    case 'drawer-close':closeDrawer();break;
    case 'copy':{const txt=d.copy||'';navigator.clipboard&&navigator.clipboard.writeText(txt).then(()=>toast('ok','Disalin','Teks disalin ke clipboard.'),()=>toast('err','Gagal menyalin','Salin manual dari layar.'));break;}
    case 'open-vendor-room':UI.page='vendor';location.hash='vendor';UI.vAucId=UI.aucId;render();window.scrollTo({top:0,behavior:'smooth'});maybeForcePassword();break;
    /* lifecycle */
    case 'lc-start':commit(()=>doStart(A));break;
    case 'lc-pause':promptReason('Pause auction','Alasan pause wajib dicatat pada audit trail.','Pause',r=>commit(()=>doPause(A,r)));break;
    case 'lc-resume':commit(()=>doResume(A));break;
    case 'lc-close':openModal({eyebrow:'Closing',tone:'a',title:'Tutup auction sekarang?',sub:'Status menjadi Closed dan Final Auction Report dibuat otomatis.',
      body:`<p class="hint">Bid baru akan ditolak. Final ranking terkunci. Ranking #1 bukan penetapan pemenang otomatis. Laporan lama tidak di-overwrite bila auction di-reopen.</p>`,
      footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="lc-close-do">Tutup & buat report</button>`});break;
    case 'lc-close-do':closeModal();commit(()=>doClose(A,false));break;
    case 'lc-cancel':promptReason('Batalkan auction','Alasan wajib. Vendor peserta diberi notifikasi; history tetap tersimpan.','Cancel auction',r=>commit(()=>doCancel(A,r)));break;
    case 'lc-reopen':openModal({eyebrow:'Reopen',tone:'b',title:'Reopen sebagai sesi lanjutan',sub:'Bid lama dipertahankan. Report lama tetap tersimpan; versi baru dibuat setelah penutupan berikutnya.',
      body:`<div class="field"><label>Alasan reopen *</label><textarea class="inp" id="ro_reason" placeholder="Contoh: Permintaan penajaman harga dari manajemen"></textarea></div>
        <div class="field" style="margin-top:12px"><label>Durasi baru (menit) *</label><input class="inp" id="ro_dur" type="number" min="5" max="120" value="15"></div>`,
      footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="lc-reopen-do">Reopen</button>`});break;
    case 'lc-reopen-do':{const r=($('#ro_reason')||{}).value||'',m=parseInt(($('#ro_dur')||{}).value,10);
      if(!r.trim()||!m||m<5){toast('err','Data belum lengkap','Alasan dan durasi minimal 5 menit wajib diisi.');return;}
      closeModal();commit(()=>doReopen(A,r.trim(),m));break;}
    /* control rail */
    case 'rail-max':{const nv=Math.max(0,Math.min(5,A.ext.max+parseInt(d.d,10)));commit(()=>{A.ext.max=nv;});syncRail();break;}
    case 'rail-sim':UI.simOn=!UI.simOn;syncRail();toast('info',UI.simOn?'Simulator aktif':'Simulator dijeda',UI.simOn?'Vendor lain kembali menawar otomatis.':'Hanya bid manual yang diproses.');break;
    case 'rail-anon':UI.anonPreview=!UI.anonPreview;render();break;
    case 'rail-reset':openModal({eyebrow:'Reset',tone:'a',title:'Reset seluruh data demo?',sub:'Seed ulang vendor, RFQ, auction, bid, audit, dan report.',
      body:'<p class="hint">Jawaban Pertanyaan Terbuka dan saved views tetap tersimpan.</p>',
      footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="rail-reset-do">Reset sekarang</button>`});break;
    case 'rail-reset-do':closeModal();S=seed();UI.receipt=null;UI.bidInput='';UI.venSel.clear();UI.deltas={};broadcast();render();toast('ok','Data demo direset','Auction kembali Live dengan seed baru.');break;
    case 'rail-random':{commit(()=>{S.auctions.filter(x=>x.status==='Live').forEach(a=>{
        a.ext.window=60+rand(5)*30;a.ext.duration=60+rand(5)*30;a.ext.max=1+rand(4);
        a.participants.forEach(c=>{const v=vendor(c);if(v)v.floor=Math.round((2.35+Math.random()*.22)*1e9);});});
        UI.activity=25+rand(60);});
      mountRail();toast('ok','Skenario diacak','Konfigurasi extension & floor harga vendor diperbarui.');break;}
    case 'rail-export':download('sicepat-auction-state.json',JSON.stringify(S,null,2),'application/json');toast('ok','State diekspor','Snapshot lengkap termasuk audit chain.');break;
    case 'payload-copy':download('vendor-payload.json',JSON.stringify(vendorPayload(A.id,UI.vCode),null,2),'application/json');toast('ok','Payload diunduh','Payload vendor-scoped (masked).');break;
    /* auctions */
    case 'auc-setactive':UI.aucId=d.id;render();break;
    case 'auc-detail':openAuctionDrawer(d.id);break;
    case 'auc-new':openAuctionDrawer(null);break;
    case 'auc-del':{const a=auc(d.id),idx=S.auctions.findIndex(x=>x.id===d.id);
      openModal({eyebrow:'Hapus',tone:'a',title:'Hapus '+a.code+'?',sub:'Auction dengan bid history tidak boleh dihapus permanen di produksi.',
        body:'<p class="hint">Pada prototipe ini penghapusan dapat diurungkan melalui toast. Audit trail tetap mencatat aksi.</p>',
        footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn d" data-act="auc-del-do" data-id="${d.id}">Hapus</button>`});break;}
    case 'auc-del-do':{closeModal();const idx=S.auctions.findIndex(x=>x.id===d.id);const snap=clone(S.auctions[idx]);
      commit(()=>{S.auctions.splice(idx,1);logAudit('VENDOR_DELETED',{detail:'Auction '+snap.code+' dihapus dari daftar aktif.',status:'Accepted'});
        if(UI.aucId===snap.id)UI.aucId=S.auctions[0].id;});
      undoable('Auction dihapus',snap.code+' dapat dikembalikan.',()=>commit(()=>{S.auctions.splice(idx,0,snap);UI.aucId=snap.id;}));break;}
    case 'a-save':saveAuction(d.id||null);break;
    case 'a-part-add':{const sel=$('#a_addsel');if(!sel||!sel.value)return;const arr=drawerParts();if(!arr.includes(sel.value))arr.push(sel.value);refreshParts(arr);
      const o=sel.querySelector('option[value="'+sel.value+'"]');if(o)o.remove();Audio_.ui();break;}
    case 'a-part-del':{const arr=drawerParts().filter(c=>c!==d.code);refreshParts(arr);break;}
    case 'a-part-up':case 'a-part-down':{const arr=drawerParts();const i=arr.indexOf(d.code);const j=act==='a-part-up'?i-1:i+1;
      if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];refreshParts(arr);break;}
    /* RFQ */
    case 'rfq-revise':openRevision();break;
    case 'rfq-revise-save':{const reason=($('#rv_reason')||{}).value||'',changes=($('#rv_changes')||{}).value||'';
      if(!reason.trim()||!changes.trim()){set('rv_err',`<div class="valid err">${ICON.warn}<span>Alasan dan detail perubahan wajib diisi.</span></div>`);return;}
      const data={reason:reason.trim(),changes:changes.trim(),qty:($('#rv_qty')||{}).value,delivery:($('#rv_del')||{}).value,material:($('#rv_mat')||{}).checked};
      closeDrawer();commit(()=>reviseRFQ(A,data));break;}
    case 'rfq-remind':{const pend=A.participants.filter(c=>ackPending(A,c));
      commit(()=>{logEvent(A.id,'Acknowledgment Reminder','Pengingat dikirim ke '+pend.length+' vendor: '+pend.join(', ')+'.');
        logAudit('RFQ_REVISED',{detail:'Reminder acknowledge v'+rfqOf(A).version+' ke '+pend.join(', '),status:'Accepted'});});
      toast('ok','Pengingat terkirim',pend.length+' vendor belum acknowledge.');break;}
    /* vendors */
    case 'ven-new':openDrawer({eyebrow:'Vendor Master',tone:'v',title:'Tambah vendor',sub:'Provisioning oleh Procurement — tanpa self-registration.',
      body:vendorForm(null),footer:`<button class="btn p" data-act="ven-save">Buat akun</button>`});break;
    case 'ven-edit':{closeDrawer();openDrawer({eyebrow:'Vendor Master',tone:'v',title:'Edit vendor',sub:d.code,
      body:vendorForm(vendor(d.code)),footer:`<button class="btn p" data-act="ven-save" data-code="${d.code}">Simpan</button>`});break;}
    case 'ven-save':saveVendor(d.code||null);break;
    case 'ven-open':openVendorDrawer(d.code);break;
    case 'ven-reset':closeDrawer();resetPassword(d.code);break;
    case 'ven-reset-do':{const note=($('#rv_note')||{}).value||'';
      if(!note.trim()){toast('err','Catatan verifikasi wajib','Isi catatan verifikasi sebelum reset.');return;}
      const v=vendor(d.code),tp=tmpPass();closeModal();
      commit(()=>{v.mustChange=true;logAudit('PASSWORD_RESET',{vendorCode:v.code,detail:'Reset oleh Procurement · verifikasi: '+note+' · sesi lama dicabut.',status:'Accepted'});});
      showTempPass([{code:v.code,name:v.name,username:v.username,pass:tp}]);break;}
    case 'ven-del':{const v=vendor(d.code);if(!v)return;closeDrawer();
      const idx=S.vendors.findIndex(x=>x.code===d.code),snap=clone(v);
      commit(()=>{S.vendors.splice(idx,1);S.deleted.push(snap);UI.venSel.delete(snap.code);
        S.auctions.forEach(a=>{a.participants=a.participants.filter(c=>c!==snap.code);});
        logAudit('VENDOR_DELETED',{vendorCode:snap.code,detail:'Vendor dihapus dari master; bid history tetap tersimpan (append-only).',status:'Accepted'});});
      undoable('Vendor dihapus',snap.name+' — history & audit tetap tersimpan.',()=>commit(()=>{
        S.deleted=S.deleted.filter(x=>x.code!==snap.code);S.vendors.splice(idx,0,snap);
        logAudit('VENDOR_RESTORED',{vendorCode:snap.code,detail:'Penghapusan diurungkan.',status:'Accepted'});}));break;}
    case 'bulk-clear':UI.venSel.clear();render();break;
    case 'bulk-active':case 'bulk-inactive':{const codes=Array.from(UI.venSel),st=act==='bulk-active'?'Aktif':'Suspended';
      commit(()=>{codes.forEach(c=>{const v=vendor(c);if(v){v.status=st;logAudit('VENDOR_UPDATED',{vendorCode:c,detail:'Status diubah menjadi '+st+' (bulk).',status:'Accepted'});}});});
      toast('ok',codes.length+' vendor diperbarui','Status: '+st);break;}
    case 'bulk-del':{const codes=Array.from(UI.venSel);const snaps=codes.map(c=>({i:S.vendors.findIndex(v=>v.code===c),v:clone(vendor(c))}));
      commit(()=>{snaps.forEach(s=>{S.vendors.splice(S.vendors.findIndex(v=>v.code===s.v.code),1);S.deleted.push(s.v);
        S.auctions.forEach(a=>a.participants=a.participants.filter(c=>c!==s.v.code));
        logAudit('VENDOR_DELETED',{vendorCode:s.v.code,detail:'Bulk delete oleh Procurement.',status:'Accepted'});});UI.venSel.clear();});
      undoable(codes.length+' vendor dihapus','Bid history dan audit tetap tersimpan.',()=>commit(()=>{
        snaps.sort((a,b)=>a.i-b.i).forEach(s=>{S.deleted=S.deleted.filter(x=>x.code!==s.v.code);S.vendors.splice(s.i,0,s.v);});}));break;}
    case 'ven-import':openImport();break;
    case 'imp-validate':validateImport();break;
    case 'imp-commit':commitImport();break;
    case 'view-apply':{const v=UI.views.find(x=>x.id===d.id);if(!v)return;UI.viewId=v.id;UI.venQ=v.q;UI.venStatus=v.status;UI.venSort=v.sort;
      const q=$('[data-act="ven-q"]');if(q)q.value=v.q;render();break;}
    case 'view-del':UI.views=UI.views.filter(x=>x.id!==d.id);store.set('sce.views',UI.views);if(UI.viewId===d.id)UI.viewId='all';render();break;
    case 'view-save':openModal({eyebrow:'Saved View',tone:'b',title:'Simpan tampilan saat ini',sub:'Filter, kata kunci, dan urutan disimpan di perangkat ini.',
      body:`<div class="field"><label>Nama tampilan</label><input class="inp" id="sv_name" placeholder="Contoh: Vendor aktif Jawa Barat"></div>
        <p class="hint" style="margin-top:10px">Filter: ${esc(UI.venStatus)} · Urutan: ${esc(UI.venSort)} · Kata kunci: ${esc(UI.venQ||'—')}</p>`,
      footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" data-act="view-save-do">Simpan</button>`});break;
    case 'view-save-do':{const n=($('#sv_name')||{}).value||'';if(!n.trim())return;
      UI.views.push({id:uid('V'),name:n.trim(),q:UI.venQ,status:UI.venStatus,sort:UI.venSort});store.set('sce.views',UI.views);closeModal();render();toast('ok','Tampilan disimpan',n.trim());break;}
    case 'v-switch':UI.vCode=d.code;UI.page='vendor';location.hash='vendor';closeDrawer();UI.receipt=null;UI.bidInput='';render();maybeForcePassword();break;
    /* audit */
    case 'aud-open':openAuditDetail(d.id);break;
    case 'aud-export':{const rows=[['Audit ID','UTC','WIB','Event','Actor','Role','Vendor Code','IP','Browser','Detail','Price','Status','Reason','PrevHash','Hash']];
      filteredAudit().forEach(e=>rows.push([e.id,utc(e.ts),dtw(e.ts),e.type,e.actor,e.role,e.vendorCode,e.ip,uaShort(e.ua),e.detail,e.price||'',e.status,e.reason,e.prevHash,e.hash]));
      download('sicepat-audit-evidence.csv',csv(rows),'text/csv;charset=utf-8');toast('ok','Audit diekspor',filteredAudit().length+' baris evidence.');break;}
    case 'aud-verify':{let prev='GENESIS',bad=null;
      for(const e of S.audit){const core={id:e.id,ts:e.ts,type:e.type,actor:e.actor,role:e.role,vendorCode:e.vendorCode,ip:e.ip,ua:e.ua,detail:e.detail,price:e.price,status:e.status,reason:e.reason};
        const h=fnv(prev+JSON.stringify(core));if(h!==e.hash||e.prevHash!==prev){bad=e.id;break;}prev=e.hash;}
      if(bad){Audio_.reject();toast('err','Integritas gagal','Rantai putus pada '+bad+'.');}
      else{Audio_.accept();openModal({eyebrow:'Integrity Check',tone:'l',title:'Rantai audit utuh',sub:S.audit.length+' record terverifikasi berurutan.',
        body:`<div class="valid ok">${ICON.ok}<span>Setiap record memuat prevHash dan hash yang cocok. Head: <b class="mono">${esc(S.audit[S.audit.length-1].hash)}</b></span></div>
          <p class="hint" style="margin-top:12px">Prototipe memakai FNV-1a sebagai checksum demonstrasi. Produksi: SHA-256, append-only storage, dan arsip WORM dengan verifikasi terpisah sesuai BRD §11.</p>`,
        footer:`<button class="btn p" data-act="modal-close">Tutup</button>`});}
      break;}
    /* reports */
    case 'rep-gen':{const scope=d.scope||'full';
      if(A.status!=='Closed'){toast('warn','Auction belum Closed','Report final dibuat setelah penutupan. Gunakan Close sekarang bila perlu.');return;}
      commit(()=>genReport(A.id,scope,PROC.name));break;}
    case 'rep-open':openReport(d.id,d.scope);break;
    case 'rep-scope':UI.reportScope=d.scope;openReport(UI.reportOpen,d.scope);break;
    case 'rep-close':closeReport();break;
    case 'rep-print':window.print();break;
    case 'rep-html':{const rep=S.reports.find(r=>r.id===d.id);if(!rep)return;
      const html='<!doctype html><html lang="id"><head><meta charset="utf-8"><title>'+rep.id+'</title><style>body{margin:0;background:#fff;font-family:system-ui,sans-serif}'+REPORT_CSS.replace(/@media print\{[\s\S]*$/,'')+'</style></head><body>'+reportHTML(rep,UI.reportScope)+'</body></html>';
      download(rep.id.replace(/\//g,'-')+'.html',html,'text/html;charset=utf-8');toast('ok','HTML diunduh','Dapat dibuka & dicetak ke PDF.');break;}
    case 'rep-csv':{const rep=S.reports.find(r=>r.id===d.id);if(rep)reportCSV(rep);break;}
    /* questions */
    case 'q-opt':{const q=d.q,i=parseInt(d.i,10);UI.decisions[q]=Object.assign({},UI.decisions[q],{opt:i});store.set('sce.decisions',UI.decisions);paintQuestions();Audio_.ui();break;}
    case 'q-clear':UI.decisions={};store.set('sce.decisions',UI.decisions);paintQuestions();toast('info','Jawaban direset','Semua pertanyaan kembali terbuka.');break;
    case 'q-export':{let md='# SiCepat Live Reverse Auction — Pertanyaan Finalisasi\n\nBRD v4.0 · Diekspor '+dtw(Date.now())+' WIB oleh '+PROC.name+'\n\n';
      let n=0;QUESTIONS.forEach((q,i)=>{const dd=UI.decisions[q.id]||{};if(dd.opt!=null)n++;
        md+='## Q'+(i+1)+' · '+q.area+'\n**'+q.q+'**\n\n'+(q.why?'_'+q.why+'_\n\n':'')+
          '- Keputusan: '+(dd.opt!=null?q.opts[dd.opt]:'**BELUM DIJAWAB**')+'\n- Rekomendasi: '+q.opts[q.rec]+'\n- Catatan: '+(dd.note||'—')+'\n\n';});
      md+='---\nTerjawab: '+n+'/'+QUESTIONS.length+'\n';
      download('sicepat-pertanyaan-finalisasi.md',md,'text/markdown;charset=utf-8');toast('ok','Markdown diekspor',n+'/'+QUESTIONS.length+' pertanyaan terjawab.');break;}
    /* vendor room */
    case 'v-auc':UI.vAucId=d.id;UI.receipt=null;UI.bidInput='';render();break;
    case 'v-chip':{const lb=lastBid(myAuc().id,UI.vCode);const base=lb?lb.price:NaN;
      let nv;
      if(d.copylast)nv=base;
      else if(d.p)nv=Math.floor(base*(1-parseFloat(d.p)/100)/1000)*1000;
      else nv=base-parseInt(d.v,10);
      if(isNaN(nv)||nv<=0){toast('warn','Belum ada harga acuan','Kirim penawaran pertama secara manual — bebas tanpa ceiling.');return;}
      UI.bidInput=String(nv);const i=$('#vInput');if(i){i.value=NF.format(nv);i.focus();}updateBidValidation();Audio_.soft();break;}
    case 'v-submit':openConfirm();break;
    case 'v-confirm':doConfirm(parseInt(d.val,10),d.idem);break;
    case 'v-ack-open':{const a=myAuc(),r=rfqOf(a),rev=r.revisions[r.revisions.length-1];
      openModal({eyebrow:'RFQ v'+r.version,tone:'m',title:'Acknowledgment revisi RFQ',sub:'Wajib disetujui sebelum bidding dilanjutkan.',
        body:`<div class="valid ${rev.material?'err':'idle'}">${ICON.warn}<span><b>${rev.material?'Perubahan material':'Perubahan non-material'}</b> — ${esc(rev.reason)}</span></div>
          <div class="card" style="margin-top:14px;background:var(--ink-900)"><div class="card-b">
            <div class="eyebrow c"><i></i>Detail perubahan</div><p style="font-size:13px;margin-top:8px;line-height:1.6">${esc(rev.changes)}</p>
            <div class="divider"></div>${[['Quantity',r.qty],['Delivery',r.delivery],['Payment',r.payment],['Warranty/SLA',r.warranty],['Versi',r.version+' · '+dtw(rev.ts)]]
              .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${f[0]}</b><span style="font-size:12px;text-align:right;max-width:60%">${esc(f[1])}</span></div>`).join('')}</div></div>
          <label class="ck" style="margin-top:14px"><input type="checkbox" id="ackck"><i></i><span style="font-size:12.5px">Saya atas nama <b>${esc(vName(UI.vCode))}</b> telah membaca dan menyetujui RFQ v${r.version}.</span></label>`,
        footer:`<button class="btn" data-act="modal-close">Nanti</button><button class="btn p" data-act="v-ack-do">Setujui & lanjutkan</button>`});break;}
    case 'v-ack-do':{const ck=$('#ackck');if(!ck||!ck.checked){toast('warn','Centang pernyataan','Anda harus menyetujui revisi sebelum melanjutkan.');return;}
      const a=myAuc(),r=rfqOf(a);closeModal();
      commit(()=>{a.acks[UI.vCode]=r.version;
        logAudit('RFQ_ACKNOWLEDGED',{vendorCode:UI.vCode,actor:vendor(UI.vCode).username,detail:'Acknowledge RFQ '+r.number+' v'+r.version,status:'Accepted'});
        logEvent(a.id,'RFQ Acknowledged',vName(UI.vCode)+' menyetujui v'+r.version+'.',vendor(UI.vCode).username);});
      Audio_.accept();toast('ok','Acknowledgment tercatat','Anda dapat kembali menawar saat auction Live.');break;}
    case 'v-report':{const a=myAuc();let rep=S.reports.filter(r=>r.auctionId===a.id&&r.scope==='vendor').pop();
      if(!rep){commit(()=>{rep=genReport(a.id,'vendor',vName(UI.vCode));});}
      openReport(rep.id,'vendor');break;}
    case 'v-export':{const a=myAuc();const rows=[['Bid ID','Seq','Price Exclude PPN','WIB','UTC','Status']];
      bidsOf(a.id,UI.vCode).forEach(b=>rows.push([b.id,b.seq,b.price,dtw(b.ts),utc(b.ts),'Accepted']));
      S.attempts.filter(x=>x.auctionId===a.id&&x.vendorCode===UI.vCode).forEach(x=>rows.push([x.id,'',x.price,dtw(x.ts),utc(x.ts),'Rejected: '+x.reason]));
      download('bid-history-'+UI.vCode+'.csv',csv(rows),'text/csv;charset=utf-8');toast('ok','Bid history diunduh','Termasuk rejected attempt dan alasannya.');break;}
    case 'pwd-save':{const p1=($('#np1')||{}).value||'',p2=($('#np2')||{}).value||'';
      if(p1.length<12){toast('err','Password terlalu pendek','Minimal 12 karakter.');return;}
      if(p1!==p2){toast('err','Konfirmasi tidak cocok','Ulangi password dengan benar.');return;}
      const v=vendor(UI.vCode);closeAllModals();
      commit(()=>{v.mustChange=false;logAudit('PASSWORD_CHANGED',{vendorCode:v.code,actor:v.username,detail:'Password diganti pada login pertama (hash disimpan).',status:'Accepted'});});
      Audio_.accept();toast('ok','Password diperbarui','Anda dapat masuk Bidding Room.');break;}
  }
});
document.addEventListener('input',e=>{
  const t=e.target.closest('[data-act],#vInput');if(!t)return;
  const act=t.dataset.act;
  if(t.id==='vInput'){const digits=t.value.replace(/\D/g,'').slice(0,15);UI.bidInput=digits;
    t.value=digits?NF.format(parseInt(digits,10)):'';updateBidValidation();return;}
  switch(act){
    case 'ven-q':UI.venQ=t.value;UI.viewId='';paintVendorTab();break;
    case 'auc-q':UI.aucQ=t.value;paintAuctionTab();break;
    case 'aud-q':UI.audQ=t.value;paintAuditTab();break;
    case 'q-note':{const q=t.dataset.q;UI.decisions[q]=Object.assign({},UI.decisions[q],{note:t.value});store.set('sce.decisions',UI.decisions);break;}
    case 'rail-window':case 'rail-dur':{const a=activeAuc();const v=parseInt(t.value,10);
      t.style.setProperty('--p',((v-t.min)/(t.max-t.min)*100)+'%');
      if(act==='rail-window')a.ext.window=v;else a.ext.duration=v;syncRail();broadcast();break;}
    case 'rail-activity':UI.activity=parseInt(t.value,10);t.style.setProperty('--p',t.value+'%');syncRail();break;
    case 'rail-latency':UI.latency=parseInt(t.value,10);t.style.setProperty('--p',((t.value-t.min)/(t.max-t.min)*100)+'%');syncRail();break;
  }
});
document.addEventListener('change',e=>{
  const t=e.target.closest('[data-act]');if(!t)return;
  switch(t.dataset.act){
    case 'auc-pick':UI.aucId=t.value;render();break;
    case 'ven-status':UI.venStatus=t.value;UI.viewId='';paintVendorTab();break;
    case 'ven-sort':UI.venSort=t.value;paintVendorTab();break;
    case 'auc-status':UI.aucStatus=t.value;paintAuctionTab();break;
    case 'auc-sort':UI.aucSort=t.value;paintAuctionTab();break;
    case 'aud-type':UI.audType=t.value;paintAuditTab();break;
    case 'aud-status':UI.audStatus=t.value;paintAuditTab();break;
    case 'rail-close':{const a=activeAuc();commit(()=>{a.closeMethod=t.value;logEvent(a.id,'Closing Method Changed','Metode penutupan diubah menjadi '+(t.value==='auto'?'Auto Extension':'Hard Close')+'.');});
      toast('info','Metode penutupan diubah',t.value==='auto'?'Auto extension aktif.':'Hard close — bid ditolak setelah end time.');break;}
    case 'v-account':UI.vCode=t.value;UI.receipt=null;UI.bidInput='';render();maybeForcePassword();break;
    case 'ven-sel':{const c=t.dataset.code;if(t.checked)UI.venSel.add(c);else UI.venSel.delete(c);paintVendorTab();break;}
    case 'ven-selall':{const l=filteredVendors();if(t.checked)l.forEach(v=>UI.venSel.add(v.code));else l.forEach(v=>UI.venSel.delete(v.code));paintVendorTab();break;}
  }
});
document.addEventListener('keydown',e=>{
  if(e.target&&e.target.id==='vInput'&&e.key==='Enter'){e.preventDefault();openConfirm();}
});
function promptReason(title,sub,label,fn){
  openModal({eyebrow:'Lifecycle',tone:'m',title,sub,
    body:`<div class="field"><label>Alasan *</label><textarea class="inp" id="pr_reason" placeholder="Tuliskan alasan yang akan tercatat pada audit trail…"></textarea></div>`,
    footer:`<button class="btn" data-act="modal-close">Batal</button><button class="btn p" id="pr_go">${esc(label)}</button>`,
    onMount(w){w.querySelector('#pr_go').addEventListener('click',()=>{const v=(w.querySelector('#pr_reason').value||'').trim();
      if(!v){toast('err','Alasan wajib diisi','Audit trail memerlukan alasan.');return;}closeModal();fn(v);});}});
}
function openSessionPopover(){
  const isV=UI.page==='vendor',v=vendor(UI.vCode);
  openDrawer({eyebrow:'Session & Identity',tone:'b',title:isV?v.name:PROC.name,sub:(isV?v.username:PROC.username)+' · '+(isV?'Vendor':'Procurement'),
    body:`${[['Role',isV?'Vendor':PROC.role],['Vendor Code',isV?v.code:'—'],['IP (CF-Connecting-IP)',isV?v.ip:PROC.ip],
      ['Browser',uaShort(navigator.userAgent)],['Login',dtw(UI.session.start)],['Sisa sesi idle',cdms(sessionLeft())],
      ['Kebijakan sesi','1 session aktif · timeout 30 menit tidak aktif'],['Cookie','Secure · HttpOnly · SameSite'],['Password','Hash at rest · min. 12 karakter']]
      .map(f=>`<div class="ctrl-row"><b style="color:var(--muted);font-size:11.5px">${esc(f[0])}</b><span style="font-size:12.5px;text-align:right;max-width:60%">${esc(f[1])}</span></div>`).join('')}
      <div class="divider"></div>
      <div class="eyebrow a"><i></i>Uji kebijakan sesi</div>
      <p class="hint" style="margin:9px 0 12px">Simulasikan login dari perangkat lain: sesi ini akan dicabut sesuai aturan single active session, dan tercatat pada audit trail.</p>
      <button class="btn sm w" data-act="second-device">Simulasikan login perangkat kedua</button>
      <div class="divider"></div>
      <div class="eyebrow c"><i></i>Peran lain</div>
      <p class="hint" style="margin-top:8px">Auditor (${esc(AUDITOR.username)}) memiliki akses read-only ke RFQ, seluruh bid history, ranking lengkap, audit evidence, dan laporan — tidak dapat submit atau mengubah data.</p>`,
    footer:`<button class="btn d sm" data-act="logout">Keluar / akhiri sesi</button>`});
}

/* ==================================================================
   TICK — clock, lifecycle, bots, session
   ================================================================== */
let lastTickSec=-1;
function tick(){
  claimLeader();updateClock();
  const now=Date.now();
  if(isLeader){
    S.auctions.forEach(a=>{
      if(a.status==='Upcoming'&&a.startMode==='Scheduled'&&a.scheduledAt&&now>=a.scheduledAt){
        a.startTime=a.scheduledAt;a.endTime=now+a.duration;a.status='Live';a.ext.used=0;
        a.sessions.push({n:a.sessions.length+1,start:a.startTime,end:null,reason:'Scheduled start oleh server'});
        a.participants.forEach(c=>{if(!a.acks[c])a.acks[c]=rfqOf(a).version;});
        logEvent(a.id,'Auction Started','Scheduled start otomatis oleh server.');
        logAudit('AUCTION_STARTED',{actor:'system',detail:'Scheduled start '+a.code,status:'Accepted'});
        broadcast();render();Audio_.rank();toast('ok','Auction dimulai otomatis',a.code+' kini Live.');
      }
      if(a.status==='Live'&&now>=a.endTime){doClose(a,true);broadcast();render();}
    });
    /* bot acknowledgment */
    Object.keys(UI.botAck).forEach(c=>{if(now>=UI.botAck[c]){delete UI.botAck[c];
      S.auctions.forEach(a=>{if(a.participants.includes(c)&&ackPending(a,c)){a.acks[c]=rfqOf(a).version;
        logAudit('RFQ_ACKNOWLEDGED',{vendorCode:c,actor:(vendor(c)||{}).username,detail:'Acknowledge RFQ v'+rfqOf(a).version,status:'Accepted'});
        logEvent(a.id,'RFQ Acknowledged',vName(c)+' menyetujui revisi.',(vendor(c)||{}).username);}});
      broadcast();render();}});
    /* bot bidding */
    const live=S.auctions.find(a=>a.status==='Live');
    if(live&&UI.simOn&&UI.activity>0&&now>=UI.nextBot){
      const gap=Math.max(2600,26000-UI.activity*230);
      UI.nextBot=now+gap*(.65+Math.random()*.8);
      const cands=live.participants.filter(c=>c!==UI.vCode&&!ackPending(live,c)&&vendor(c));
      if(cands.length){
        const c=pick(cands),v=vendor(c),lb=lastBid(live.id,c);
        if(lb){
          if(Math.random()<.12){
            const r=commitBid(live,c,lb.price,null,{silent:true});
            if(!r.ok){broadcast();render();}
          }else{
            const dec=Math.max(1,Math.round(lb.price*(0.0015+Math.random()*0.0075)/500000)*500000);
            const np=lb.price-dec;
            if(np>0&&(!v.floor||np>=v.floor)){
              const r=commitBid(live,c,np,null,{silent:true});
              if(r.ok){broadcast();render();Audio_.soft();
                if(UI.page==='vendor'&&UI.vAucId===live.id){/* rank shift feedback */}
              }
            }
          }
        }
      }
    }
  }
  /* countdown & session UI */
  if(UI.page==='proc'&&UI.tab==='ops')updateOpsCountdown();
  if(UI.page==='vendor'){
    const a=myAuc(),rem=remaining(a),el=$('#vCdVal');
    if(el)el.textContent=cdms(rem);
    const s=$('#vSess');if(s){const left=sessionLeft();s.textContent='Sesi '+cdms(left);s.className='tag '+(left<5*60000?'warn':'ok');}
    const sec=Math.floor(rem/1000);
    if(a.status==='Live'&&sec<=10&&sec>0&&sec!==lastTickSec&&!document.hidden){Audio_.tick();}
    lastTickSec=sec;
    if(a.status==='Live'&&rem<=60000){const box=$('#vStatus .cd');if(box)box.className='cd '+(rem<=10000?'crit':'warn');}
  }
  if(!UI.locked&&sessionLeft()<=0)lockScreen('Tidak ada aktivitas selama 30 menit. Sesi berakhir otomatis sesuai kebijakan keamanan.');
}

/* ==================================================================
   RENDER ROOT + BOOT
   ================================================================== */
function render(){
  renderHeader();
  const app=$('#app');
  if(UI.page==='proc'){if(app.dataset.mount!=='proc:'+UI.tab)mountProc();paintProc();}
  else{if(app.dataset.mount!=='vendor')mountVendor();paintVendor();}
}
window.addEventListener('hashchange',()=>{const p=location.hash.replace('#','');
  if((p==='vendor'||p==='proc')&&p!==UI.page){UI.page=p;render();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
window.addEventListener('resize',()=>{if(UI.page==='proc'&&UI.tab==='ops')paintChart(activeAuc());},{passive:true});

render();updateClock();
setInterval(tick,1000);
setTimeout(()=>{
  toast('info','12 pertanyaan finalisasi menunggu','Buka tab Pertanyaan Terbuka di Konsol Procurement untuk menjawab & mengekspor.',{label:'Buka sekarang',fn:()=>{UI.page='proc';UI.tab='q';location.hash='proc';render();window.scrollTo({top:0,behavior:'smooth'});}},11000);
},1400);
setTimeout(()=>{toast('ok','Auction Live','6 vendor peserta · harga Lumpsum IDR Exclude PPN · auto extension aktif.');},600);
if(UI.page==='vendor')maybeForcePassword();
