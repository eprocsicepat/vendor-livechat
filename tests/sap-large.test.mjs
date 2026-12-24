import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createGzip, gzipSync} from 'node:zlib';
import {serveReoDashboard} from '../worker/reo-dashboard.mjs';
import {readSap,readPublishedSla} from '../worker/sap-neon.mjs';
import {slaKey} from '../worker/sla-report.mjs';

const index = 'procurement/state-v1';
const po = 'procurement/versions/v1/ME2N%202026.XLSX';
const mb = 'procurement/online/MB51.json', vendors = 'procurement/online/MKVZ.json';
const sources = {'ME2N 2026.XLSX':po, 'MKVZ.XLSX':vendors, 'MB51.XLSX':mb,
  'Report Dashboard.xlsx':'template', 'YSCPEFR017.XLSX':'fr17'};
const sla = await slaKey(sources);
const headers = ['Nomor PO','Tanggal PO','No','Short Text','Est Kirim','Tanggal Kirim','Qty PO',
  'Qty Kirim','Belum Kirim','SLA Barang','SLA PO','Name of Supplier','Item Text','Material Document',
  'Sumber GR','Header Text'];

// Compress one row at a time so the fixture builder never holds entire raw workbooks.
async function pack(prefix, count, row, oldLimit) {
  function* json() {
    yield prefix;
    for (let i=0; i<count; i++) yield (i ? ',' : '') + JSON.stringify(row(i));
    yield ']}';
  }
  const chunks = [];
  for await (const part of Readable.from(json(),{objectMode:false}).pipe(createGzip())) chunks.push(part);
  const bytes = Buffer.concat(chunks);
  assert.ok(bytes.readUInt32LE(bytes.length-4) > oldLimit);
  return bytes.toString('base64');
}

async function publication(large=false) {
  const count = large ? 2048 : 2, names = large ? 400 : 2;
  const padding = n => 'internal-only ' + (large ? 'x'.repeat(n) : '');
  const file = n => '{"rows":'+n+',"data":[';
  const supplier = i => i===count-1 ? '001 Alpha' : '1 Other supplier';
  const order = i => String(10100000+i);
  return {
    [index]:await pack('{"sources":'+JSON.stringify(sources)+',"history":[',64,
      () => padding(8192), large ? 512_000 : 0),
    [po]:await pack(file(count),count,i=>({
      'Purchasing Document':order(i),Item:10,'Purchasing Group':'XYZ','Name of Supplier':supplier(i),
      'Deletion indicator':'','Document Date':45500,'Delivery date':45502,'Order Quantity':2,
      'Order Unit':'PC',Currency:'IDR','Still to be delivered (qty)':0,'Still to be invoiced (qty)':0,
      'Net Price':100,'Net Order Value':200,'Short Text':'Box','Header Text':padding(8192)
    }),large ? 16_000_000 : 0),
    [mb]:await pack(file(count),count,i=>({
      'Purchase order':order(i),Item:'00010','Movement type':'101','Posting Date':45502,
      'Qty in order unit':2,'Order Unit':'PC','Header Text':padding(3072)
    }),large ? 6_000_000 : 0),
    [vendors]:await pack(file(names),names,i=>({
      Vendor:i===names-1 ? '001' : String(i+1),'Supplier Name':i===names-1 ? 'Alpha Supplies' : 'Other supplier',
      Address:padding(8192)
    }),large ? 3_000_000 : 0),
    [sla]:await pack('{"name":"SLA Performance","headers":'+JSON.stringify(headers)+',"rows":[',count,
      i=>[order(i),45500,10,'Box',45502,45502,2,2,0,'On Time','On Time',supplier(i),
        'Box','42','MB51',padding(12288)],large ? 24_000_000 : 0)
  };
}

function portal(t,host,files) {
  const env = {DASH_SAP_LIVE:'1',DB:{prepare:()=>({bind:id=>({first:()=>id==='alpha'?'001':'1'})})},
    DASH_SAP_READ_URL:'postgresql://livechat_sap_reader:mock@ep-'+host+'.example.aws.neon.tech/mock?sslmode=require'};
  const warnings = t.mock.method(console,'warn',()=>{});
  t.after(()=>assert.doesNotMatch(JSON.stringify(warnings.mock.calls.map(c=>c.arguments)),/internal-only|Other supplier|postgresql/));
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.example.aws.neon.tech/sql');
    const {params,query} = JSON.parse(options.body);
    assert.match(query,/^SELECT /);
    assert.ok(params.every(k=>[index,po,mb,vendors,sla].includes(k)));
    if (params.includes(sla)) assert.match(query,/public\.livechat_sla_report/);
    return Response.json({rows:params.filter(k=>Object.hasOwn(files,k)).map(k=>[k,files[k]])});
  });
  return async (mode='summary',report='rows',id='alpha',status=200) => {
    const request = new Request('https://portal.invalid/api/procurement/dashboard?mode='+mode,
      {headers:report ? {'X-Portal-SLA':report} : {}});
    const response = await serveReoDashboard(request,env,{id,role:id==='staff'?'admin':'vendor'});
    assert.equal(response.status,status);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const result = await response.json();
    assert.doesNotMatch(JSON.stringify(result),/internal-only|livechat_sap_reader|vendor_id|postgresql/);
    if (id==='alpha') assert.doesNotMatch(JSON.stringify(result),/Other supplier|10100000/);
    return result;
  };
}

