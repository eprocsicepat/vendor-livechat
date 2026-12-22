import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {serveReoDashboard} from '../worker/reo-dashboard.mjs';
import {publishedRows,slaKey,slaOwners,summarizeSla} from '../worker/sla-report.mjs';

const sources={'Report Dashboard.xlsx':'template','ME2N 2026.XLSX':'procurement/versions/v1/ME2N%202026.XLSX',
  'MB51.XLSX':'procurement/online/MB51.json','MKVZ.XLSX':'procurement/online/MKVZ.json','YSCPEFR017.XLSX':'fr17'};
const hash=createHash('sha256').update(JSON.stringify(['po-calculation-17','template',sources['ME2N 2026.XLSX'],
  sources['MKVZ.XLSX'],sources['MB51.XLSX'],'fr17'])).digest('hex');
const key='SEI/procurement/reports/09405d8a89518618235f/'+hash+'/3';
const headers=['Nomor PO','Tanggal PO','No','Short Text','Est Kirim','Tanggal Kirim','Qty PO','Qty Kirim',
  'Belum Kirim','SLA Barang','SLA PO','Name of Supplier','Item Text','Material Document','Sumber GR','Header Text','Catatan GR'];
const orders=[],rows=[];
const vendor={role:'vendor',vendor_id:'001'},internal={role:'internal'};
function add(po,item,group,status,own='001',receipt=status) {
  const pending=receipt==='Belum ada GR 101';
  const seller=own+' '+(own==='001'?'Alpha':'Other company');
  orders.push({'Purchasing Document':po,Item:item,'Purchasing Group':group,'Name of Supplier':seller,
    'Deletion indicator':po==='109'?'L':'','Document Date':46023,'Delivery date':46025,
    'Order Quantity':1,'Order Unit':'PC',Currency:'IDR','Still to be delivered (qty)':pending?1:0,
    'Still to be invoiced (qty)':0,'Net Price':100,'Net Order Value':100,'Short Text':'item '+item});
  rows.push([po,46023,item,'item '+item,46025,pending?null:receipt==='On Time'?46025:46026,1,pending?null:1,pending?1:0,
    receipt,status,seller,'description',pending?null:'42',pending?null:'YSCPEFR017','private field',null]);
}
add('101',10,'A','Belum dinilai','001','Belum ada GR 101');
add('101',20,'A','Belum dinilai','001','Belum ada GR 101');
add('102',10,'A','On Time');
add('103',10,'A','On Time');
for(let n=104;n<=109;n++) {
  add(String(n),10,'B','Terlambat');
  if(n<=107)add(String(n),20,'A','Terlambat','001','On Time');
}
add('110',10,'C','On Time','1');
const report={name:'SLA Performance',headers,rows};

test('Dash key and table, exact supplier scope, unique denominator includes pending and deleted; filtering does not regrade a mixed PO',async()=>{
  assert.equal(await slaKey(sources),key);
  assert.notEqual(await slaKey({...sources,'YSCPEFR017.XLSX':'fr18'}),key);
  const projection=publishedRows(report,slaOwners(orders));
  const scoped=summarizeSla(projection,vendor,{},true);
  assert.equal(scoped.rows.length,14);
  assert.equal((100*scoped.onTime/scoped.total).toFixed(2),'22.22');
  assert.deepEqual(summarizeSla(projection,internal,{search:'alpha'},true),scoped);
  assert.deepEqual(summarizeSla(projection,internal,{},false),{total:10,onTime:3});
  assert.deepEqual(summarizeSla(projection,vendor,{search:'other company'},false),{total:0,onTime:0});
  assert.equal(scoped.rows[0].delivered,null);
  assert.equal(scoped.rows[0].date,'2026-01-01');
  assert.equal(scoped.rows[2].source,'YSCPEFR017');
  assert.doesNotMatch(JSON.stringify(scoped),/Other company|private field|vendor_id|owner/);
  const filtered=summarizeSla(projection,vendor,{search:'item 20'},true);
  assert.equal(filtered.total,5);
  assert.equal(filtered.onTime,0);
  assert.equal(filtered.rows.at(-1).itemStatus,'On Time');
  assert.equal(filtered.rows.at(-1).poStatus,'Terlambat');
});

test('reject missing, mixed or misattributed report data and never normalize a supplier code',()=>{
  const owners=slaOwners(orders);
  assert.throws(()=>publishedRows({...report,rows:rows.slice(1)},owners));
  assert.throws(()=>publishedRows({...report,headers:headers.slice(0,11)},owners));
  const changed=structuredClone(report);
  changed.rows[0][11]='1 Other company';
  assert.throws(()=>publishedRows(changed,owners));
  assert.throws(()=>slaOwners([...orders,{...orders[0],Item:30,'Name of Supplier':'1 Other company'}]));
});

test('opt-in summary uses only current published report; remap, filters, cache, legacy and unavailable handling',async t=>{
  const pack=data=>gzipSync(JSON.stringify(data)).toString('base64');
  const file=data=>pack({rows:data.length,data});
  const index='procurement/state-v1';
  const fixtures={
    [index]:pack({sources}),[sources['ME2N 2026.XLSX']]:file(orders),
    [sources['MB51.XLSX']]:file([{'Purchase order':'103',Item:10,'Order Unit':'PC',
      'Qty in order unit':1,'Movement type':'101','Posting Date':46025}]),
    [sources['MKVZ.XLSX']]:file([{Vendor:'001','Supplier Name':'Alpha'}]),[key]:pack(report)
  };
  let mapped='001',reads=0,changed=true;
  const env={DASH_SAP_LIVE:'1',DB:{prepare:()=>({bind:()=>({first:()=>mapped})})},
    DASH_SAP_READ_URL:'postgresql://livechat_sap_reader:mock@ep-sla.example.aws.neon.tech/mock?sslmode=require'};
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.example.aws.neon.tech/sql');
    const {query,params}=JSON.parse(options.body);
    assert.ok(params.every(k=>Object.hasOwn(fixtures,k)));
    if(query.includes('livechat_sla_report')){
      assert.deepEqual(params,[index,key]);
      reads++;
      if(changed)return Response.json({rows:[[index,'stale'],[key,fixtures[key]]]});
    }
    return Response.json({rows:params.map(k=>[k,fixtures[k]])});
  });
  async function get(sla,filter='',role='vendor'){
    const response=await serveReoDashboard(new Request('https://portal.invalid/api/procurement/dashboard?mode=summary'+filter,
      {headers:sla?{'X-Portal-SLA':sla}:{}}),env,{id:'test',role});
    assert.equal(response.status,200);
    return (await response.json()).data;
  }
  assert.ok((await get()).mb51);
  assert.equal(reads,0);
  const stale=await get('rows');
  assert.equal(stale.sla,null);
  assert.equal(stale.count,8);
  assert.equal(stale.mb51,undefined);
  changed=false;
  const [summary,detail]=await Promise.all([get('summary'),get('rows')]);
  assert.deepEqual(summary.sla,{total:9,onTime:2});
  assert.equal(detail.sla.rows.length,14);
  assert.deepEqual((await get('rows','&search=alpha','admin')).sla,detail.sla);
  assert.equal((await get('rows','&shipping=none')).sla.rows.length,2);
  assert.equal((await get('rows','&from=2026-01-02')).sla.total,0);
  mapped='1';
  assert.deepEqual((await get('summary')).sla,{total:1,onTime:1});
  assert.equal(reads,2);
  assert.equal((await get()).sla,undefined);
});
