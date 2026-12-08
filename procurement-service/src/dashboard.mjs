import {ReoError, requireThat, verifyServiceRequest, packJson, unpackJson} from '../../worker/reo-protocol.mjs';
import {deliveryMb51} from './mb51.mjs';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().startsWith(value+'T');
const shippingFilters={complete:'p.sap_open_milli<=0',partial:'p.sap_open_milli>0 AND p.sap_open_milli<p.order_milli',none:'p.sap_open_milli>0 AND p.sap_open_milli>=p.order_milli'};
export async function readDashboard(db,scope,params,asOf){
  const mode=params.get('mode');
  requireThat(['summary','orders'].includes(mode) && [...params.keys()].every(k=>['mode','search','from','to','shipping',...(mode==='orders'?['cursor']:[])].includes(k)),400,'INVALID_FILTER');
  const version = await db.prepare(`SELECT COALESCE(
    (SELECT s.id FROM published a JOIN snapshot s ON s.id=a.snapshot_id WHERE a.id=1 AND s.complete=1),
    (SELECT snapshot_id FROM procurement_dashboard_source WHERE id=1)
  ) AS id`).first('id');
  requireThat(version,409,'SNAPSHOT_UNPUBLISHED');
  const conditions=['p.version=?'],args=[version];
  if(scope.role==='vendor'){conditions.push('p.vendor_id=?');args.push(scope.vendor_id);}
  const from=params.get('from'),to=params.get('to');
  for(const [value,op] of [[from,'>='],[to,'<=']]){
    if(value!==null){requireThat(day(value),400,'INVALID_DATE');conditions.push('p.po_date'+op+'?');args.push(value);}
  }
  requireThat(!from||!to||from<=to,400,'INVALID_DATE_RANGE');
  const search=(params.get('search')??'').trim().toLowerCase();
  requireThat(search.length<=100,400,'INVALID_FILTER');
  if(search){conditions.push("(instr(p.po_no,?) OR instr(lower(v.vendor_name),?) OR instr('reo',?))");args.push(search,search,search);}
  const ship=params.get('shipping');
  if(ship){requireThat(Object.hasOwn(shippingFilters,ship),400,'INVALID_FILTER');conditions.push(shippingFilters[ship]);}
  const joined=' FROM sap_po p JOIN sap_vendor v ON v.version=p.version AND v.vendor_id=p.vendor_id WHERE ';
  const where=conditions.join(' AND ');
  if(mode==='orders'){
    const key=params.get('cursor');
    let seek='';
    if(key){
      let cursor;try{cursor=unpackJson(key);}catch{throw new ReoError(400,'INVALID_CURSOR');}
      requireThat(cursor?.version===version,409,'STALE_CURSOR');
      requireThat(day(cursor.date)&&typeof cursor.po==='string'&&/^\d+$/.test(cursor.po),400,'INVALID_CURSOR');
      seek=' AND (p.po_date,p.po_no)<(?,?)';args.push(cursor.date,cursor.po);
    }
    // The foreign key guarantees a supplier for each line. Only a name search needs its row here.
    const headerSource=search?joined:' FROM sap_po p WHERE ';
    const {results:headers}=await db.prepare('SELECT DISTINCT p.po_no,p.po_date'+headerSource+where+seek+' ORDER BY p.po_date DESC,p.po_no DESC LIMIT 26').bind(...args).all();
    const page=headers.slice(0,25), map=new Map(page.map(h=>[h.po_no,{...h,items:[],totals:[],item_count:0}]));
    if(page.length){
      const values=[version,JSON.stringify(page.map(h=>h.po_no))];
      const scopeSql=scope.role==='vendor'?' AND p.vendor_id=?':'';
      if(scope.role==='vendor')values.push(scope.vendor_id);
      const {results}=await db.prepare('SELECT p.po_no,p.po_item,p.description,p.item_text,p.sap_delivery_date,p.order_milli,p.uom,p.sap_open_milli,p.invoice_qty,p.net_price,p.net_value,p.currency,v.vendor_name,'+(ship?'('+shippingFilters[ship]+')':'1')+' visible'+joined+'p.version=? AND p.po_no IN (SELECT value FROM json_each(?))'+scopeSql+' ORDER BY length(p.po_item),p.po_item').bind(...values).all();
      for(const {po_no,vendor_name,visible,...item} of results){
        const h=map.get(po_no);h.item_count++;
        if(scope.role==='internal')h.vendor_name=vendor_name;
        let total=h.totals.find(([currency])=>currency===item.currency);
        if(!total){total=[item.currency,0];h.totals.push(total);}
        total[1]+=item.net_value;
        if(visible)h.items.push(item);
      }
    }
    const last=page.at(-1);
    return {data:[...map.values()],meta:{version,next_cursor:headers.length>25?packJson({version,date:last.po_date,po:last.po_no}):null}};
  }
  const gr='coalesce(r.receipts,(SELECT json_group_array(json_array(g.posting_date,g.movement,g.qty_order_milli,g.order_uom,g.qty_entry_milli,g.entry_uom) ORDER BY g.posting_date,g.source_row) FROM sap_gr g WHERE g.version=p.version AND g.po_no=p.po_no AND g.po_item=p.po_item))';
  const receipts=' LEFT JOIN mb51_receipt_rollup r ON r.version=p.version AND r.po_no=p.po_no AND r.po_item=p.po_item';
  // A broad staff summary can look up each supplier once. Keep the PO/date index for narrow ranges.
  const summarySource=scope.role==='internal' && !from && !to && !ship
    ? ' FROM sap_vendor v CROSS JOIN sap_po p ON p.version=v.version AND p.vendor_id=v.vendor_id'+receipts+' WHERE '
    : ' FROM sap_po p JOIN sap_vendor v ON v.version=p.version AND v.vendor_id=p.vendor_id'+receipts+' WHERE ';
  const {results:items}=await db.prepare('SELECT p.po_no,p.po_date,p.po_item,p.description,p.sap_open_milli,p.sap_delivery_date,p.order_milli,p.uom,p.net_value,p.currency,v.vendor_name,'+gr+' gr'+summarySource+where+' ORDER BY p.po_date DESC,p.po_no DESC,length(p.po_item),p.po_item').bind(...args).all();
  const orders=new Set(),totals=new Map();
  for(const line of items){
    orders.add(line.po_no);
    const key=line.po_no+'|'+line.currency;
    const row=totals.get(key)??{po_no:line.po_no,currency:line.currency,minor:0n,...(scope.role==='internal'?{vendor_name:line.vendor_name}:{})};
    row.minor+=BigInt(line.net_value); totals.set(key,row);
  }
  const mb51=deliveryMb51(items,orders,asOf);
  return {data:{count:orders.size,outstanding_items:items.filter(i=>i.sap_open_milli>0).length,values:[...totals.values()].map(r=>({...r,minor:String(r.minor)})),mb51,delivery:mb51.counts},meta:{version}};
}
export default {async fetch(request,env){
  try{
    const url=new URL(request.url);
    requireThat(request.method==='GET' && url.pathname==='/api/procurement/dashboard',404,'NOT_FOUND');
    const {scope,keyId,nonce,expires}=await verifyServiceRequest(request,new Uint8Array(),env,{internal:false,permission:'po.read'});
    const [,used]=await env.DB.batch([
      env.DB.prepare('DELETE FROM service_nonces WHERE expires_at<?').bind(Math.floor(Date.now()/1000)),
      env.DB.prepare('INSERT INTO service_nonces VALUES(?,?,?) ON CONFLICT DO NOTHING').bind(keyId,nonce,expires)
    ]);
    requireThat(used.meta.changes===1,401,'REPLAY');
    const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    return json(await readDashboard(env.DB,scope,url.searchParams,today));
  }catch(e){return json({error:e instanceof ReoError?e.code??e.message:'DASHBOARD_ERROR'},e instanceof ReoError?e.status:500);}
}};
