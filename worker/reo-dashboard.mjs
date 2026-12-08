import {signServiceRequest} from './reo-protocol.mjs';
const endpoint='https://pct-reo-production.vendor-livechat.workers.dev/api/procurement/dashboard';
const failure=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export async function serveReoDashboard(request,env,user){
  if(!user)return failure(401,'SESSION_REQUIRED');
  const staff=user.role==='admin'||user.role==='procurement';
  if(!staff&&user.role!=='vendor')return failure(403,'FORBIDDEN');
  let supplier=null;
  if(!staff){
    supplier=await env.DB.prepare('SELECT supplier_code FROM vendor_supplier_map WHERE user_id=?').bind(user.id).first('supplier_code');
    if(!supplier)return failure(403,'SUPPLIER_UNASSIGNED');
  }
  if(!env.REO_DASHBOARD_HMAC)return failure(503,'SERVICE_UNAVAILABLE');
  const target=new URL(endpoint);target.search=new URL(request.url).search;
  const scope={aud:'pct-reo-production',actor:user.id,pgr:'REO',permissions:['po.read'],role:staff?'internal':'vendor',vendor_id:supplier};
  try{
    const signed=await signServiceRequest(target,'GET',null,scope,{PCT_KEY_ID:'production-1',PCT_HMAC_CURRENT:env.REO_DASHBOARD_HMAC});
    const upstream=await fetch(signed);
    if(!upstream.headers.get('Content-Type')?.includes('application/json') || upstream.status>=500)return failure(503,'SERVICE_UNAVAILABLE');
    return new Response(upstream.body,{status:upstream.status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
  }catch{return failure(503,'SERVICE_UNAVAILABLE');}
}
