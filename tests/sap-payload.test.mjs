import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {rowReader,decodePayload} from '../worker/sap-payload.mjs';
import {slaProjection} from '../worker/sla-report.mjs';

const pack=value=>gzipSync(value).toString('base64');
const identity=row=>row;

test('base64 overhead does not reject a valid gzip under the compressed byte ceiling',async t=>{
  const record=JSON.stringify({Item:10,note:'x'.repeat(8000)});
  const raw='{"rows":800,"data":['+Array(800).fill(record).join(',')+']}';
  const bytes=gzipSync(raw,{level:0});
  const encoded=bytes.toString('base64');
  assert.ok(encoded.length>8_000_000 && bytes.length<8_000_000);
  const data=await decodePayload(encoded,'ME2N',row=>row.Item);
  assert.equal(data.data.length,800);
  assert.equal(data.data[799],10);
  const warning=t.mock.method(console,'warn',()=>{});
  const over='H4sI'+'A'.repeat(10_666_668);
  await assert.rejects(decodePayload(over,'MB51',identity),/^Error: size$/);
  assert.deepEqual(warning.mock.calls[0].arguments,['SAP payload limit','MB51','base64',over.length,10_666_668]);
  assert.throws(()=>rowReader('data',1,identity,'MKVZ').write('{"data":[{},{"name":"private"}]}'),/size/);
  assert.deepEqual(warning.mock.calls[1].arguments,['SAP payload limit','MKVZ','rows',2,1]);
});

test('source reader matches JSON.parse across escaped text, nested fields, metadata and split rows',async()=>{
  const source={before:{data:[1,2]},other:['data',']},['],data:[
    {'Item Text':'🚚 “A”, {"data":[ ]} \\ " },{ \r\n',note:[{a:1},'\\\\','"']},
    {Item:20,'Short Text':'é'.repeat(30_000)+'🚚'}
  ],rows:2,after:['x','y']};
  const raw=JSON.stringify(source,null,1);
  for(const width of [1,5,19,512,8192,raw.length]) {
    const reader=rowReader('data',2,identity);
    for(let i=0;i<raw.length;i+=width) reader.write(raw.slice(i,i+width));
    assert.deepEqual(reader.finish(),source);
  }
  assert.deepEqual(await decodePayload(pack(raw),'ME2N',identity),source);
});

test('SLA projection respects header order and supports headers after rows',async()=>{
  const headers=['Nomor PO','Short Text','Catatan GR','Private'];
  const rows=[['001','a, ] , [','a"\\','secret'],['002','é 🚚',null,'secret']];
  for(const report of [{headers,rows},{rows,headers}]) {
    const result=await decodePayload(pack(JSON.stringify(report)),'SLA',slaProjection());
    assert.deepEqual(result.rows.map(row=>row.slice(0,3)),rows.map(row=>row.slice(0,3)));
    if(Object.keys(report)[0]==='headers') assert.ok(!JSON.stringify(result).includes('secret'));
  }
});

test('reject broken row boundaries, invalid UTF-8, corrupt gzip and mismatched declared sizes',async()=>{
  const invalid=['{"data":[{},]}','{"data":[,{}]}','{"data":[{} {}]}','{"data":[{}',
    '{"data":[{},42]}','{"nested":{"data":[{}]}}','{"data":[{}],"data":[{}]}',
    '{"data":[{"s":"private"}]}extra','{"data":[{}],"rows":}', '{"data":[[1]]}'];
  const plain=Buffer.from('{"data":[{"value":"private"}]}');
  const badUtf=Buffer.from(plain);
  badUtf[badUtf.indexOf('private')]=255;
  const gzip=gzipSync(plain);
  const badSize=Buffer.from(gzip);
  badSize.writeUInt32LE(plain.length-1,badSize.length-4);
  for(const encoded of [...invalid.map(pack),pack(badUtf),gzip.subarray(0,-3).toString('base64'),badSize.toString('base64')]) {
    await assert.rejects(decodePayload(encoded,'ME2N',identity),/^(Error: (format|size|report))$/);
  }
  assert.throws(()=>rowReader('data',1,identity).write('{"data":[{},{}]}'),/size/);
});
