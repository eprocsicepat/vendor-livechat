// Offline React test. Requires root dev dependencies and matching React 19
// and react-test-renderer (install the pair in an isolated NODE_PATH).
// Run from the repo root with node tests/dashboard-recovery.cjs.
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const React=require('react');
const {act,create}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const timers=new Map();
global.window=Object.assign(new EventTarget(),{
  setTimeout(fn,delay) {
    if(delay!==60000)return setTimeout(fn,delay);
    const id=Symbol();
    timers.set(id,fn);
    return id;
  },
  clearTimeout(id){if(!timers.delete(id))clearTimeout(id);}
});
global.document=Object.assign(new EventTarget(),{hidden:false});
const tick=async()=>{
  assert.equal(timers.size,1);
  const [id,fn]=timers.entries().next().value;
  timers.delete(id);
  await act(async()=>fn());
};

async function test(published){
  const build=await esbuild.build({
    entryPoints:['ui/src/components/DashboardPage.tsx'],write:false,bundle:true,
    platform:'node',jsx:'automatic',format:'cjs',external:['react','react/jsx-runtime'],
    loader:{'.css':'empty'},plugins:[{name:'sidebar',setup(build){
      build.onResolve({filter:/\/(AppSidebar|MenuGuide)$/},()=>({path:'stub',namespace:'qa'}));
      build.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:
        'export default function Sidebar(){return null}; export function useMenuGuide(){return ()=>{}}'}));
    }}]
  });
  const bundle={};
  Function('module','require',build.outputFiles[0].text)(bundle,require);
  const Page=bundle.exports.default;
  const calls=[];
  let supplier='A',version=1,fail='',pause=false,resolveDelayed,root;
  global.fetch=async (path,options)=>{
    if(path.startsWith('/api/dashboard?'))return Response.json({activity:[]});
    assert.ok(path.startsWith('/api/procurement/dashboard?'));
    assert.equal(options.headers['X-PO-Viewer'],encodeURIComponent(JSON.stringify(['test','vendor'])));
    const params=new URL(path,'https://local.test/').searchParams;
    const mode=params.get('mode'),cursor=params.get('cursor');
    const tag=supplier+version;
    calls.push([mode,cursor]);
    const error=(status,error)=>Response.json({error},{status});
    if(!supplier)return error(403,'SUPPLIER_UNASSIGNED');
    if(fail==='session')return error(401,'SESSION_CHANGED');
    const meta={version:tag,canCheckRevision:true};
    if(mode==='revision')return Response.json({data:null,meta});
    const po_no=supplier==='A'?'501':'701',description='Item-'+supplier;
    if(mode==='summary'){
      if(fail==='summary')return error(503,'SERVICE_UNAVAILABLE');
      const counts={PASS:1,FAIL:0,UNVERIFIED:0,EXCLUDED:0,PENDING:0};
      const samples=[{po_no,description,item:'10',qty:1000,receipts:[],state:'PASS'}];
      const values=[{po_no,currency:'IDR',minor:supplier==='A'?'26000':'2000'}];
      const level=options.headers['X-Portal-SLA'];
      assert.ok(level==='rows'||level==='summary');
      const row={po:po_no,date:'2026-01-01',item:'10',description,qty:1,shipped:1,remaining:0,
        itemStatus:'On Time',poStatus:'On Time',supplier,itemText:'',source:'MB51',doc:'1'};
      const sla={total:1,onTime:1,...(level==='rows'?{rows:[row]}:{})};
      const result=Response.json({data:published?{count:1,values,sla}:{count:1,delivery:counts,values,mb51:{counts,samples}},meta});
      if(pause){
        pause=false;
        return new Promise(resolve=>{resolveDelayed=()=>resolve(result);});
      }
      return result;
    }
    assert.equal(mode,'orders');
    if(fail==='orders')return error(403,'SUPPLIER_UNASSIGNED');
    if(fail==='unpublished')return error(409,'SNAPSHOT_UNPUBLISHED');
    if(fail==='stale'||cursor&&cursor!==tag)return error(409,'STALE_CURSOR');
    if(fail==='mismatch'){fail='';supplier='B';meta.version='B'+version;}
    const line={po_item:'10',description,order_milli:1000,uom:'PC',net_value:100,currency:'IDR'};
    return Response.json({data:[{po_no,item_count:2,items:[line]}],
      meta:{...meta,next_cursor:cursor?null:meta.version}});
  };
  const text=n=>typeof n==='string'?n:(n?.children||[]).map(text).join('');
  const button=label=>root.root.findAllByType('button').find(b=>text(b).includes(label));
  const click=async label=>{await act(async()=>{
    const control=label==='sla'?root.root.findByProps({'data-card':'sla'}):button(label);
    control.props.onClick();
  });};
  const event=async (type,target=window)=>{await act(async()=>{target.dispatchEvent(new Event(type));});};
  const view=()=>text(root.toJSON());
  const noOld=()=>assert.doesNotMatch(view(),/Item-A|Rp 260/);
  await act(async()=>{
    root=create(React.createElement(Page,{poScope:'test',userName:'TEST',simulationRole:'vendor',
      portalRole:'vendor',purchaseOrders:[],auctions:[]}));
  });
  try {
    await click('sla');
    assert.match(view(),published?/Rincian SLA Performance/:/SLA Pengiriman/);
    assert.match(view(),/Item-A/);
    pause=true;
    await click('PO Dikelola');
    const slowOrders=resolveDelayed;
    pause=true;
    await click('sla');
    noOld();
    await act(async()=>{slowOrders();});
    noOld();
    await act(async()=>{resolveDelayed();});
    assert.match(view(),/Item-A/);
    supplier=null;
    await tick();
    noOld();
    assert.match(view(),/belum diisi/);
    supplier='A';
    await click('Coba lagi');
    assert.match(view(),/Item-A/);
    fail='orders';
    await click('PO Dikelola');
    noOld();
    assert.match(view(),/belum diisi/);
    fail='session';
    await click('sla');
    noOld();
    assert.match(view(),/Akun aktif sudah berubah/);
    fail='';pause=true;
    await event('focus');
    supplier='B';
    await event('pageshow');
    await act(async()=>{resolveDelayed();});
    noOld();
    assert.match(view(),/Item-B/);
    document.hidden=true;
    await event('visibilitychange',document);
    assert.doesNotMatch(view(),/Item-B/);
    supplier='A';document.hidden=false;
    await event('visibilitychange',document);
    assert.match(view(),/Item-A/);
    fail='mismatch';
    await click('PO Dikelola');
    noOld();
    assert.match(view(),/Item-B/);
    assert.match(view(),/1 dari 2 item/);
    version++;
    await click('Berikutnya');
    assert.deepEqual(calls.slice(-3),[['orders','B1'],['summary',null],['orders',null]]);
    assert.match(view(),/Halaman 1/);
    fail='stale';
    await click('Berikutnya');
    assert.deepEqual(calls.slice(-3),[['orders','B2'],['summary',null],['orders',null]]);
    assert.ok(button('Coba lagi'));
    fail='unpublished';
    const start=calls.length;
    await click('Coba lagi');
    assert.equal(calls.length-start,2);
    assert.match(view(),/menunggu konfirmasi/);
    fail='summary';
    await click('Coba lagi');
    assert.doesNotMatch(view(),/Item-B/);
    fail='';
    await click('Coba lagi');
    assert.match(view(),/Item-B/);
    await click('Berikutnya');
    assert.match(view(),/Halaman 2/);
    console.log('PASS dashboard access, stale responses, revision changes, retries and PO filters');
  } finally {
    await act(async()=>root.unmount());
    assert.equal(timers.size,0);
  }
}
test(false).then(()=>test(true)).catch(error=>{console.error(error);process.exitCode=1;});
