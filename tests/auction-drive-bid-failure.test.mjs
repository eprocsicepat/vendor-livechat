import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {Miniflare, convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';

const root = path.resolve(import.meta.dirname, '..');
const origin = 'http://localhost';
const pdf = Buffer.alloc(5 * 1024 * 1024, 0x85);
pdf.write('%PDF-1.7\n');
const checksum = createHash('sha256').update(pdf).digest('hex');

test('a vendor can submit and read the complete PDF during a Drive outage and archive it safely after recovery', async t => {
  let tokenState = 'ok';
  let remoteFile;
  let uploads = 0;
  let loseFirstResponse = true;
  let corruptChecksum = false;
  const folder = {id:'folder', name:'Procurement', mimeType:'application/vnd.google-apps.folder',
    capabilities:{canAddChildren:true}};
  async function google(request) {
    const url = new URL(request.url);
    if (url.hostname === 'oauth2.googleapis.com' && url.pathname === '/token') {
      return tokenState === 'ok'
        ? Response.json({refresh_token:'local-fixture',access_token:'local-access'})
        : Response.json({error:tokenState}, {status:400});
    }
    assert.equal(url.hostname, 'www.googleapis.com');
    if (url.pathname === '/drive/v3/files/folder') return Response.json(folder);
    if (url.pathname === '/drive/v3/files/generateIds') return Response.json({ids:['reserved-id']});
    if (url.pathname === '/upload/drive/v3/files') {
      uploads++;
      if (remoteFile) return new Response(null, {status:409});
      const bytes = Buffer.from(await request.arrayBuffer());
      assert.ok(bytes.subarray(0,500).includes('"id":"reserved-id"'));
      const offset = bytes.indexOf('%PDF-');
      assert.ok(offset > 0);
      remoteFile = Buffer.from(bytes.subarray(offset, offset + pdf.length));
      assert.equal(createHash('sha256').update(remoteFile).digest('hex'), checksum);
      if (loseFirstResponse) return new Response(null,{status:503});
    }
    if (url.pathname === '/drive/v3/files/reserved-id' && url.searchParams.get('alt') === 'media') {
      return new Response(remoteFile);
    }
    assert.ok(remoteFile);
    return Response.json({id:'reserved-id',size:String(remoteFile.length),parents:['folder'],mimeType:'application/pdf',
      sha256Checksum:corruptChecksum ? 'invalid' : undefined});
  }
  // The test-only clock endpoint invokes the same handler as a Cloudflare Cron Trigger.
  const wrapper = `import app from './index.js'; export {ChatRoom} from './index.js';
    export default {async fetch(req,env) {
      if (new URL(req.url).pathname === '/test/cron') {
        await app.scheduled({},env); return new Response('ok');
      }
      const pending=[]; const result=await app.fetch(req,env,{waitUntil:p=>pending.push(p)});
      await Promise.all(pending); return result;
    }}`;
  const dir = path.join(root,'worker');
  const modules = [{type:'ESModule',path:path.join(dir,'drive-test.mjs'),contents:wrapper},
    ...readdirSync(dir).filter(name => name === 'index.js' || name.endsWith('.mjs')).map(name => ({
      type:'ESModule',path:path.join(dir,name),contents:readFileSync(path.join(dir,name),'utf8')
    }))];
  const mf = new Miniflare(convertV4MiniflareOptions({modules, modulesRoot:dir, cf:false,
    compatibilityDate:'2026-11-12', d1Databases:['DB'], durableObjects:{CHAT_ROOMS:{className:'ChatRoom',useSQLite:true}},
    bindings:{GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GOOGLE_DRIVE_FOLDER_ID:'folder'},
    outboundService:google}));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const app = await mf.getWorker();
  const schema = readFileSync(path.join(root,'docs/production-schema.sql'),'utf8');
  await db.batch(unstable_splitSqlQuery(schema).map(sql=>db.prepare(sql)));
  const statements = [];
  const add = (sql,...args)=>statements.push(db.prepare(sql).bind(...args));
  for (const [id,role] of [['admin','admin'],['vendor','vendor'],['outsider','vendor']]) {
    add("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES (?,?,?,'h','s',?,1)",id,id,id,role);
    add('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,unixepoch()*1000,253402300799000)',createHash('sha256').update(id).digest('base64'),id);
  }
  add("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('r','001','RFQ','Supply','admin',1)");
  add("INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','r','live','IDR',253402300799000,'admin',1)");

  await db.batch(statements);
  const headers = id => ({origin,cookie:'vdp_session='+id});
  const listed = await app.fetch(origin+'/api/auctions?selected=a',{headers:headers('vendor')});
  assert.equal((await listed.json()).selectedDetail.assignment.vendor_id,'vendor');
  const ack = await app.fetch(origin+'/api/auctions/a/ack',{method:'POST',headers:{...headers('vendor'),'content-type':'application/json'},body:JSON.stringify({rfqVersion:1})});
  assert.equal(ack.status,200);
  async function submit(key, bytes, amount=100) {
    const form=new FormData();
    form.set('amount',String(amount)); form.set('rfqVersion','1'); form.set('requestId',key);
    form.set('document',new Blob([bytes],{type:'application/pdf'}),'offer.pdf');
    const request=new Request(origin+'/api/auctions/a/bid',{method:'POST',body:form,headers:headers('vendor')});
    return app.fetch(request.url,{method:'POST',headers:Object.fromEntries(request.headers),body:await request.arrayBuffer()});
  }
  async function check(response,status) {
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify(result));
    return result;
  }
  const authorize = await app.fetch(origin+'/api/auctions/drive/callback?code=test&state=test',{
    headers:{cookie:'vdp_session=admin; vdp_google_drive_state=test'}});
  assert.match(await authorize.text(),/Google Drive terhubung/);
  tokenState='invalid_grant';
  const requestId='fixture-bid-001';
  const {id} = await check(await submit(requestId,pdf),201);
  const document=origin+'/api/auctions/a/document?bid='+encodeURIComponent(id);
  await check(await submit(requestId,pdf),200);
  const status = async ()=>(await app.fetch(origin+'/api/auctions/drive/status',{headers:headers('admin')})).json();
  const before=await status();
  assert.equal(before.pendingDocuments,1);
  assert.equal(before.folderReady,false);
  assert.equal(uploads,0);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_bids').first()).n,1);
  async function download(role) {
    const res=await app.fetch(document,{headers:headers(role)});
    assert.equal(res.status,200);
    assert.equal(createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex'),checksum);
  }
  await download('vendor'); await download('admin');
  assert.ok([403,404].includes((await app.fetch(document,{headers:headers('outsider')})).status));
  await check(await submit('invalid-file-01',Buffer.from('other content'),95),400);
  await check(await submit('higher-bid-001',pdf,150),409);
  assert.equal((await status()).pendingDocuments,1);
  const tick=async()=>assert.equal((await app.fetch(origin+'/test/cron')).status,200);
  tokenState='ok';
  await tick();
  assert.equal((await status()).pendingDocuments,1);
  await download('vendor');
  loseFirstResponse=false; corruptChecksum=true;
  await tick();
  assert.equal((await status()).pendingDocuments,1);
  corruptChecksum=false;
  await tick();
  const after=await status();
  assert.equal(after.pendingDocuments,0);
  assert.equal(after.folderReady,true);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_document_chunks').first()).n,0);
  const saved=await db.prepare('SELECT drive_id,local_pdf FROM auction_bid_documents').first();
  assert.deepEqual(saved,{drive_id:'reserved-id',local_pdf:null});
  await tick(); assert.equal(uploads,3);
  await download('vendor');

  // Smaller PDFs use the inline storage path, including when credentials are invalid.
  tokenState='invalid_client';
  const small=Buffer.from('%PDF-1.7\nExample\n%%EOF');
  // Fail before the second regular bid, while the vendor still has a slot.
  // Saving a bid without its document would consume that slot and lose the offer.
  await db.prepare("CREATE TRIGGER block_test_pdf BEFORE INSERT ON auction_bid_documents BEGIN SELECT RAISE(ABORT,'storage unavailable'); END").run();
  await check(await submit('no-storage-002',small,90),500);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_bids').first()).n,1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_bid_documents').first()).n,1);
  assert.equal((await status()).pendingDocuments,0);
  await db.prepare('DROP TRIGGER block_test_pdf').run();
  const inline = await check(await submit('inline-quote-02',small,90),201);
  const response=await app.fetch(origin+'/api/auctions/a/document?bid='+encodeURIComponent(inline.id),{headers:headers('admin')});
  assert.equal(response.status,200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),small);
  assert.match((await status()).folderMessage,/konfigurasi/i);
  await check(await submit('third-regular-003',small,80),409);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_bids').first()).n,2);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM auction_bid_documents').first()).n,2);
  assert.equal((await status()).pendingDocuments,1);
});
