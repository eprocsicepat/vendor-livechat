import {normalizeSap} from './sap-source.mjs';
import {sha256} from './reo-protocol.mjs';
import {publishedRows,slaKey,slaOwners} from './sla-report.mjs';

// No request parameters, user identifiers or session cookies go to the database.
// The restricted view exposes a publication index and the three types of SAP file.
const indexKey = 'procurement/state-v1';
const reports = ['ME2N 2026.XLSX', 'MB51.XLSX', 'MKVZ.XLSX'];
let cached;
const publications=new WeakMap();

function check(valid, stage='source') {
  if (!valid) throw new Error(stage);
}

// Native Neon SQL-over-HTTP for the portal's unbundled Worker. The host and
// credentials are provisioned together as one secret, never supplied by a client.
async function selectFiles(connection, host, keys, sla=false) {
  const placeholders = keys.map((_, i) => '$' + (i + 1)).join(',');
  const api = host.replace(/^[^.]+\./, 'api.');
  const response = await fetch('https://' + api + '/sql', {
    method:'POST', redirect:'manual', signal:AbortSignal.timeout(15000),
    headers:{
      'Content-Type':'application/json', 'Neon-Connection-String':connection,
      'Neon-Raw-Text-Output':'true', 'Neon-Array-Mode':'true'
    },
    body:JSON.stringify({
      query:sla
        ? 'SELECT key, payload FROM public.livechat_sap_source WHERE key=$1 UNION ALL SELECT key, payload FROM public.livechat_sla_report WHERE key=$2'
        : 'SELECT key, payload FROM public.livechat_sap_source WHERE key IN (' + placeholders + ')',
      params:keys
    })
  });
  if (!response.ok) {
    const detail = await response.json().catch(()=>({}));
    const state = /^[A-Z0-9]{5}$/.test(detail?.code) ? detail.code : 'HTTP';
    throw new Error('sql-' + response.status + '-' + state);
  }
  const {rows} = await response.json();
  check(Array.isArray(rows) && rows.length === keys.length, 'rows-'+keys.length);
  return new Map(rows);
}

async function decode(encoded, max) {
  check(typeof encoded === 'string' && encoded.startsWith('H4sI') && encoded.length < 4_000_000,'format');
  const bytes = typeof Uint8Array.fromBase64 === 'function'
    ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const expected = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    .getUint32(bytes.length - 4, true);
  check(expected > 0 && expected <= max,'size');
  const reader = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const data = new Uint8Array(expected);
  let pos = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (pos + value.length > expected) {
      await reader.cancel();
      throw new Error('SAP_SIZE_EXCEEDED');
    }
    data.set(value, pos);
    pos += value.length;
  }
  check(pos === expected);
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(data));
}

export async function readSap(connection) {
  const url = new URL(connection);
  check(url.protocol === 'postgresql:' && /^ep-[a-z0-9-]+\.(?:c-\d+\.)?[a-z0-9-]+\.(aws|azure)\.neon\.tech$/.test(url.hostname) &&
    url.username === 'livechat_sap_reader' && url.password && url.searchParams.get('sslmode') === 'require','configuration');
  const now = Date.now();
  // Cache only the server-side projection. The caller re-checks the account
  // mapping and applies scope, filters and the WIB day on every request.
  if (cached?.host === url.host && cached.until > now) return cached.snapshot;
  const published = (await selectFiles(connection,url.hostname,[indexKey])).get(indexKey);
  check(published);
  if (cached?.host === url.host && cached.index === published) {
    cached.until = now + 30000;
    return cached.snapshot;
  }
  const index = await decode(published, 512_000);
  const keys = reports.map(name => {
    const path = index.sources?.[name];
    const online = 'procurement/online/' + name.replace('.XLSX', '.json');
    check(typeof path === 'string' && (path === online ||
      (/^procurement\/versions\/[a-zA-Z0-9_-]+\/[^/]+$/.test(path) &&
       path.endsWith('/' + encodeURIComponent(name)))),'index');
    return path;
  });
  // Read the data and verify the publication pointer within the same snapshot.
  const files = await selectFiles(connection,url.hostname,[indexKey,...keys]);
  check(files.size === 4 && files.get(indexKey) === published,'revision');
  const rows = [];
  for (const [i, key] of keys.entries()) {
    const file = await decode(files.get(key), [16000000,6000000,3000000][i]);
    check(Array.isArray(file.data) && file.data.length === file.rows && file.rows > 0,'report');
    rows.push(file.data);
  }
  const lines = normalizeSap({po:rows[0], mb:rows[1], vendors:rows[2]});
  check(lines.length > 0);
  const version = await sha256(new TextEncoder().encode(published));
  const snapshot = {version,lines};
  // Keep only the ownership join for the report. A bad SLA projection must
  // never disable the existing orders, revision or legacy summary requests.
  try {
    publications.set(snapshot,{host:url.hostname,published,sources:index.sources,owners:slaOwners(rows[0])});
  } catch { /* Fail closed for SLA only. */ }
  cached = {host:url.host, until:now + 30000, index:published, snapshot};
  return snapshot;
}

export async function readPublishedSla(connection,snapshot) {
  const state=publications.get(snapshot);
  check(state && new URL(connection).hostname===state.host,'configuration');
  if(!state.pending)state.pending=(async()=>{
    const key=await slaKey(state.sources);
    const files=await selectFiles(connection,state.host,[indexKey,key],true);
    check(files.get(indexKey)===state.published && files.has(key),'revision');
    const data=publishedRows(await decode(files.get(key),24000000),state.owners);
    state.owners=null;
    return data;
  })().catch(error=>{state.pending=null;throw error;});
  return state.pending;
}
