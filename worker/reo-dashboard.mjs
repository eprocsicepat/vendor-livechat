// This isolated portal has no SAP snapshot and must never call the live REO service.
export async function serveReoDashboard(_request,_env,user){
  return Response.json({error:user?'SNAPSHOT_UNPUBLISHED':'SESSION_REQUIRED'},
    {status:user?503:401,headers:{'Cache-Control':'no-store'}});
}