test('large published index, ME2N, MB51, MKVZ and SLA preserve the final row and exact vendor scope',async t=>{
  const get = portal(t,'large',await publication(true));
  const {data,meta} = await get();
  assert.equal(data.count,1);
  assert.deepEqual(data.values,[{po_no:'10102047',currency:'IDR',minor:'20000'}]);
  assert.equal(data.sla?.total,1);
  assert.equal(data.sla.onTime,1);
  assert.deepEqual(data.sla.rows.map(r=>[r.po,r.supplier,r.shipped,r.source]),[['10102047','001 Alpha',2,'MB51']]);
  const page = await get('orders',null);
  assert.equal(page.meta.version,meta.version);
  assert.deepEqual(page.data.map(r=>[r.po_no,r.items[0].order_milli]),[['10102047',2000]]);
  assert.equal((await get('summary',null)).data.mb51.counts.PASS,1);
  const other = await get('summary','summary','other');
  assert.notEqual(other.meta.version,meta.version);
  assert.equal(other.data.count,2047);
  assert.deepEqual(other.data.sla,{total:2047,onTime:2047});
  assert.doesNotMatch(JSON.stringify(other),/Alpha|10102047/);
  const staff = await get('summary&search=Alpha%20Supplies',null,'staff');
  assert.deepEqual(staff.data.values.map(r=>r.vendor_name),['Alpha Supplies']);
});

test('a master over 60,000 rows joins suppliers at the end without merging padded IDs',async t=>{
  const files=await publication();
  const data=Array.from({length:60_000},(_,i)=>({
    Vendor:i===0?'INT-A1':String(200000+i),'Supplier Name':'internal-only '+i
  }));
  data.push({Vendor:'1','Supplier Name':'Other supplier'}, {Vendor:'001','Supplier Name':'Final Alpha'});
  files[vendors]=gzipSync(JSON.stringify({data,rows:data.length})).toString('base64');
  const get=portal(t,'big-master',files);
  const staff=await get('summary','rows','staff');
  assert.deepEqual(staff.data.values.map(r=>r.vendor_name).sort(),['Final Alpha','Other supplier']);
  assert.equal(staff.data.sla.total,2);
  const alpha=await get();
  assert.equal(alpha.data.count,1);
  assert.deepEqual(alpha.data.sla.rows.map(r=>r.supplier),['001 Alpha']);
  const other=await get('orders',null,'other');
  assert.deepEqual(other.data.map(r=>r.po_no),['10100000']);
});

test('the MKVZ filter still checks raw row counts, malformed endings and duplicate matches',async t=>{
  const files=await publication();
  const get=portal(t,'master-guards',files);
  const match='{"Vendor":"001","Supplier Name":"Alpha"}';
  const unused='{"Vendor":"900","Supplier Name":"internal-only"}';
  for(const raw of [
    '{"rows":1,"data":['+unused+','+match+']}',
    '{"rows":1,"data":['+unused+',]}',
    '{"rows":2,"data":['+match+','+match+']}'
  ]) {
    files[vendors]=gzipSync(raw).toString('base64');
    assert.deepEqual(await get('summary','rows','alpha',503),{error:'SERVICE_UNAVAILABLE'});
  }
});

test('missing or corrupt SLA never hides valid orders or substitutes MB51, and recovers on retry',async t=>{
  const files = await publication(), valid = files[sla];
  const get = portal(t,'retry',files);
  delete files[sla];
  for (const broken of [null,gzipSync('{"internal-only":').toString('base64')]) {
    if (broken) files[sla] = broken;
    const {data} = await get();
    assert.equal(data.count,1);
    assert.equal(data.sla,null);
    assert.equal(data.mb51,undefined);
    assert.deepEqual((await get('orders',null)).data.map(r=>r.po_no),['10100001']);
  }
  files[sla] = valid;
  assert.deepEqual((await get('summary','summary')).data.sla,{total:1,onTime:1});
});

test('reject an oversized gzip declaration before decoding and keep error details private',async t=>{
  const files = await publication();
  const bytes = Buffer.from(files[po],'base64');
  bytes.writeUInt32LE(80*1024*1024,bytes.length-4);
  files[po] = bytes.toString('base64');
  const get = portal(t,'oversize',files);
  assert.equal((await get('summary','rows','staff',503)).stage,'size');
  assert.deepEqual(await get('orders',null,'alpha',503),{error:'SERVICE_UNAVAILABLE'});
});

test('abandoned reads expire, late replies cannot replace newer data, caches are database-specific',async t=>{
  const files=await publication();
  const url='postgresql://livechat_sap_reader:mock@ep-delayed.example.aws.neon.tech/first?sslmode=require';
  const other=url.replace('/first','/second');
  let clock=Date.now(), reads=0;
  t.mock.method(Date,'now',()=>clock);
  let wait=Promise.withResolvers(), started=Promise.withResolvers();
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const {params}=JSON.parse(options.body);
    const response=Response.json({rows:params.map(k=>[k,files[k]])});
    if(++reads===1 || reads===4) {
      started.resolve();
      await wait.promise;
    }
    return response;
  });
  const early=readSap(url);
  await started.promise;
  clock+=41_000;
  const [a,b]=await Promise.all([readSap(url),readSap(url)]);
  assert.equal(a,b);
  assert.equal(reads,3);
  wait.resolve();
  await assert.rejects(early,/revision/);
  assert.equal(await readSap(url),a);
  await assert.rejects(readPublishedSla(other,a),/configuration/);
  wait=Promise.withResolvers();
  started=Promise.withResolvers();
  const late=readPublishedSla(url,a);
  await started.promise;
  clock+=41_000;
  const report=await readPublishedSla(url,a);
  wait.resolve();
  await assert.rejects(late,/revision/);
  assert.equal(await readPublishedSla(url,a),report);
  assert.equal(reads,5);
  assert.notEqual(await readSap(other),a);
  assert.equal(reads,7);
});
