import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {localD1, worker} from './helpers/local-worker.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const invalid = ['0', '000', '0000000000', '12345678901', 'a12', '1 2', '   '];
const message = /1–10 digit.*tidak boleh semuanya nol/;

test('admin form rejects invalid supplier codes without truncating or resubmitting unchanged codes', async () => {
  const source = read('assets/app.js');
  const modal = source.match(/^function editAccountNameModal\([^]*?^}/m)[0];
  const handler = source.match(/^async function handleForm\([^]*?^}/m)[0];
  const vendor = {id:'vendor', role:'vendor', name:'Vendor - Test', supplier_code:'123456789012'};
  const state = {user:{role:'admin'}, users:[vendor]};
  let html, sent;
  const alert = {};
  const submit = {};
  const {open, save} = Function('state','openModal','esc','FormData','$','api','toast',
    modal + '\n' + handler + '\nreturn {open:editAccountNameModal,save:handleForm}')(
    state, (_title,_subtitle,body) => {html=body;}, text => text,
    class {constructor(form){return new Map(Object.entries(form.values));}},
    () => alert, async (_url,{body}) => {sent=body;return {user:vendor};}, () => {});
  open(vendor.id);
  const field = html.match(/<input [^>]*name="supplier_code"[^>]*>/)[0];
  assert.doesNotMatch(field, /maxlength|pattern|type="number"/);
  const defaultValue = field.match(/value="([^"]*)"/)[1];
  const name = 'Vendor - Baru';
  async function edit(supplier_code) {
    sent = undefined;
    alert.innerHTML = '';
    await save({dataset:{form:'edit-account-name',id:vendor.id}, values:{name,supplier_code},
      elements:{namedItem:() => ({defaultValue})}, querySelector:() => submit});
    return sent;
  }
  assert.deepEqual(await edit(vendor.supplier_code), {name});
  for (const code of ['', '1', '00123', '1234567890']) {
    assert.deepEqual(await edit(code), {name,supplier_code:code});
  }
  for (const code of invalid) {
    assert.equal(await edit(code), undefined);
    assert.match(alert.innerHTML, message);
  }
});

test('admin PATCH validates new mappings, preserves legacy mappings on rename, and audits changes', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(read('docs/production-schema.sql'));
  sql.exec(read('migrations/8810-supplier-sap.sql'));
  const env = {DB:localD1(sql), CHAT_ROOMS:{idFromName:id=>id, get:()=>({fetch:async()=>new Response()})}};
  const now = Date.now();
  for (const role of ['admin','procurement','vendor']) {
    sql.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES(?,?,?,'x','x',?,?)")
      .run(role,role,role,role,now);
    sql.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)')
      .run(createHash('sha256').update(role).digest('base64'),role,now,now+3600000);
  }
  sql.exec("INSERT INTO vendor_supplier_map VALUES('vendor','12345678901')");
  const name = 'Vendor - Baru';
  const origin = 'https://portal.test';
  const patch = (body, role='admin', target='vendor') => worker.fetch(new Request(origin+'/api/admin/users/'+target,{
    method:'PATCH',headers:{origin,'content-type':'application/json',cookie:'vdp_session='+role},
    body:JSON.stringify({name,...body})
  }),env);
  const current = () => sql.prepare("SELECT supplier_code FROM vendor_supplier_map WHERE user_id='vendor'").get()?.supplier_code;
  const audit = () => sql.prepare("SELECT reason FROM audit_logs WHERE event_type='vendor_supplier_edit' AND actor_id='admin' AND target_id='vendor' ORDER BY rowid")
    .all().map(row=>JSON.parse(row.reason));
  for (const role of ['vendor','procurement']) assert.equal((await patch({supplier_code:'321'},role)).status,403);
  assert.equal((await patch({supplier_code:'321'},'admin','procurement')).status,400);
  for (const supplier_code of [...invalid, 123, null]) {
    const response = await patch({supplier_code});
    assert.equal(response.status,400);
    assert.match((await response.json()).error,message);
  }
  assert.equal((await patch({})).status,200);
  assert.equal(sql.prepare("SELECT name FROM users WHERE id='vendor'").get().name,name);
  assert.equal(current(),'12345678901');
  assert.deepEqual(audit(),[]);
  for (const supplier_code of ['00123','1234567890','1234567890','1','']) {
    const response = await patch({supplier_code});
    assert.equal(response.status,200);
    assert.equal((await response.json()).user.supplier_code,supplier_code||null);
    assert.equal(current(),supplier_code||undefined);
  }
  assert.deepEqual(audit(),[
    {before:'12345678901',after:'00123'},
    {before:'00123',after:'1234567890'},
    {before:'1234567890',after:'1'},
    {before:'1',after:null}
  ]);
});
