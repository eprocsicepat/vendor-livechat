import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {localD1, worker} from './helpers/local-worker.mjs';

// The portal writes its XLSX files as ZIP archives with stored XML entries.
async function workbookEntries(response) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /spreadsheetml\.sheet/);
  assert.match(response.headers.get('content-disposition'), /attachment;.*\.xlsx/i);
  const data = Buffer.from(await response.arrayBuffer());
  const entries = new Map();
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const size = data.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + data.readUInt16LE(offset + 26);
    const start = nameEnd + data.readUInt16LE(offset + 28);
    const name = data.toString('utf8', offset + 30, nameEnd);
    assert.equal(data.readUInt16LE(offset + 8), 0);
    entries.set(name, data.toString('utf8', start, start + size));
    offset = start + size;
  }
  assert.equal(data.readUInt32LE(offset), 0x02014b50);
  return entries;
}

test('Excel export authorizes staff and covers all filtered RFQs with rank-one totals and typed values', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../docs/production-schema.sql', import.meta.url), 'utf8'));
  const env = {DB: localD1(sql)};
  const timestamp = Date.now();
  for (const [id, role] of [['buyer','procurement'], ['admin','admin'], ['winner','vendor'], ['other','vendor']]) {
    sql.prepare("INSERT INTO users(id,username,name,password_hash,password_salt,role,created_at) VALUES (?,?,?,'h','s',?,?)")
      .run(id,id,id,role,timestamp);
    sql.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
      .run(createHash('sha256').update(id).digest('base64'),id,timestamp,timestamp + 3_600_000);
  }
  const day = Date.parse('2026-12-10T17:00:00Z');
  function bid(rfq, vendor, price, at, legacy = false) {
    const id = [rfq, vendor, at].join('-');
    sql.prepare('INSERT INTO auction_bids VALUES (?,?,?,?,?)').run(id,rfq,vendor,2 * price,at);
    if (!legacy) {
      const items = [{code:'0007', name:'=Part & <A>', unitPrice:price, qty:2, uom:'PC'}];
      sql.prepare("UPDATE auction_events SET detail=json_set(detail,'$.items',json(?)) WHERE id=?")
        .run(JSON.stringify(items),id);
    }
  }
  function room(ref, owner, createdAt, title = 'Laptop') {
    sql.prepare('INSERT INTO auction_rfqs VALUES (?,?,?,?,?,?)').run(ref,ref,title,'Item',owner,createdAt);
    sql.prepare("INSERT INTO auctions(id,rfq_id,currency,status,deadline,created_by,created_at) VALUES (?,?,'IDR','live',253402300799000,?,?)")
      .run(ref,ref,owner,createdAt);
    sql.prepare("INSERT INTO auction_assignments VALUES (?,'winner',1)").run(ref);
    bid(ref,'winner',100,1,ref === 'RFQ000');
  }
  // Cross both the UI's ten-RFQ pages and the JSON endpoint's 100-RFQ page limit.
  for (let i = 0; i < 102; i++) room('RFQ' + String(i).padStart(3,'0'),'buyer',day + i);
  bid('RFQ101','winner',75,2);
  sql.prepare("INSERT INTO auction_assignments VALUES ('RFQ101','other',1)").run();
  bid('RFQ101','other',400,1);
  bid('RFQ101','other',200,2);
  room('WrongOwner','admin',day);
  room('WrongDay','buyer',day - 1);
  room('WrongTitle','buyer',day,'Printer');
  const query = new URLSearchParams({creatorId:'buyer',from:'2026-12-11',to:'2026-12-11',q:'Laptop',limit:'1',offset:'10'});
  function get(user, rankOne = true) {
    return worker.fetch(new Request('https://portal.test/api/auctions/saving/export?' + query + '&rank1=' + Number(rankOne),
      {headers:{cookie:'vdp_session=' + user}}), env);
  }
  assert.equal((await get('invalid')).status,401);
  assert.equal((await get('winner')).status,403);
  const sheets = await workbookEntries(await get('buyer'));
  const book = sheets.get('xl/workbook.xml');
  for (const name of ['Ringkasan','RFQ','Rincian']) assert.ok(book.includes('name="' + name + '"'));
  const summary = sheets.get('xl/worksheets/sheet1.xml');
  const rfqs = sheets.get('xl/worksheets/sheet2.xml');
  const items = sheets.get('xl/worksheets/sheet3.xml');
  const countRows = xml => (xml.match(/<row\b/g) || []).length;
  assert.equal(countRows(summary),2);
  assert.equal(countRows(rfqs),103);
  assert.equal(countRows(items),103);
  assert.match(summary, /<v>102<\/v>.*<v>101<\/v>.*<v>1<\/v>.*<v>50<\/v>/s);
  const missing = [...rfqs.matchAll(/<row\b[^>]*>.*?<\/row>/gs)].find(([row]) => row.includes('RFQ000'))?.[0];
  assert.ok(missing);
  assert.match(missing, /Belum dapat dihitung/);
  assert.doesNotMatch(missing, /<c r="[FG]\d+"/);
  assert.doesNotMatch(rfqs, /WrongOwner|WrongDay|WrongTitle/);
  assert.match(items, />0007<\/t>/);
  assert.match(items, />=Part &amp; &lt;A&gt;<\/t>/);
  assert.doesNotMatch(items, /<f[\s>]|>other<\/t>/);
  assert.match(items, /<v>0\.25<\/v>/);
  assert.match(items, /<v>0<\/v>/);
  const all = await workbookEntries(await get('admin',false));
  assert.equal(all.get('xl/worksheets/sheet1.xml'),summary);
  assert.equal(all.get('xl/worksheets/sheet2.xml'),rfqs);
  assert.equal(countRows(all.get('xl/worksheets/sheet3.xml')),104);
  assert.match(all.get('xl/worksheets/sheet3.xml'), />other<\/t>/);
});
