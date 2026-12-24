import {signServiceRequest,ReoError,sha256} from './reo-protocol.mjs';
import {readSap,readPublishedSla} from './sap-neon.mjs';
import {renderSapDashboard} from './sap-dashboard.mjs';
const endpoint='https://pct-reo-production.vendor-livechat.workers.dev/api/procurement/dashboard';
const failure=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export async function serveReoDashboard(request,env,user){
  if(!user)return failure(401,'SESSION_REQUIRED');
  // A second tab may have replaced the session. The header can only refuse
  // a mismatched viewer, never select the account or grant any access.
  const viewer=request.headers.get('X-PO-Viewer');
  if(viewer!==null && viewer!==encodeURIComponent(JSON.stringify([user.id,user.role])))
    return failure(401,'SESSION_CHANGED');
  const staff=user.role==='admin'||user.role==='procurement';
  if(!staff&&user.role!=='vendor')return failure(403,'FORBIDDEN');
  let supplier=null;
  if(!staff){
    supplier=await env.DB.prepare('SELECT supplier_code FROM vendor_supplier_map WHERE user_id=?').bind(user.id).first('supplier_code');
    if(!supplier)return failure(403,'SUPPLIER_UNASSIGNED');
  }
  const probe=user.role==='admin' && new URL(request.url).searchParams.get('check_dash')==='1';
  if(probe||env.DASH_SAP_LIVE==='1'){
    if(!env.DASH_SAP_READ_URL)return failure(503,'DASH_NOT_CONFIGURED');
    try{
      const params=new URL(request.url).searchParams;
      if(probe)params.delete('check_dash');
      const scope={role:staff?'internal':'vendor',vendor_id:supplier,actor:user.id};
      const snapshot=await readSap(env.DASH_SAP_READ_URL);
      const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
      // Never mutate the shared snapshot. An unchanged publication can still
      // refer to a different viewer, supplier or SLA assessment day.
      const version=await sha256(new TextEncoder().encode(JSON.stringify([
        snapshot.version,user.id,user.role,supplier,today
      ])));
      const requested=request.headers.get('X-Portal-SLA');
      const report=requested==='rows'||requested==='summary'
        ? {details:requested==='rows',load:()=>readPublishedSla(env.DASH_SAP_READ_URL,snapshot)}
        : undefined;
      const result=params.get('mode')==='revision' && [...params].length===1
        ? {data:null,meta:{version}}
        : await renderSapDashboard({version,lines:snapshot.lines},scope,params,today,report);
      if(params.get('mode')==='summary')result.meta.canCheckRevision=true;
      return Response.json(result,{headers:{'Cache-Control':'private, no-store','X-PO-Source':'dash'}});
    }catch(error){
      if(error instanceof ReoError)return failure(error.status,error.code);
      const known=/^(sql-\d{3}-(?:HTTP|[A-Z0-9]{5})|rows-[14]|format|size|configuration|index|revision|report|INVALID_SAP_SOURCE|source)$/;
      const stage=known.test(error.message)?error.message:error instanceof TypeError?'runtime':'unavailable';
      console.warn('SAP reader unavailable',stage,'reader-v3');
      if(user.role==='admin')return Response.json({error:'SERVICE_UNAVAILABLE',stage},{status:503,headers:{'Cache-Control':'no-store'}});
      return failure(503,'SERVICE_UNAVAILABLE');
    }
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
