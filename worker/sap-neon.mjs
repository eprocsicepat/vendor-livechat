import {normalizeSap} from './sap-source.mjs';
import {decodePayload} from './sap-payload.mjs';
import {sha256} from './reo-protocol.mjs';
import {publishedRows,slaKey,slaOwners,slaProjection} from './sla-report.mjs';

// No request parameters, user identifiers or session cookies go to the database.
// The restricted view exposes a publication index and the three types of SAP file.
const indexKey = 'procurement/state-v1';
const reports = ['ME2N 2026.XLSX', 'MB51.XLSX', 'MKVZ.XLSX'];
let cached;
const loading=new Map();
// Two 15 s reads plus decoding. If the owning request is cancelled, a
// subsequent request must be able to replace an abandoned in-flight promise.
const loadTimeout=40_000;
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

// Discard unused export columns as each row is parsed, before the next file.
// Missing columns must remain missing for normalizeSap's source checks.
const columns = {
  ME2N:['Purchasing Document','Item','Deletion indicator','Document Date','Name of Supplier',
    'Purchasing Group','Order Unit','Currency','Order Quantity','Delivery date','Short Text',
    'Item Text','Still to be delivered (qty)','Still to be invoiced (qty)','Net Price','Net Order Value'],
  MB51:['Purchase order','Item','Posting Date','Movement type','Order Unit','Qty in order unit']
};
function projection(source) {
  const fields=columns[source];
  return row=>{
    const result={};
    for(const key of fields) if(Object.hasOwn(row,key)) result[key]=row[key];
    return result;
  };
}

// MKVZ supplies display names only. Keep exact IDs from this publication's
// ME2N, including leading zeros. The account mapping is checked separately.
function supplierProjection(po) {
  const needed=new Set();
  for(const row of po) {
    const id=String(row['Name of Supplier']??'').trim().split(/\s+/,1)[0];
    if(id) needed.add(id);
  }
  const found=new Set();
  return row=>{
    const vendor=row.Vendor;
    check(typeof vendor==='string' || Number.isFinite(vendor),'report');
    const id=String(vendor).trim();
    check(id && Object.hasOwn(row,'Supplier Name'),'report');
    if(!needed.has(id)) return null;
    check(!found.has(id),'report');
    found.add(id);
    return {Vendor:id,'Supplier Name':row['Supplier Name']};
  };
}

export async function readSap(connection) {
  const url = new URL(connection);
  check(url.protocol === 'postgresql:' && /^ep-[a-z0-9-]+\.(?:c-\d+\.)?[a-z0-9-]+\.(aws|azure)\.neon\.tech$/.test(url.hostname) &&
    url.username === 'livechat_sap_reader' && url.password && url.searchParams.get('sslmode') === 'require','configuration');
  const now = Date.now();
  // Cache only the server-side projection. The caller re-checks the account
  // mapping and applies scope, filters and the WIB day on every request.
  const database=url.host+url.pathname;
  if (cached?.database === database && cached.until > now) return cached.snapshot;
  // Share only the result of the publication read, never a response stream,
  // user mapping, filter or rendered dashboard.
  let entry=loading.get(database);
  if (!entry || now>=entry.until) {
    entry={until:now+loadTimeout};
    loading.set(database,entry);
    entry.promise=loadSap(connection,url,database,now,entry).finally(()=>{
      if(loading.get(database)===entry) loading.delete(database);
    });
  }
  return entry.promise;
}

async function loadSap(connection,url,database,now,entry) {
  const published = (await selectFiles(connection,url.hostname,[indexKey])).get(indexKey);
  check(published);
  check(loading.get(database)===entry,'revision');
  if (cached?.database === database && cached.index === published) {
    cached.until = now + 30000;
    return cached.snapshot;
  }
  const index = await decodePayload(published,'index');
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
    const source=reports[i].slice(0,4);
    const project=source==='MKVZ' ? supplierProjection(rows[0]) : projection(source);
    const file = await decodePayload(files.get(key),source,project);
    files.delete(key);
    rows.push(file.data);
  }
  const lines = normalizeSap({po:rows[0], mb:rows[1], vendors:rows[2]});
  check(lines.length > 0);
  const version = await sha256(new TextEncoder().encode(published));
  const snapshot = {version,lines};
  // Keep only the ownership join for the report. A bad SLA projection must
  // never disable the existing orders, revision or legacy summary requests.
  try {
    publications.set(snapshot,{database,host:url.hostname,published,sources:index.sources,owners:slaOwners(rows[0])});
  } catch { /* Fail closed for SLA only. */ }
  check(loading.get(database)===entry,'revision');
  cached = {database, until:now + 30000, index:published, snapshot};
  return snapshot;
}

export async function readPublishedSla(connection,snapshot) {
  const state=publications.get(snapshot);
  const url=new URL(connection);
  check(state && url.host+url.pathname===state.database,'configuration');
  if(state.data) return state.data;
  const now=Date.now();
  if(!state.pending || now>=state.pending.until) {
    const entry=state.pending={until:now+loadTimeout};
    entry.promise=(async()=>{
      const key=await slaKey(state.sources);
      const files=await selectFiles(connection,state.host,[indexKey,key],true);
      check(files.get(indexKey)===state.published && files.has(key),'revision');
      const report=await decodePayload(files.get(key),'SLA',slaProjection());
      check(state.pending===entry,'revision');
      state.data=publishedRows(report,state.owners);
      state.owners=null;
      console.info('SAP published SLA validated');
      return state.data;
    })().finally(()=>{if(state.pending===entry) state.pending=null;});
  }
  return state.pending.promise;
}
