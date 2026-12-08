// Server-to-server only. Keep the canonical byte format identical on both accounts.
const utf8 = new TextEncoder();
const utf8Reader = new TextDecoder('utf-8', {fatal:true});
export const MAX_BODY = 32 * 1024;
const identifier = '[A-Za-z0-9_-]{1,80}';
const base = '/api/procurement/';
export const eventPermissions = Object.freeze({
  PO_SENT:'delivery.manage', TARGET_SET:'delivery.manage', TARGET_REVISE:'delivery.manage',
  TARGET_CONFIRM:'dispatch.write', DISPATCH_ADD:'dispatch.write',
  RECEIPT_CONFIRM:'receipt.confirm', RECEIPT_VOID:'receipt.confirm',
  GR_LINK:'gr.manage', GR_UNLINK:'gr.manage',
});
const routes = [
  ['GET', /^po$/, 'po', 'po.read'],
  ['GET', new RegExp('^po/(' + identifier + ')$'), 'poDetail', 'po.read'],
  ['GET', new RegExp('^po/(' + identifier + ')/items/(' + identifier + ')$'), 'item', 'po.read'],
  ['GET', /^pr$/, 'pr', 'pr.read'],
  ['GET', /^summary$/, 'summary', 'summary.read'],
  ['POST', /^events$/, 'events', 'po.read'],
  ['GET', /^settings$/, 'settings', 'import.manage'],
  ['PUT', /^settings$/, 'calendarEdit', 'import.manage'],
  ['GET', /^settings\/backup-manifest$/, 'backupManifest', 'import.manage'],
  ['POST', /^import\/start$/, 'start', 'import.manage'],
  ['PUT', new RegExp('^import/(' + identifier + ')/chunks/(VENDOR|PR|PO|GR|YSC)/(0|[1-9][0-9]{0,5})$'), 'chunk', 'import.manage'],
  ...['validate','publish','rollback'].map(name => ['POST', new RegExp('^import/(' + identifier + ')/' + name + '$'), name, 'import.manage'])
];
export function matchRoute(method, path) {
  if (!path.startsWith(base)) return null;
  for (const [verb, pattern, name, permission] of routes) {
    if (verb !== method) continue;
    const match = pattern.exec(path.slice(base.length));
    if (match) return {name, permission, internal: permission !== 'po.read', params: match.slice(1)};
  }
  return null;
}
export class ReoError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function requireThat(condition, status, code) { if (!condition) throw new ReoError(status, code); }
export function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function unbase64url(value) {
  if (!value || !/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error('Invalid base64url');
  const bytes = Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  if (base64url(bytes) !== value) throw new Error('Non-canonical base64url');
  return bytes;
}
export function packJson(o) { return base64url(utf8.encode(JSON.stringify(o))); }
export function unpackJson(s) { return JSON.parse(utf8Reader.decode(unbase64url(s))); }
export async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, b => b.toString(16).padStart(2,'0')).join('');
}
async function importKey(secret) {
  let bytes;
  try { bytes = unbase64url(secret); } catch { throw new ReoError(503, 'SERVICE_CONFIGURATION'); }
  requireThat(bytes.length >= 32, 503, 'SERVICE_CONFIGURATION');
  return crypto.subtle.importKey('raw', bytes, {name:'HMAC',hash:'SHA-256'}, false, ['sign','verify']);
}
function canonical(keyId, method, url, hash, ts, nonce, scope) {
  return utf8.encode(['PCT1',keyId,method,url.pathname + url.search,hash,ts,nonce,scope].join('\n'));
}
export async function signServiceRequest(target, method, bodyBytes, scope, env) {
  const url = new URL(target);
  const keyId = env.PCT_KEY_ID;
  const key = await importKey(env.PCT_HMAC_CURRENT);
  const ts = String(Math.floor(Date.now() / 1000)), nonce = crypto.randomUUID();
  const encoded = packJson(scope);
  const hash = await sha256(bodyBytes ?? new Uint8Array());
  const signature = await crypto.subtle.sign('HMAC', key, canonical(keyId,method,url,hash,ts,nonce,encoded));
  const headers = {'X-PCT-Key-Id':keyId, 'X-PCT-Timestamp':ts, 'X-PCT-Nonce':nonce,
    'X-PCT-Scope':encoded, 'X-PCT-Signature':base64url(new Uint8Array(signature))};
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  return new Request(url, {method, headers, redirect:'manual', body: method === 'GET' ? undefined : bodyBytes});
}
export async function readBody(request, max = MAX_BODY) {
  requireThat(Number(request.headers.get('content-length') || 0) <= max, 413, 'BODY_LIMIT');
  if (!request.body) return new Uint8Array();
  const buffer = new Uint8Array(max);
  const reader = request.body.getReader();
  let used = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return buffer.slice(0, used);
      if (used + value.length > max) { await reader.cancel(); throw new ReoError(413, 'BODY_LIMIT'); }
      buffer.set(value, used); used += value.length;
    }
  } finally { reader.releaseLock(); }
}
export async function verifyServiceRequest(request, body, env, route) {
  requireThat(env.PCT_AUDIENCE && env.PCT_KEY_ID && env.PCT_SOURCE_SCOPE,503,'SERVICE_CONFIGURATION');
  const h = request.headers, keyId = h.get('X-PCT-Key-Id'), ts = h.get('X-PCT-Timestamp'),
    nonce = h.get('X-PCT-Nonce'), encoded = h.get('X-PCT-Scope'), sig = h.get('X-PCT-Signature');
  const now = Math.floor(Date.now() / 1000);
  requireThat(keyId && /^[0-9]{10,11}$/.test(ts || '') && Math.abs(now - Number(ts)) <= 60
    && /^[0-9a-f-]{36}$/i.test(nonce || '') && encoded && encoded.length <= 2048 && sig?.length === 43,401,'INVALID_SIGNATURE');
  const secret = keyId === env.PCT_KEY_ID ? env.PCT_HMAC_CURRENT :
    keyId === env.PCT_NEXT_KEY_ID ? env.PCT_HMAC_NEXT : null;
  requireThat(secret,401,'INVALID_SIGNATURE');
  const key = await importKey(secret);
  const hash = await sha256(body);
  let verified = false, scope;
  try {
    verified = await crypto.subtle.verify('HMAC',key,unbase64url(sig),
      canonical(keyId,request.method,new URL(request.url),hash,ts,nonce,encoded));
    if (verified) scope = unpackJson(encoded);
  } catch { /* Malformed signed envelope. */ }
  requireThat(verified && scope?.aud === env.PCT_AUDIENCE && scope.pgr === 'REO' &&
    typeof scope.actor === 'string' && /^[A-Za-z0-9_:@.-]{1,128}$/.test(scope.actor) &&
    Array.isArray(scope.permissions) && scope.permissions.every(p => ['po.read','pr.read','summary.read','import.manage',...Object.values(eventPermissions)].includes(p)) &&
    ((scope.role === 'internal' && scope.vendor_id === null) ||
      (scope.role === 'vendor' && typeof scope.vendor_id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(scope.vendor_id))),401,'INVALID_SCOPE');
  requireThat(scope.permissions.includes(route.permission) && (!route.internal || scope.role === 'internal'),403,'FORBIDDEN');
  return {scope, keyId, nonce, expires:now + 300, hash};
}
