import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuctionClock } from '../ui/src/components/auctionClock.ts';
import { summarizeActivity, activityDetail, visibleActivity } from '../ui/src/components/dashboardActivity.ts';

test('auction clock ticks only visible labels, resyncs on foreground and honors server deadline changes', (t) => {
  const previous = [globalThis.window, globalThis.document, globalThis.IntersectionObserver];
  t.after(() => { [globalThis.window, globalThis.document, globalThis.IntersectionObserver] = previous; });
  const timers = new Set(), observed = new Set();
  let now = 5000, report;
  t.mock.method(Date, 'now', () => now);
  globalThis.document = Object.assign(new EventTarget(), {hidden:false});
  globalThis.window = {
    setInterval(fn,ms){assert.equal(ms,1000);timers.add(fn);return fn},
    clearInterval(fn){timers.delete(fn)}
  };
  globalThis.IntersectionObserver = class {
    constructor(cb){report=cb}
    observe(el){observed.add(el)}
    unobserve(el){observed.delete(el)}
    disconnect(){observed.clear()}
  };
  const clock=createAuctionClock();
  const live={id:'a',status:'Live',secondsLeft:9, createOptions:{deadline:10000}};
  const paused={...live,status:'Paused',secondsLeft:3};
  clock.sync(1001);
  assert.equal(timers.size,0);
  const target={}, target2={};
  let renders=0;
  const unsubscribe=clock.observe(target,()=>{renders++});
  const unsubscribe2=clock.observe(target2,()=>{});
  assert.equal(timers.size,0);
  report([target,target2].map(target=>({target,isIntersecting:true})));
  assert.equal(timers.size,1);
  assert.equal(clock.remaining(live),9);
  now+=2000;
  for(const tick of timers)tick();
  assert.equal(clock.remaining(live),7);
  assert.equal(clock.remaining(paused),3);
  report([{target,isIntersecting:false}]);
  const count=renders;
  now+=2000;
  for(const tick of timers)tick();
  assert.equal(renders,count);
  document.hidden=true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(timers.size,0);
  now+=5000;
  document.hidden=false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(clock.remaining(live),0);
  clock.sync(10000);
  assert.equal(clock.remaining({...live,createOptions:{deadline:13001}}),4);
  assert.equal(clock.remaining(live),0);
  unsubscribe();unsubscribe2();
  assert.equal(observed.size,0);assert.equal(timers.size,0);
  const local=createAuctionClock();
  local.syncLocal([live]);now+=3000;
  local.syncLocal([{...live}]);
  assert.equal(local.remaining(live),6);
});

test('dashboard activity cards, period ranking, vendor filters and winner tabs preserve input and WIB boundaries',()=>{
  const row={id:'1',pic_id:'p',vendor_id:'a',currency:'IDR',rfq_version:1,status:'closed',amount:5,rank:1,
    closed_at:Date.parse('2026-12-17T17:00:00Z'),last_in_period:12,period_count:2,period_rank:2,period_amount:4};
  const rows=[row,{...row,vendor_id:'b',rank:2,period_rank:1,period_amount:0,period_count:1},
    {...row,id:'2',closed_at:row.closed_at-1,rfq_version:3,currency:'USD',period_count:0},
    {...row,id:'3',status:'live',closed_at:null,last_in_period:15,period_count:1,period_amount:null}];
  const old=structuredClone(rows);
  const summary=summarizeActivity(rows,true,'p','','2026-12-18','2026-12-18');
  assert.deepEqual([summary.count,summary.closedCount,summary.packages],[4,1,2]);
  assert.deepEqual([...summary.wonValues],[['IDR',5]]);
  const bids=activityDetail(summary,false);
  assert.deepEqual(bids.tabs.map(t=>t[2]),[3,1,2,1]);
  assert.deepEqual(visibleActivity(bids.rows,false,'rank1').map(r=>r.amount),[0]);
  assert.deepEqual(visibleActivity(bids.rows,false,'all').map(r=>r.amount),[5,0,4]);
  assert.equal(summarizeActivity(rows,true,'p','b','','').count,1);
  const wins=activityDetail(summarizeActivity(rows,false,'x','y','',''),true);
  assert.deepEqual(wins.tabs.map(t=>t[2]),[2,2,1,1]);
  assert.deepEqual(visibleActivity(wins.rows,true,'v3').map(r=>r.id),['2']);
  assert.deepEqual(visibleActivity(wins.rows,true,'highest').map(r=>r.id),['1','2']);
  assert.deepEqual(rows,old);
});
