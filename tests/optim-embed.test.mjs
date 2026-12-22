import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import vm from 'node:vm';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('assets/app.js');
function excerpt(start,end){
  const i=app.indexOf(start),j=app.indexOf(end,i);
  assert(i>=0&&j>i,start);
  return app.slice(i,j);
}
const events=()=>({listeners:{},addEventListener(name,f){this.listeners[name]=f;},
  removeEventListener(name){delete this.listeners[name];}});
function directory(count=1000){
  const state={user:{role:'admin'},page:'users',users:Array.from({length:count},(_,i)=>({
    id:String(i),name:'Person'+i,username:'contact'+i,status:'active',role:'vendor',supplier_code:i%2?'876':''
  })),userSearch:'',supplierFilter:'all',selectedUsers:new Set(['120'])};
  const queued=[],observations=[];
  const body={isConnected:true,lastElementChild:{},html:'',insertAdjacentHTML(_,html){this.html+=html}};
  class IntersectionObserver{
    constructor(f){this.execute=()=>f([{isIntersecting:true}]);}
    observe(){observations.push(this.execute);}
    disconnect(){}
  }
  const ctx={window:{...events(),IntersectionObserver},document:events(),state,
    $:()=>body,IntersectionObserver,queueMicrotask:f=>queued.push(f),fmtTime:()=>'',esc:String,userPhone:()=>''};
  vm.runInNewContext(excerpt('let userRender=null;','async function loadUsers()'),ctx);
  const render=()=>{body.html=ctx.userRows();queued.splice(0).forEach(f=>f());};
  const ids=()=>[...body.html.matchAll(/data-select-user="(\d+)"/g)].map(m=>m[1]);
  return {body,state,ctx,render,ids,observations};
}
test('1000 users: same admin actions, filters, selections and row order as the full list',()=>{
  const {render,ids,observations,body,ctx,state}=directory();
  render();assert.equal(ids().length,64);
  const next=observations.shift();next();
  assert.equal(ids().length,128);assert.match(body.html,/data-select-user="120"[^>]*checked/);
  ctx.document.listeners.keydown({ctrlKey:true,key:'f'});
  assert.deepEqual(ids(),state.users.map(u=>u.id));
  assert(!ctx.document.listeners.keydown);
  state.supplierFilter='filled';render();ctx.window.listeners.beforeprint();
  assert.deepEqual(ids(),state.users.filter(u=>u.supplier_code).map(u=>u.id));
  state.userSearch='contact997';render();assert.deepEqual(ids(),['997']);
  state.user.role='procurement';render();assert.match(body.html,/contact997/);assert.deepEqual(ids(),[]);
});
test('stale scroll callbacks do not append earlier results, other accounts or stale filters',()=>{
  const {observations,render,ids,state,ctx,body}=directory();
  render();const old=observations.shift();
  state.userSearch='none';render();old();assert.deepEqual(ids(),[]);assert.match(body.html,/Tidak ada pengguna/);
  state.userSearch='';render();state.user={role:'admin'};observations.pop()();
  assert.equal(ids().length,64);
  delete ctx.window.IntersectionObserver;render();assert.equal(ids().length,1000);
});

