import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readDashboard} from '../procurement-service/src/dashboard.mjs';
import {deliveryMb51} from '../procurement-service/src/mb51.mjs';
import {serveReoDashboard} from '../worker/reo-dashboard.mjs';
import {verifyServiceRequest} from '../worker/reo-protocol.mjs';
import './mb51-receipt-rollup.mjs';

function database(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../procurement-service/migrations/0001_dashboard.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../procurement-service/migrations/0002_procurement_dashboard_source.sql',import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../procurement-service/migrations/0003_mb51_receipt_rollup.sql',import.meta.url),'utf8'));
 const db={prepare(query){const statement=sql.prepare(query);return {first:key=>statement.get()?.[key],bind:(...args)=>({all:()=>({results:statement.all(...args)}),first:key=>statement.get(...args)?.[key]})};}};
 return {db,sql};
}
const staff={role:'internal'},vendor={role:'vendor',vendor_id:'001'};
test('unpublished snapshot stays private and cannot activate without confirmed coverage',async()=>{
 const {db,sql}=database();
 sql.exec("INSERT INTO snapshot VALUES('s','{}',NULL,NULL,NULL,0)");
 assert.throws(()=>sql.exec("INSERT INTO published VALUES(1,'s')"),/coverage/);
 await assert.rejects(readDashboard(db,staff,new URLSearchParams('mode=orders'),'2026-12-08'),/SNAPSHOT_UNPUBLISHED/);
});
test('both dashboard roles read the selected extract until a confirmed publication supersedes it',async()=>{
 const {db,sql}=database();
 sql.exec("INSERT INTO snapshot VALUES('selected','{}',NULL,NULL,NULL,0),('other','{}',NULL,NULL,NULL,0)");
 sql.exec("INSERT INTO procurement_dashboard_source(id,snapshot_id) VALUES(1,'selected')");
 for(const mode of ['summary','orders']){
   const params=new URLSearchParams({mode});
   assert.equal((await readDashboard(db,staff,params,'2026-01-01')).meta.version,'selected');
   assert.equal((await readDashboard(db,vendor,params,'2026-01-01')).meta.version,'selected');
 }
 sql.exec("INSERT INTO snapshot VALUES('confirmed','{}','2026-01-01','2026-01-01','2026-01-01',1); INSERT INTO published VALUES(1,'confirmed')");
 for(const scope of [staff,vendor]){
   assert.equal((await readDashboard(db,scope,new URLSearchParams({mode:'summary'}),'2026-01-01')).meta.version,'confirmed');
 }
});
test('same PO totals and SLA in supplier and procurement views with date and shipping filters',async()=>{
 const {sql,db}=database();
 sql.exec("INSERT INTO snapshot VALUES('s','{}','2026-01-01','2026-12-07','2026-12-07',1); INSERT INTO published VALUES(1,'s'); INSERT INTO sap_vendor VALUES('s','001','Vendor Satu'),('s','002','Vendor Dua')");
 const add=sql.prepare('INSERT INTO sap_po VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 for(const [no,item,id,open,net] of [['200','10','001',0,100],['200','100','001',10,300],['200','20','001',5,200],['100','10','002',10,500]]){
   add.run('s',no,item,id,'2026-12-01','2026-12-08','Barang',null,10,'PC',open,null,1,net,'IDR');
 }
 sql.exec("INSERT INTO sap_gr VALUES('s','200','10',1,'2026-12-08','101',10,'PC',10,'PC')");
 const get=(scope,mode,extra='')=>readDashboard(db,scope,new URLSearchParams('mode='+mode+extra),'2026-12-08');
 const own=(await get(vendor,'summary')).data;
 const selected=(await get(staff,'summary','&search=vendor+satu')).data;
 assert.equal(own.count,1);assert.equal(own.values[0].minor,'600');assert.deepEqual(own.delivery,selected.delivery);
 assert.equal(own.values[0].minor,selected.values[0].minor);assert.equal((await get(staff,'summary')).data.count,2);
 assert.equal((await get(vendor,'orders','&search=vendor+dua')).data.length,0);
 const [po]=(await get(vendor,'orders')).data;
 assert.deepEqual(po.items.map(i=>i.po_item),['10','20','100']);assert.equal(po.vendor_name,undefined);
 const [filtered]=(await get(staff,'orders','&shipping=partial')).data;
 assert.deepEqual(filtered.totals,[['IDR',600]]);assert.deepEqual(filtered.items.map(i=>i.po_item),['20']);
 assert.equal((await get(staff,'summary','&from=2026-12-02')).data.count,0);
});
test('MB51 partial receipts, reversal, replacement and outstanding at WIB date boundary',()=>{
 const line={po_no:'100',po_item:'10',po_date:'2026-12-01',sap_delivery_date:'2026-12-08',order_milli:10,sap_open_milli:5,uom:'PC'};
 const gr=[['2026-12-07','101',5,'PC'],['2026-12-08','101',5,'PC'],['2026-12-08','102',5,'PC'],['2026-12-10','101',5,'PC']];
 const read=day=>deliveryMb51([{...line,gr:JSON.stringify(gr)}],new Set(['100']),day).samples[0];
 assert.equal(read('2026-12-08').completed,null);assert.equal(read('2026-12-08').state,'PASS');
 assert.equal(read('2026-12-09').state,'FAIL');assert.equal(read('2026-12-10').completed,'2026-12-10');
});
test('ordered pages and summary retain supplier scope, currency and shipping filters',async t=>{
 const {sql,db}=database();t.after(()=>sql.close());
 sql.exec(`INSERT INTO snapshot(id,manifest) VALUES('v','{}');
   INSERT INTO procurement_dashboard_source(id,snapshot_id) VALUES(1,'v');
   INSERT INTO sap_vendor VALUES('v','001','Vendor Satu'),('v','002','Vendor Dua');`);
 const insert=sql.prepare('INSERT INTO sap_po VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 for(let n=1;n<=28;n++){
   const po=String(300+n);
   const supplier=n===28?'002':'001';
   for(const [item,open,net,currency] of [['10',0,100,'IDR'],['20',5,20,'USD']]){
     insert.run('v',po,item,supplier,'2026-12-01','2026-12-08','Barang',null,10,'PC',open,null,1,net,currency);
   }
 }
 const get=(scope,params)=>readDashboard(db,scope,new URLSearchParams(params),'2026-12-08');
 const orders={mode:'orders',shipping:'partial',from:'2026-12-01',to:'2026-12-01'};
 const first=await get(vendor,orders);
 assert.equal(first.data.length,25);assert.equal(first.data[0].po_no,'327');
 const second=await get(vendor,{...orders,cursor:first.meta.next_cursor});
 assert.deepEqual(second.data.map(po=>po.po_no),['302','301']);assert.equal(second.meta.next_cursor,null);
 assert.deepEqual(second.data[0].items.map(line=>line.po_item),['20']);
 assert.deepEqual(second.data[0].totals,[['IDR',100],['USD',20]]);
 const staffPage=await get(staff,{...orders,search:'Vendor Satu'});
 assert.deepEqual(staffPage.data.map(po=>po.po_no),first.data.map(po=>po.po_no));
 for(const search of ['328','Vendor Dua']){
   const summary=await get(staff,{mode:'summary',search});
   assert.deepEqual(summary.data.values.map(r=>[r.po_no,r.currency,r.minor]),[['328','IDR','100'],['328','USD','20']]);
   assert.equal((await get(vendor,{mode:'summary',search})).data.count,0);
 }
 assert.equal((await get(staff,{mode:'summary',search:'REO'})).data.count,28);
});
test('portal requires a session and a saved supplier code before calling the data service',async()=>{
 const req=new Request('https://portal.example/api/procurement/dashboard?mode=orders');
 assert.equal((await serveReoDashboard(req,{},null)).status,401);
 const env={DB:{prepare:()=>({bind:()=>({first:()=>null})})}};
 const res=await serveReoDashboard(req,env,{role:'vendor',id:'u'});
 assert.equal(res.status,403);assert.equal((await res.json()).error,'SUPPLIER_UNASSIGNED');
});

