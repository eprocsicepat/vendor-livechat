import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {serveReoDashboard} from '../worker/reo-dashboard.mjs';

const pack = data => gzipSync(JSON.stringify(data)).toString('base64');
const file = data => pack({rows:data.length, data});
const sources = {
  'ME2N 2026.XLSX':'procurement/versions/v1/ME2N%202026.XLSX',
  'MKVZ.XLSX':'procurement/online/MKVZ.json',
  'MB51.XLSX':'procurement/online/MB51.json'
};
const index = 'procurement/state-v1';
const fixtures = {
  [index]:pack({sources}),
  [sources['ME2N 2026.XLSX']]:file(['001','002'].map((id,i)=>({
    'Purchasing Document':String(100+i), Item:10, 'Purchasing Group':'XYZ',
    'Name of Supplier':id+' Sample', 'Deletion indicator':'', 'Document Date':46023,
    'Delivery date':46024, 'Order Quantity':1, 'Order Unit':'PC', Currency:'IDR',
    'Still to be delivered (qty)':0,'Still to be invoiced (qty)':0,
    'Net Price':100,'Net Order Value':100,'Short Text':'Item '+i, 'Header Text':'not-public'
  }))),
  [sources['MB51.XLSX']]:file([{'Purchase order':'100',Item:'00010','Movement type':'101',
    'Qty in order unit':1,'Posting Date':46024,'Order Unit':'PC'}]),
  [sources['MKVZ.XLSX']]:file([{Vendor:'001','Supplier Name':'Example'}])
};

test('the portal and the legacy service assess MB51 identically',()=>{
  const source = path => readFileSync(new URL(path,import.meta.url),'utf8').replaceAll('\r','');
  assert.equal(source('../worker/sap-mb51.mjs'),source('../procurement-service/src/mb51.mjs'));
});

test('Cloudflare runtime reads the compressed publication through the admin check only',async t=>{
  const {Miniflare,convertV4MiniflareOptions,Response:WorkerResponse}=await import('miniflare');
  const modules=['reo-dashboard','reo-protocol','sap-neon','sap-payload','sap-source','sap-mb51','sap-dashboard','sla-report'];
  const mf = new Miniflare(convertV4MiniflareOptions({
    cf:false,compatibilityDate:'2026-11-12',
    modules:[
      {type:'ESModule',path:'sap-test.mjs',contents:`
        import {serveReoDashboard} from './worker/reo-dashboard.mjs';
        export default {fetch(request, env){
          return serveReoDashboard(request,env,{role:'admin',id:'test'});
        }};
      `},
      ...modules.map(k=>({type:'ESModule',path:'worker/'+k+'.mjs'}))
    ],
    bindings:{DASH_SAP_READ_URL:'postgresql://livechat_sap_reader:mock@ep-demo.example.aws.neon.tech/mock?sslmode=require'},
    outboundService:async req=>{
      assert.equal(req.url,'https://api.example.aws.neon.tech/sql');
      const {params}=await req.json();
      return WorkerResponse.json({rows:params.map(k=>[k,fixtures[k]])});
    }
  }));
  t.after(()=>mf.dispose());
  const url='https://example.test/api/procurement/dashboard?mode=summary';
  const probe=await mf.dispatchFetch(url+'&check_dash=1');
  assert.equal(probe.status,200);
  const summary=await probe.json();
  assert.equal(summary.data.count,2);
  const revision=await mf.dispatchFetch(url.replace('summary','revision')+'&check_dash=1');
  assert.equal(revision.status,200);
  assert.deepEqual(await revision.json(),{data:null,meta:{version:summary.meta.version}});
  assert.equal((await mf.dispatchFetch(url)).status,503);
});

test('read current publication via Neon, recheck vendor mapping on cache hits and never proxy client data',async t=>{
  let mapped='001', calls=0, change=false;
  const env={DASH_SAP_LIVE:'1',DB:{prepare:()=>({bind:()=>({first:()=>mapped})})},
    DASH_SAP_READ_URL:'postgresql://livechat_sap_reader:mock@ep-demo-pooler.c-1.example.aws.neon.tech/demo?sslmode=require'};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls++;
    assert.equal(url,'https://api.c-1.example.aws.neon.tech/sql');
    assert.equal(options.headers['Neon-Connection-String'],env.DASH_SAP_READ_URL);
    assert.equal(options.redirect,'manual');
    assert.ok(!Object.keys(options.headers).some(key=>/cookie/i.test(key)));
    const {query,params}=JSON.parse(options.body);
    assert.match(query,/^SELECT key, payload FROM public.livechat_sap_source/);
    assert.ok(params.every(key=>Object.hasOwn(fixtures,key)));
    return Response.json({rows:params.map(k=>[k,change&&params.length>1&&k===index?'new':fixtures[k]])});
  });
  const get=(query,user={role:'vendor',id:'a'})=>serveReoDashboard(
    new Request('https://example.test/api/procurement/dashboard?'+query+(user?.role==='admin'?'&check_dash=1':''),{headers:{cookie:'private'}}),env,user);
  assert.equal((await get('mode=orders',null)).status,401);
  for(const expected of [['b','vendor'],['a','admin']]){
    const stale=await serveReoDashboard(new Request('https://example.test/?mode=summary',{
      headers:{'X-PO-Viewer':encodeURIComponent(JSON.stringify(expected))}
    }),env,{role:'vendor',id:'a'});
    assert.equal(stale.status,401);
    assert.equal((await stale.json()).error,'SESSION_CHANGED');
  }
  assert.equal(calls,0);
  const response=await get('mode=summary');
  assert.equal(response.status,200);
  assert.match(response.headers.get('Cache-Control'),/private, no-store/);
  const {data,meta}=await response.json();
  assert.equal(meta.canCheckRevision,true);
  const revision=await (await get('mode=revision')).json();
  assert.deepEqual(revision,{data:null,meta:{version:meta.version}});
  assert.equal((await get('mode=revision&vendor_id=002')).status,400);
  assert.notEqual((await (await get('mode=revision',{role:'vendor',id:'b'})).json()).meta.version,meta.version);
  assert.equal((await (await get('mode=orders')).json()).meta.version,meta.version);
  assert.equal(data.count,1);
  assert.equal(data.delivery.PASS,1);
  assert.equal(data.mb51.samples[0].completed,'2026-01-02');
  assert.equal((await get('mode=orders&vendor_id=002')).status,400);
  mapped='002';
  const page=await (await get('mode=orders')).json();
  assert.notEqual(page.meta.version,meta.version);
  assert.equal((await (await get('mode=revision')).json()).meta.version,page.meta.version);
  assert.deepEqual(page.data.map(r=>r.po_no),['101']);
  assert.ok(!JSON.stringify(page).includes('not-public'));
  mapped=null;
  assert.equal((await get('mode=orders')).status,403);
  assert.equal((await get('mode=revision')).status,403);
  assert.equal(calls,2);
  change=true;
  env.DASH_SAP_READ_URL=env.DASH_SAP_READ_URL.replace('ep-demo','ep-other');
  assert.equal((await get('mode=orders',{role:'admin',id:'b'})).status,503);
  assert.equal(calls,4);
});