function shell(){
  const sockets=[],timers=[],cleanups=[];
  const document={...events(),hidden:false};
  const window={...events(),clearTimeout(){},clearInterval(){},setTimeout(){return 1},setInterval(f){timers.push(f);return timers.length}};
  const source=read('ui/src/nativeNotifications.ts').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const ctx={window,document,navigator:{onLine:true},AbortController,URL,location:{href:'https://offline.invalid/',protocol:'https:'},
    useEffect:effect=>cleanups.push(effect()),WebSocket:class {
      static OPEN=1;
      readyState=1;
      constructor(){sockets.push(this);}
      close(){this.readyState=3;this.onclose?.()}
      send(text){assert.equal(text,'ping')}
    }};
  vm.runInNewContext(stripTypeScriptTypes(source),ctx);
  ctx.useNativeNotifications('staff',true);
  const frame={ownerDocument:document,isConnected:true,contentDocument:{},matches:()=>true,dataset:{portalFeature:'projects'}};
  return {ctx,window,frame,sockets,cleanups};
}
test('same-account feature receives directory invalidation and heartbeat, no extra socket',()=>{
  const {ctx,window:parent,frame,sockets,cleanups}=shell();
  const socket=sockets[0];socket.onopen();
  assert.equal(parent.portalFeed('different',frame),undefined);
  assert.equal(parent.portalFeed('staff',{...frame,contentDocument:null}),undefined);
  const invalidations=[];
  const scope={window:{...events(),frameElement:frame},parent,conversationWindow:false,
    state:{user:{id:'staff',role:'procurement'},page:'projects'},location:{search:'?panel=notifications'},URLSearchParams,
    queueDirectoryRefresh:()=>invalidations.push('directory'),refreshAnnouncement:()=>invalidations.push('announcement'),
    portalNotifications:{onNotice:id=>invalidations.push(id)},
    document:{hidden:false},isProc:()=>true,agentAvailabilityPending:false,
    networkAvailable:()=>true,clearTimeout(){},clearInterval(){},WebSocket:ctx.WebSocket};
  vm.runInNewContext(excerpt('const directoryLive =','function queueDirectoryRefresh('),scope);
  scope.syncDirectorySocket();scope.syncDirectorySocket();
  assert.equal(sockets.length,1);
  for(const type of ['directory_changed','announcement_changed','portal_notice'])socket.onmessage({data:JSON.stringify({type,noticeId:'new'})});
  assert.deepEqual(invalidations,['directory','announcement','new']);
  assert(!scope.notificationPanel());
  frame.dataset.portalFeature='notifications';assert(scope.notificationPanel());
  assert(!scope.hostFeed().recentAvailability());
  ctx.publishAgentAvailability('staff',{vendors:[]},Date.now());assert(scope.hostFeed().recentAvailability());
  ctx.publishAgentAvailability('staff',{vendors:[]},Date.now()-60000);assert(!scope.hostFeed().recentAvailability());
  frame.contentDocument={};socket.onmessage({data:'{"type":"directory_changed"}'});assert.equal(invalidations.length,3);
  cleanups[0]();assert(!parent.portalFeed);assert.equal(socket.readyState,3);
});
test('standalone or anonymous views keep independent directory access',()=>{
  const view=events(),sockets=[];
  const ctx={window:view,parent:view,conversationWindow:false,location:{href:'https://offline.invalid/',protocol:'https:'},
    state:{user:null},networkAvailable:()=>true,clearTimeout(){},clearInterval(){},URL,WebSocket:class{constructor(url){sockets.push(url.pathname)}}};
  vm.runInNewContext(excerpt('const directoryLive =','function queueDirectoryRefresh('),ctx);
  ctx.syncDirectorySocket();ctx.syncDirectorySocket();
  assert.deepEqual(sockets,['/api/directory/ws']);
});

test('notification settings avoid project load, announcement opens first, ordinary projects still load',async()=>{
  const calls=[];
  const frame={dataset:{portalFeature:'notifications'}};
  const ctx={window:{frameElement:frame},location:{search:'?panel=notifications',hash:'#/projects'},
    state:{user:{id:'staff'}},URLSearchParams,isProc:()=>true,parts:['projects'],requestedHash:'#/projects',
    loadProjects:async()=>{calls.push('load')},go:page=>calls.push(page),firstAnnouncement:Promise.resolve(),
    queueDirectoryRefresh:()=>calls.push('refresh')};
  vm.runInNewContext(excerpt('function notificationPanel(){','function hostFeed(){')+
    'async function check(){'+excerpt('    if(parts[0]==="projects"){','    if(conversationWindow){showConversationUnavailable("Buka jendela')+'}',ctx);
  await ctx.check();assert.deepEqual(calls,['projects']);
  calls.length=0;frame.dataset.portalFeature='announcement';ctx.location.search='?panel=announcement';
  await ctx.check();assert.deepEqual(calls,['projects','refresh']);
  calls.length=0;frame.dataset.portalFeature='projects';ctx.location.search='';
  await ctx.check();assert.deepEqual(calls,['load','projects']);
});
