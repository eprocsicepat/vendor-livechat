
(function(){
"use strict";
if(typeof S==='undefined'||typeof render!=='function'){console.error('[SiCepat PDF/Mail] Letakkan add-on setelah script utama.');return;}

/* ============================== 1. PDF ENGINE (tanpa library) ============================== */
const PDFLIB=(function(){
  const REG=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const BLD=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  const MAP={'–':'-','—':'-','−':'-','’':"'",'‘':"'",'“':'"','”':'"','…':'...','×':'x','▲':'^','▼':'v','→':'->','✓':'v','•':'·','≥':'>=','≤':'<=','\u00a0':' ','\t':'  ','\u200b':''};
  function win(s){s=String(s==null?'':s).replace(/[–—−’‘“”…×▲▼→✓•≥≤\u00a0\t\u200b]/g,c=>MAP[c]||' ');
    let o='';for(const ch of s){o+=(ch.codePointAt(0)<256?ch:'?');}return o;}
  function pstr(s){let o='';for(const ch of win(s)){const c=ch.charCodeAt(0);
    if(ch==='('||ch===')'||ch==='\\')o+='\\'+ch;else if(c<32)o+=' ';else if(c>126)o+='\\'+c.toString(8).padStart(3,'0');else o+=ch;}return o;}
  function cw(ch,b,m){if(m)return 600;const c=ch.charCodeAt(0);const t=b?BLD:REG;return (c>=32&&c<=126)?t[c-32]:556;}
  function tw(s,size,b,m){s=win(s);let t=0;for(const ch of s)t+=cw(ch,b,m);return t*size/1000;}

  class Doc{
    constructor(o){o=o||{};this.opt=o;this.W=595.28;this.H=841.89;this.M=42;this.bottom=62;
      this.pages=[];this.ops=[];this.y=this.H-78;}
    col(hex){const n=parseInt(hex.slice(1),16);return ((n>>16&255)/255).toFixed(3)+' '+((n>>8&255)/255).toFixed(3)+' '+((n&255)/255).toFixed(3);}
    op(s){this.ops.push(s);}
    text(t,x,y,size,o){o=o||{};this.op('BT /'+(o.mono?'F3':o.bold?'F2':'F1')+' '+size+' Tf '+this.col(o.color||'#161A22')+' rg '+x.toFixed(2)+' '+y.toFixed(2)+' Td ('+pstr(t)+') Tj ET');}
    rect(x,y,w,h,hex){this.op(this.col(hex)+' rg '+x.toFixed(2)+' '+y.toFixed(2)+' '+w.toFixed(2)+' '+h.toFixed(2)+' re f');}
    rule(y,hex,x1,x2,t){this.rect(x1==null?this.M:x1,y,(x2==null?this.W-this.M:x2)-(x1==null?this.M:x1),t||0.6,hex);}
    breakPage(){this.pages.push(this.ops);this.ops=[];this.y=this.H-78;}
    ensure(h){if(this.y-h<this.bottom)this.breakPage();}
    spacer(h){this.y-=h;}
    wrap(t,maxW,size,b,m){t=win(t).replace(/\s+/g,' ').trim();if(!t)return[''];
      const out=[];let cur='';
      for(const wd of t.split(' ')){
        if(tw(wd,size,b,m)>maxW){if(cur){out.push(cur);cur='';}let pc='';
          for(const ch of wd){if(tw(pc+ch,size,b,m)>maxW&&pc){out.push(pc);pc=ch;}else pc+=ch;}cur=pc;continue;}
        const cd=cur?cur+' '+wd:wd;
        if(tw(cd,size,b,m)<=maxW)cur=cd;else{out.push(cur);cur=wd;}}
      if(cur)out.push(cur);return out.length?out:[''];}
    title(t,sub){this.ensure(70);this.text(t,this.M,this.y,17,{bold:true});this.y-=21;
      if(sub){this.p(sub,{size:10.5,color:'#3A3428',bold:true});}this.y-=2;}
    p(t,o){o=o||{};const size=o.size||9;const ls=this.wrap(t,this.W-2*this.M,size,o.bold,false);
      ls.forEach(l=>{this.ensure(size*1.45);this.text(l,this.M,this.y,size,{color:o.color||'#2A2E38',bold:o.bold});this.y-=size*1.45;});this.y-=3;}
    h2(t){this.ensure(40);this.y-=8;this.text(win(t).toUpperCase(),this.M,this.y,9.5,{bold:true,color:'#A50E17'});
      this.y-=6;this.rule(this.y,'#E01B24',null,null,1.1);this.y-=13;}
    note(t){const size=8.6,cwid=this.W-2*this.M-22,ls=this.wrap(t,cwid,size,false,false);
      const h=ls.length*11.6+14;this.ensure(h+6);
      this.rect(this.M,this.y-h,this.W-2*this.M,h,'#FFF6E4');this.rect(this.M,this.y-h,3,h,'#E0A21B');
      let yy=this.y-11;ls.forEach(l=>{this.text(l,this.M+12,yy,size,{color:'#5A4A22'});yy-=11.6;});this.y-=h+8;}
    kv(pairs){const rows=[];for(let i=0;i<pairs.length;i+=2){const a=pairs[i],b=pairs[i+1]||['',''];
      rows.push([a[0],a[1],b[0],b[1]]);}
      this.table(null,rows,[0.155,0.345,0.155,0.345],{bare:true,size:8.4,boldCols:[0,2],color:'#22262F'});}
    bars(items){const max=Math.max.apply(null,items.map(i=>i.value))||1;const cwid=this.W-2*this.M;
      items.forEach((it,i)=>{this.ensure(20);const bw=(cwid-190)*(it.value/max);
        this.text(it.label,this.M,this.y,8.2,{mono:true,color:'#3A3428'});
        this.rect(this.M+62,this.y-2,Math.max(2,bw),9,i===0?'#8FC31B':'#E01B24');
        const v=it.text;this.text(v,this.W-this.M-tw(v,8.2,false,true),this.y,8.2,{mono:true,bold:i===0});
        this.y-=16;});this.y-=6;}
    table(head,rows,fr,o){o=o||{};const cwid=this.W-2*this.M,ws=fr.map(f=>f*cwid);
      const size=o.size||8.2,lead=size*1.36,pad=4.5,self=this;
      const lines=(t,i)=>self.wrap(t,ws[i]-2*pad,size,(o.boldCols||[]).includes(i),(o.monoCols||[]).includes(i));
      const drawHead=()=>{if(!head)return;const hs=head.map((h,i)=>self.wrap(h,ws[i]-2*pad,7.4,true,false));
        const h=Math.max.apply(null,hs.map(l=>l.length))*10+2*pad;self.ensure(h+24);
        self.rect(self.M,self.y-h,cwid,h,'#EDE6DA');let x=self.M;
        hs.forEach((ls,i)=>{let yy=self.y-pad-7.4;ls.forEach(l=>{self.text(l,x+pad,yy,7.4,{bold:true,color:'#4A4438'});yy-=10;});x+=ws[i];});
        self.y-=h;};
      drawHead();
      rows.forEach((r,ri)=>{
        const ls=r.map((c,i)=>lines(String(c==null?'':c),i));
        const h=Math.max.apply(null,[1].concat(ls.map(l=>l.length)))*lead+2*pad;
        if(self.y-h<self.bottom){self.breakPage();drawHead();}
        const hi=o.highlight&&o.highlight(ri);
        if(hi)self.rect(self.M,self.y-h,cwid,h,'#F0F7DE');
        else if(!o.bare&&ri%2===1)self.rect(self.M,self.y-h,cwid,h,'#FAF7F2');
        let x=self.M;
        ls.forEach((ll,i)=>{let yy=self.y-pad-size;
          const mono=(o.monoCols||[]).includes(i),bold=(o.boldCols||[]).includes(i)||hi;
          ll.forEach(l=>{const lw=tw(l,size,bold,mono);
            const px=(o.align&&o.align[i]==='r')?x+ws[i]-pad-lw:x+pad;
            self.text(l,px,yy,size,{bold:bold,mono:mono,color:o.color||'#22262F'});yy-=lead;});
          x+=ws[i];});
        self.y-=h;self.rule(self.y,'#DED5C6');});
      this.y-=8;}
    chrome(i,N){const save=this.ops;this.ops=[];
      this.rect(this.M,this.H-48,24,24,'#E01B24');this.text('SC',this.M+4.5,this.H-40,11,{bold:true,color:'#FFFFFF'});
      this.text('PT SiCepat Ekspres Indonesia',this.M+32,this.H-33,10.5,{bold:true});
      this.text('Procurement Department · Live Reverse Auction System v4.0',this.M+32,this.H-44,7.4,{color:'#5A5346'});
      const id=this.opt.docId||'';this.text(id,this.W-this.M-tw(id,8.5,true),this.H-33,8.5,{bold:true});
      const tg=(this.opt.tag||'')+' · Halaman '+i+' / '+N;
      this.text(tg,this.W-this.M-tw(tg,7.4),this.H-44,7.4,{color:'#5A5346'});
      this.rule(this.H-56,'#161A22',null,null,1.2);
      this.rule(48,'#C9BFAE');
      this.text(this.opt.footer||'Dokumen dibuat otomatis setelah status Closed. Ranking #1 bukan penetapan pemenang otomatis.',this.M,38,7,{color:'#5A5346'});
      const c='Checksum '+(this.opt.checksum||'-');
      this.text(c,this.W-this.M-tw(c,7,false,true),38,7,{mono:true,color:'#5A5346'});
      const out=this.ops;this.ops=save;return out;}
    build(){let pages=this.pages.concat([this.ops]).filter(p=>p.length);if(!pages.length)pages=[[]];
      const N=pages.length,defs=[];let next=7;const kids=[];
      pages.forEach((p,i)=>{const pn=next++,cn=next++;kids.push(pn+' 0 R');
        const content=this.chrome(i+1,N).concat(p).join('\n');
        defs[pn]='<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+this.W.toFixed(2)+' '+this.H.toFixed(2)+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents '+cn+' 0 R >>';
        defs[cn]='<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream';});
      defs[1]='<< /Type /Catalog /Pages 2 0 R >>';
      defs[2]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+N+' >>';
      defs[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
      defs[4]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
      defs[5]='<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>';
      const d=new Date(),pd=n=>String(n).padStart(2,'0');
      const ds='D:'+d.getFullYear()+pd(d.getMonth()+1)+pd(d.getDate())+pd(d.getHours())+pd(d.getMinutes())+pd(d.getSeconds())+"+07'00'";
      defs[6]='<< /Title ('+pstr(this.opt.title||'Report')+') /Author (PT SiCepat Ekspres Indonesia - Procurement) /Producer (SiCepat Live Reverse Auction v4.0) /CreationDate ('+ds+') >>';
      let out='%PDF-1.4\n';const off=[];
      for(let i=1;i<next;i++){off[i]=out.length;out+=i+' 0 obj\n'+defs[i]+'\nendobj\n';}
      const xr=out.length;out+='xref\n0 '+next+'\n0000000000 65535 f \n';
      for(let i=1;i<next;i++)out+=String(off[i]).padStart(10,'0')+' 00000 n \n';
      out+='trailer\n<< /Size '+next+' /Root 1 0 R /Info 6 0 R >>\nstartxref\n'+xr+'\n%%EOF';
      const b=new Uint8Array(out.length);for(let i=0;i<out.length;i++)b[i]=out.charCodeAt(i)&255;return b;}
  }
  return {Doc:Doc,width:tw,win:win};
})();

/* ============================== 2. ZIP + EML (attachment asli) ============================== */
const CRCT=(function(){const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function crc32(u8){let c=0xFFFFFFFF;for(let i=0;i<u8.length;i++)c=CRCT[(c^u8[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function sceZip(files){
  const enc=new TextEncoder(),parts=[],central=[];let offset=0;const now=new Date();
  const time=((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1))&0xFFFF;
  const date=(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate())&0xFFFF;
  files.forEach(f=>{const nm=enc.encode(f.name),data=f.bytes,crc=crc32(data);
    const lh=new DataView(new ArrayBuffer(30));
    lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0,true);lh.setUint16(8,0,true);
    lh.setUint16(10,time,true);lh.setUint16(12,date,true);lh.setUint32(14,crc,true);
    lh.setUint32(18,data.length,true);lh.setUint32(22,data.length,true);lh.setUint16(26,nm.length,true);lh.setUint16(28,0,true);
    parts.push(new Uint8Array(lh.buffer),nm,data);
    const ch=new DataView(new ArrayBuffer(46));
    ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0,true);ch.setUint16(10,0,true);
    ch.setUint16(12,time,true);ch.setUint16(14,date,true);ch.setUint32(16,crc,true);ch.setUint32(20,data.length,true);ch.setUint32(24,data.length,true);
    ch.setUint16(28,nm.length,true);ch.setUint16(30,0,true);ch.setUint16(32,0,true);ch.setUint16(34,0,true);ch.setUint16(36,0,true);
    ch.setUint32(38,0,true);ch.setUint32(42,offset,true);
    central.push(new Uint8Array(ch.buffer),nm);
    offset+=30+nm.length+data.length;});
  const cdSize=central.reduce((s,x)=>s+x.length,0);
  const eo=new DataView(new ArrayBuffer(22));
  eo.setUint32(0,0x06054b50,true);eo.setUint16(8,files.length,true);eo.setUint16(10,files.length,true);
  eo.setUint32(12,cdSize,true);eo.setUint32(16,offset,true);
  const all=parts.concat(central,[new Uint8Array(eo.buffer)]);
  const out=new Uint8Array(all.reduce((s,x)=>s+x.length,0));let p=0;all.forEach(x=>{out.set(x,p);p+=x.length;});
  return out;
}
function b64(u8){let s='';const C=0x8000;for(let i=0;i<u8.length;i+=C)s+=String.fromCharCode.apply(null,u8.subarray(i,i+C));return btoa(s);}
const w64=s=>s.replace(/(.{76})/g,'$1\r\n');
function sceEml(o){
  const B='----=_SiCepat_'+Math.random().toString(36).slice(2).toUpperCase(),enc=new TextEncoder(),L=[];
  const subj=/^[\x20-\x7E]*$/.test(o.subject)?o.subject:'=?UTF-8?B?'+b64(enc.encode(o.subject))+'?=';
  L.push('To: '+o.to);if(o.cc)L.push('Cc: '+o.cc);
  L.push('From: procurement.console@sicepat.com','Subject: '+subj,'Date: '+new Date().toUTCString().replace('GMT','+0000'),
    'X-Unsent: 1','MIME-Version: 1.0','Content-Type: multipart/mixed; boundary="'+B+'"','','--'+B,
    'Content-Type: text/plain; charset="utf-8"','Content-Transfer-Encoding: base64','',w64(b64(enc.encode(o.body))));
  o.files.forEach(f=>{L.push('--'+B,'Content-Type: application/pdf; name="'+f.name+'"',
    'Content-Disposition: attachment; filename="'+f.name+'"','Content-Transfer-Encoding: base64','',w64(b64(f.bytes)));});
  L.push('--'+B+'--','');
  return enc.encode(L.join('\r\n'));
}

/* ============================== 3. REPORT PDF BUILDERS ============================== */
const PDFSTORE={};
S.pdfArtifacts=S.pdfArtifacts||[];
S.emailDispatch=S.emailDispatch||[];
UI.autoEmail=store.get('sce.autoemail',true);
UI.mailTo=store.get('sce.mailto','procurment@sicepat.com');
UI.mailCc=store.get('sce.mailcc','');
UI.kinds=store.get('sce.pdfkinds',['full','exec','rank','bids','evid','rfq','life']);
if(typeof AUD_TYPES!=='undefined'){AUD_TYPES.push('REPORT_PDF_GENERATED','REPORT_EMAIL_DRAFT');}

const kb=n=>n<1024?n+' B':(n/1024).toFixed(0)+' KB';
const dataOf=rep=>rep.data||snapshot(S,rep.auctionId);
function stats(d){const firsts={};d.bids.forEach(b=>{if(!(b.vendorCode in firsts))firsts[b.vendorCode]=b.price;});
  const base=Math.max.apply(null,[0].concat(Object.keys(firsts).map(k=>firsts[k])));
  const lead=d.ranking[0];
  return {base:base,lead:lead,drop:(lead&&base)?pct(lead.price,base):0,accepted:d.bids.length,rejected:d.attempts.length,part:d.participants.length};}
function newDoc(rep,title,tag){return new PDFLIB.Doc({title:title,docId:rep.id+' · v'+rep.version,tag:tag,checksum:rep.checksum});}
function masker(mask,me){return {n:(c,n)=>(mask&&c!==me)?'xxxx':n,p:(c,p)=>(mask&&c!==me)?'xxxx':idr(p)};}

const SEC={
  ident(doc,rep,d){const a=d.auction,r=d.rfq;doc.h2('1. Report Identification');
    doc.kv([['Report ID',rep.id],['Version','v'+rep.version],['Auction ID',a.code],['RFQ Number',r.number],
      ['Generated',dtw(rep.generatedAt)+' WIB'],['Generated By',rep.generatedBy],['Scope',rep.scope==='full'?'Procurement / Auditor':'Vendor (masked)'],['Checksum',rep.checksum]]);},
  rfq(doc,d){const r=d.rfq;doc.h2('2. RFQ Information');
    doc.kv([['RFQ Number',r.number],['RFQ Date',dw(r.date)],['PR Reference',r.pr||'-'],['Procurement PIC',r.pic],
      ['Quantity',r.qty],['Delivery',r.delivery],['Payment Terms',r.payment],['Warranty / SLA',r.warranty]]);
    doc.p(r.desc);
    doc.p('Attachment references: '+(r.att.length?r.att.map(x=>x.n+' ('+x.s+')').join(', '):'-'),{size:8.4,color:'#5A5346'});
    doc.table(['Versi','Timestamp (WIB)','Editor','Alasan','Detail Perubahan','Material'],
      d.rfq.revisions.map(v=>['v'+v.v,dtw(v.ts),v.editor,v.reason,v.changes,v.material?'YA':'Tidak']),
      [0.06,0.17,0.14,0.19,0.36,0.08],{size:7.8});},
  ack(doc,d){doc.h2('2b. Vendor Acknowledgment');
    doc.table(['Vendor Code','Vendor Name','Acknowledge RFQ','Status'],
      d.participants.map(p=>[p.code,p.name,'v'+(p.ack||0),(p.ack||0)>=d.rfq.version?'Acknowledged':'Pending']),
      [0.14,0.46,0.2,0.2],{size:8});},
  config(doc,d){const a=d.auction;doc.h2('3. Auction Configuration');
    doc.kv([['Title',a.title],['URL Reference','auction.sicepat.com/auction/'+a.slug],
      ['Start',a.startTime?dtw(a.startTime):'-'],['End',a.endTime?dtw(a.endTime):'-'],
      ['Start Method',a.startMode],['Closing Method',a.closeMethod==='auto'?'Auto Extension':'Hard Close'],
      ['Extension','trigger '+a.ext.window+'s / +'+a.ext.duration+'s / max '+a.ext.max+' (terpakai '+a.ext.used+')'],
      ['Participant Count',a.participants.length],['Currency','IDR'],['Price Basis','Lumpsum · Exclude PPN'],
      ['Status',a.status],['Jumlah Sesi',a.sessions.length]]);},
  part(doc,d,m){doc.h2('4. Vendor Participation');
    doc.table(['Vendor Code','Vendor Name','Status','Ack','Accepted Bids','First Bid','Last Bid'],
      d.participants.map(p=>[p.code,m.n(p.code,p.name),p.status,'v'+(p.ack||0),p.count,p.first?dtw(p.first):'-',p.last?dtw(p.last):'-']),
      [0.1,0.26,0.1,0.06,0.1,0.19,0.19],{size:7.8,align:[,,,, 'r']});},
  rank(doc,d,m){doc.h2('5. Final Ranking');const st=stats(d);
    doc.bars(d.ranking.map(x=>({label:x.code,text:m.p(x.code,x.price),value:x.price})));
    doc.table(['Rank','Vendor Code','Vendor Name','Final Price (Exclude PPN)','Last Accepted (WIB)'],
      d.ranking.map(x=>[x.rank,x.code,m.n(x.code,x.name),m.p(x.code,x.price),dtw(x.ts)]),
      [0.07,0.13,0.32,0.24,0.24],{size:8,align:['','','','r'],monoCols:[3],highlight:i=>i===0});
    doc.note('Ranking #1 bukan penetapan pemenang otomatis. Keputusan award berada di luar sistem. Seluruh harga lumpsum IDR Exclude PPN.');},
  bids(doc,d,m){doc.h2('6. Complete Bid History');
    doc.table(['Bid ID','Seq','Vendor','Price (Exclude PPN)','Timestamp (WIB)','Status'],
      d.bids.map(b=>[b.id,'#'+b.seq,b.vendorCode+' · '+m.n(b.vendorCode,b.vendorName),m.p(b.vendorCode,b.price),dtw(b.ts),'Accepted']),
      [0.19,0.06,0.28,0.19,0.2,0.08],{size:7.8,align:['','','','r'],monoCols:[0,3]});},
  rej(doc,d,m){doc.h2('7. Rejected Attempts');
    doc.table(['Attempt ID','Vendor','Attempted Price','Timestamp (WIB)','Rejection Reason'],
      d.attempts.map(x=>[x.id,x.vendorCode+' · '+m.n(x.vendorCode,x.vendorName),m.p(x.vendorCode,x.price),dtw(x.ts),x.reason]),
      [0.12,0.22,0.16,0.18,0.32],{size:7.8,align:['','','r'],monoCols:[0,2]});},
  evid(doc,d,m,limit){doc.h2('8. Digital Evidence');const rows=limit?d.evidence.slice(0,limit):d.evidence;
    doc.table(['Timestamp (UTC)','Username','Vendor','IP','Browser','Event','Price','Status'],
      rows.map(e=>[utc(e.ts),e.actor,e.vendorCode||'-',(m&&e.vendorCode)?m.n(e.vendorCode,e.ip):e.ip,uaShort(e.ua),e.type,e.price?m.p(e.vendorCode,e.price):'-',e.status||'-']),
      [0.17,0.14,0.08,0.11,0.14,0.14,0.13,0.09],{size:7,monoCols:[0,3]});
    if(limit&&d.evidence.length>limit)doc.p('Menampilkan '+limit+' dari '+d.evidence.length+' record. Lampiran "Digital Evidence & Audit Trail" memuat seluruh record.',{size:8,color:'#5A5346'});
    doc.note('IP dan browser adalah bukti pendukung aktivitas akun, bukan bukti tunggal identitas individu. Bid history bersifat append-only pada lapisan aplikasi.');},
  life(doc,d){doc.h2('9. Auction Lifecycle');
    doc.table(['Timestamp (WIB)','Event','Actor','Detail'],
      d.events.map(e=>[dtw(e.ts),e.type,e.actor,e.detail]),[0.18,0.16,0.16,0.5],{size:7.8});
    if(d.extensions.length){doc.p('Auto Extension Log',{bold:true,size:9});
      doc.table(['Seq','Triggering Bid ID','Previous End','New End','Timestamp'],
        d.extensions.map(e=>['#'+e.seq,e.bidId,dtw(e.prevEnd),dtw(e.newEnd),dtw(e.ts)]),[0.07,0.23,0.24,0.24,0.22],{size:7.8});}},
  control(doc,rep){doc.h2('10. Report Control');
    doc.kv([['Generated By',rep.generatedBy],['Generated At',dtw(rep.generatedAt)+' WIB'],['UTC',utc(rep.generatedAt)],
      ['Report Identifier',rep.id],['Version','v'+rep.version],['Checksum (FNV-1a)',rep.checksum],
      ['Retention','12 bulan sejak penutupan terakhir'],['Legal Hold','Tunduk validasi Legal/Compliance']]);
    doc.p('PDF tersedia otomatis setelah status Closed tanpa approval tambahan. Bila auction di-reopen, laporan lama tidak di-overwrite; versi baru dibuat setelah penutupan berikutnya.',{size:8.4,color:'#5A5346'});}
};
function buildFull(rep,opt){opt=opt||{};const d=dataOf(rep),m=masker(opt.mask,opt.me);
  const doc=newDoc(rep,'Final Auction Report',opt.mask?'Vendor masked':'Procurement / Auditor');
  doc.title('Final Auction Report',d.auction.title);
  if(opt.mask)doc.note('Laporan versi vendor: identitas dan harga peserta lain disamarkan sesuai kebijakan anonimitas BRD v4.0.');
  SEC.ident(doc,rep,d);SEC.rfq(doc,d);if(!opt.mask)SEC.ack(doc,d);SEC.config(doc,d);
  if(!opt.mask)SEC.part(doc,d,m);
  SEC.rank(doc,d,m);
  SEC.bids(doc,d,opt.mask?{n:(c,n)=>c===opt.me?n:'xxxx',p:(c,p)=>c===opt.me?idr(p):'xxxx'}:m);
  SEC.rej(doc,d,m);SEC.evid(doc,d,opt.mask?m:null,120);SEC.life(doc,d);SEC.control(doc,rep);
  return doc.build();}
function buildExec(rep){const d=dataOf(rep),a=d.auction,st=stats(d),m=masker(false);
  const doc=newDoc(rep,'Ringkasan Eksekutif','Executive Summary');
  doc.title('Ringkasan Eksekutif Auction',a.title);
  doc.kv([['Auction ID',a.code],['RFQ',d.rfq.number],['Status',a.status],['Closed',a.endTime?dtw(a.endTime):'-'],
    ['Peserta',st.part],['Accepted / Rejected',st.accepted+' / '+st.rejected],
    ['Harga Terendah',st.lead?idr(st.lead.price):'-'],['Vendor Terendah',st.lead?st.lead.code+' · '+st.lead.name:'-'],
    ['Penawaran Awal Tertinggi',st.base?idr(st.base):'-'],['Penurunan',st.base?fmtPct(st.drop):'-'],
    ['Basis Harga','Lumpsum IDR Exclude PPN'],['Extension',a.ext.used+' dari maks '+a.ext.max]]);
  doc.h2('Posisi Harga Akhir');
  doc.bars(d.ranking.map(x=>({label:x.code,text:idr(x.price),value:x.price})));
  doc.h2('Catatan Keputusan');
  doc.note('Ranking #1 bukan penetapan pemenang otomatis. Seluruh harga Exclude PPN. Laporan lengkap, bid history, digital evidence, RFQ, dan lifecycle tersedia sebagai lampiran PDF terpisah.');
  SEC.control(doc,rep);return doc.build();}
function buildRank(rep){const d=dataOf(rep),m=masker(false);const doc=newDoc(rep,'Final Ranking & Partisipasi','Ranking');
  doc.title('Final Ranking & Partisipasi Vendor',d.auction.title);SEC.rank(doc,d,m);SEC.part(doc,d,m);SEC.control(doc,rep);return doc.build();}
function buildBids(rep){const d=dataOf(rep),m=masker(false);const doc=newDoc(rep,'Bid History & Rejected Attempts','Bid History');
  doc.title('Complete Bid History & Rejected Attempts',d.auction.title);
  doc.p('Basis harga: Lumpsum IDR Exclude PPN. Accepted bid disimpan append-only; rejected attempt dicatat terpisah beserta alasannya.',{size:8.6,color:'#5A5346'});
  SEC.bids(doc,d,m);SEC.rej(doc,d,m);SEC.control(doc,rep);return doc.build();}
function buildEvid(rep){const d=dataOf(rep),m=masker(false);const doc=newDoc(rep,'Digital Evidence & Audit Trail','Evidence');
  doc.title('Digital Evidence & Audit Trail',d.auction.title);SEC.evid(doc,d,null,0);SEC.control(doc,rep);return doc.build();}
function buildRfq(rep){const d=dataOf(rep);const doc=newDoc(rep,'RFQ, Revisi & Acknowledgment','RFQ');
  doc.title('RFQ, Revision History & Acknowledgment',d.auction.title);SEC.rfq(doc,d);SEC.ack(doc,d);SEC.control(doc,rep);return doc.build();}
function buildLife(rep){const d=dataOf(rep);const doc=newDoc(rep,'Auction Lifecycle & Extension','Lifecycle');
  doc.title('Auction Lifecycle & Extension Log',d.auction.title);SEC.config(doc,d);SEC.life(doc,d);SEC.control(doc,rep);return doc.build();}
function buildMasked(rep,code){return buildFull(rep,{mask:true,me:code});}

const KINDS=[
  {id:'full',label:'Final Auction Report — lengkap 10 bagian (BRD §12)',short:'Final-Report-Lengkap',build:r=>buildFull(r)},
  {id:'exec',label:'Ringkasan Eksekutif (1 halaman)',short:'Ringkasan-Eksekutif',build:r=>buildExec(r)},
  {id:'rank',label:'Final Ranking & Partisipasi Vendor',short:'Final-Ranking',build:r=>buildRank(r)},
  {id:'bids',label:'Complete Bid History & Rejected Attempts',short:'Bid-History',build:r=>buildBids(r)},
  {id:'evid',label:'Digital Evidence & Audit Trail',short:'Digital-Evidence',build:r=>buildEvid(r)},
  {id:'rfq',label:'RFQ, Revision History & Acknowledgment',short:'RFQ-Revisions',build:r=>buildRfq(r)},
  {id:'life',label:'Auction Lifecycle & Extension Log',short:'Lifecycle-Extension',build:r=>buildLife(r)},
  {id:'mask',label:'Laporan masked per vendor peserta',short:'Vendor-Masked',perVendor:true,build:(r,c)=>buildMasked(r,c)}
];
const kindById=id=>KINDS.find(k=>k.id===id);
function fileName(rep,kind,code){const a=auc(rep.auctionId)||dataOf(rep).auction;
  return ('SiCepat_'+a.code+'_'+kind.short+(code?'_'+code:'')+'_v'+rep.version+'.pdf').replace(/[^\w.\-]/g,'-');}
function makePdf(rep,kind,code){
  const key=rep.id+'|'+kind.id+'|'+(code||'');
  if(PDFSTORE[key])return PDFSTORE[key];
  const bytes=kind.build(rep,code);
  const f={key:key,name:fileName(rep,kind,code),bytes:bytes,size:bytes.length,checksum:fnv(String(bytes.length)+rep.checksum+kind.id+(code||'')),
    kind:kind.id,kindLabel:kind.label,code:code||null,repId:rep.id,auctionId:rep.auctionId,ts:Date.now(),by:PROC.name};
  PDFSTORE[key]=f;return f;}
function latestRep(id){let r=S.reports.filter(x=>x.auctionId===id&&x.scope==='full').pop();
  if(!r){commit(()=>{r=genReport(id,'full',PROC.name,true);});}return r;}
function registerArtifacts(files){
  commit(()=>{files.forEach(f=>{if(!S.pdfArtifacts.some(a=>a.key===f.key))
    S.pdfArtifacts.push({key:f.key,name:f.name,size:f.size,checksum:f.checksum,kind:f.kind,code:f.code,repId:f.repId,auctionId:f.auctionId,ts:f.ts,by:f.by});});
    logAudit('REPORT_PDF_GENERATED',{detail:files.length+' dokumen PDF dibuat untuk '+ (auc(files[0].auctionId)||{}).code+' · '+files.map(f=>f.name).join(', '),status:'Accepted'});});}
const frame=()=>new Promise(r=>setTimeout(r,0));
async function buildBundle(auctionId,kindIds,rep,onStep){
  const a=auc(auctionId),files=[],ks=kindIds.map(kindById).filter(Boolean);
  const total=ks.reduce((s,k)=>s+(k.perVendor?a.participants.length:1),0);let done=0;
  for(const k of ks){
    if(k.perVendor){for(const c of a.participants){files.push(makePdf(rep,k,c));done++;if(onStep)onStep(done,total,k.label+' · '+c);await frame();}}
    else{files.push(makePdf(rep,k,null));done++;if(onStep)onStep(done,total,k.label);await frame();}}
  registerArtifacts(files);return files;}

/* ============================== 4. EMAIL CONTENT ============================== */
function mailSubject(a,rep){const d=dataOf(rep),st=stats(d);
  return '[SiCepat Auction] Final Report '+a.code+' - Closed '+(a.endTime?dtw(a.endTime):dtw(Date.now()))+' WIB'+(st.lead?' - Terendah '+idr(st.lead.price)+' (Exclude PPN)':'');}
function mailBody(a,rep,files){
  const d=dataOf(rep),st=stats(d),r=d.rfq;
  const L=[];
  L.push('Kepada Tim Procurement PT SiCepat Ekspres Indonesia,');
  L.push('');
  L.push('Bidding Live Reverse Auction berikut telah SELESAI (status Closed). Seluruh laporan final terlampir dalam format PDF.');
  L.push('');
  L.push('RINGKASAN AUCTION');
  L.push('- Auction ID        : '+a.code);
  L.push('- Judul             : '+a.title);
  L.push('- RFQ / PR          : '+r.number+' / '+(r.pr||'-'));
  L.push('- Procurement PIC   : '+a.pic);
  L.push('- Basis harga       : Lumpsum IDR Exclude PPN');
  L.push('- Mulai / Selesai   : '+(a.startTime?dtw(a.startTime):'-')+' WIB / '+(a.endTime?dtw(a.endTime):'-')+' WIB');
  L.push('- Metode penutupan  : '+(a.closeMethod==='auto'?'Auto Extension ('+a.ext.used+' dari maks '+a.ext.max+' terpakai)':'Hard Close'));
  L.push('- Peserta           : '+st.part+' vendor');
  L.push('- Bid               : '+st.accepted+' accepted / '+st.rejected+' rejected');
  L.push('- Harga terendah    : '+(st.lead?idr(st.lead.price)+' (Exclude PPN) - '+st.lead.code+' · '+st.lead.name:'-'));
  L.push('- Penurunan         : '+(st.base?fmtPct(st.drop)+' dari penawaran awal tertinggi '+idr(st.base):'-'));
  L.push('- Jumlah sesi       : '+a.sessions.length);
  L.push('');
  L.push('FINAL RANKING (Exclude PPN)');
  d.ranking.forEach(x=>L.push('  #'+x.rank+'  '+x.code+'  '+x.name+'  '+idr(x.price)));
  L.push('');
  L.push('DAFTAR LAMPIRAN ('+files.length+' file PDF)');
  files.forEach((f,i)=>L.push('  '+(i+1)+'. '+f.name+'  ['+kb(f.size)+']  checksum '+f.checksum));
  L.push('');
  L.push('CATATAN');
  L.push('- Ranking #1 bukan penetapan pemenang otomatis; keputusan award berada di luar sistem.');
  L.push('- Laporan versi vendor telah mem-mask nama dan harga pesaing.');
  L.push('- Report ID '+rep.id+' v'+rep.version+' · checksum '+rep.checksum+'.');
  L.push('- Retensi 12 bulan sejak penutupan terakhir, tunduk legal hold dan validasi Legal/Compliance.');
  L.push('');
  L.push('Dibuat otomatis oleh SiCepat Live Reverse Auction v4.0');
  L.push(PROC.name+' ('+PROC.username+') · '+dtw(Date.now())+' WIB / '+utc(Date.now()));
  return L.join('\n');}

/* ============================== 5. UI — CSS ============================== */
(function(){const s=document.createElement('style');s.textContent=`
.distgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
.pdffile{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:11px;background:var(--ink-900);border:1px solid var(--line)}
.pdffile .pdfic{width:28px;height:34px;border-radius:5px;background:linear-gradient(160deg,#FF2D3B,#A50E17);display:grid;place-items:center;font-size:8px;font-weight:800;color:#fff;flex:none;letter-spacing:.04em}
.pdffile b{font-size:11.5px;display:block;line-height:1.35;word-break:break-all}
.kinds{display:grid;grid-template-columns:1fr 1fr;gap:7px}
@media(max-width:700px){.kinds{grid-template-columns:1fr}}
.kindrow{display:flex;gap:9px;align-items:flex-start;padding:9px 11px;border-radius:10px;background:var(--ink-900);border:1px solid var(--line);font-size:12px;line-height:1.4}
.kindrow.on{border-color:rgba(198,245,58,.4);background:rgba(198,245,58,.07)}
.mailprev{font-family:var(--mono);font-size:11px;line-height:1.6;white-space:pre-wrap;max-height:220px;overflow:auto;background:var(--ink-900);border:1px solid var(--line);border-radius:11px;padding:12px}
.closedmail{border-color:rgba(198,245,58,.42)!important;background:linear-gradient(120deg,rgba(198,245,58,.13),rgba(224,27,36,.09)),var(--ink-800)!important}
.mcbar{height:6px;border-radius:99px;background:var(--ink-900);border:1px solid var(--line);overflow:hidden}
.mcbar b{display:block;height:100%;background:linear-gradient(90deg,var(--red),var(--lime));transition:width .25s}
`;document.head.appendChild(s);})();

/* ============================== 6. DISTRIBUTION PANEL (tab Laporan) ============================== */
const _reportSkeleton=reportSkeleton;
reportSkeleton=function(){
  const a=activeAuc();
  return `<div class="stack">
    <div class="card hot" id="distCard"><div class="card-h">
      <div class="eyebrow l"><i></i>Distribusi Report PDF & Email</div><div class="grow"></div>
      <span class="tag ${a.status==='Closed'?'ok':'warn'}" id="distStatus">${a.status==='Closed'?'Bidding selesai':'Menunggu Closed'}</span></div>
      <div class="card-b" id="distBody"></div></div>
    ${_reportSkeleton()}
    <div class="card"><div class="card-h"><div class="eyebrow c"><i></i>PDF Artifacts</div><div class="grow"></div>
      <span class="sub">Semua laporan dirender sebagai PDF asli (bukan print dialog)</span></div>
      <div class="tbl-wrap" id="pdfRows"></div></div>
    <div class="card"><div class="card-h"><div class="eyebrow m"><i></i>Riwayat Distribusi Email</div></div>
      <div class="tbl-wrap" id="mailRows"></div></div>
  </div>`;};
function paintDist(){
  const a=activeAuc(),closed=a.status==='Closed';
  const arts=S.pdfArtifacts.filter(x=>x.auctionId===a.id);
  const mails=S.emailDispatch.filter(x=>x.auctionId===a.id);
  set('distStatus',closed?'Bidding selesai':'Menunggu Closed');
  const st=$('#distStatus');if(st)st.className='tag '+(closed?'ok':'warn');
  set('distBody',`
    <div class="two" style="gap:16px">
      <div>
        <p class="hint" style="line-height:1.65">${closed
          ? 'Auction <b>'+esc(a.code)+'</b> telah Closed. Seluruh laporan dirender menjadi PDF dan siap dikirim ke alamat Procurement dengan PDF sebagai lampiran.'
          : 'PDF final dan pengiriman email tersedia otomatis setelah auction berstatus <b>Closed</b>. Tutup auction untuk memicu pembuatan PDF dan composer email.'}</p>
        <div class="row" style="gap:9px;margin-top:12px">
          <div class="field grow"><label>Penerima (To)</label><input class="inp" id="distTo" value="${esc(UI.mailTo)}" data-act="dist-to"></div>
          <div class="field grow"><label>Cc (opsional)</label><input class="inp" id="distCc" value="${esc(UI.mailCc)}" data-act="dist-cc" placeholder="auditor@sicepat.com"></div></div>
        ${UI.mailTo==='procurment@sicepat.com'?`<p class="hint" style="margin-top:7px">Alamat mengikuti permintaan Anda. <button class="btn xs ghost" data-act="mail-fixto">Pakai procurement@sicepat.com</button></p>`:''}
        <div class="row" style="gap:8px;margin-top:13px">
          ${closed?`<button class="btn p" data-act="mail-open" data-id="${a.id}">${ICON.pdf} Buka email + lampiran PDF</button>
            <button class="btn sm" data-act="mail-gen" data-id="${a.id}">Generate semua PDF</button>
            <button class="btn sm" data-act="mail-zip" data-id="${a.id}">${ICON.dl} ZIP</button>`
          :`<button class="btn p" data-act="lc-close">Tutup auction sekarang</button>`}
        </div>
        <div class="ctrl-row" style="margin-top:12px"><div><b>Auto-email saat Closed</b><div class="hint">PDF dibuat & composer email dibuka otomatis</div></div>
          <button class="sw" role="switch" aria-checked="${UI.autoEmail}" data-act="rail-autoemail"><i></i></button></div>
      </div>
      <div>
        <div class="mini" style="grid-template-columns:1fr 1fr">
          <div><div class="k">PDF siap</div><div class="v">${arts.length}</div></div>
          <div><div class="k">Total ukuran</div><div class="v">${kb(arts.reduce((s,x)=>s+x.size,0))}</div></div>
          <div><div class="k">Email dibuat</div><div class="v">${mails.length}</div></div>
          <div><div class="k">Report versi</div><div class="v">${(S.reports.filter(r=>r.auctionId===a.id).pop()||{version:0}).version||'—'}</div></div>
        </div>
        <div class="valid idle" style="margin-top:12px">${ICON.info}<span><b>Cara lampiran bekerja:</b> tombol utama memakai Web Share (lampiran langsung) atau membuat draft <b>.eml</b> berisi PDF ter-attach. Tautan <b>mailto:</b> tidak dapat membawa attachment, sehingga PDF diunduh sebagai ZIP lebih dulu dan isi email disalin otomatis.</span></div>
      </div>
    </div>`);
  set('pdfRows',arts.length?`<table class="tbl"><thead><tr><th>File PDF</th><th>Jenis</th><th class="c">Ukuran</th><th class="hide-sm">Checksum</th><th class="hide-sm">Dibuat</th><th></th></tr></thead><tbody>
    ${arts.slice().reverse().map(f=>`<tr><td><div class="vname mono" style="font-size:11.5px">${esc(f.name)}</div><div class="vcode">${esc(f.repId)}${f.code?' · vendor '+f.code:''}</div></td>
      <td><span class="tag">${esc((kindById(f.kind)||{}).short||f.kind)}</span></td>
      <td class="c num">${kb(f.size)}</td><td class="hide-sm mono" style="font-size:11px;color:var(--cyan)">${esc(f.checksum)}</td>
      <td class="hide-sm" style="font-size:11.5px">${dtw(f.ts)}</td>
      <td><div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
        <button class="btn xs b" data-act="mail-file" data-key="${esc(f.key)}">${ICON.dl} PDF</button>
        <button class="btn xs ghost" data-act="mail-open" data-id="${f.auctionId}">Email</button></div></td></tr>`).join('')}
    </tbody></table>`:'<div class="empty">Belum ada PDF. Tutup auction atau tekan Generate semua PDF.</div>');
  set('mailRows',mails.length?`<table class="tbl"><thead><tr><th>Waktu</th><th>Penerima</th><th>Subjek</th><th class="c">Lampiran</th><th class="c">Metode</th><th class="hide-sm">Oleh</th></tr></thead><tbody>
    ${mails.slice().reverse().map(m=>`<tr><td style="font-size:11.5px" class="mono">${dtw(m.ts)}</td>
      <td><div style="font-size:12px">${esc(m.to)}</div>${m.cc?`<div class="vcode">cc ${esc(m.cc)}</div>`:''}</td>
      <td><div class="vcode" style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.subject)}</div></td>
      <td class="c"><span class="tag ok">${m.files.length} PDF</span><div class="vcode">${kb(m.bytes)}</div></td>
      <td class="c"><span class="tag ${m.method==='mailto'?'warn':'info'}">${esc(m.method)}</span></td>
      <td class="hide-sm" style="font-size:11.5px">${esc(m.by)}</td></tr>`).join('')}
    </tbody></table>`:'<div class="empty">Belum ada email dibuat.</div>');
}
const _paintReportTab=paintReportTab;
paintReportTab=function(){_paintReportTab();paintDist();};

/* ============================== 7. COMPOSER EMAIL ============================== */
const MC={auctionId:null,rep:null,files:[],kinds:new Set(UI.kinds),busy:false,edited:false};
function openMailComposer(auctionId,opt){
  opt=opt||{};const a=auc(auctionId);if(!a)return;
  if(a.status!=='Closed'){toast('warn','Auction belum Closed','PDF final & email tersedia setelah bidding selesai. Gunakan tombol Tutup auction.');return;}
  MC.auctionId=auctionId;MC.rep=latestRep(auctionId);MC.files=[];MC.edited=false;MC.kinds=new Set(UI.kinds);
  const rep=MC.rep;
  openModal({wide:true,eyebrow:opt.auto?'Bidding selesai · otomatis':'Distribusi Laporan',tone:'l',
    title:'Kirim Final Report PDF ke Procurement',
    sub:a.code+' · '+a.title,
    body:`<div class="stack" style="gap:14px">
      <div class="row" style="gap:7px">${chip(a.status)}<span class="tag">${esc(rep.id)} v${rep.version}</span>
        <span class="tag info">Lumpsum · IDR · Exclude PPN</span><span class="tag ok" id="mcCount">0 PDF</span></div>
      <div class="two" style="gap:12px">
        <div class="field"><label>To</label><input class="inp" id="mc_to" value="${esc(UI.mailTo)}"></div>
        <div class="field"><label>Cc</label><input class="inp" id="mc_cc" value="${esc(UI.mailCc)}" placeholder="auditor@sicepat.com"></div></div>
      ${UI.mailTo==='procurment@sicepat.com'?`<p class="hint">Ejaan alamat sesuai permintaan. <button class="btn xs ghost" data-act="mail-fixto">Pakai procurement@sicepat.com</button></p>`:''}
      <div class="field"><label>Subjek</label><input class="inp" id="mc_subj" value="${esc(mailSubject(a,rep))}"></div>
      <div class="field"><label>Isi email</label><textarea class="inp" id="mc_body" rows="9" style="font-family:var(--mono);font-size:11.5px;line-height:1.6"></textarea></div>
      <div>
        <div class="row" style="justify-content:space-between;margin-bottom:8px">
          <div class="eyebrow a"><i></i>Lampiran PDF</div>
          <button class="btn xs ghost" data-act="mail-all">Pilih semua</button></div>
        <div class="kinds">${KINDS.map(k=>`<label class="kindrow ${MC.kinds.has(k.id)?'on':''}" data-kind="${k.id}">
          <span class="ck"><input type="checkbox" data-act="mail-kind" data-id="${k.id}" ${MC.kinds.has(k.id)?'checked':''}><i></i></span>
          <span>${esc(k.label)}${k.perVendor?` <b class="mono">(${a.participants.length} file)</b>`:''}</span></label>`).join('')}</div>
      </div>
      <div><div class="row" style="justify-content:space-between;margin-bottom:6px">
          <span class="hint" id="mcStep">Menyiapkan PDF…</span><span class="hint mono" id="mcSize">0 KB</span></div>
        <div class="mcbar"><b id="mcBar" style="width:0%"></b></div>
        <div class="distgrid" id="mcFiles" style="margin-top:11px"></div></div>
      <div class="valid idle">${ICON.info}<span>Web Share mengirim PDF sebagai lampiran langsung bila didukung perangkat. Bila tidak, sistem membuat draft <b>.eml</b> (PDF ter-attach, terbuka sebagai email baru di Outlook/Mail). <b>mailto:</b> tidak mendukung attachment — PDF diunduh sebagai ZIP dan isi email disalin ke clipboard.</span></div>
    </div>`,
    footer:`<button class="btn" data-act="mail-copy">Salin isi email</button>
      <button class="btn" data-act="mail-zip" data-id="${a.id}">${ICON.dl} ZIP</button>
      <button class="btn b" data-act="mail-eml">Draft .eml + lampiran</button>
      <button class="btn" data-act="mail-mailto">mailto:</button>
      <button class="btn p" data-act="mail-send">${ICON.pdf} Kirim email + PDF</button>`,
    onMount(w){
      w.querySelector('#mc_body').addEventListener('input',()=>{MC.edited=true;});
      refreshBundle();
    }});
}
async function refreshBundle(){
  if(!MC.rep)return;MC.busy=true;
  set('mcFiles','');set('mcStep','Menyiapkan PDF…');
  const bar=$('#mcBar');if(bar)bar.style.width='0%';
  try{
    const files=await buildBundle(MC.auctionId,Array.from(MC.kinds),MC.rep,(d,t,label)=>{
      const b=$('#mcBar');if(b)b.style.width=(d/t*100)+'%';
      set('mcStep','Membuat PDF '+d+'/'+t+' · '+label);});
    MC.files=files;
    const total=files.reduce((s,f)=>s+f.size,0);
    set('mcStep',files.length+' dokumen PDF siap dilampirkan');
    set('mcSize',kb(total));set('mcCount',files.length+' PDF');
    set('mcFiles',files.map(f=>`<div class="pdffile"><div class="pdfic">PDF</div>
      <div class="grow"><b>${esc(f.name)}</b><div class="vcode">${kb(f.size)} · ${esc(f.checksum)}</div></div>
      <button class="btn xs ghost" data-act="mail-file" data-key="${esc(f.key)}">${ICON.dl}</button></div>`).join(''));
    if(!MC.edited){const ta=$('#mc_body');if(ta)ta.value=mailBody(auc(MC.auctionId),MC.rep,files);}
  }catch(e){console.error(e);set('mcStep','Gagal membuat PDF: '+(e.message||e));}
  MC.busy=false;
}
const mval=id=>{const e=document.getElementById(id);return e?e.value.trim():'';};
function composerReady(){
  if(MC.busy){toast('warn','PDF sedang dibuat','Tunggu sebentar hingga seluruh lampiran selesai.');return false;}
  if(!MC.files.length){toast('err','Belum ada lampiran','Pilih minimal satu jenis laporan.');return false;}
  const to=mval('mc_to')||UI.mailTo;
  if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(to)){toast('err','Alamat email tidak valid',to);return false;}
  return true;}
function logDispatch(method){
  const to=mval('mc_to')||UI.mailTo,cc=mval('mc_cc'),subject=mval('mc_subj');
  const bytes=MC.files.reduce((s,f)=>s+f.size,0);
  commit(()=>{
    S.emailDispatch.push({id:uid('MAIL'),ts:Date.now(),auctionId:MC.auctionId,repId:MC.rep.id,to:to,cc:cc,
      subject:subject,method:method,files:MC.files.map(f=>f.name),bytes:bytes,by:PROC.name});
    logAudit('REPORT_EMAIL_DRAFT',{detail:'Email '+method+' ke '+to+(cc?' (cc '+cc+')':'')+' · '+MC.files.length+' PDF · '+kb(bytes)+' · '+MC.rep.id,status:'Accepted'});
    logEvent(MC.auctionId,'Report Distributed',MC.files.length+' PDF dikirim ke '+to+' melalui '+method+'.',PROC.name);});
  return {to:to,cc:cc,subject:subject};}
function currentMail(){return {to:mval('mc_to')||UI.mailTo,cc:mval('mc_cc'),subject:mval('mc_subj')||mailSubject(auc(MC.auctionId),MC.rep),
  body:mval('mc_body')||mailBody(auc(MC.auctionId),MC.rep,MC.files)};}
async function ensureFor(auctionId){
  const a=auc(auctionId);if(!a||a.status!=='Closed'){toast('warn','Auction belum Closed','Tutup auction terlebih dahulu.');return null;}
  const rep=latestRep(auctionId);
  const files=await buildBundle(auctionId,UI.kinds,rep,null);
  return {a:a,rep:rep,files:files};}

/* ============================== 8. EVENT HANDLERS ============================== */
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-act]');if(!t)return;const act=t.dataset.act,d=t.dataset;
  switch(act){
    case 'rail-autoemail':{UI.autoEmail=!UI.autoEmail;store.set('sce.autoemail',UI.autoEmail);
      $$('[data-act="rail-autoemail"]').forEach(b=>b.setAttribute('aria-checked',UI.autoEmail));
      toast('info',UI.autoEmail?'Auto-email aktif':'Auto-email nonaktif',UI.autoEmail?'Saat Closed: PDF dibuat & composer email dibuka otomatis.':'PDF tetap dibuat otomatis; email dibuka manual.');break;}
    case 'mail-fixto':{UI.mailTo='procurement@sicepat.com';store.set('sce.mailto',UI.mailTo);
      const a=$('#mc_to');if(a)a.value=UI.mailTo;const b=$('#distTo');if(b)b.value=UI.mailTo;
      if($('#mc_to')){const h=$('#mc_to').closest('.modal-b');}else render();
      toast('ok','Alamat diperbarui','procurement@sicepat.com');break;}
    case 'mail-open':openMailComposer(d.id||UI.aucId);break;
    case 'mail-gen':{const r=await ensureFor(d.id||UI.aucId);if(!r)return;
      toast('ok',r.files.length+' PDF dibuat','Total '+kb(r.files.reduce((s,f)=>s+f.size,0))+' · siap dilampirkan ke email.');break;}
    case 'mail-file':{const f=PDFSTORE[d.key];if(!f){toast('warn','PDF belum di-cache','Tekan Generate semua PDF terlebih dahulu.');return;}
      download(f.name,f.bytes,'application/pdf');toast('ok','PDF diunduh',f.name+' · '+kb(f.size));break;}
    case 'mail-all':{MC.kinds=new Set(KINDS.map(k=>k.id));UI.kinds=Array.from(MC.kinds);store.set('sce.pdfkinds',UI.kinds);
      $$('[data-act="mail-kind"]').forEach(c=>{c.checked=true;c.closest('.kindrow').classList.add('on');});refreshBundle();break;}
    case 'mail-copy':{const m=currentMail();navigator.clipboard&&navigator.clipboard.writeText(m.body)
      .then(()=>toast('ok','Isi email disalin','Tempel di badan email bila diperlukan.'),()=>toast('err','Gagal menyalin','Salin manual dari kotak isi email.'));break;}
    case 'mail-zip':{let files=MC.files,auctionId=MC.auctionId;
      if(!files.length||auctionId!==(d.id||auctionId)){const r=await ensureFor(d.id||UI.aucId);if(!r)return;files=r.files;auctionId=r.auctionId;}
      const a=auc(auctionId);
      download('SiCepat_'+a.code+'_Final-Reports.zip',sceZip(files),'application/zip');
      if($('#mc_to'))logDispatch('zip');
      toast('ok','ZIP diunduh',files.length+' PDF · '+a.code);break;}
    case 'mail-eml':{if(!composerReady())return;const m=currentMail();
      const a=auc(MC.auctionId);
      download('SiCepat_'+a.code+'_Final-Report.eml',sceEml({to:m.to,cc:m.cc,subject:m.subject,body:m.body,files:MC.files}),'message/rfc822');
      logDispatch('eml');Audio_.accept();
      toast('ok','Draft email + lampiran dibuat',MC.files.length+' PDF ter-attach. Buka file .eml untuk mengirim dari aplikasi email.',null,9000);break;}
    case 'mail-send':{if(!composerReady())return;const m=currentMail();
      const canShare=navigator.canShare&&navigator.share;
      let fileObjs=null;
      try{fileObjs=MC.files.map(f=>new File([f.bytes],f.name,{type:'application/pdf'}));}catch(err){fileObjs=null;}
      if(canShare&&fileObjs&&navigator.canShare({files:fileObjs})){
        try{await navigator.share({files:fileObjs,title:m.subject,text:m.body});
          logDispatch('share');Audio_.accept();toast('ok','Dibagikan dengan lampiran',MC.files.length+' PDF diteruskan ke aplikasi email.');}
        catch(err){if(err&&err.name!=='AbortError'){toast('warn','Share dibatalkan sistem','Beralih ke draft .eml.');
          download('SiCepat_'+auc(MC.auctionId).code+'_Final-Report.eml',sceEml({to:m.to,cc:m.cc,subject:m.subject,body:m.body,files:MC.files}),'message/rfc822');logDispatch('eml');}}
      }else{
        download('SiCepat_'+auc(MC.auctionId).code+'_Final-Report.eml',sceEml({to:m.to,cc:m.cc,subject:m.subject,body:m.body,files:MC.files}),'message/rfc822');
        logDispatch('eml');Audio_.accept();
        toast('ok','Draft email siap kirim',MC.files.length+' PDF sudah menjadi attachment di file .eml — buka untuk kirim ke '+m.to+'.',null,9500);}
      break;}
    case 'mail-mailto':{if(!composerReady())return;const m=currentMail();const a=auc(MC.auctionId);
      download('SiCepat_'+a.code+'_Final-Reports.zip',sceZip(MC.files),'application/zip');
      let body=m.body;const limit=1400;
      if(body.length>limit){navigator.clipboard&&navigator.clipboard.writeText(m.body);
        body=body.slice(0,limit)+'\n\n[Isi lengkap tersalin ke clipboard. Lampiran PDF ada di ZIP: SiCepat_'+a.code+'_Final-Reports.zip]';}
      const list='\n\nLAMPIRAN (dari ZIP yang baru diunduh):\n'+MC.files.map((f,i)=>(i+1)+'. '+f.name).join('\n');
      if((body+list).length<1900)body+=list;
      const url='mailto:'+encodeURIComponent(m.to)+'?'+(m.cc?'cc='+encodeURIComponent(m.cc)+'&':'')+
        'subject='+encodeURIComponent(m.subject)+'&body='+encodeURIComponent(body);
      logDispatch('mailto');
      setTimeout(()=>{window.location.href=url;},450);
      toast('warn','mailto terbuka — lampiran manual','Browser tidak mengizinkan attachment via mailto. PDF sudah diunduh sebagai ZIP; lampirkan ke draft email.',null,9500);break;}
    case 'rep-pdf':{const rep=S.reports.find(r=>r.id===d.id);if(!rep)return;
      const masked=rep.scope==='vendor';
      const bytes=masked?buildFull(rep,{mask:true,me:UI.page==='vendor'?UI.vCode:null}):buildFull(rep);
      const a=auc(rep.auctionId);
      const name=('SiCepat_'+a.code+'_'+(masked?'Final-Report-Vendor-Masked':'Final-Report-Lengkap')+'_v'+rep.version+'.pdf').replace(/[^\w.\-]/g,'-');
      const key=rep.id+'|direct|'+(masked?'mask':'full');
      PDFSTORE[key]={key:key,name:name,bytes:bytes,size:bytes.length,checksum:fnv(rep.checksum+name),kind:masked?'mask':'full',
        code:null,repId:rep.id,auctionId:rep.auctionId,ts:Date.now(),by:PROC.name};
      registerArtifacts([PDFSTORE[key]]);
      download(name,bytes,'application/pdf');Audio_.accept();
      toast('ok','PDF diunduh',name+' · '+kb(bytes.length));break;}
  }
});
document.addEventListener('change',e=>{
  const t=e.target.closest('[data-act]');if(!t)return;
  if(t.dataset.act==='mail-kind'){
    const id=t.dataset.id;if(t.checked)MC.kinds.add(id);else MC.kinds.delete(id);
    UI.kinds=Array.from(MC.kinds);store.set('sce.pdfkinds',UI.kinds);
    const row=t.closest('.kindrow');if(row)row.classList.toggle('on',t.checked);
    refreshBundle();}
});
document.addEventListener('input',e=>{
  const t=e.target.closest('[data-act]');if(!t)return;
  if(t.dataset.act==='dist-to'){UI.mailTo=t.value.trim();store.set('sce.mailto',UI.mailTo);}
  if(t.dataset.act==='dist-cc'){UI.mailCc=t.value.trim();store.set('sce.mailcc',UI.mailCc);}
});

/* ============================== 9. HOOKS: auto PDF + email saat Closed ============================== */
const _doClose=doClose;
doClose=function(a,auto){
  _doClose(a,auto);
  setTimeout(async()=>{
    try{
      const rep=latestRep(a.id);if(!rep)return;
      const files=await buildBundle(a.id,UI.kinds,rep,null);
      if(UI.autoEmail){openMailComposer(a.id,{auto:true});}
      else toast('ok',files.length+' PDF laporan siap','Bidding selesai — kirim ke '+UI.mailTo+'.',{label:'Buka email + lampiran',fn:()=>openMailComposer(a.id)},11000);
    }catch(err){console.error(err);toast('err','Gagal membuat PDF',String(err.message||err));}
  },400);
};
const _paintOps=paintOps;
paintOps=function(){
  _paintOps();
  const a=activeAuc(),col=document.querySelector('.ops .col');if(!col)return;
  let el=document.getElementById('closedMail');
  if(a.status!=='Closed'){if(el)el.remove();return;}
  if(!el){el=document.createElement('div');el.id='closedMail';el.className='card closedmail';col.insertBefore(el,col.firstChild);}
  const arts=S.pdfArtifacts.filter(x=>x.auctionId===a.id);
  const mails=S.emailDispatch.filter(x=>x.auctionId===a.id);
  const rep=S.reports.filter(r=>r.auctionId===a.id).pop();
  el.innerHTML=`<div class="card-b row" style="gap:14px">
    <div class="grow" style="min-width:220px"><div class="eyebrow l"><i></i>Bidding selesai · laporan PDF siap</div>
      <h3 style="font-size:17px;margin-top:8px">${arts.length} dokumen PDF${rep?' · '+esc(rep.id)+' v'+rep.version:''}</h3>
      <p class="hint" style="margin-top:5px">Kirim ke <b>${esc(UI.mailTo)}</b> dengan PDF sebagai lampiran. ${mails.length?'Email terakhir dibuat '+dtw(mails[mails.length-1].ts)+'.':'Belum ada email dibuat.'}</p></div>
    <div class="row" style="gap:8px">
      <button class="btn g" data-act="mail-open" data-id="${a.id}">${ICON.pdf} Buka email + lampiran</button>
      <button class="btn sm" data-act="mail-zip" data-id="${a.id}">${ICON.dl} ZIP</button>
      <button class="btn sm ghost" data-act="tab" data-tab="report">Lihat semua</button></div></div>`;
};
const _mountRail=mountRail;
mountRail=function(){
  _mountRail();
  const b=document.getElementById('railBody');if(!b)return;
  const row=document.createElement('div');row.className='ctrl-row';
  row.innerHTML=`<div><b>Auto-email saat Closed</b><div class="hint">PDF + composer ke ${esc(UI.mailTo)}</div></div>
    <button class="sw" role="switch" aria-checked="${UI.autoEmail}" data-act="rail-autoemail"><i></i></button>`;
  b.appendChild(row);
};
const _openReport=openReport;
openReport=function(id,scope){
  _openReport(id,scope);
  const bar=document.querySelector('.rv-bar');if(!bar)return;
  const btn=document.createElement('button');btn.className='btn p sm';btn.dataset.act='rep-pdf';btn.dataset.id=id;
  btn.innerHTML=ICON.pdf+' Unduh PDF asli';
  const closeBtn=bar.querySelector('[data-act="rep-close"]');
  bar.insertBefore(btn,closeBtn);
  if(UI.page==='proc'){
    const rep=S.reports.find(r=>r.id===id);
    if(rep&&auc(rep.auctionId)&&auc(rep.auctionId).status==='Closed'){
      const b2=document.createElement('button');b2.className='btn g sm';b2.dataset.act='mail-open';b2.dataset.id=rep.auctionId;
      b2.textContent='Kirim email + lampiran';bar.insertBefore(b2,closeBtn);}}
};

/* ============================== 10. BOOT ============================== */
const app=document.getElementById('app');if(app)app.dataset.mount='';
render();
setTimeout(()=>{toast('info','PDF & Email aktif','Saat auction Closed, semua laporan dirender PDF dan composer email ke '+UI.mailTo+' terbuka otomatis.',null,8000);},900);
})();
