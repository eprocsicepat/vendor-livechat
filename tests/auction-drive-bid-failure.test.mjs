import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {localD1, worker} from './helpers/local-worker.mjs';

test('failed Drive uploads explain the next step and never submit the bid', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  const env = {DB: localD1(sql), GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_DRIVE_FOLDER_ID: 'test-folder'};
  const origin = 'https://portal.test';
  const now = Date.now();
  for (const role of ['admin', 'vendor']) {
    sql.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES (?,?,?,'h','s',?,?)")
      .run(role,role,role,role,now);
    const hash = createHash('sha256').update(role).digest('base64');
    sql.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
      .run(hash,role,now,now + 3600000);
  }
  sql.prepare("INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at) VALUES ('rfq','001','RFQ','Supply','admin',?)").run(now);
  sql.prepare("INSERT INTO auctions(id,rfq_id,status,currency,deadline,created_by,created_at) VALUES ('a','rfq','live','IDR',?,'admin',?)").run(now + 3600000,now);
  sql.prepare("INSERT INTO auction_assignments VALUES ('a','vendor',?)").run(now);

  let tokenStatus = 200;
  let tokenError = 'invalid_grant';
  let folderStatus = 200;
  const provider = t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json(tokenStatus === 200 ? {refresh_token: 'test-refresh', access_token: 'test-access'} : {error: tokenError},
        {status: tokenStatus});
    }
    assert.equal(new URL(url).pathname, '/drive/v3/files/test-folder');
    return Response.json({id: 'test-folder', name: 'Docs', mimeType: 'application/vnd.google-apps.folder',
      capabilities: {canAddChildren: true}}, {status: folderStatus});
  });
  async function submitFailed() {
    const form = new FormData();
    form.set('amount', '100');
    form.set('rfqVersion', '1');
    form.set('requestId', 'retry-bid-001');
    form.set('document', new File(['%PDF-1.4\n%%EOF'], 'quote.pdf', {type: 'application/pdf'}));
    const response = await worker.fetch(new Request(origin + '/api/auctions/a/bid', {method: 'POST',
      headers: {origin, cookie: 'vdp_session=vendor'}, body: form}), env);
    const result = await response.json();
    assert.equal(response.status, 503, JSON.stringify(result));
    assert.equal(sql.prepare('SELECT count(*) AS n FROM auction_bids').get().n, 0);
    assert.equal(sql.prepare('SELECT count(*) AS n FROM auction_bid_documents').get().n, 0);
    return result.error;
  }
  const reconnect = 'Penawaran belum terkirim. Hubungi Super Admin untuk menghubungkan ulang Google Drive.';
  assert.equal(await submitFailed(), reconnect);
  assert.equal(provider.mock.callCount(), 0);

  // Authorize a local fixture through the normal callback before simulating Google failures.
  const callback = await worker.fetch(new Request(origin + '/api/auctions/drive/callback?code=test&state=test-state',
    {headers: {cookie: 'vdp_session=admin; vdp_google_drive_state=test-state'}}), env);
  assert.match(await callback.text(), /Google Drive terhubung/);
  tokenStatus = 400;
  assert.equal(await submitFailed(), reconnect);
  for (tokenError of ['invalid_client', 'unauthorized_client']) {
    assert.match(await submitFailed(), /konfigurasi koneksi Google Drive/);
  }
  tokenStatus = 503;
  assert.match(await submitFailed(), /coba lagi/i);
  tokenStatus = 200;
  folderStatus = 404;
  assert.match(await submitFailed(), /folder/i);
});
