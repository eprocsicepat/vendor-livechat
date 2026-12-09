import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';

test('admin list counts all returned vendors in one query and excludes pending deletions', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(readFileSync(new URL('../docs/production-schema.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../migrations/8810-supplier-sap.sql',import.meta.url),'utf8'));
  const source = readFileSync(new URL('../worker/index.js',import.meta.url),'utf8');
  const block = source.slice(source.indexOf('  if (path === "/api/admin/users" && method === "GET")'),
    source.indexOf('  if (path === "/api/admin/users" && method === "POST")'));
  const list = Function('requireUser','json','error',`return async (request,env) => {
    const path = "/api/admin/users", method = "GET"; ${block}
  }`)(async user=>user, data=>data, (_,status)=>status);
  let queries=0;
  const env={DB:{prepare(sql){queries++;return {all:()=>({results:db.prepare(sql).all()})};}}};
  for (const role of ['vendor','guest']) assert.equal(await list({role},env),403);
  assert.equal(queries,0);
  assert.deepEqual(await list({role:"procurement"},env),{users:[],vendorTotal:0});
  const admin={role:'admin'};
  assert.deepEqual(await list(admin,env),{users:[],vendorTotal:0});
  const insert=db.prepare(`INSERT INTO users(id,username,name,password_hash,password_salt,role,status,removal_batch,created_at)
    VALUES(?1,?1,?1,'x','x',?2,?3,?4,?5)`);
  for (const [n,row] of [
    ['admin','admin','active',null],['buyer','procurement','active',null],
    ['active','vendor','active',null],['blocked','vendor','blocked',null],
    ['inactive','vendor','inactive',null],['removed','vendor','blocked','batch'],
  ].entries()) insert.run({1:row[0],2:row[1],3:row[2],4:row[3],5:n+1});
  db.exec("INSERT INTO vendor_supplier_map(user_id,supplier_code) VALUES('active','0012')");
  db.exec("INSERT INTO vendor_recovery(user_id,email,phone,pin_hash,pin_salt) VALUES('active','vendor@example.test','+6280000000001','x','x')");
  for (const removed of [true,false]) {
    if (!removed) db.exec("UPDATE users SET removal_batch=NULL WHERE id='removed'");
    const start=queries;
    const result=await list(admin,env);
    const old=db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='vendor' AND removal_batch IS NULL").get();
    assert.equal(result.vendorTotal,old.count);
    assert.equal(result.users.find(user=>user.id==='active').supplier_code,'0012');
    assert.equal(result.users.find(user=>user.id==='active').phone,'+6280000000001');
    assert.equal(result.users.find(user=>user.id==='inactive').phone,null);
    assert.equal(result.users.length,result.vendorTotal+1);
    assert.deepEqual(result.users.map(user=>user.id),[...(removed?[]:['removed']),'inactive','blocked','active','buyer']);
    assert.equal(queries-start,1);
  }
});