test('two portal accounts sharing a supplier see the same scoped extract, and revocation affects only one',async t=>{
 const {sql,db}=database();
 sql.exec(`CREATE TABLE users(id TEXT PRIMARY KEY);
   INSERT INTO users VALUES('a'),('b'),('c');
   INSERT INTO snapshot(id,manifest) VALUES('selected','{}');
   INSERT INTO procurement_dashboard_source(id,snapshot_id) VALUES(1,'selected');
   INSERT INTO sap_vendor VALUES('selected','001','Supplier A'),('selected','002','Supplier B');`);
 sql.exec(readFileSync(new URL('../migrations/8810-supplier-sap.sql',import.meta.url),'utf8'));
 sql.exec("INSERT INTO vendor_supplier_map VALUES('a','001'),('b','001'),('c','002')");
 const insert=sql.prepare('INSERT INTO sap_po VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 for(const [po,code] of [['100','001'],['200','002']]){
   insert.run('selected',po,'10',code,'2026-01-01','2026-01-02','Item',null,1000,'PC',0,null,100,100,'IDR');
 }
 sql.exec("INSERT INTO sap_gr VALUES('selected','100','10',1,'2026-01-02','101',1000,'PC',1000,'PC')");
 const key=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
 const portal={DB:db,REO_DASHBOARD_HMAC:key};
 const service={PCT_AUDIENCE:'pct-reo-production',PCT_KEY_ID:'production-1',PCT_HMAC_CURRENT:key,PCT_SOURCE_SCOPE:'SAP_REO'};
 t.mock.method(globalThis,'fetch',async request=>{
   const {scope}=await verifyServiceRequest(request,new Uint8Array(),service,{permission:'po.read'});
   return Response.json(await readDashboard(db,scope,new URL(request.url).searchParams,'2026-01-03'));
 });
 const get=(id,mode)=>serveReoDashboard(new Request('https://portal.example/api/procurement/dashboard?mode='+mode),portal,{id,role:'vendor'});
 for(const id of ['a','b']){
   const {data:orders}=await (await get(id,'orders')).json();
   assert.deepEqual(orders.map(row=>row.po_no),['100']);
   const {data:summary}=await (await get(id,'summary')).json();
   assert.equal(summary.count,1);
   assert.equal(summary.delivery.PASS,1);
   assert.deepEqual(summary.mb51.samples.map(row=>row.po_no),['100']);
 }
 const other=await (await get('c','orders')).json();
 assert.deepEqual(other.data.map(row=>row.po_no),['200']);
 sql.exec("DELETE FROM vendor_supplier_map WHERE user_id='a'");
 assert.equal((await get('a','summary')).status,403);
 assert.equal((await get('b','summary')).status,200);
});
