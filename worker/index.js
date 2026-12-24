import { LOGOUT_CRON, nextLogout, sessionWindow, sessionDeadline, socketExpired, expireOlderSessions } from "./daily-logout.mjs";
import { serveReoDashboard } from "./reo-dashboard.mjs";
import { dashboardActivityQuery, rankedAuctionBids, readStaffDashboardActivity, countedBid } from "./dashboard-query.mjs";
import { readAuctionSaving, savingPeriod } from "./auction-saving.mjs";
import { savingWorkbook } from "./saving-workbook.mjs";
import { getVendorAliasForAuction } from "./auction-alias.mjs";
import { buildSummaryPdf, rankedBidLines } from "./auction-attachment-pdf.mjs";
import { appendBidDocument, readLocalBidPdf, pendingPdfCount, pendingBidPdfs, archiveBidPdf } from "./bid-document-storage.mjs";
var __freeze = Object.freeze;
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __template = (cooked, raw) => __freeze(__defProp(cooked, "raw", { value: __freeze(raw || cooked.slice()) }));

// ../vendor-livechat/src/auction-drive.js
function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(base64Url, "base64Url");
function fromBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
__name(fromBase64Url, "fromBase64Url");
async function googleTokenCipherKey(secret) {
  const material = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vdp-google-drive-token-v1\0${secret}`));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
__name(googleTokenCipherKey, "googleTokenCipherKey");
async function readGoogleRefreshToken(env) {
  const row = await env.DB.prepare(`SELECT value, iv FROM vdp_integrations WHERE name='google_drive_refresh_token'`).first().catch(() => null);
  if (!row) return null;
  const key = await googleTokenCipherKey(env.GOOGLE_CLIENT_SECRET);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64Url(row.iv) }, key, fromBase64Url(row.value));
  return new TextDecoder().decode(plaintext);
}
__name(readGoogleRefreshToken, "readGoogleRefreshToken");
async function writeGoogleRefreshToken(env, refreshToken) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await googleTokenCipherKey(env.GOOGLE_CLIENT_SECRET);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(refreshToken)));
  await env.DB.prepare(`INSERT INTO vdp_integrations(name,value,iv,updated_at) VALUES('google_drive_refresh_token',?,?,?)
    ON CONFLICT(name) DO UPDATE SET value=excluded.value,iv=excluded.iv,updated_at=excluded.updated_at`).bind(base64Url(ciphertext), base64Url(iv), Date.now()).run();
}
__name(writeGoogleRefreshToken, "writeGoogleRefreshToken");
function googleRedirectUri(env, requestUrl) {
  const expected = new URL("/api/auctions/drive/callback", requestUrl);
  const configured = env.GOOGLE_REDIRECT_URI ? new URL(env.GOOGLE_REDIRECT_URI) : expected;
  if (configured.origin !== expected.origin || configured.pathname !== expected.pathname || configured.search || configured.hash) {
    throw new Error(`GOOGLE_REDIRECT_URI harus sama dengan ${expected.href}`);
  }
  return configured.href;
}
__name(googleRedirectUri, "googleRedirectUri");
async function googleDriveConnectionStatus(env, requestUrl) {
  let authorized = false;
  let storageReady = true;
  try {
    authorized = Boolean(await env.DB.prepare(`SELECT 1 FROM vdp_integrations WHERE name='google_drive_refresh_token'`).first());
  } catch {
    storageReady = false;
  }
  const expectedCallbackUrl = new URL("/api/auctions/drive/callback", requestUrl).href;
  let callbackUrl = expectedCallbackUrl;
  let redirectValid = true;
  try {
    callbackUrl = googleRedirectUri(env, requestUrl);
  } catch {
    redirectValid = false;
  }
  const status = {
    configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_DRIVE_FOLDER_ID && redirectValid),
    authorized,
    storageReady,
    folderConfigured: Boolean(env.GOOGLE_DRIVE_FOLDER_ID),
    callbackUrl,
    redirectValid,
    folderReady: false,
    folderName: null,
    folderKind: null,
    folderMessage: null,
    canPrepareFolder: false
  };
  if (storageReady) status.pendingDocuments = await pendingPdfCount(env.DB);
  if (status.configured && authorized) {
    try {
      const folder = await resolveDestination(env, await driveClient(env), false);
      Object.assign(status, { folderReady: true, folderName: folder.name, folderKind: folder.kind });
    } catch (error2) {
      status.folderMessage = error2 instanceof DriveError ? error2.message : "Status folder belum dapat diperiksa. Coba lagi.";
      status.canPrepareFolder = error2?.code === "prepare";
    }
  }
  return status;
}
__name(googleDriveConnectionStatus, "googleDriveConnectionStatus");
async function beginGoogleDriveAuthorization(env, requestUrl, user) {
  const redirectUri = googleRedirectUri(env, requestUrl);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_DRIVE_FOLDER_ID) {
    throw new Error("Konfigurasi Google Drive belum lengkap. Isi Client ID, Client Secret, dan Folder ID di Cloudflare.");
  }
  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file",
    access_type: "offline",
    prompt: "consent",
    state
  }).toString();
  return { url: authorization.href, state };
}
__name(beginGoogleDriveAuthorization, "beginGoogleDriveAuthorization");
async function finishGoogleDriveAuthorization(env, requestUrl) {
  const callback = new URL(requestUrl);
  const googleError = callback.searchParams.get("error");
  if (googleError) return { ok: false, message: googleError === "access_denied" ? "Akses Google Drive dibatalkan. Tidak ada perubahan pada koneksi." : "Google menolak permintaan otorisasi Drive." };
  const code = callback.searchParams.get("code");
  if (!code || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return { ok: false, message: "Kode otorisasi atau konfigurasi Google Drive tidak tersedia." };
  let redirectUri;
  try {
    redirectUri = googleRedirectUri(env, requestUrl);
  } catch (error2) {
    return { ok: false, message: error2.message };
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, code, grant_type: "authorization_code", redirect_uri: redirectUri }),
    signal: AbortSignal.timeout(15e3)
  });
  const tokens = await response.json().catch(() => ({}));
  if (!response.ok || typeof tokens.access_token !== "string") return { ok: false, message: `Google gagal memverifikasi otorisasi (HTTP ${response.status}). Periksa Client ID, Client Secret, dan Redirect URI.` };
  let refreshToken = tokens.refresh_token;
  if (!refreshToken) refreshToken = await readGoogleRefreshToken(env).catch(() => null);
  if (!refreshToken) return { ok: false, message: "Google tidak mengirim refresh token. Cabut akses aplikasi di Akun Google, lalu hubungkan kembali dan setujui akses Drive." };
  await writeGoogleRefreshToken(env, refreshToken);
  if (!env.GOOGLE_DRIVE_FOLDER_ID) return { ok: false, message: "Akun Google sudah terhubung, tetapi Folder ID tujuan belum diatur di Cloudflare." };
  try {
    const folder = await ensureGoogleDriveDestination(env);
    return { ok: true, message: "Google Drive terhubung. Dokumen akan disimpan di folder " + folder.name + "." };
  } catch (error2) {
    return { ok: false, message: error2 instanceof DriveError ? error2.message : "Akun sudah terhubung. Status folder Drive belum dapat diperiksa." };
  }
}
__name(finishGoogleDriveAuthorization, "finishGoogleDriveAuthorization");
var managedOwner = "eprocsicepat@gmail.com";
var managedName = "SiCepat Vendor Portal - Dokumen Penawaran";
var folderMime = "application/vnd.google-apps.folder";
var folderFields = "id,name,mimeType,trashed,capabilities(canAddChildren),ownedByMe,shared,appProperties";
var folderKey = "google_drive_managed_folder";
var appMarker = "vendor-livechat-bid-documents";
var DriveError = class extends Error {
  static {
    __name(this, "DriveError");
  }
  constructor(code, message) {
    super(message);
    this.code = code;
  }
};
async function googleAccessToken(env) {
  const refreshToken = await readGoogleRefreshToken(env);
  if (!refreshToken) throw new DriveError("token", "Hubungkan akun Google Drive dari Konsol Procurement.");
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" }), signal: AbortSignal.timeout(15e3) });
  const tokens = await response.json().catch(() => ({}));
  if (!response.ok || typeof tokens.access_token !== "string") {
    if (response.status >= 500 || response.status === 429) throw new DriveError("unavailable", "Google Drive sedang sibuk. Coba lagi.");
    if (tokens.error === "invalid_client" || tokens.error === "unauthorized_client") {
      throw new DriveError("oauth_config", "Google menolak konfigurasi aplikasi. Periksa Client ID dan Client Secret di Cloudflare sebelum menghubungkan ulang.");
    }
    throw new DriveError("token", "Koneksi akun Google Drive perlu diperbarui. Hubungkan kembali dari Konsol Procurement.");
  }
  return tokens.access_token;
}
__name(googleAccessToken, "googleAccessToken");
async function driveClient(env) {
  const accessToken = await googleAccessToken(env);
  return (pathname, init = {}) => fetch(`https://www.googleapis.com${pathname}`, { ...init, headers: { ...init.headers || {}, authorization: `Bearer ${accessToken}` }, signal: init.signal || AbortSignal.timeout(3e4) });
}
__name(driveClient, "driveClient");
async function googleDriveRequest(env, pathname, init) {
  return (await driveClient(env))(pathname, init);
}
__name(googleDriveRequest, "googleDriveRequest");
function driveFailure(response, result) {
  const reasons = result?.error?.errors?.map((entry) => entry.reason) || [];
  if (reasons.includes("storageQuotaExceeded")) return new DriveError("quota", "Kuota penyimpanan Google Drive sudah habis.");
  if (response.status === 401) return new DriveError("token", "Otorisasi Google Drive kedaluwarsa. Hubungkan ulang akun.");
  if (response.status === 403 && reasons.some((reason) => ["insufficientFilePermissions", "appNotAuthorizedToFile"].includes(reason))) {
    return new DriveError("permission", "Aplikasi belum mendapat akses tulis ke folder tujuan Google Drive.");
  }
  return new DriveError("unavailable", `Google Drive belum dapat menyelesaikan permintaan (HTTP ${response.status}).`);
}
__name(driveFailure, "driveFailure");
async function readFolder(request, id) {
  const response = await request(`/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=${folderFields}`);
  if (response.status === 404) return null;
  const folder = await response.json();
  if (!response.ok) throw driveFailure(response, folder);
  if (folder.mimeType !== folderMime || folder.trashed) throw new DriveError("configuration", "Tujuan Google Drive harus berupa folder aktif.");
  if (!folder.capabilities?.canAddChildren) throw new DriveError("permission", "Akun Google Drive tidak dapat menambah dokumen pada folder tujuan.");
  return folder;
}
__name(readFolder, "readFolder");
async function managedFolderId(db) {
  const row = await db.prepare("SELECT value FROM vdp_integrations WHERE name=?").bind(folderKey).first();
  return row?.value;
}
__name(managedFolderId, "managedFolderId");
async function generateDriveId(request) {
  const response = await request("/drive/v3/files/generateIds?count=1&space=drive&type=files");
  const data = await response.json();
  if (!response.ok || !data.ids?.[0]) throw driveFailure(response, data);
  return data.ids[0];
}
async function reserveFolderId(db, request) {
  const generated = await generateDriveId(request);
  await db.prepare("INSERT INTO vdp_integrations(name,value,iv,updated_at) VALUES(?,?, '',?) ON CONFLICT(name) DO NOTHING").bind(folderKey, generated, Date.now()).run();
  const id = await managedFolderId(db);
  if (!id) throw new DriveError("unavailable", "ID folder belum tersimpan. Coba lagi.");
  return id;
}
__name(reserveFolderId, "reserveFolderId");
async function resolveDestination(env, request, prepare) {
  let id = await managedFolderId(env.DB);
  if (!id) {
    let configured;
    try {
      configured = await readFolder(request, env.GOOGLE_DRIVE_FOLDER_ID);
    } catch (error2) {
      if (error2.code !== "permission") throw error2;
    }
    if (configured) return { id: configured.id, name: configured.name, kind: "configured" };
  }
  if (env.GOOGLE_DRIVE_ALLOW_MANAGED_FOLDER !== "true") throw new DriveError("permission", "Folder tujuan Google Drive belum dapat diakses oleh aplikasi.");
  const about = await request("/drive/v3/about?fields=user(emailAddress)");
  const account = await about.json();
  if (!about.ok) throw driveFailure(about, account);
  if (account.user?.emailAddress?.toLowerCase() !== managedOwner) throw new DriveError("configuration", "Hubungkan kembali Google Drive dengan akun Procurement yang ditetapkan.");
  let folder = id ? await readFolder(request, id) : null;
  if (!folder) {
    if (!prepare) throw new DriveError("prepare", "Folder khusus dokumen penawaran perlu disiapkan.");
    id ||= await reserveFolderId(env.DB, request);
    const created = await request("/drive/v3/files?supportsAllDrives=true&ignoreDefaultVisibility=true&fields=" + folderFields, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, name: managedName, mimeType: folderMime, appProperties: { portal: appMarker } })
    });
    if (created.status === 409) folder = await readFolder(request, id);
    else {
      folder = await created.json();
      if (!created.ok) throw driveFailure(created, folder);
    }
  }
  if (folder?.id !== id || folder.mimeType !== folderMime || folder.trashed || folder.appProperties?.portal !== appMarker || folder.ownedByMe !== true || folder.shared !== false || !folder.capabilities?.canAddChildren) {
    throw new DriveError("permission", "Folder khusus dokumen penawaran harus privat, aktif, dan dapat ditulis.");
  }
  return { id, name: folder.name, kind: "managed" };
}
__name(resolveDestination, "resolveDestination");
async function ensureGoogleDriveDestination(env) {
  return resolveDestination(env, await driveClient(env), true);
}
__name(ensureGoogleDriveDestination, "ensureGoogleDriveDestination");
const drivePdfFields = "id,size,mimeType,sha256Checksum,parents,trashed";
async function createDrivePdf(request, folder, file, cleanName, id) {
  const boundary = `vdp_${base64Url(crypto.getRandomValues(new Uint8Array(18)))}`;
  const metadata = JSON.stringify({ id, name: cleanName, parents: [folder.id], mimeType: "application/pdf" });
  const prefix = new TextEncoder().encode(`--${boundary}\r
Content-Type: application/json; charset=UTF-8\r
\r
${metadata}\r
--${boundary}\r
Content-Type: application/pdf\r
\r
`);
  const suffix = new TextEncoder().encode(`\r
--${boundary}--`);
  let response = await request("/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&ignoreDefaultVisibility=true&fields=" + drivePdfFields, { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: new Blob([prefix, file, suffix]) });
  if (response.status === 409) {
    response = await request("/drive/v3/files/" + encodeURIComponent(id) + "?supportsAllDrives=true&fields=" + drivePdfFields);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.id !== "string") throw driveFailure(response, result);
  return result;
}
async function bidDriveArchive(env) {
  const request = await driveClient(env);
  const folder = await resolveDestination(env, request, true);
  return {
    request,
    generateId: () => generateDriveId(request),
    async uploadVerified(pdf, name, id) {
      const file = await createDrivePdf(request, folder, pdf, name, id);
      if (file.id !== id || file.trashed || file.mimeType !== "application/pdf" || Number(file.size) !== pdf.size ||
          !file.parents?.includes(folder.id)) {
        throw new Error("Salinan PDF di Google Drive belum lolos verifikasi.");
      }
      const expected = new Uint8Array(await crypto.subtle.digest("SHA-256", await pdf.arrayBuffer())).toHex();
      let checksum = file.sha256Checksum?.toLowerCase();
      if (!checksum) {
        const media = await request("/drive/v3/files/" + encodeURIComponent(id) + "?alt=media&supportsAllDrives=true");
        if (!media.ok) throw new Error("Salinan PDF di Drive belum dapat diperiksa.");
        checksum = new Uint8Array(await crypto.subtle.digest("SHA-256", await media.arrayBuffer())).toHex();
      }
      if (checksum !== expected) throw new Error("Isi dokumen di Drive berbeda dari PDF yang diterima portal.");
    }
  };
}
async function syncBidDocuments(env, bidId, suppliedFile) {
  const rows = await pendingBidPdfs(env.DB, bidId);
  if (!rows.length) return;
  const drive = await bidDriveArchive(env);
  for (const row of rows) {
    try {
      await archiveBidPdf(env.DB, row, drive, suppliedFile);
    } catch (cause) {
      // Give other documents a turn if Google rejects a specific upload.
      await env.DB.prepare("UPDATE vdp_integrations SET updated_at=? WHERE name=?").bind(Date.now(), row.name).run();
      console.error("auction_pdf_archive_deferred", cause?.code || "file");
    }
  }
}

// ../vendor-livechat/src/auction.js
var reply = /* @__PURE__ */ __name((data, status = 200) => Response.json(data, { status, headers: { "cache-control": "private, no-store" } }), "reply");
var deny = /* @__PURE__ */ __name(() => reply({ error: "Akses ditolak." }, 403), "deny");
var missing = /* @__PURE__ */ __name(() => reply({ error: "Submit Penawaran tidak ditemukan." }, 404), "missing");
var invalid = /* @__PURE__ */ __name((error2, status = 400) => reply({ error: error2 }, status), "invalid");
var transitions = { draft: ["live", "cancelled"], live: ["paused", "closed", "cancelled"], paused: ["live", "closed", "cancelled"] };
var activeVendors = "role='vendor' AND status='active' AND removal_batch IS NULL";
var participantScope = "SELECT 1 FROM auction_bidding_assignments v WHERE v.auction_id=a.id AND v.vendor_id=?";
var visibleVendorAuction = `(a.status='live' OR (a.status='closed' AND (v.acknowledged_at IS NOT NULL OR EXISTS (
  SELECT 1 FROM auction_bids b WHERE b.auction_id=v.auction_id AND b.vendor_id=v.vendor_id))))`;
function vendorRoomScope(method) {
  const status = method === "GET" ? visibleVendorAuction : "a.status='live'";
  return `EXISTS(${participantScope} AND ${status})`;
}
var completionField = `CASE WHEN a.status='closed' THEN CASE WHEN a.status_actor_id IS NULL THEN a.deadline ELSE
  (SELECT e.created_at FROM auction_events e WHERE e.auction_id=a.id AND e.type='lifecycle'
   AND json_extract(e.detail,'$.to')='closed' ORDER BY e.created_at DESC,e.rowid DESC LIMIT 1) END END AS completed_at`;
var auctionSource = "FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id LEFT JOIN auction_extensions x ON x.auction_id=a.id";
var auctionColumns = completionField + ",a.*,r.reference,r.title,r.specification,x.vendor_ids AS extension_vendors,x.event_id AS extension_id";
var auctionFields = "SELECT " + auctionColumns + " " + auctionSource;
// A restricted window starts only after regular bidding closes. Its event
// survives closing and reopening the window. Use insertion order, not request
// timestamps, to classify historical bids without changing the ranking data.
const firstNegotiationEvent = "(SELECT MIN(rowid) FROM auction_events WHERE auction_id=? AND type='restricted_extension')";
function auctionForViewer(row, staff) {
  if (!row) return row;
  const { extension_vendors, extension_id, ...auction } = row;
  if (!extension_vendors) return auction;
  const vendorIds = JSON.parse(extension_vendors);
  auction.extension = { deadline: row.deadline, eventId: extension_id, ...(staff ? { vendorIds } : {}) };
  return auction;
}
function captureAudit(request, body) {
  const raw = typeof body?.clientInfo === "string" && body.clientInfo.length <= 4e3 ? body.clientInfo : null;
  let info = null;
  if (raw) {
    try {
      JSON.parse(raw);
      info = raw;
    } catch {
    }
  }
  return {
    ip: request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "127.0.0.1",
    ua: (request.headers.get("user-agent") || "").slice(0, 500),
    lang: (request.headers.get("accept-language") || "").slice(0, 200),
    info
  };
}
__name(captureAudit, "captureAudit");
var auditInsert = /* @__PURE__ */ __name((db, auctionId, vendorId, action, audit2, timestamp) => db.prepare("INSERT INTO auction_audit(id,auction_id,vendor_id,action,ip,user_agent,accept_language,client_info,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE changes()>0").bind(crypto.randomUUID(), auctionId, vendorId, action, audit2.ip, audit2.ua, audit2.lang, audit2.info, timestamp), "auditInsert");
async function createAuction(db, user, body, timestamp) {
  if (!body || !["title", "specification", "currency"].every((k) => typeof body[k] === "string" && body[k].trim() && body[k].length <= 4e3) || !/^[A-Z]{3}$/.test(body.currency) || !Number.isSafeInteger(body.deadline) || body.deadline <= timestamp) {
    return invalid("Lengkapi judul, spesifikasi, mata uang, dan batas waktu mendatang.");
  }
  const { vendorIds, closeMethod = "hard", extensionWindow = 120, extensionSeconds = 120, extensionLimit = 3 } = body;
  const { initialStatus = "draft", requestId } = body;
  if (!["draft", "live"].includes(initialStatus)) return invalid("Status awal RFQ tidak valid.");
  if (requestId !== void 0 && (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))) {
    return invalid("ID permintaan RFQ tidak valid.");
  }
  if (!["hard", "auto"].includes(closeMethod) || ![extensionWindow, extensionSeconds, extensionLimit].every((n) => Number.isSafeInteger(n) && n > 0) || extensionWindow > 86400 || extensionSeconds > 86400 || extensionLimit > 100) return invalid("Pengaturan perpanjangan waktu tidak valid.");
  if (!Array.isArray(vendorIds) || !vendorIds.length || vendorIds.length > 100 || vendorIds.some((id) => typeof id !== "string" || !id) || new Set(vendorIds).size !== vendorIds.length) {
    return invalid("Pilih antara 1 dan 100 vendor aktif yang berbeda.");
  }
  const ids = JSON.stringify(vendorIds);
  const count = await db.prepare(`SELECT COUNT(*) n FROM users WHERE ${activeVendors} AND id IN (SELECT value FROM json_each(?))`).bind(ids).first();
  if (count.n !== vendorIds.length) return invalid("Salah satu vendor sudah tidak aktif atau tidak ditemukan.");
  const auctionId = crypto.randomUUID();
  const rfqId = requestId ? user.id + ":" + requestId : crypto.randomUUID();
  const wib = new Date(timestamp + 7 * 3600 * 1e3);
  const pad = /* @__PURE__ */ __name((n) => String(n).padStart(2, "0"), "pad");
  const baseReference = `${wib.getUTCFullYear()}${pad(wib.getUTCMonth() + 1)}${pad(wib.getUTCDate())}${pad(wib.getUTCHours())}${pad(wib.getUTCMinutes())}`;
  let creation;
  try {
    const statements = [
      db.prepare(`WITH sequence AS (
          SELECT MAX(CASE WHEN reference=?2 THEN 1 ELSE CAST(substr(reference,length(?2)+2) AS INTEGER) END) AS last
          FROM auction_rfqs WHERE reference=?2 OR reference GLOB ?7
        )
        INSERT INTO auction_rfqs(id,reference,title,specification,created_by,created_at)
        SELECT ?1,CASE WHEN last IS NULL THEN ?2 ELSE ?2||'-'||(last+1) END,?3,?4,?5,?6 FROM sequence
        RETURNING reference`).bind(rfqId, baseReference, body.title.trim(), body.specification.trim(), user.id, timestamp, baseReference + "-[0-9]*"),
      db.prepare("INSERT INTO auctions(id,rfq_id,currency,deadline,created_by,created_at,close_method,extension_window,extension_seconds,extension_limit) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(auctionId, rfqId, body.currency, body.deadline, user.id, timestamp, closeMethod, extensionWindow, extensionSeconds, extensionLimit),
      db.prepare("INSERT INTO auction_assignments(auction_id,vendor_id) SELECT ?,value FROM json_each(?)").bind(auctionId, ids),
      db.prepare("INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail) VALUES(?,?,?,'created',?,'{}')").bind(crypto.randomUUID(), auctionId, user.id, timestamp)
    ];
    if (initialStatus === "live") {
      statements.push(db.prepare("UPDATE auctions SET status='live',status_actor_id=? WHERE id=?").bind(user.id, auctionId));
    }
    [creation] = await db.batch(statements);
  } catch (error2) {
    if (requestId) {
      const saved = await db.prepare("SELECT a.id,r.reference FROM auctions a JOIN auction_rfqs r ON r.id=a.rfq_id WHERE r.id=? AND a.created_by=?")
        .bind(rfqId,user.id).first();
      if (saved) return reply(saved);
    }
    if (String(error2).includes("auction_rfqs.reference")) return invalid("Referensi RFQ sudah digunakan.", 409);
    throw error2;
  }
  return reply({ id: auctionId, reference: creation.results[0].reference }, 201);
}
__name(createAuction, "createAuction");
async function editInvitations(db, auctionId, user, body, timestamp) {
  const { add, remove } = body || {};
  if (!Array.isArray(add) || !Array.isArray(remove)) return invalid("Daftar perubahan undangan tidak valid.");
  const ids = [...add, ...remove];
  if (ids.some((id) => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length) {
    return invalid("Pilih vendor yang berbeda untuk ditambah atau dikeluarkan.");
  }
  try {
    await db.batch([
      db.prepare(`INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
        SELECT lower(hex(randomblob(16))),?1,?2,'vendor_added',?3,json_object('vendorId',j.value,'vendorName',u.name)
        FROM json_each(?4) j LEFT JOIN users u ON u.id=j.value
        WHERE NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=?1) AND (
          u.id IS NULL OR u.role<>'vendor' OR u.status<>'active' OR u.removal_batch IS NOT NULL
          OR NOT EXISTS(SELECT 1 FROM auction_current_assignments WHERE auction_id=?1 AND vendor_id=j.value))`).bind(auctionId, user.id, timestamp, JSON.stringify(add)),
      db.prepare(`INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
        SELECT lower(hex(randomblob(16))),?1,?2,'vendor_removed',?3,json_object('vendorId',av.vendor_id,'vendorName',u.name)
        FROM auction_current_assignments av JOIN users u ON u.id=av.vendor_id
        WHERE av.auction_id=?1 AND av.vendor_id IN (SELECT value FROM json_each(?4))
          AND (?5=1 OR NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=?1))`).bind(auctionId, user.id, timestamp, JSON.stringify(remove), Number(user.role === "admin"))
    ]);
  } catch (error2) {
    if (String(error2).includes("Auction invite requires an active vendor")) return invalid("Salah satu vendor sudah tidak aktif atau tidak ditemukan.");
    throw error2;
  }
  return reply({ ok: true });
}
__name(editInvitations, "editInvitations");
async function bidItemSpecifications(db, bids, events, rfqItems) {
  const linesByBid = rankedBidLines(events, bids);
  const codes = new Set();
  for (const bid of bids) {
    // Legacy total-only bids display the RFQ lines with no unit prices.
    const lines = linesByBid.get(bid.bid_id) ?? rfqItems;
    for (const item of lines) if (item?.code) codes.add(item.code);
  }
  if (!codes.size) return [];
  const catalog = await db.prepare(`SELECT json_extract(record,'$.itemCode') AS code,
    CASE WHEN json_type(record,'$.specification')='text' THEN json_extract(record,'$.specification') END AS spec
    FROM portal_catalog INDEXED BY idx_barang_rfq_item_code
    WHERE kind='barang' AND json_extract(record,'$.itemCode') IN (SELECT value FROM json_each(?))
    GROUP BY json_extract(record,'$.itemCode') HAVING COUNT(*)=1`)
    .bind(JSON.stringify([...codes])).all();
  return catalog.results;
}

async function roomDetails(db, auction, user, staff) {
  const visible = staff ? [auction.id] : [auction.id, user.id];
  const bids = db.prepare(`WITH accessible AS (SELECT ? AS id), ${rankedAuctionBids}
    SELECT b.bid_id,b.vendor_id,u.name AS vendor_name,b.amount,b.created_at,b.bid_count,b.position AS rank
    FROM ranked b JOIN users u ON u.id=b.vendor_id ${staff ? "" : "WHERE b.vendor_id=?"}
    ORDER BY b.position`).bind(...visible);
  const assignments = db.prepare(`SELECT av.vendor_id,u.name AS vendor_name,av.acknowledged_at,
    (u.status='active' AND u.removal_batch IS NULL) AS active
    FROM auction_current_assignments av JOIN users u ON u.id=av.vendor_id
    WHERE av.auction_id=? ${staff ? "" : "AND av.vendor_id=?"} ORDER BY u.name,av.vendor_id`).bind(...visible);
  const events = db.prepare(`SELECT e.*,u.name AS actor_name,d.filename,
    CASE WHEN e.type='bid' AND e.rowid>${firstNegotiationEvent} THEN 1 ELSE 0 END AS negotiation,
    EXISTS(SELECT 1 FROM auction_events x WHERE x.id='excluded-bid:'||e.id AND x.type='bid_excluded') AS excluded
    FROM auction_events e LEFT JOIN users u ON e.actor_id=u.id
    LEFT JOIN auction_bid_documents d ON d.bid_id=e.id
    WHERE e.auction_id=? AND (e.type<>'discussion' OR NOT EXISTS(
      SELECT 1 FROM auction_events m WHERE m.id='removed:event:'||e.id AND m.type='vendor_post_removed'))
    ${staff ? "" : "AND (e.actor_id=? OR e.type='lifecycle')"} ORDER BY e.created_at,e.rowid`).bind(auction.id, ...visible);
  const result = await db.batch([bids, assignments, events]);
  if (!staff && !result[1].results.length) return null;
  const marker = "\n%%RA-DATA%%";
  const at = auction.specification?.indexOf(marker) ?? -1;
  let rfqItems = [];
  if (at >= 0) {
    let data;
    try { data = JSON.parse(auction.specification.slice(at + marker.length)); } catch {}
    if (Array.isArray(data?.items)) rfqItems = data.items;
    const missing = auction.status === "live" ? [] : rfqItems.filter(item => item?.code && item.spec == null);
    if (missing.length) {
      const catalog = await db.prepare(`SELECT json_extract(record,'$.itemCode') AS code,
        json_extract(record,'$.specification') AS spec FROM portal_catalog
        WHERE kind='barang' AND json_extract(record,'$.itemCode') IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(missing.map(item => item.code))).all();
      const specs = new Map(catalog.results.map(row => [row.code, row.spec]));
      for (const item of missing) if (specs.get(item.code)) item.spec = specs.get(item.code);
      auction = { ...auction, specification: auction.specification.slice(0, at) + marker + JSON.stringify(data) };
    }
  }
  if (staff && await canCorrectBid(auction, result[0].results[0])) result[0].results[0].canCorrect = true;
  const audit2 = staff ? (await db.prepare(`SELECT t.*,u.name AS vendor_name FROM auction_audit t JOIN users u ON u.id=t.vendor_id
    WHERE t.auction_id=? ORDER BY t.created_at,t.rowid`).bind(auction.id).all()).results : [];
  return {
    auction,
    bids: result[0].results,
    bidItemSpecifications: await bidItemSpecifications(db, result[0].results, result[2].results, rfqItems),
    assignments: result[1].results.map(vendor => ({...vendor, active: Boolean(vendor.active)})),
    assignment: staff ? null : result[1].results[0],
    events: result[2].results,
    audit: audit2,
    revision: auction.revision,
    serverTime: Date.now()
  };
}
__name(roomDetails, "roomDetails");
async function auctionListVersion(db, user, staff, previous) {
  // Read the version before the list so a concurrent change is checked again next poll.
  const { epoch, revision } = await db.prepare("SELECT epoch,revision FROM auction_list_revision WHERE id=1").first();
  const scope = JSON.stringify([epoch, user.id, user.role, "vendor-followed-history"]);
  if (staff) {
    const token = await sha256(scope + revision);
    return { token, unchanged: previous === token };
  }

  // A single indexed read suffices while idle. When another room changes, check
  // membership and the latest visible change before fetching specs and bid counts.
  const [lastVisible, lastCheck] = (previous || "").split(".");
  const check = visible => sha256(JSON.stringify([scope, revision, visible]));
  if (lastVisible && lastCheck === await check(lastVisible)) {
    return { token: previous, unchanged: true };
  }
  // Enroll only on a fresh list or a changed revision. Idle polls stay read-only.
  await db.prepare(`INSERT OR IGNORE INTO auction_assignments(auction_id,vendor_id)
    SELECT a.id,?1 FROM visible_auctions a WHERE a.status='live' AND a.deadline>?2
    AND NOT EXISTS(SELECT 1 FROM auction_extensions x WHERE x.auction_id=a.id)
    AND NOT EXISTS(SELECT 1 FROM auction_assignments av WHERE av.auction_id=a.id AND av.vendor_id=?1)
    AND NOT EXISTS(SELECT 1 FROM auction_revoked_assignments rv WHERE rv.auction_id=a.id AND rv.vendor_id=?1)`)
    .bind(user.id,Date.now()).run();
  const stamp = (rooms, latest) => sha256(JSON.stringify([scope, rooms, latest]));
  const tokenFor = async visible => visible + "." + await check(visible);
  if (lastVisible) {
    // Additions and edits advance latest. Removing an older room changes the count.
    const membership = await db.prepare(`SELECT COUNT(*) AS rooms, COALESCE(MAX(r.revision),0) AS latest
      FROM auction_bidding_assignments v JOIN visible_auctions a ON a.id=v.auction_id
      LEFT JOIN auction_list_room_revision r ON r.auction_id=a.id
      WHERE v.vendor_id=? AND ${visibleVendorAuction}`).bind(user.id).first();
    if (lastVisible === await stamp(membership.rooms, membership.latest)) {
      return { token: await tokenFor(lastVisible), unchanged: true };
    }
  }
  // Stamp the actual result, even if an invitation changes between the two queries.
  return { unchanged: false, forRows: async rows => {
    let latest = 0;
    for (const row of rows) {
      latest = Math.max(latest, row.room_revision || 0);
      delete row.room_revision;
    }
    return tokenFor(await stamp(rows.length, latest));
  }};
}
async function roomRevision(db, auction, staff) {
  const row = await db.prepare(`SELECT
    COALESCE((SELECT rowid FROM auction_events WHERE auction_id=?1 ORDER BY created_at DESC,rowid DESC LIMIT 1),0) AS event_revision,
    ${staff ? "COALESCE((SELECT rowid FROM auction_audit WHERE auction_id=?1 ORDER BY created_at DESC,rowid DESC LIMIT 1),0)" : "0"} AS audit_revision,
    COALESCE((SELECT revision FROM auction_discussion_revisions WHERE auction_id=?1 AND viewer_id=''),0) AS discussion_revision`).bind(auction.id).first();
  const revision = `${row?.event_revision || 0}:${row?.audit_revision || 0}:${row?.discussion_revision || 0}`;
  if (auction.status !== "live" || !auction.specification.includes("\n%%RA-DATA%%")) return revision;
  // The selected RFQ is already loaded. Include its catalog changes without another D1 query.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(auction.specification));
  return revision + ":" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
__name(roomRevision, "roomRevision");
async function changeStatus(db, auction, user, next, timestamp) {
  if (auction.extension && (user.role !== "admin" || next !== "closed")) return deny();
  if (!transitions[auction.status]?.includes(next)) return invalid("Perubahan status tidak tersedia.", 409);
  const result = await db.prepare(`UPDATE auctions SET status=?1,status_actor_id=?2,
    paused_remaining_ms=CASE WHEN ?1='paused' THEN MAX(0,deadline-?3) ELSE NULL END,
    deadline=CASE WHEN status='paused' AND ?1='live' THEN ?3+paused_remaining_ms ELSE deadline END
    WHERE id=?4 AND status=?5 AND (?1 IN ('cancelled','closed')
      OR (status='paused' AND paused_remaining_ms>0) OR (status<>'paused' AND deadline>?3))
    AND (NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=?4)
      OR (?1='closed' AND ?6='admin' AND deadline=?7))`).bind(next, user.id, timestamp, auction.id, auction.status, user.role, auction.deadline).run();
  return result.meta.changes ? reply({ ok: true }) : invalid("Status sudah berubah atau batas waktu terlewati.", 409);
}
__name(changeStatus, "changeStatus");
async function extendClosedAuction(db, auction, user, body, timestamp) {
  if (user.role !== "admin") return deny();
  if (auction.status !== "closed") return invalid("Hanya RFQ yang sudah ditutup yang dapat diperpanjang.", 409);
  const { vendorIds, deadline } = body || {};
  if (!Number.isSafeInteger(deadline) || deadline <= timestamp || deadline > 253402300799999) {
    return invalid("Tentukan tanggal dan jam berakhir setelah waktu sekarang.");
  }
  if (!Array.isArray(vendorIds) || !vendorIds.length || new Set(vendorIds).size !== vendorIds.length ||
      vendorIds.some(id => typeof id !== "string" || !id.trim())) {
    return invalid("Pilih minimal satu vendor yang masih diundang.");
  }
  // Validate the whole selection in the write itself. A concurrent close, removal
  // or second submission must never reopen the RFQ for a partial selection.
  const result = await db.prepare(`INSERT INTO auction_extensions
    (auction_id,event_id,actor_id,started_at,deadline,previous_closed_at,previous_close_method,vendor_ids)
    SELECT a.id,?1,?2,?3,?4,COALESCE(r.closed_at,a.deadline),a.close_method,?5
    FROM visible_auctions a LEFT JOIN auction_reports r ON r.auction_id=a.id
    WHERE a.id=?6 AND a.status='closed' AND ?4>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)
      AND EXISTS(SELECT 1 FROM users WHERE id=?2 AND role='admin' AND status='active' AND removal_batch IS NULL)
      AND (SELECT COUNT(*) FROM json_each(?5) j
        JOIN auction_current_assignments av ON av.auction_id=a.id AND av.vendor_id=j.value
        JOIN users u ON u.id=av.vendor_id WHERE u.role='vendor' AND u.status='active' AND u.removal_batch IS NULL)
        =json_array_length(?5)`).bind(crypto.randomUUID(),user.id,timestamp,deadline,JSON.stringify(vendorIds),auction.id).run();
  return result.meta.changes ? reply({ok:true}) : invalid("Periksa kembali status RFQ, batas waktu, dan vendor aktif yang masih diundang.",409);
}
async function acknowledge(db, auctionId, user, rfqVersion, timestamp, audit2) {
  if (!Number.isSafeInteger(rfqVersion) || rfqVersion < 1) return invalid("Pilih dan baca versi RFQ yang berlaku.");
  const statements = [
    db.prepare(`UPDATE auction_assignments SET acknowledged_at=?1 WHERE auction_id=?2 AND vendor_id=?3
      AND acknowledged_at IS NULL AND NOT EXISTS(SELECT 1 FROM auction_revoked_assignments WHERE auction_id=?2 AND vendor_id=?3)
      AND NOT EXISTS(SELECT 1 FROM auction_extensions x WHERE x.auction_id=?2 AND ?3 NOT IN (SELECT value FROM json_each(x.vendor_ids)))
      AND EXISTS(SELECT 1 FROM visible_auctions WHERE id=?2 AND rfq_version=?4
      AND status IN ('draft','live','paused') AND (status='paused' OR deadline>?1))`).bind(timestamp, auctionId, user.id, rfqVersion)
  ];
  if (audit2) statements.push(auditInsert(db, auctionId, user.id, "ack", audit2, timestamp));
  statements.push(db.prepare("SELECT av.acknowledged_at FROM auction_current_assignments av JOIN visible_auctions a ON a.id=av.auction_id WHERE a.id=? AND av.vendor_id=? AND a.rfq_version=?").bind(auctionId, user.id, rfqVersion));
  const results = await db.batch(statements);
  const updated = results[0], existing = results.at(-1);
  return updated.meta.changes || existing.results[0]?.acknowledged_at ? reply({ ok: true }) : invalid("Submit Penawaran sudah berakhir atau RFQ telah direvisi. Muat ulang sebelum konfirmasi.", 409);
}
__name(acknowledge, "acknowledge");
const regularBidLimit = 2;
async function submitBid(db, auction, user, body, timestamp, env, file, audit2, ctx) {
  const auctionId = auction.id;
  const marker = "\n%%RA-DATA%%";
  const at = auction.specification.indexOf(marker);
  let expectedItems = [];
  if (at >= 0) {
    try {
      const spec = JSON.parse(auction.specification.slice(at + marker.length));
      if (Array.isArray(spec.items)) expectedItems = spec.items;
    } catch {
      return invalid("Spesifikasi RFQ tidak dapat dibaca. Muat ulang sebelum mengirim penawaran.", 409);
    }
  }
  if (expectedItems.length && body?.items == null) {
    return invalid("Harga satuan setiap barang wajib disertakan. Muat ulang formulir penawaran.");
  }
  if (!Number.isSafeInteger(body?.amount) || body.amount <= 0) return invalid("Nominal penawaran harus bilangan bulat positif.");
  if (!Number.isSafeInteger(body.rfqVersion) || body.rfqVersion < 1) return invalid("Pilih versi RFQ untuk penawaran.");
  if (body.requestId !== void 0 && (typeof body.requestId !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(body.requestId))) return invalid("ID penawaran tidak valid.");
  const taxMode = body.taxMode ?? "ppn";
  if (!["ppn", "non_ppn"].includes(taxMode)) return invalid("Pilihan pajak tidak valid.");
  let bidItems = null;
  let staleSpecification = false;
  if (body?.items != null) {
    let raw = body.items;
    if (typeof raw === "string") {
      try { raw = JSON.parse(raw); } catch { return invalid("Rincian barang tidak valid."); }
    }
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 100) return invalid("Rincian barang tidak valid.");
    if (expectedItems.length && raw.length !== expectedItems.length) return invalid("Lengkapi harga satuan untuk seluruh barang RFQ.");
    const remaining = new Map(expectedItems.map(item => [item.code, item]));
    bidItems = [];
    let itemsTotal = 0;
    for (const line of raw) {
      const expected = remaining.get(line?.code);
      if (expectedItems.length && (!expected || Number(expected.qty) !== Number(line?.qty))) {
        return invalid("Barang atau kuantitas berbeda dari RFQ. Muat ulang formulir penawaran.");
      }
      if (expected) remaining.delete(line.code);
      if (expected && line.spec !== undefined && line.spec !== (expected.spec ?? "")) staleSpecification = true;
      if (typeof line?.unitPrice !== "number") return invalid("Masukkan harga satuan untuk setiap barang.");
      const it = expected ? { ...expected, unitPrice: line.unitPrice } : line;
      const qty = Number(it?.qty), unitPrice = Number(it?.unitPrice);
      const name = String(it?.name ?? "").slice(0, 200);
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100_000_000 || !Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 1e12 || !name) return invalid("Rincian barang tidak valid.");
      const spec = expected ? String(expected.spec ?? "") : String(it?.spec ?? "").slice(0, 4000);
      itemsTotal += qty * unitPrice;
      bidItems.push({ code: String(it?.code ?? "").slice(0, 40), name, uom: String(it?.uom ?? "").slice(0, 20), qty, unitPrice, spec });
    }
    if (itemsTotal !== body.amount) return invalid("Total rincian barang tidak sama dengan nominal penawaran.");
  }
  const id = body.requestId ? auctionId + "/" + user.id + "/" + body.requestId : crypto.randomUUID();
  const storedBid = /* @__PURE__ */ __name(async () => {
    if (!body.requestId) return null;
    const saved = await db.prepare(`SELECT b.amount, COALESCE(json_extract(e.detail,'$.taxMode'),'ppn') AS taxMode FROM auction_bids b LEFT JOIN auction_events e ON e.id=b.id JOIN auction_current_assignments av
      ON av.auction_id=b.auction_id AND av.vendor_id=b.vendor_id WHERE b.id=?`).bind(id).first();
    return saved ? saved.amount === body.amount && saved.taxMode === taxMode ? reply({ id }) : invalid("ID penawaran sudah digunakan.", 409) : null;
  }, "storedBid");
  if (staleSpecification) return await storedBid() ?? invalid("Spesifikasi barang berubah. Periksa kembali spesifikasi terbaru sebelum mengirim penawaran.", 409);
  if (auction.status === "closed") return await storedBid() ?? invalid("Waktu penawaran Anda sudah berakhir.", 409);
  const negotiation = body.negotiation === true;
  const phaseChanged = () => invalid("Tahap RFQ berubah. Muat ulang sebelum mengirim penawaran atau nego.", 409);
  if (negotiation !== Boolean(auction.extension) ||
      (negotiation && (!body.extensionId || body.extensionId !== auction.extension.eventId))) {
    return await storedBid() ?? phaseChanged();
  }
  try {
    // A master edit can change the specification without changing the formal RFQ version.
    const matchingRfq = "FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id WHERE a.id=? AND a.rfq_version=? AND r.specification=?";
    // Check the phase, invitation (also guarded by the DB trigger), and lifetime
    // limits inside the write, including after a slow PDF upload or two tabs.
    const usedBids = "SELECT count(*) AS used FROM auction_bids WHERE auction_id=? AND vendor_id=?";
    const allowed = negotiation
      ? `EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=a.id AND x.event_id=?)
         AND (${usedBids}) BETWEEN 1 AND ?
         AND NOT EXISTS (SELECT 1 FROM auction_bids b JOIN auction_events e ON e.id=b.id
           WHERE b.auction_id=? AND b.vendor_id=? AND e.rowid>${firstNegotiationEvent})`
      : `NOT EXISTS (SELECT 1 FROM auction_extensions x WHERE x.auction_id=a.id) AND (${usedBids}) < ?`;
    const quotaArgs = negotiation
      ? [body.extensionId, auctionId, user.id, regularBidLimit, auctionId, user.id, auctionId]
      : [auctionId, user.id, regularBidLimit];
    const insert = db.prepare(`INSERT INTO auction_bids(id,auction_id,vendor_id,amount,created_at)
      SELECT ?,a.id,?,?,? ${matchingRfq} AND ${allowed}`)
      .bind(id, user.id, body.amount, timestamp, auctionId, body.rfqVersion, auction.specification, ...quotaArgs);
    const statements = [insert];
    if (audit2) statements.push(auditInsert(db, auctionId, user.id, "bid", audit2, timestamp));
    if (file) {
      if (!(file instanceof File) || file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name) || await file.slice(0, 5).text() !== "%PDF-") return invalid("Pilih PDF maksimal 5 MB.");
      const previous = await storedBid();
      if (previous) return previous;
      const name = file.name.replace(/[\x00-\x1f/\\]/g, "_").slice(0, 150);
      await appendBidDocument(statements, db, id, name, file);
    }
    if (taxMode === "non_ppn") statements.push(db.prepare(`UPDATE auction_events SET detail=json_set(COALESCE(detail,'{}'),'$.taxMode',?) WHERE id=? AND type='bid' AND changes()>0`).bind(taxMode, id));
    if (bidItems) {
      statements.push(db.prepare(`UPDATE auction_events SET detail=json_set(COALESCE(detail,'{}'),'$.items',json(?)) WHERE id=? AND type='bid' AND changes()>0`).bind(JSON.stringify(bidItems), id));
    }
    const [result] = await db.batch(statements);
    if (!result.meta.changes) {
      const existing = await storedBid();
      if (existing) return existing;
      const usage = await db.prepare(usedBids).bind(auctionId, user.id).first();
      if (negotiation) {
        if (!usage.used) return invalid("Nego memerlukan penawaran awal pada RFQ ini.", 409);
        if (usage.used > regularBidLimit) return invalid("Jatah habis. Maksimal 2 penawaran dan 1 nego per RFQ.", 409);
        const previous = await db.prepare(`SELECT 1 FROM auction_bids b JOIN auction_events e ON e.id=b.id
          WHERE b.auction_id=? AND b.vendor_id=? AND e.rowid>${firstNegotiationEvent} LIMIT 1`).bind(auctionId, user.id, auctionId).first();
        if (previous) return invalid("Kesempatan 1 kali nego untuk RFQ ini sudah digunakan.", 409);
        return phaseChanged();
      }
      if (usage.used >= regularBidLimit) return invalid("Batas 2 penawaran tercapai. Nego hanya melalui undangan Perpanjangan Terbatas.", 409);
      return invalid("Data RFQ berubah. Periksa kembali spesifikasi terbaru sebelum mengirim penawaran.", 409);
    }

  } catch (error2) {
    const existing = await storedBid();
    if (existing) return existing;
    const message = String(error2);
    if (message.includes("Bid harus lebih rendah")) return invalid("Nominal harus lebih rendah dari penawaran terakhir Anda.", 409);
    if (message.includes("Auction tidak aktif")) return invalid("Penawaran ditolak. Periksa status Submit Penawaran, batas waktu, dan konfirmasi RFQ Anda.", 409);
    throw error2;
  }
  if (ctx && file && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    ctx.waitUntil(syncBidDocuments(env, id, file).catch(cause => console.error("auction_pdf_archive_deferred", cause?.code || "unavailable")));
  }
  return reply({ id }, 201);
}
__name(submitBid, "submitBid");
async function auctionApi(request, env, user, ctx) {
  if (!user) return invalid("Silakan masuk.", 401);
  const staff = ["admin", "procurement"].includes(user.role);
  if (!staff && user.role !== "vendor") return deny();
  const [, , id, action, extra] = new URL(request.url).pathname.split("/").filter(Boolean);
  const db = env.DB, timestamp = Date.now(), method = request.method;
  if (["summary-pdf", "correct-bid"].includes(action) && !staff || action === "extend" && user.role !== "admin") return deny();
  if (extra) return missing();
  if (id === "saving" && (!action || action === "export")) {
    if (!staff) return deny();
    if (method !== "GET") return invalid("Metode tidak tersedia.", 405);
    const params = new URL(request.url).searchParams;
    const rank1 = params.get("rank1") ?? "0";
    if (rank1 !== "0" && rank1 !== "1") return invalid("Filter peringkat Saving tidak valid.");
    const grouped = params.get("grouped") ?? "0";
    if (grouped !== "0" && grouped !== "1") return invalid("Pengelompokan RFQ tidak valid.");
    const period = savingPeriod(params.get("from"), params.get("to"));
    if (!period) return invalid("Periode tanggal pembuatan RFQ tidak valid.");
    const creatorIds = [...new Set(params.getAll("creatorId"))];
    if (creatorIds.some(id => !id.trim() || id.length > 200)) return invalid("Pilihan pembuat RFQ tidak valid.");
    const filters = { rank1: rank1 === "1", grouped: action === "export" || grouped === "1", creatorIds, ...period };
    for (const field of ["q", "creator", "rfq", "item", "vendor"]) {
      filters[field] = (params.get(field) ?? "").trim();
      if (filters[field].length > 200) return invalid("Filter Saving terlalu panjang.");
    }
    if (action === "export") {
      const report = await readAuctionSaving(db, filters, null, 0);
      const stamp = new Date(timestamp + 7 * 36e5).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "_");
      return new Response(savingWorkbook(report, zip), { headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Saving_${stamp}.xlsx"`,
        "Cache-Control": "no-store"
      } });
    }
    const limit = Number(params.get("limit") ?? 50), offset = Number(params.get("offset") ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) return invalid("Halaman Saving tidak valid.");
    return reply(await readAuctionSaving(db, filters, limit, offset));
  }
  const audience = staff ? "staff" : "vendor:" + user.id;
  const badge = () => db.prepare(`SELECT COUNT(*) AS unread, COALESCE(MAX(seq),0) AS cursor
    FROM auction_badge_events WHERE audience=?1 AND NOT EXISTS (SELECT 1 FROM auction_deletions d WHERE d.auction_id=auction_badge_events.auction_id) AND seq>COALESCE(
      (SELECT seen FROM auction_badge_reads WHERE user_id=?2 AND audience=?1),0)`).bind(audience,user.id).first();
  if (id === "badge" && !action) {
    if (method === "GET") {
      const state = await badge();
      // Reuse the authenticated viewer. Older clients still get the original badge response.
      if (request.headers.get("X-Portal-Viewer") === "1") {
        return reply({ ...state, viewer: { id: user.id, role: user.role } });
      }
      return reply(state);
    }
    if (method !== "POST") return invalid("Metode tidak tersedia.",405);
    const cursor = (await request.json().catch(() => null))?.cursor;
    if (!Number.isSafeInteger(cursor) || cursor <= 0) return invalid("Penanda tidak valid.");
    await db.prepare(`INSERT INTO auction_badge_reads(user_id,audience,seen)
      SELECT ?1,?2,MAX(seq) FROM auction_badge_events WHERE audience=?2 AND seq<=?3 HAVING MAX(seq) IS NOT NULL
      ON CONFLICT(user_id) DO UPDATE SET audience=excluded.audience,seen=excluded.seen
      WHERE auction_badge_reads.audience<>excluded.audience OR auction_badge_reads.seen<excluded.seen`).bind(user.id,audience,cursor).run();
    return reply(await badge());
  }
  if (id === "vendors") {
    if (!staff) return deny();
    if (method !== "GET" || action) return invalid("Operasi tidak tersedia.", 405);
    const { results } = await db.prepare(`SELECT id,name,username FROM users WHERE ${activeVendors} ORDER BY name,id`).all();
    return reply({ vendors: results });
  }
  const multipart = method === "POST" && action === "bid" && request.headers.get("content-type")?.startsWith("multipart/form-data");
  if (multipart && Number(request.headers.get("content-length")) > 5 * 1024 * 1024 + 65536) return invalid("Dokumen maksimal 5 MB.", 413);
  const body = method === "POST" && !multipart ? await request.json().catch(() => null) : null;
  const loadRoom = auctionId => db.prepare(`${auctionFields} WHERE a.id=? ${staff ? "" : "AND " + vendorRoomScope(method)}`)
    .bind(...staff ? [auctionId] : [auctionId, user.id]).first();
  if (!id && method === "GET") {
    await db.prepare("UPDATE auctions SET status='closed',status_actor_id=NULL WHERE status='live' AND deadline<=? AND id NOT IN (SELECT auction_id FROM auction_deletions)").bind(timestamp).run();
    const listSql = staff
      // Only staff need the history flag. The current extension is cleared at close.
      ? `SELECT ${auctionColumns},totals.bid_count,totals.vendor_count,
          EXISTS(SELECT 1 FROM auction_events h
            WHERE h.auction_id=a.id AND h.type='restricted_extension') AS was_extended
        ${auctionSource} JOIN auction_list_totals totals ON totals.auction_id=a.id`
      : `SELECT ${auctionColumns},
          (SELECT count(*) FROM auction_bids b WHERE b.auction_id=a.id AND b.vendor_id=? AND ${countedBid}) AS bid_count,
          1 AS vendor_count, v.acknowledged_at AS my_acknowledged_at,
          totals.bid_count AS list_bid_count, totals.vendor_count AS list_vendor_count, rev.revision AS room_revision
        ${auctionSource} JOIN auction_bidding_assignments v ON v.auction_id=a.id
        JOIN auction_list_totals totals ON totals.auction_id=a.id
        LEFT JOIN auction_list_room_revision rev ON rev.auction_id=a.id
        WHERE v.vendor_id=? AND ${visibleVendorAuction}`;
    const params = new URL(request.url).searchParams;
    const version = await auctionListVersion(db, user, staff, params.get("listRevision"));
    const badgeState = params.has("badge") ? await badge() : undefined;
    const selectedId = params.get("selected");
    let auctions = null;
    let selected;
    if (!version.unchanged) {
      const list = await db.prepare(listSql + " ORDER BY a.created_at DESC,a.id").bind(...staff ? [] : [user.id, user.id]).all();
      auctions = list.results.map(row => auctionForViewer(row, staff));
      if (version.forRows) version.token = await version.forRows(auctions);
      selected = auctions.find(item => item.id === selectedId);
    } else if (selectedId) {
      // Never rely on the browser's cached invitation to authorize detail access.
      selected = await loadRoom(selectedId);
      selected = auctionForViewer(selected, staff);
    }
    let selectedDetail = null;
    if (selected) {
      const revision = await roomRevision(db, selected, staff);
      selectedDetail = params.get("revision") === revision ? { unchanged: true, auctionId: selected.id, revision, serverTime: timestamp } : await roomDetails(db, { ...selected, revision }, user, staff);
    }
    return reply({ auctions, listRevision: version.token, listUnchanged: version.unchanged,
      badge: badgeState, user: { id: user.id, role: user.role, name: user.name }, serverTime: timestamp, selectedDetail });
  }
  if (!id && method === "POST") return staff ? createAuction(db, user, body, timestamp) : deny();
  if (!id) return invalid("Operasi tidak tersedia.", 405);
  let auction = await loadRoom(id);
  if (!auction) return missing();
  if (method === "POST" && action === "delete") {
    if (user.role !== "admin") return deny();
    if (body?.reference !== auction.reference) return invalid("Nomor RFQ tidak sesuai.", 409);
    await db.prepare("INSERT INTO auction_deletions(auction_id,deleted_by,deleted_at) VALUES(?,?,?) ON CONFLICT(auction_id) DO NOTHING")
      .bind(id, user.id, timestamp).run();
    return reply({ ok: true });
  }
  if (auction.status === "live" && auction.deadline <= timestamp) {
    await db.prepare("UPDATE auctions SET status='closed',status_actor_id=NULL WHERE id=? AND status='live' AND deadline<=?").bind(id, timestamp).run();
    auction = await loadRoom(id);
    if (!auction) return missing();
  }
  auction = auctionForViewer(auction, staff);
  if (method === "POST" && action === "correct-bid") return correctApprovedBid(db,user,auction,body,timestamp);
  if (method === "POST" && action === "extend") return extendClosedAuction(db, auction, user, body, timestamp);
  if (method === "POST" && action === "vendors") {
    if (!staff || (auction.extension && (user.role !== "admin" || body?.add?.length))) return deny();
    return editInvitations(db, id, user, body, timestamp);
  }
  if (method === "GET" && action === "summary-pdf") {
    const at = Number(new URL(request.url).searchParams.get("at"));
    const generatedAt = Number.isSafeInteger(at) && Math.abs(timestamp - at) < 300_000 ? at : timestamp;
    const detail = await roomDetails(db, auction, user, staff);
    if (!detail) return missing();
    const logo = await env.ASSETS.fetch(new Request(new URL("/kop-surat-sei.png", request.url)));
    if (!logo.ok || !logo.headers.get("content-type")?.startsWith("image/png")) {
      return invalid("Kop surat SEI belum tersedia. Silakan coba lagi.", 503);
    }
    const letterhead = new Uint8Array(await logo.arrayBuffer());
    const bytes = await buildSummaryPdf({detail, userName: user.name, generatedAt, letterhead});
    const filename = "Ringkasan " + auction.reference + ".pdf";
    return new Response(bytes, {headers: {
      "content-type": "application/pdf",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      "content-disposition": (new URL(request.url).searchParams.get("inline") === "1" ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(filename).replace(/'/g, "%27")
    }});
  }
  if (method === "GET" && action === "report") {
    if (auction.extension) return invalid("Laporan akhir tersedia setelah perpanjangan ditutup.", 409);
    const statements = [
      db.prepare("SELECT * FROM auction_reports WHERE auction_id=?").bind(id),
      db.prepare(`WITH accessible AS (SELECT ?1 AS id), ${rankedAuctionBids}
        SELECT s.vendor_id,s.vendor_name,b.bid_id,CASE WHEN x.id IS NULL THEN COALESCE(b.position,s.rank) ELSE b.position END AS rank,
          CASE WHEN x.id IS NULL THEN s.amount ELSE b.amount END AS amount,
          CASE WHEN x.id IS NULL THEN s.bid_count ELSE COALESCE(b.bid_count,0) END AS bid_count,s.acknowledged_at
        FROM auction_report_results s LEFT JOIN ranked b ON b.auction_id=s.auction_id AND b.vendor_id=s.vendor_id
        LEFT JOIN auction_events x ON x.auction_id=s.auction_id AND x.type='bid_excluded'
          AND json_extract(x.detail,'$.vendorId')=s.vendor_id
        WHERE s.auction_id=?1 ${staff ? "" : "AND s.vendor_id=?2"}
        ORDER BY CASE WHEN x.id IS NULL THEN COALESCE(b.position,s.rank) ELSE b.position END IS NULL,rank,s.vendor_name,s.vendor_id`).bind(...staff ? [id] : [id, user.id])
    ];
    if (!staff) statements.push(db.prepare("SELECT 1 FROM auction_current_assignments WHERE auction_id=? AND vendor_id=?").bind(id, user.id));
    const [summary, rows, invitation] = await db.batch(statements);
    if (invitation && !invitation.results.length) return missing();
    if (!summary.results.length) return invalid("Laporan akhir tersedia setelah lelang ditutup.", 409);
    return reply({ report: summary.results[0], results: rows.results, userScope: staff ? "staff" : "vendor" });
  }
  if (method === "GET" && !action) {
    const revision = await roomRevision(db, auction, staff);
    if (new URL(request.url).searchParams.get("revision") === revision) {
      return reply({ unchanged: true, auctionId: id, revision, serverTime: timestamp });
    }
    const detail = await roomDetails(db, { ...auction, revision }, user, staff);
    return detail ? reply(detail) : missing();
  }
  if (method === "POST" && action === "ack") return staff ? deny() : acknowledge(db, id, user, body?.rfqVersion, timestamp, captureAudit(request, body));
  if (method === "GET" && action === "document") {
    const doc = await db.prepare(`SELECT d.* FROM auction_bid_documents d JOIN auction_bids b ON b.id=d.bid_id
      WHERE b.auction_id=? AND b.id=? AND (?=1 OR (b.vendor_id=? AND EXISTS
      (SELECT 1 FROM auction_current_assignments av WHERE av.auction_id=b.auction_id AND av.vendor_id=b.vendor_id)))`).bind(id, new URL(request.url).searchParams.get("bid"), Number(staff), user.id).first();
    if (!doc) return missing();
    let bytes = await readLocalBidPdf(db, doc);
    if (!bytes) {
      // The archive can promote the document between the access check and the chunk read.
      const driveId = doc.drive_id || (await db.prepare("SELECT drive_id FROM auction_bid_documents WHERE bid_id=?").bind(doc.bid_id).first())?.drive_id;
      if (!driveId) return invalid("Dokumen belum dapat diunduh.", 502);
      const remote = await googleDriveRequest(env, "/drive/v3/files/" + encodeURIComponent(driveId) + "?alt=media&supportsAllDrives=true");
      if (!remote.ok) return invalid("Dokumen belum dapat diunduh.", 502);
      bytes = remote.body;
    }
    return new Response(bytes, { headers: { "content-type": "application/pdf", "x-content-type-options": "nosniff", "cache-control": "private, no-store", "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(doc.filename).replace(/'/g, "%27") } });
  }
  if (method === "POST" && action === "bid") {
    if (staff) return deny();
    if (!multipart) return submitBid(db, auction, user, body, timestamp, env, null, captureAudit(request, body));
    const form = await request.formData().catch(() => null);
    if (!form?.get("document")) return invalid("Dokumen tidak terbaca.");
    const fields = { amount: Number(form.get("amount")), rfqVersion: Number(form.get("rfqVersion")), requestId: form.get("requestId"), clientInfo: form.get("clientInfo"), taxMode: form.get("taxMode"), items: form.get("items"),
      negotiation: form.get("negotiation") === "true", extensionId: form.get("extensionId") };
    return submitBid(db, auction, user, fields, timestamp, env, form.get("document"), captureAudit(request, fields), ctx);
  }
  if (method === "POST" && action === "status") return staff ? changeStatus(db, auction, user, body?.status, timestamp) : deny();
  return invalid("Operasi tidak tersedia.", 405);
}
__name(auctionApi, "auctionApi");

// ../vendor-livechat/src/local-auth-challenge.js
var purposes = /* @__PURE__ */ new Set(["login", "register", "recover"]);
var loopback = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "[::1]"]);
function localChallengeEnabled(request, env) {
  return env.LOCAL_AUTH_CHALLENGE === "true" && !env.RECAPTCHA_SITE_KEY && !env.RECAPTCHA_SECRET_KEY && loopback.has(new URL(request.url).hostname);
}
__name(localChallengeEnabled, "localChallengeEnabled");
function validChallengePurpose(purpose) {
  return purposes.has(purpose);
}
__name(validChallengePurpose, "validChallengePurpose");
async function issueLocalChallenge(db, purpose) {
  if (!validChallengePurpose(purpose)) throw new Error("Tujuan verifikasi tidak valid.");
  const id = crypto.randomUUID();
  const [a, b] = crypto.getRandomValues(new Uint8Array(2));
  const first = 2 + a % 19;
  const second = 2 + b % 19;
  const timestamp = Date.now();
  await db.batch([
    db.prepare("DELETE FROM local_auth_challenges WHERE expires_at <= ?").bind(timestamp),
    db.prepare("INSERT INTO local_auth_challenges(id,purpose,answer,expires_at) VALUES(?,?,?,?)").bind(id, purpose, first + second, timestamp + 12e4)
  ]);
  return { id, question: `Berapa ${first} + ${second}?` };
}
__name(issueLocalChallenge, "issueLocalChallenge");
async function verifyLocalChallenge(db, purpose, body) {
  const id = body?.localChallengeId;
  if (!validChallengePurpose(purpose) || typeof id !== "string" || !/^[\da-f-]{36}$/i.test(id)) return false;
  const row = await db.prepare("DELETE FROM local_auth_challenges WHERE id=? AND purpose=? AND expires_at>? RETURNING answer").bind(id, purpose, Date.now()).first();
  const answer = body?.localAnswer;
  return !!row && (typeof answer === "string" || typeof answer === "number") && /^\d{1,2}$/.test(String(answer).trim()) && Number(answer) === row.answer;
}
__name(verifyLocalChallenge, "verifyLocalChallenge");

// ../vendor-livechat/src/auction-operations.js
var respond = /* @__PURE__ */ __name((data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } }), "respond");
var problem = /* @__PURE__ */ __name((message, status) => respond({ error: message }, status), "problem");
var field = /* @__PURE__ */ __name((value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : "", "field");
function withinRfqEditLimit(proposed, stored) {
  if (proposed.length <= 4000) return true;
  if (stored.length <= 4000 || proposed.length > stored.length + 4000) return false;
  const marker = "\n%%RA-DATA%%";
  function itemsFrom(text) {
    const position = text.indexOf(marker);
    if (position < 0) return [];
    try {
      const items = JSON.parse(text.slice(position + marker.length))?.items;
      return Array.isArray(items) ? items : [];
    } catch { return []; }
  }
  // Only unchanged stored item text can exceed the ordinary RFQ budget, once per item.
  const priorSpecs = new Map(itemsFrom(stored)
    .filter(item => typeof item?.code === "string" && typeof item.spec === "string")
    .map(item => [item.code, item.spec]));
  let countedLength = proposed.length;
  for (const item of itemsFrom(proposed)) {
    if (typeof item?.spec === "string" && priorSpecs.get(item.code) === item.spec) {
      countedLength -= JSON.stringify(item.spec).length - 2;
      priorSpecs.delete(item.code);
    }
  }
  return countedLength <= 4000;
}
// A removal is an audit event, never a physical delete. Message IDs are unique
// within each source. A reply belongs to Procurement and stays visible.
async function removeVendorMessage(db, user, auctionId, body, at) {
  if (!["procurement", "admin"].includes(user.role)) return problem("Akses ditolak.", 403);
  const source = body?.source;
  const id = field(body?.messageId, 256);
  if (!id || !["question","event"].includes(source)) return problem("Pilih pesan vendor.", 400);
  const target = source === "question"
    ? "SELECT q.auction_id,q.id,q.vendor_id FROM auction_questions q WHERE q.auction_id=?1 AND q.id=?2"
    : `SELECT e.auction_id,e.id,e.actor_id FROM auction_events e
       WHERE e.auction_id=?1 AND e.id=?2 AND e.type='discussion'
       AND json_extract(CASE WHEN json_valid(e.detail) THEN e.detail END,'$.role')='vendor'`;
  const result = await db.prepare(`WITH target(auction_id,id,vendor_id) AS (${target})
    INSERT INTO auction_events (id,auction_id,actor_id,type,created_at,detail)
    SELECT 'removed:'||?3||':'||t.id,t.auction_id,?4,'vendor_post_removed',?5,
      json_object('source',?3,'messageId',t.id,'vendorId',t.vendor_id)
    FROM target t JOIN visible_auctions a ON a.id=t.auction_id
    JOIN users u ON u.id=t.vendor_id WHERE u.role='vendor'
    ON CONFLICT(id) DO NOTHING`).bind(auctionId,id,source,user.id,at).run();
  return result.meta.changes ? respond({ok:true}) : problem("Pesan vendor tidak ditemukan atau sudah dihapus.",404);
}

// Reviewed one-off correction. No blanket permission to change other bids.
// Fingerprint binds the room, reference, full bid ID and original amount.
// Keep identifiers and commercial data out of the public repository.
const approvedCorrection = "ciWnNiZUcdL/1fhxCVwDdfJPe+Ara/J1TOyt/lTlKD4=";
async function canCorrectBid(auction, bid) {
  if (auction.status !== "closed" || auction.extension || !bid || bid.rank !== 1 || bid.bid_count !== 1) return false;
  return (await sha256([auction.id,auction.reference,bid.bid_id,bid.amount].join("|"))) === approvedCorrection;
}
async function correctApprovedBid(db, user, auction, body, at) {
  if (!["procurement","admin"].includes(user.role)) return deny();
  const id = field(body?.bidId, 256);
  if (!id || body?.reference !== auction.reference) return invalid("Konfirmasi RFQ tidak sesuai.",409);
  const bid = await db.prepare(`WITH accessible AS (SELECT ?1 AS id), ${rankedAuctionBids}
    SELECT bid_id,amount,bid_count,position AS rank FROM ranked WHERE bid_id=?2`).bind(auction.id,id).first();
  if (!await canCorrectBid(auction,bid)) return invalid("Koreksi tidak tersedia untuk penawaran ini.",409);
  // Recheck the target inside the write transaction. Keep the original bid,
  // the signed-off report snapshot and the attachment intact for history.
  const [saved] = await db.batch([
    db.prepare(`WITH accessible AS (SELECT a.id FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
        WHERE a.id=?1 AND a.status='closed' AND r.reference=?2 AND a.rfq_version=?3
        AND NOT EXISTS(SELECT 1 FROM auction_extensions x WHERE x.auction_id=a.id)), ${rankedAuctionBids}
      INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
      SELECT 'excluded-bid:'||bid_id,auction_id,?4,'bid_excluded',?5,
        json_object('bidId',bid_id,'vendorId',vendor_id,'amount',amount)
      FROM ranked WHERE position=1 AND bid_count=1 AND bid_id=?6 AND amount=?7
      ON CONFLICT(id) DO NOTHING`).bind(auction.id,auction.reference,auction.rfq_version,user.id,at,id,bid.amount),
    db.prepare(`UPDATE auction_list_totals SET bid_count=(
        SELECT count(*) FROM auction_bids b WHERE b.auction_id=?1 AND ${countedBid})
      WHERE auction_id=?1 AND EXISTS (SELECT 1 FROM auction_events WHERE id='excluded-bid:'||?2 AND auction_id=?1
        AND type='bid_excluded' AND actor_id=?3 AND created_at=?4)`).bind(auction.id,id,user.id,at)
  ]);
  return saved.meta.changes ? reply({ok:true}) : invalid("Data telah berubah. Muat ulang RFQ.",409);
}

async function auctionOperations(request, db, user, id, action) {
  if (!user) return problem("Silakan masuk.", 401);
  const staff = user.role === "procurement" || user.role === "admin";
  if (!staff && user.role !== "vendor") return problem("Akses ditolak.", 403);
  if (action === "remove-post" && !staff) return problem("Akses ditolak.",403);
  const accessibleAuction = db.prepare(`SELECT a.status,a.deadline,r.reference FROM visible_auctions a
    JOIN auction_rfqs r ON r.id=a.rfq_id WHERE a.id=?
    ${staff ? "" : "AND " + vendorRoomScope(request.method) + " AND (a.status<>'live' OR a.deadline>?)"}`)
    .bind(...staff ? [id] : [id, user.id, Date.now()]);
  if (request.method === "GET" && action === "operations") {
    const access = await accessibleAuction.first();
    if (!access) return problem("Auction tidak ditemukan.", 404);
    const [revisions, questions, discussionEvents] = await db.batch([
      db.prepare("SELECT version,specification,reason,created_at FROM auction_revisions WHERE auction_id=? ORDER BY version DESC").bind(id),
      db.prepare(`SELECT q.id,q.vendor_id,u.name AS vendor_name,
          CASE WHEN m.id IS NULL THEN q.question ELSE '' END AS question,q.created_at,q.answer,q.answered_at
        FROM auction_questions q JOIN users u ON u.id=q.vendor_id
        LEFT JOIN auction_events m ON m.id='removed:question:'||q.id AND m.type='vendor_post_removed'
        WHERE q.auction_id=? AND (m.id IS NULL OR q.answered_at IS NOT NULL) ORDER BY q.created_at DESC,q.id`).bind(id),
      db.prepare(`SELECT e.id,e.actor_id,e.created_at,
        ${staff ? "e.detail" : `CASE WHEN u.role='vendor' AND e.actor_id<>? THEN
          CASE WHEN json_valid(e.detail) THEN json_object('role','vendor','text',json_extract(e.detail,'$.text')) END
          ELSE e.detail END`} AS detail,u.name AS actor_name,u.role AS actor_role
        FROM auction_events e LEFT JOIN users u ON u.id=e.actor_id
        WHERE e.auction_id=? AND e.type='discussion' AND NOT EXISTS (
          SELECT 1 FROM auction_events m WHERE m.id='removed:event:'||e.id AND m.type='vendor_post_removed')
          ORDER BY e.created_at ASC,e.id`).bind(...staff ? [id] : [user.id,id])
    ]);
    const canAsk = !staff && (access.status === "paused" || ["draft", "live"].includes(access.status) && access.deadline > Date.now());
    const discussion = questions.results.map(row => {
      const alias = getVendorAliasForAuction(access.reference, row.vendor_id);
      if (staff) return { ...row, alias };
      return { ...row, alias, vendor_name: alias, vendor_id: row.vendor_id === user.id ? user.id : "alias:" + alias };
    });
    const discussionMessages = discussionEvents.results.map(row => {
      if (row.actor_role !== "vendor") return row;
      const alias = getVendorAliasForAuction(access.reference, row.actor_id);
      if (staff) return { ...row, alias };
      return { ...row, alias, actor_name: row.actor_id === user.id ? row.actor_name : alias, actor_id: row.actor_id === user.id ? user.id : "alias:" + alias };
    });
    return respond({ revisions: revisions.results, questions: discussion, discussion: discussionMessages, canAsk });
  }
  if (!await accessibleAuction.first()) return problem("Auction tidak ditemukan.", 404);
  if (request.method !== "POST") return problem("Metode tidak tersedia.", 405);
  const body = await request.json().catch(() => null);
  const now2 = Date.now();
  if (action === "remove-post") return removeVendorMessage(db,user,id,body,now2);
  if (action === "revise" && staff) {
    const spec = field(body?.specification, 4e3), reason = field(body?.reason, 1e3);
    if (!spec || !reason || !Number.isSafeInteger(body?.rfqVersion)) return problem("Isi spesifikasi, alasan, dan versi RFQ.", 400);
    const result = await db.prepare(`INSERT INTO auction_revisions(auction_id,version,specification,reason,actor_id,created_at)
      SELECT a.id,a.rfq_version+1,?,?,?,? FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id
      WHERE a.id=? AND a.rfq_version=? AND r.specification<>? AND
      (a.status='paused' OR (a.status IN ('draft','live') AND a.deadline>?))
      AND NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=a.id)
      AND NOT EXISTS(SELECT 1 FROM auction_bids WHERE auction_id=a.id)`).bind(spec, reason, user.id, now2, id, body.rfqVersion, spec, now2).run();
    if (!result.meta.changes) return problem("Revisi hanya tersedia sebelum bid pertama. Periksa status, versi, dan perubahan spesifikasi.", 409);
    return respond({ ok: true });
  }
  if (action === "edit" && staff) {
    const title = field(body?.title, 4e3);
    const spec = typeof body?.specification === "string" ? body.specification.trim() : "";
    const reason = field(body?.reason, 1e3) || "Perubahan data pengadaan";
    const currency = typeof body?.currency === "string" ? body.currency.trim().toUpperCase() : "";
    const deadline = body?.deadline;
    const closeMethod = body?.closeMethod ?? "hard";
    const extensionWindow = body?.extensionWindow ?? 120, extensionSeconds = body?.extensionSeconds ?? 120, extensionLimit = body?.extensionLimit ?? 3;
    if (!title || !spec || !/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(deadline) || !Number.isSafeInteger(body?.rfqVersion)) {
      return problem("Lengkapi judul, spesifikasi, mata uang, batas waktu, dan versi RFQ.", 400);
    }
    if (!["hard", "auto"].includes(closeMethod) || ![extensionWindow, extensionSeconds, extensionLimit].every((n) => Number.isSafeInteger(n) && n > 0) || extensionWindow > 86400 || extensionSeconds > 86400 || extensionLimit > 100) {
      return problem("Pengaturan perpanjangan waktu tidak valid.", 400);
    }
    const current = await db.prepare(`SELECT a.status,a.deadline,r.specification FROM visible_auctions a
      JOIN auction_rfqs r ON r.id=a.rfq_id WHERE a.id=?`).bind(id).first();
    if (!current) return problem("Auction tidak ditemukan.", 404);
    if (!["draft", "live", "paused"].includes(current.status)) return problem("Lelang yang sudah ditutup atau dibatalkan tidak dapat diedit.", 409);
    if (!withinRfqEditLimit(spec, current.specification)) return problem("Spesifikasi melebihi batas 4000 karakter di luar deskripsi barang yang sudah tersimpan.", 400);
    if (deadline !== current.deadline && deadline <= now2) return problem("Batas penawaran baru harus di masa depan.", 400);
    const results = await db.batch([
      db.prepare(`UPDATE auction_rfqs SET title=?1 WHERE id=(SELECT rfq_id FROM visible_auctions WHERE id=?2 AND rfq_version=?3 AND status IN ('draft','live','paused') AND NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=?2))`).bind(title, id, body.rfqVersion),
      db.prepare(`UPDATE auctions SET currency=?1,deadline=?2,close_method=?3,extension_window=?4,extension_seconds=?5,extension_limit=?6 WHERE id=?7 AND rfq_version=?8 AND status IN ('draft','live','paused') AND NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=?7)`).bind(currency, deadline, closeMethod, extensionWindow, extensionSeconds, extensionLimit, id, body.rfqVersion),
      db.prepare(`INSERT INTO auction_revisions(auction_id,version,specification,reason,actor_id,created_at)
        SELECT a.id,a.rfq_version+1,?1,?2,?3,?4 FROM visible_auctions a WHERE a.id=?5 AND a.rfq_version=?6 AND a.status IN ('draft','live','paused') AND NOT EXISTS(SELECT 1 FROM auction_extensions WHERE auction_id=a.id)`).bind(spec, reason, user.id, now2, id, body.rfqVersion)
    ]);
    if (!results[2].meta.changes) return problem("Edit gagal: versi RFQ berubah atau status lelang tidak mengizinkan. Muat ulang halaman.", 409);
    return respond({ ok: true });
  }
  if (action === "questions" && !staff) {
    const question = field(body?.question, 2e3);
    if (!question) return problem("Isi pertanyaan (maksimum 2.000 karakter).", 400);
    const result = await db.prepare(`INSERT INTO auction_questions(id,auction_id,vendor_id,question,created_at)
      SELECT ?,id,?,?,? FROM visible_auctions WHERE id=? AND
      (status='paused' OR (status IN ('draft','live') AND deadline>?))
      AND EXISTS(SELECT 1 FROM auction_bidding_assignments WHERE auction_id=visible_auctions.id AND vendor_id=?)`).bind(crypto.randomUUID(), user.id, question, now2, id, now2, user.id).run();
    if (!result.meta.changes) return problem("Sesi tanya jawab sudah ditutup.", 409);
    return respond({ ok: true }, 201);
  }
  if (action === "answer" && staff) {
    const answer = field(body?.answer, 4e3), questionId = field(body?.questionId, 100);
    if (!answer || !questionId) return problem("Isi jawaban dan pilih pertanyaannya.", 400);
    const result = await db.prepare(`UPDATE auction_questions SET answer=?,answered_by=?,answered_at=?
      WHERE id=? AND auction_id=? AND answered_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM auction_events m WHERE m.id='removed:question:'||auction_questions.id AND m.type='vendor_post_removed')`).bind(answer, user.id, now2, questionId, id).run();
    return result.meta.changes ? respond({ ok: true }) : problem("Pertanyaan tidak tersedia atau sudah dijawab.", 409);
  }
  if (action === "discussion") {
    const text = field(body?.text, 4e3);
    if (!text) return problem("Isi pesan diskusi (maksimum 4.000 karakter).", 400);
    const result = await db.prepare(`INSERT INTO auction_events(id,auction_id,actor_id,type,created_at,detail)
      SELECT ?1,id,?2,'discussion',?3,json_object('text',?4,'name',?5,'role',?6)
      FROM visible_auctions WHERE id=?7 AND
      (?8=1 OR ((status='paused' OR (status IN ('draft','live') AND deadline>?3))
        AND EXISTS(SELECT 1 FROM auction_bidding_assignments WHERE auction_id=visible_auctions.id AND vendor_id=?9)))`)
      .bind(crypto.randomUUID(), user.id, now2, text, user.name, user.role, id, Number(staff), user.id).run();
    if (!result.meta.changes) return problem("Diskusi tidak tersedia untuk lelang ini.", 409);
    return respond({ ok: true }, 201);
  }
  return problem("Akses ditolak.", 403);
}
__name(auctionOperations, "auctionOperations");

// ../vendor-livechat/src/auction-drive-check.js
function blankPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>"
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  for (const [index, body] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj
${body}
endobj
`;
  }
  const xref = pdf.length;
  pdf += "xref\n0 4\n0000000000 65535 f \n";
  for (const offset of offsets) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  return pdf + `trailer
<< /Size 4 /Root 1 0 R >>
startxref
${xref}
%%EOF
`;
}
__name(blankPdf, "blankPdf");
async function checkAuctionUpload(env) {
  const pdf = blankPdf();
  const drive = await bidDriveArchive(env);
  const fileId = await drive.generateId();
  const path = "/drive/v3/files/" + encodeURIComponent(fileId);
  let matched = false;
  try {
    await drive.uploadVerified(new Blob([pdf], { type: "application/pdf" }), "Uji unggah portal " + crypto.randomUUID() + ".pdf", fileId);
    const result = await drive.request(path + "?alt=media&supportsAllDrives=true");
    matched = result.ok && await result.text() === pdf;
  } finally {
    const cleanup = await drive.request(path + "?supportsAllDrives=true", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ trashed: true })
    });
    if (!cleanup.ok && cleanup.status !== 404) throw new Error("File uji belum dapat dipindah ke Sampah Drive.");
  }
  if (!matched) throw new Error("Isi PDF uji belum berhasil dibaca kembali dari Drive.");
}
__name(checkAuctionUpload, "checkAuctionUpload");

// ../vendor-livechat/src/user-export.js
var enc = new TextEncoder();
function zip(entries) {
  const chunks = [], directory = [];
  let offset = 0;
  function record(length) {
    const bytes = new Uint8Array(length), view = new DataView(bytes.buffer);
    return { bytes, short: /* @__PURE__ */ __name((at, n) => view.setUint16(at, n, true), "short"), long: /* @__PURE__ */ __name((at, n) => view.setUint32(at, n, true), "long") };
  }
  __name(record, "record");
  for (const [name, xml] of Object.entries(entries)) {
    const path = enc.encode(name), data = enc.encode(xml);
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 3988292384 : 0);
    }
    crc = ~crc;
    const local = record(30), central = record(46);
    local.long(0, 67324752);
    local.short(4, 20);
    local.long(14, crc);
    local.long(18, data.length);
    local.long(22, data.length);
    local.short(26, path.length);
    central.long(0, 33639248);
    central.short(4, 20);
    central.short(6, 20);
    central.long(16, crc);
    central.long(20, data.length);
    central.long(24, data.length);
    central.short(28, path.length);
    central.long(42, offset);
    chunks.push(local.bytes, path, data);
    directory.push(central.bytes, path);
    offset += 30 + path.length + data.length;
  }
  const end = record(22), count = Object.keys(entries).length;
  end.long(0, 101010256);
  end.short(8, count);
  end.short(10, count);
  end.long(12, directory.reduce((sum, part) => sum + part.length, 0));
  end.long(16, offset);
  return new Blob([...chunks, ...directory, end.bytes]);
}
__name(zip, "zip");
function userWorkbook(rows, directoryOnly = false) {
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const table = directoryOnly ? [["Nama pengguna","Username","Nomor telepon","Kode supplier SAP","Status akun","Terdaftar (WIB)","Login terakhir (WIB)"]] : [["User ID", "Perusahaan", "Nama Lengkap", "Username", "Role", "Status", "WhatsApp", "Email", "Terdaftar (WIB)", "Login terakhir (WIB)", "Diperbarui (WIB)"]];
  const date = /* @__PURE__ */ __name((n) => n ? new Date(n + 7 * 36e5).toISOString().slice(0, 19).replace("T", " ") : "", "date");
  for (const u of rows) {
    if (directoryOnly) {
      table.push([u.name,u.username,u.phone,u.supplier_code || "—",u.status,date(u.created_at),date(u.last_login)]);
      continue;
    }
    const split = u.role === "vendor" ? u.name.lastIndexOf(" - ") : -1;
    table.push([u.id, split >= 0 ? u.name.slice(0, split) : "", split >= 0 ? u.name.slice(split + 3) : u.name, u.username, u.role, u.status, u.phone, u.email, date(u.created_at), date(u.last_login), date(u.updated_at || u.created_at)]);
  }
  const escape = /* @__PURE__ */ __name((v) => String(v ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"), "escape");
  const sheet = table.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((v, j) => '<c r="' + String.fromCharCode(65 + j) + (i + 1) + '" t="inlineStr"><is><t xml:space="preserve">' + escape(v) + "</t></is></c>").join("") + "</row>").join("");
  return zip({
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets><sheet name="Pengguna" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": '<worksheet xmlns="' + ns + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="4" width="36" customWidth="1"/><col min="5" max="7" width="20" customWidth="1"/><col min="8" max="8" width="38" customWidth="1"/><col min="9" max="11" width="23" customWidth="1"/></cols><sheetData>' + sheet + '</sheetData><autoFilter ref="A1:' + (directoryOnly ? 'G' : 'K') + table.length + '"/></worksheet>'
  });
}
__name(userWorkbook, "userWorkbook");

// ../vendor-livechat/src/index.js
import { DurableObject } from "cloudflare:workers";

// ../vendor-livechat/src/our-team.js
var _a;
var ourTeamDocument = String.raw(_a || (_a = __template([`<!DOCTYPE html>
<html lang="id" data-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#fff5f6">
<title>Our Team \u2014 SiCepat</title>
<script src="/timeline-theme.js"><\/script>



<style>
/* ============================================================
   TEMA TERANG (default) \u2014 putih \xD7 merah
============================================================ */
:root{
  color-scheme:light;
  --red:#e11d48;  --red-2:#fb7185;  --red-3:#fda4af;  --red-text:#be123c;
  --ink:#1e293b;  --muted:#64748b;  --faint:#9aa3b2;
  --bg-grad:linear-gradient(180deg,#ffffff 0%,#fff5f6 45%,#ffe9ec 100%);
  --glass-hi:rgba(255,255,255,.72);  --glass-lo:rgba(255,255,255,.38);
  --glass-border:rgba(255,255,255,.85);
  --glass-edge:rgba(255,255,255,.95); --glass-edge-lo:rgba(255,255,255,.35);
  --chip-hi:rgba(255,255,255,.85);   --chip-lo:rgba(255,255,255,.5);
  --pill-bg:rgba(255,255,255,.6);    --pill-border:rgba(255,255,255,.95);
  --card-shadow:0 12px 32px rgba(225,29,72,.10), 0 2px 8px rgba(15,23,42,.06);
  --card-shadow-hover:0 24px 52px rgba(225,29,72,.17), 0 4px 12px rgba(15,23,42,.06);
  --chip-shadow:0 12px 28px rgba(225,29,72,.16);
  --pill-shadow:0 2px 6px rgba(225,29,72,.10);
  --tile-shadow:0 4px 10px rgba(225,29,72,.12);
  --shine:rgba(255,255,255,.6);
  --cursor-glow:rgba(255,255,255,.55);
  --ring-border:rgba(255,255,255,.42);
  --ring-shadow:0 18px 40px rgba(225,29,72,.16), inset 0 3px 8px rgba(255,255,255,.9), inset 0 -5px 12px rgba(225,29,72,.14);
  --deco-1:#ffffff; --deco-2:#fda4af; --deco-3:#e11d48;
  --deco-stroke:rgba(255,255,255,.9); --deco-op:1;
  --scroll-track:#fff5f6; --grain-op:.05;
  --badge-ring:#ffffff;
}

/* ============================================================
   TEMA GELAP \u2014 kaca hitam \xD7 merah
============================================================ */
[data-theme="dark"]{
  color-scheme:dark;
  --red:#c299ff;  --red-2:#d3b3ff;  --red-3:#e5dbff;  --red-text:#e3d8ff;
  --ink:#f6f5ff;  --muted:#cac7dc;  --faint:#a9a6c2;
  --bg-grad:linear-gradient(180deg,#141326 0%,#1c1a31 48%,#272343 100%);
  --glass-hi:rgba(180,168,255,.15);  --glass-lo:rgba(92,82,142,.10);
  --glass-border:rgba(197,181,255,.28);
  --glass-edge:rgba(239,235,255,.22); --glass-edge-lo:rgba(197,181,255,.08);
  --chip-hi:rgba(180,168,255,.16);   --chip-lo:rgba(92,82,142,.10);
  --pill-bg:rgba(167,139,250,.12);   --pill-border:rgba(197,181,255,.25);
  --card-shadow:0 16px 40px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.35);
  --card-shadow-hover:0 26px 60px rgba(0,0,0,.55), 0 0 34px color-mix(in srgb, var(--red) 14%, transparent);
  --chip-shadow:0 12px 28px rgba(0,0,0,.45);
  --pill-shadow:0 2px 6px rgba(0,0,0,.3);
  --tile-shadow:0 4px 14px color-mix(in srgb, var(--red) 22%, transparent);
  --shine:rgba(255,255,255,.15);
  --cursor-glow:rgba(167,139,250,.2);
  --ring-border:rgba(211,179,255,.18);
  --ring-shadow:0 18px 40px rgba(0,0,0,.5), inset 0 3px 8px rgba(255,255,255,.18), inset 0 -5px 12px color-mix(in srgb, var(--red) 25%, transparent);
  --deco-1:#e7ddff; --deco-2:#a78bfa; --deco-3:#4d8dff;
  --deco-stroke:rgba(230,220,255,.65); --deco-op:.55;
  --scroll-track:#17162b; --grain-op:.06;
  --badge-ring:#211e33;
}

*{ margin:0; padding:0; box-sizing:border-box; }
html{ scroll-behavior:smooth; background:transparent!important; background-color:transparent!important; }
body{
  font-family:'Plus Jakarta Sans', system-ui, sans-serif;
  color:var(--ink); overflow-x:hidden; -webkit-font-smoothing:antialiased; background:transparent!important; background-color:transparent!important;
}
::selection{ background:var(--red); color:#fff; }
::-webkit-scrollbar{ width:8px; height:8px; background:transparent; }
::-webkit-scrollbar-track{ background:transparent; }
::-webkit-scrollbar-button{ display:none; width:0; height:0; }
::-webkit-scrollbar-corner{ background:transparent; }
::-webkit-scrollbar-thumb{ background:rgba(100,116,139,.45); border-radius:9999px; }
::-webkit-scrollbar-thumb:hover{ background:rgba(100,116,139,.7); }

::view-transition-old(root), ::view-transition-new(root){ animation:none; mix-blend-mode:normal; }
::view-transition-old(root){ z-index:1; }
::view-transition-new(root){ z-index:2; }

/* ============================================================
   NAV KEMBALI + TOGGLE TEMA
============================================================ */
.nav-back{
  position:fixed; top:18px; left:18px; z-index:60;
  display:inline-flex; align-items:center; gap:8px;
  padding:9px 16px; border-radius:999px; text-decoration:none;
  font-size:13px; font-weight:700; color:var(--red-text);
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(14px) saturate(150%); -webkit-backdrop-filter:blur(14px) saturate(150%);
  box-shadow:var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
  transition:transform .3s, filter .3s;
}
.nav-back:hover{ transform:translateY(-2px); filter:brightness(1.06); }

.theme-toggle{
  position:fixed; top:18px; right:18px; z-index:60;
  width:66px; height:34px; border-radius:999px; cursor:pointer;
  display:flex; align-items:center; justify-content:space-between; padding:0 9px;
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(14px) saturate(150%); -webkit-backdrop-filter:blur(14px) saturate(150%);
  box-shadow:var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
}
.theme-toggle:hover{ filter:brightness(1.06); }
.tt-ico{ width:14px; height:14px; color:var(--muted); display:grid; place-items:center; }
.tt-knob{
  position:absolute; top:3px; left:3px; width:26px; height:26px; border-radius:50%;
  background:linear-gradient(135deg,#ffffff,#ffe4e9);
  border:1px solid rgba(255,255,255,.9);
  box-shadow:0 3px 8px rgba(225,29,72,.3), inset 0 1px 1px #fff;
  transition:transform .35s cubic-bezier(.22,1,.36,1), background .35s, box-shadow .35s, border-color .35s;
}
[data-theme="dark"] .tt-knob{
  transform:translateX(32px);
  background:linear-gradient(135deg,var(--red-2),var(--red));
  border-color:rgba(255,255,255,.35);
  box-shadow:0 3px 10px color-mix(in srgb, var(--red) 60%, transparent), inset 0 1px 1px rgba(255,255,255,.5);
}

/* ============================================================
   BACKGROUND
============================================================ */
.bg{ display:none; }
.blob{ position:absolute; border-radius:50%; filter:blur(70px); }
.blob-1{ width:520px; height:520px; top:-140px; left:-120px; opacity:.55;
  background:radial-gradient(circle at 30% 30%, #fecdd3, #fda4af);
  animation:drift 18s ease-in-out infinite alternate; }
.blob-2{ width:460px; height:460px; top:32%; right:-160px; opacity:.35;
  background:radial-gradient(circle at 60% 40%, #ffe4e6, #fb7185);
  animation:drift 24s ease-in-out infinite alternate-reverse; }
.blob-3{ width:560px; height:560px; bottom:-220px; left:18%; opacity:.28;
  background:radial-gradient(circle at 50% 50%, #fecaca, #f43f5e);
  animation:drift 28s ease-in-out infinite alternate; }
[data-theme="dark"] .blob-1{ background:radial-gradient(circle at 30% 30%, #4d8dff, #8b5cf6); opacity:.24; }
[data-theme="dark"] .blob-2{ background:radial-gradient(circle at 60% 40%, #312e81, #7c3aed); opacity:.3; }
[data-theme="dark"] .blob-3{ background:radial-gradient(circle at 50% 50%, #4338ca, #a78bfa); opacity:.2; }
@keyframes drift{ to{ transform:translate(50px,36px) scale(1.1); } }

.deco{ position:absolute; pointer-events:none; }
.deco-ring{
  width:150px; height:150px; border-radius:50%; top:22%; left:4%;
  border:18px solid var(--ring-border);
  backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px);
  box-shadow:var(--ring-shadow);
  animation:float 9s ease-in-out infinite;
}
.deco-ring-2{ width:90px; height:90px; border-width:12px; top:auto; bottom:20%; left:7%;
  animation:float 12s ease-in-out infinite 2.2s; }
.deco-heart{ width:86px; top:14%; right:6%; opacity:var(--deco-op);
  filter:drop-shadow(0 16px 28px rgba(225,29,72,.28));
  animation:float 8s ease-in-out infinite .8s; }
.deco-star{ width:72px; bottom:14%; right:5%; opacity:var(--deco-op);
  filter:drop-shadow(0 14px 24px rgba(225,29,72,.25));
  animation:float 11s ease-in-out infinite 1.6s; }
.s1{ stop-color:var(--deco-1); } .s2{ stop-color:var(--deco-2); } .s3{ stop-color:var(--deco-3); }
@keyframes float{
  0%,100%{ transform:translateY(0) rotate(-4deg); }
  50%    { transform:translateY(-20px) rotate(5deg); }
}
.grain{
  position:absolute; inset:0; opacity:var(--grain-op); pointer-events:none;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='160' height='160' filter='url(%23n)' opacity='0.5'/></svg>");
}

/* ============================================================
   HERO + STATS + SEARCH
============================================================ */
.hero{ position:relative; text-align:center; padding:32px 24px 0; }
.badge{
  display:inline-flex; align-items:center; gap:9px;
  padding:9px 20px; border-radius:999px;
  font-size:11px; font-weight:800; letter-spacing:3px; text-transform:uppercase;
  color:var(--red-text);
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
  box-shadow:var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
  animation:fadeUp .8s cubic-bezier(.22,1,.36,1) both;
}
.badge i{ width:7px; height:7px; border-radius:50%; background:var(--red);
  box-shadow:0 0 10px color-mix(in srgb, var(--red) 80%, transparent); animation:blink 2s infinite; }
@keyframes blink{ 50%{ opacity:.35; } }
.hero h1{
  margin:0 auto; font-size:clamp(40px,7vw,64px);
  font-weight:800; letter-spacing:-1.5px; line-height:1.08;
  animation:fadeUp .8s .12s cubic-bezier(.22,1,.36,1) both;
}
.accent{
  background:linear-gradient(120deg,var(--red) 20%,var(--red-2) 80%);
  -webkit-background-clip:text; background-clip:text; color:transparent;
}
.hero p{
  max-width:580px; margin:0 auto; color:var(--muted);
  font-size:16px; line-height:1.75;
  animation:fadeUp .8s .24s cubic-bezier(.22,1,.36,1) both;
}
@keyframes fadeUp{ from{ opacity:0; transform:translateY(26px); } to{ opacity:1; transform:none; } }

.stats{
  display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:24px;
  animation:fadeUp .8s .32s cubic-bezier(.22,1,.36,1) both;
}
.stat{
  display:inline-flex; align-items:baseline; gap:6px;
  padding:8px 16px; border-radius:999px;
  font-size:12.5px; font-weight:600; color:var(--muted);
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px);
  box-shadow:var(--pill-shadow), inset 0 1px 1px var(--glass-edge);
}
.stat b{ font-size:15px; font-weight:800; color:var(--red); }

.search{
  position:relative; max-width:440px; margin:28px auto 0;
  display:flex; align-items:center; gap:10px; padding:13px 16px; border-radius:999px;
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(14px) saturate(150%); -webkit-backdrop-filter:blur(14px) saturate(150%);
  box-shadow:var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
  transition:border-color .3s, box-shadow .3s;
  animation:fadeUp .8s .4s cubic-bezier(.22,1,.36,1) both;
}
.search:focus-within{
  border-color:color-mix(in srgb, var(--red) 35%, transparent);
  box-shadow:0 0 0 4px color-mix(in srgb, var(--red) 12%, transparent), var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
}
.search .mag{ color:var(--muted); flex:none; }
.search input{
  flex:1; min-width:0; background:none; border:none; outline:none;
  font:inherit; font-size:14.5px; font-weight:600; color:var(--ink);
}
.search input::placeholder{ color:var(--faint); font-weight:500; }
.search kbd{
  font:inherit; font-size:11px; font-weight:700; color:var(--muted);
  border:1px solid var(--pill-border); background:var(--pill-bg);
  border-radius:6px; padding:2px 8px;
}
.search .clear{
  display:none; width:24px; height:24px; border-radius:50%; border:none; cursor:pointer;
  place-items:center; color:var(--red);
  background:color-mix(in srgb, var(--red) 12%, transparent);
  transition:background .25s;
}
.search .clear:hover{ background:color-mix(in srgb, var(--red) 22%, transparent); }
.search-meta{
  text-align:center; margin-top:14px; font-size:12.5px; font-weight:600; color:var(--faint);
  animation:fadeUp .8s .48s cubic-bezier(.22,1,.36,1) both;
}

/* ============================================================
   KARTU KACA
============================================================ */
.card{
  --mx:50%; --my:50%;
  position:relative; overflow:hidden;
  padding:20px 22px; border-radius:22px;
  background:linear-gradient(135deg,var(--glass-hi),var(--glass-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(18px) saturate(150%); -webkit-backdrop-filter:blur(18px) saturate(150%);
  box-shadow:var(--card-shadow), inset 0 1px 1px var(--glass-edge), inset 0 -1px 1px var(--glass-edge-lo);
  transition:transform .35s cubic-bezier(.22,1,.36,1), box-shadow .35s;
}
.card:hover{
  transform:translateY(-5px);
  box-shadow:var(--card-shadow-hover), inset 0 1px 1px var(--glass-edge), inset 0 -1px 1px var(--glass-edge-lo);
}
.card::before{
  content:""; position:absolute; inset:0; pointer-events:none;
  background:linear-gradient(115deg, transparent 32%, var(--shine) 46%, transparent 70%);
  transform:translateX(-130%); transition:transform .8s ease;
}
.card:hover::before{ transform:translateX(130%); }
.card::after{
  content:""; position:absolute; inset:0; pointer-events:none; opacity:0; transition:opacity .35s;
  background:radial-gradient(240px circle at var(--mx) var(--my), var(--cursor-glow), transparent 65%);
}
.card:hover::after{ opacity:1; }

/* ============================================================
   SECTION & GRID ORGANISASI
============================================================ */
.org{ max-width:1160px; margin:0 auto; padding:0 24px 20px; }
.org-section{ margin-top:20px; }
.section-head{ display:flex; align-items:center; gap:14px; margin-bottom:12px; }
.icon{
  flex:none; width:42px; height:42px; border-radius:13px;
  display:grid; place-items:center; color:var(--red);
  background:linear-gradient(135deg, color-mix(in srgb, var(--red) 15%, transparent), color-mix(in srgb, var(--red) 4%, transparent));
  border:1px solid var(--glass-border);
  box-shadow:inset 0 1px 1px var(--glass-edge), var(--tile-shadow);
}
.section-head h2{ font-size:24px; font-weight:800; letter-spacing:-.5px; white-space:nowrap; }
.count{
  flex:none; font-size:12px; font-weight:700; color:var(--muted);
  padding:5px 12px; border-radius:999px;
  background:var(--pill-bg); border:1px solid var(--pill-border);
  backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px);
  box-shadow:inset 0 1px 1px var(--glass-edge);
}
.section-head .line{
  flex:1; height:2px; border-radius:2px;
  background:linear-gradient(90deg, color-mix(in srgb, var(--red) 30%, transparent), transparent);
}

.team-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr)); gap:8px; }

.member{ display:grid; grid-template-columns:64px minmax(0,1fr); grid-template-rows:auto auto; align-items:center; gap:2px 12px; min-height:94px; padding:10px 14px; border-radius:22px; }
.member[href]{ color:inherit; text-decoration:none; }
.member[href]:focus-visible{ outline:3px solid var(--red); outline-offset:3px; }
.m-top{ display:contents; }
.member .avatar{ grid-column:1; grid-row:1 / span 2; width:60px; height:60px; }
.member .initials{ font-size:21px; }
.member .m-id{ grid-column:2; grid-row:1; align-self:end; }
.member .m-role{ grid-column:2; grid-row:2; align-self:start; margin:0; padding:4px 0 0; border:0; }
.member .head-badge{ width:16px; height:16px; }
.member .nik{ display:none; }
.m-id{ min-width:0; }
.m-id h3{ font-size:clamp(15px,1.4vw,17px); font-weight:800; letter-spacing:-.2px; line-height:1.2; overflow-wrap:break-word; }
.nik{
  display:inline-flex; align-items:center; gap:5px; margin-top:7px;
  font-size:11.5px; font-weight:600; letter-spacing:.4px; color:var(--muted);
  font-variant-numeric:tabular-nums;
  padding:3px 10px; border-radius:999px;
  background:var(--pill-bg); border:1px solid var(--pill-border);
  box-shadow:inset 0 1px 1px var(--glass-edge);
}
.nik svg{ color:var(--faint); }
.m-role{ margin-top:auto; padding-top:14px; border-top:1px solid color-mix(in srgb, var(--red) 14%, transparent); }
.role{ font-size:clamp(12px,1.05vw,14px); font-weight:700; letter-spacing:.2px; color:var(--red); }
.role-tbd{ color:var(--faint); }

/* Avatar kaca + inisial */
.avatar{
  position:relative; flex:none; width:64px; height:64px; border-radius:50%;
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px);
  box-shadow:var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
  transition:box-shadow .35s, border-color .35s;
}
.member:hover .avatar{
  border-color:color-mix(in srgb, var(--red) 30%, transparent);
  box-shadow:0 0 0 3px color-mix(in srgb, var(--red) 22%, transparent),
             0 12px 26px color-mix(in srgb, var(--red) 22%, transparent),
             inset 0 1px 1px var(--glass-edge);
}
.avatar.head{
  border-color:color-mix(in srgb, var(--red) 30%, transparent);
  box-shadow:0 0 0 2px color-mix(in srgb, var(--red) 20%, transparent), var(--chip-shadow), inset 0 1px 1px var(--glass-edge);
}
.avatar-img{ position:absolute; inset:4px; border-radius:50%; overflow:hidden; }
.initials{
  position:absolute; inset:0; display:grid; place-items:center;
  font-size:20px; font-weight:800; color:var(--red);
  background:linear-gradient(135deg, color-mix(in srgb, var(--red) 16%, transparent), color-mix(in srgb, var(--red) 5%, transparent));
}
.avatar img{
  position:relative; width:100%; height:100%; object-fit:cover; display:block;
  transition:transform .5s cubic-bezier(.22,1,.36,1);
}
.member:hover .avatar img{ transform:scale(1.08); }
.head-badge{
  position:absolute; right:-3px; bottom:-3px; width:21px; height:21px; border-radius:50%;
  display:grid; place-items:center; color:#fff;
  background:linear-gradient(135deg,var(--red-2),var(--red));
  border:2px solid var(--badge-ring);
  box-shadow:0 3px 8px color-mix(in srgb, var(--red) 40%, transparent);
}

/* Empty state pencarian */
.empty{ display:none; max-width:520px; margin:48px auto 0; text-align:center; padding:36px 28px; }
.empty .icon{ margin:0 auto 16px; }
.empty h3{ font-size:18px; font-weight:800; margin-bottom:8px; }
.empty p{ font-size:14px; line-height:1.7; color:var(--muted); }
.btn{
  display:inline-flex; align-items:center; gap:8px; margin-top:18px;
  padding:11px 22px; border-radius:999px; border:none; cursor:pointer; text-decoration:none;
  font-family:inherit; font-weight:700; font-size:13px; color:#fff;
  background:linear-gradient(135deg,var(--red-2),var(--red));
  box-shadow:0 12px 26px color-mix(in srgb, var(--red) 40%, transparent), inset 0 1px 1px rgba(255,255,255,.55);
  transition:transform .3s, filter .3s;
}
.btn:hover{ transform:translateY(-3px); filter:brightness(1.08); }

/* Legenda & footer */
.legend{ display:flex; justify-content:center; margin-top:48px; }
.legend span{
  display:inline-flex; align-items:center; gap:8px;
  padding:8px 16px; border-radius:999px;
  font-size:12.5px; font-weight:600; color:var(--muted);
  background:linear-gradient(135deg,var(--chip-hi),var(--chip-lo));
  border:1px solid var(--glass-border);
  backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px);
  box-shadow:var(--pill-shadow), inset 0 1px 1px var(--glass-edge);
}
.legend svg{ color:var(--red); }
footer{ text-align:center; padding:20px 24px 56px; font-size:13px; color:var(--faint); font-weight:500; }
footer b{ color:var(--red); }

/* ============================================================
   REVEAL SAAT SCROLL
============================================================ */
[data-reveal]{ opacity:0; transform:translateY(26px); transition:opacity .7s cubic-bezier(.22,1,.36,1), transform .7s cubic-bezier(.22,1,.36,1); }
[data-reveal].in-view{ opacity:1; transform:none; }

/* ============================================================
   RESPONSIVE
============================================================ */
@media (max-width:900px){
  .deco-ring,.deco-ring-2,.deco-heart,.deco-star{ display:none; }
  .section-head h2{ font-size:20px; white-space:normal; }
}
@media (max-width:640px){
  .hero{ padding:28px 18px 0; }
  .org{ padding:0 18px 16px; }
  .org-section{ margin-top:20px; }
  .card{ padding:18px; }
  .avatar{ width:56px; height:56px; }
  .initials{ font-size:17px; }
  .member.card{ grid-template-columns:54px minmax(0,1fr); gap:2px 10px; min-height:82px; padding:8px 10px; border-radius:18px; }
  .member .avatar{ width:50px; height:50px; }
  .member .initials{ font-size:18px; }
  .member .head-badge{ width:14px; height:14px; }
  .member .m-id h3{ font-size:clamp(15px,4.2vw,17px); }
  .member .m-role{ padding-top:0; }
  .member .role{ font-size:clamp(12px,3.8vw,14px); }
  .search kbd{ display:none; }
  .nav-back span{ display:none; }
  .nav-back{ padding:10px 12px; }
  .section-head{ gap:10px; }
  .section-head .line{ display:none; }
}

@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{ animation:none !important; transition:none !important; }
  [data-reveal]{ opacity:1; transform:none; }
  html{ scroll-behavior:auto; }
}

/* Bagian ringkasan/pencarian/keterangan disembunyikan sesuai permintaan */
.stats, .search, .search-meta, .legend, footer { display: none !important; }
</style>
</head>
<body>

<!-- ======================= NAV & TOGGLE ======================= -->
<button class="theme-toggle" id="themeToggle" role="switch" aria-checked="false" aria-label="Mode gelap" title="Ganti tema terang / gelap">
  <span class="tt-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></span>
  <span class="tt-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></span>
  <span class="tt-knob"></span>
</button>

<!-- ======================= BACKGROUND ======================= -->
<div class="bg" aria-hidden="true">
  <div class="blob blob-1"></div>
  <div class="blob blob-2"></div>
  <div class="blob blob-3"></div>
  <div class="deco deco-ring"></div>
  <div class="deco deco-ring deco-ring-2"></div>
  <svg class="deco deco-heart" viewBox="0 0 100 100">
    <defs><linearGradient id="gh" x1="0" y1="0" x2="1" y2="1">
      <stop class="s1" offset="0" stop-opacity=".9"/>
      <stop class="s2" offset=".5" stop-opacity=".7"/>
      <stop class="s3" offset="1" stop-opacity=".65"/>
    </linearGradient></defs>
    <path d="M50 8 L60 36 L92 38 L67 57 L76 90 L50 71 L24 90 L33 57 L8 38 L40 36 Z"
          fill="url(#gh)" style="stroke:var(--deco-stroke)" stroke-width="2"/>
    
  </svg>
  <svg class="deco deco-star" viewBox="0 0 100 100">
    <defs><linearGradient id="gs" x1="0" y1="0" x2="1" y2="1">
      <stop class="s1" offset="0" stop-opacity=".95"/>
      <stop class="s2" offset="1" stop-opacity=".6"/>
    </linearGradient></defs>
    <path d="M50 8 L60 36 L92 38 L67 57 L76 90 L50 71 L24 90 L33 57 L8 38 L40 36 Z"
          fill="url(#gs)" style="stroke:var(--deco-stroke)" stroke-width="4" stroke-linejoin="round"/>
  </svg>
  <div class="grain"></div>
</div>

<!-- ======================= HERO ======================= -->
<header class="hero">
  <h1>Tim <span class="accent">Procurement</span></h1>

  <div class="stats">
    <span class="stat"><b>11</b> Orang</span>
    <span class="stat"><b>4</b> Section</span>
    <span class="stat"><b>4</b> Head</span>
  </div>

  <div class="search">
    <svg class="mag" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
    <input id="searchInput" type="text" placeholder="Cari nama, NIK, atau jabatan\u2026" aria-label="Cari anggota tim" autocomplete="off">
    <kbd id="searchKbd" aria-hidden="true">/</kbd>
    <button class="clear" id="searchClear" aria-label="Hapus pencarian">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
    </button>
  </div>
  <div class="search-meta" id="searchMeta"></div>
</header>

<!-- ======================= ORGANISASI =======================
     FOTO: taruh file di folder img/ sesuai nama di src.
     Kalau file belum ada, inisial kaca otomatis tampil.
     Urutan: Fleet \u2192 Vendor Ops \u2192 Asset & Consumable \u2192 Lead
============================================================ -->
<main class="org">

  <!-- ============ SECTION FLEET ============ -->
  <section class="org-section">
    <div class="section-head" data-reveal>
      <span class="icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></span>
      <h2>Section Fleet</h2>
      <span class="count" data-total="3">3 orang</span>
      <span class="line"></span>
    </div>
    <div class="team-grid">

      <a class="member card" data-reveal href="mailto:kikipermana@sicepat.com?cc=sishi.surya@sicepat.com,melisa@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Kiki Permana">
        <div class="m-top">
          <div class="avatar head">
            <div class="avatar-img">
              <span class="initials">KP</span>
              <!-- Belum ada foto di data sumber. Kalau sudah ada, aktifkan:
              <img src="img/kiki-permana.jpg" alt="Foto Kiki Permana" loading="lazy"> -->
            </div>
            <span class="head-badge" title="Fleet Section Head"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2z"/></svg></span>
          </div>
          <div class="m-id">
            <h3>Kiki Permana</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>20080521</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Fleet Section Head</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:sishi.surya@sicepat.com?cc=kikipermana@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Sishi Surya Watakushi">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">SW</span>
              <img src="img/sishi-surya-watakushi.jpg" alt="Foto Sishi Surya Watakushi" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Sishi Surya Watakushi</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>19101188</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Fleet Management</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:melisa@sicepat.com?cc=kikipermana@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Melisa">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">M</span>
              <img src="img/melisa.jpg" alt="Foto Melisa" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Melisa</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>RB25030003</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Fleet Sourcing</span></div>
      </a>

    </div>
  </section>

  <!-- ============ SECTION VENDOR OPS ============ -->
  <section class="org-section">
    <div class="section-head" data-reveal>
      <span class="icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg></span>
      <h2>Section Vendor Ops</h2>
      <span class="count" data-total="2">2 orang</span>
      <span class="line"></span>
    </div>
    <div class="team-grid">

      <a class="member card" data-reveal href="mailto:dwisurya@sicepat.com?cc=Khaerani.fitriah@sicepat.com,svo@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Dwi Surya Ningrum">
        <div class="m-top">
          <div class="avatar head">
            <div class="avatar-img">
              <span class="initials">DN</span>
              <img src="img/dwi-surya-ningrum.jpg" alt="Foto Dwi Surya Ningrum" loading="lazy">
            </div>
            <span class="head-badge" title="Vendor Ops Section Head"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2z"/></svg></span>
          </div>
          <div class="m-id">
            <h3>Dwi Surya Ningrum</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>20101035</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Vendor Ops Section Head</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:Khaerani.fitriah@sicepat.com?cc=dwisurya@sicepat.com,svo@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Khaerani Fitriah Hafid">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">KH</span>
              <img src="img/khaerani-fitriah-hafid.jpg" alt="Foto Khaerani Fitriah Hafid" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Khaerani Fitriah Hafid</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>25090004</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Vendor Ops</span></div>
      </a>

    </div>
  </section>

  <!-- ============ SECTION ASSET & CONSUMABLE ============ -->
  <section class="org-section">
    <div class="section-head" data-reveal>
      <span class="icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg></span>
      <h2>Section Asset &amp; Consumable</h2>
      <span class="count" data-total="4">4 orang</span>
      <span class="line"></span>
    </div>
    <div class="team-grid">

      <a class="member card" data-reveal href="mailto:anddhieka@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Anddhieka Sulissetiawan">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">AS</span>
              <img src="img/anddhieka-sulissetiawan.jpg" alt="Foto Anddhieka Sulissetiawan" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Anddhieka Sulissetiawan</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>24030008</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Asset &amp; Building</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:reo.genta@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Reo Genta Kamandanu">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">RK</span>
              <img src="img/reo-genta-kamandanu.jpg" alt="Foto Reo Genta Kamandanu" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Reo Genta Kamandanu</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>RB25030001</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Consumable</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:mega.intan@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Mega Intan Mulyani Putri">
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">MP</span>
              <img src="img/mega-intan-mulyani-putri.jpg" alt="Foto Mega Intan Mulyani Putri" loading="lazy">
            </div>
          </div>
          <div class="m-id">
            <h3>Mega Intan Mulyani Putri</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>20091551</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Admin SAP</span></div>
      </a>

      <article class="member card" data-reveal>
        <div class="m-top">
          <div class="avatar">
            <div class="avatar-img">
              <span class="initials">FA</span>
              <!-- Belum ada foto di data sumber. Kalau sudah ada, aktifkan:
              <img src="img/ferdy-ardiansyah.jpg" alt="Foto Ferdy Ardiansyah S" loading="lazy"> -->
            </div>
          </div>
          <div class="m-id">
            <h3>Ferdy Ardiansyah S</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>26100014</span>
          </div>
        </div>
        <!-- Jabatan belum tercantum di data sumber \u2014 ganti "\u2014" sesuai jabatan sebenarnya -->
        <div class="m-role"><span class="role role-tbd">\u2014</span></div>
      </article>

    </div>
  </section>

  <!-- ============ LEAD (paling bawah) ============ -->
  <section class="org-section">
    <div class="section-head" data-reveal>
      <span class="icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l4 4 5-6 5 6 4-4-2 11H5L3 8z"/><path d="M5 21h14"/></svg></span>
      <h2>Lead</h2>
      <span class="count" data-total="2">2 orang</span>
      <span class="line"></span>
    </div>
    <div class="team-grid">

      <a class="member card" data-reveal href="mailto:suhartini@sicepat.com?cc=Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Suhartini">
        <div class="m-top">
          <div class="avatar head">
            <div class="avatar-img">
              <span class="initials">S</span>
              <!-- Belum ada foto di data sumber. Kalau sudah ada, aktifkan:
              <img src="img/suhartini.jpg" alt="Foto Suhartini" loading="lazy"> -->
            </div>
            <span class="head-badge" title="Division Head"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2z"/></svg></span>
          </div>
          <div class="m-id">
            <h3>Suhartini</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>25110005</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Division Head</span></div>
      </a>

      <a class="member card" data-reveal href="mailto:teguh.firmansyah@sicepat.com?cc=suhartini@sicepat.com,Procurement@sicepat.com" target="_top" aria-label="Kirim email kepada Teguh Firmansyah">
        <div class="m-top">
          <div class="avatar head">
            <div class="avatar-img">
              <span class="initials">TF</span>
              <img src="img/teguh-firmansyah.jpg" alt="Foto Teguh Firmansyah" loading="lazy">
            </div>
            <span class="head-badge" title="Unit Head"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2z"/></svg></span>
          </div>
          <div class="m-id">
            <h3>Teguh Firmansyah</h3>
            <span class="nik"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M15 8h4M15 12h4M7 16h10"/></svg>20060294</span>
          </div>
        </div>
        <div class="m-role"><span class="role">Unit Head</span></div>
      </a>

    </div>
  </section>

  <!-- ============ EMPTY STATE PENCARIAN ============ -->
  <div class="card empty" id="emptyState">
    <span class="icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M8.5 8.5l5 5M13.5 8.5l-5 5"/></svg></span>
    <h3>Tidak menemukan \u201C<span id="emptyQuery"></span>\u201D</h3>
    <p>Coba kata kunci lain \u2014 bisa nama, NIK, atau jabatan.</p>
    <button class="btn" id="resetSearch">Reset Pencarian</button>
  </div>

  <div class="legend">
    <span><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6L12 2z"/></svg> = Division / Unit / Section Head</span>
  </div>

</main>

<footer>Struktur Tim \u2014 dibuat dengan <b>\u2665</b> dan banyak lapisan blur</footer>

<script src="/timeline-team.js"><\/script>
</body>
</html>`])));

// ../vendor-livechat/src/portal-management.js
function vendorDisplayName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  const parts = name.split(/ +-[ ]+/);
  if (name.length > 120 || /[\u0000-\u001f\u007f]/u.test(name) || parts.length !== 2 || parts.some((part) => !/\p{L}/u.test(part))) return null;
  return parts.map((part) => part.trim()).join(" - ");
}
__name(vendorDisplayName, "vendorDisplayName");
async function searchDirectory(env, query, listProjects2, staff, unread = /* @__PURE__ */ new Map()) {
  const term = (query || "").trim().slice(0, 120).toLowerCase();
  if (!term) return { projects: [], topics: [] };
  const [projects, topicResult] = await Promise.all([
    listProjects2(env, staff),
    env.DB.prepare(
      `SELECT t.id, t.project_id, t.title, t.description, t.status, t.created_at, t.is_hidden, t.pinned_at,
              EXISTS (SELECT 1 FROM topic_passwords tp WHERE tp.topic_id = t.id) AS is_private,
              p.name AS project_name, p.status AS project_status, p.is_hidden AS project_hidden,
              p.pinned_at AS project_pinned_at
       FROM topics t JOIN projects p ON p.id = t.project_id
       WHERE (instr(lower(t.title), ?1) > 0 OR instr(lower(t.description), ?1) > 0)
         AND t.deleted_at IS NULL
         AND (?2 OR (t.is_hidden = 0 AND p.is_hidden = 0))
       ORDER BY t.pinned_at DESC, p.pinned_at DESC, t.created_at DESC, t.id LIMIT 100`
    ).bind(term, Number(staff)).all()
  ]);
  return {
    projects: projects.filter(({ name, description }) => name.toLowerCase().includes(term) || description.toLowerCase().includes(term)).slice(0, 100),
    topics: (topicResult.results || []).map((topic) => ({
      ...topic,
      is_private: Boolean(topic.is_private),
      is_pinned: topic.pinned_at != null,
      is_hidden: Boolean(topic.is_hidden),
      project_hidden: Boolean(topic.project_hidden),
      unread_count: unread.get(topic.id) || 0
    }))
  };
}
__name(searchDirectory, "searchDirectory");
async function removeVendorAccounts(env, actorId, ids, reason, batchId, createdAt) {
  const eligible = "role = 'vendor' AND removal_batch IS NULL";
  const selection = ids.map(() => "?").join(", ");
  const result = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET status = 'blocked', password_hash = '', removal_batch = ?
       WHERE id IN (
         SELECT id FROM users WHERE id IN (${selection}) AND ${eligible}
         AND (SELECT COUNT(*) FROM users WHERE id IN (${selection}) AND ${eligible}) = ?
       ) RETURNING id`
    ).bind(batchId, ...ids, ...ids, ids.length),
    env.DB.prepare(
      "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE removal_batch = ?)"
    ).bind(batchId),
    env.DB.prepare(
      `INSERT INTO audit_logs (id, actor_id, event_type, target_id, reason, created_at)
       SELECT ? || '_' || id, ?, 'vendor_account_remove', id, ?, ?
       FROM users WHERE removal_batch = ?`
    ).bind(batchId, actorId, reason, createdAt, batchId)
  ]);
  return result[0].results.map(({ id }) => id);
}
__name(removeVendorAccounts, "removeVendorAccounts");

// ../vendor-livechat/src/web-push.js
var encoder = new TextEncoder();
var ECDH = { name: "ECDH", namedCurve: "P-256" };
var RECORD_SIZE = 4096;
var MAX_PAYLOAD_BYTES = 3993;
function encodeBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
__name(encodeBase64Url, "encodeBase64Url");
function decodeBase64Url(value, length) {
  if (typeof value !== "string" || value.length !== Math.ceil(length * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const bytes = Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));
  return encodeBase64Url(bytes) === value ? bytes : null;
}
__name(decodeBase64Url, "decodeBase64Url");
function p256Point(value) {
  const bytes = decodeBase64Url(value, 65);
  return bytes?.[0] === 4 ? bytes : null;
}
__name(p256Point, "p256Point");
function pushEndpoint(value) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("https://") || /[\s\\#]/.test(value)) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  const { hostname, pathname } = url;
  if (hostname === "fcm.googleapis.com" && /^\/(?:fcm\/send|wp)\/.+/.test(pathname)) return url;
  if (["updates.push.services.mozilla.com", "push.services.mozilla.com"].includes(hostname) && /^\/wpush\/.+/.test(pathname)) return url;
  if (hostname.endsWith(".push.apple.com") && pathname !== "/") return url;
  if (hostname.endsWith(".notify.windows.com") && /^\/w(?:\/|$)/.test(pathname)) return url;
  return null;
}
__name(pushEndpoint, "pushEndpoint");
async function validatePushSubscription(body) {
  const endpoint = pushEndpoint(body?.endpoint);
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;
  const publicKey = p256Point(p256dh);
  if (!endpoint || !publicKey || !decodeBase64Url(auth, 16)) return null;
  try {
    await crypto.subtle.importKey("raw", publicKey, ECDH, false, []);
  } catch {
    return null;
  }
  return { endpoint: endpoint.href, p256dh, auth };
}
__name(validatePushSubscription, "validatePushSubscription");
function validSubject(subject) {
  if (typeof subject !== "string" || subject.length > 254 || /\s/.test(subject)) return false;
  if (/^mailto:[^@/?#]+@[^@/?#]+\.[^@/?#]+$/.test(subject)) return true;
  try {
    const url = new URL(subject);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
__name(validSubject, "validSubject");
function pushConfigured(env) {
  return Boolean(p256Point(env.VAPID_PUBLIC_KEY) && decodeBase64Url(env.VAPID_PRIVATE_KEY, 32) && validSubject(env.VAPID_SUBJECT));
}
__name(pushConfigured, "pushConfigured");
function concatenate(...arrays) {
  const combined = new Uint8Array(arrays.reduce((length, array) => length + array.length, 0));
  let offset = 0;
  for (const array of arrays) {
    combined.set(array, offset);
    offset += array.length;
  }
  return combined;
}
__name(concatenate, "concatenate");
async function hkdfKey(bytes) {
  return crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveBits"]);
}
__name(hkdfKey, "hkdfKey");
async function deriveBits(key, salt, info, length) {
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}
__name(deriveBits, "deriveBits");
async function encryptPayload(recipientBytes, auth, payload) {
  const content = encoder.encode(JSON.stringify(payload));
  if (content.length > MAX_PAYLOAD_BYTES) throw new Error("Web Push payload exceeds the size limit.");
  const [recipientKey, senderKeys] = await Promise.all([
    crypto.subtle.importKey("raw", recipientBytes, ECDH, false, []),
    crypto.subtle.generateKey(ECDH, true, ["deriveBits"])
  ]);
  const [senderPublic, sharedSecret] = await Promise.all([
    crypto.subtle.exportKey("raw", senderKeys.publicKey),
    crypto.subtle.deriveBits({ name: "ECDH", public: recipientKey }, senderKeys.privateKey, 256)
  ]);
  const senderBytes = new Uint8Array(senderPublic);
  const keyInfo = concatenate(encoder.encode("WebPush: info\0"), recipientBytes, senderBytes);
  const ikm = await deriveBits(await hkdfKey(sharedSecret), auth, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await hkdfKey(ikm);
  const [cek, nonce] = await Promise.all([
    deriveBits(key, salt, encoder.encode("Content-Encoding: aes128gcm\0"), 16),
    deriveBits(key, salt, encoder.encode("Content-Encoding: nonce\0"), 12)
  ]);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const finalRecord = concatenate(content, Uint8Array.of(2));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, finalRecord);
  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = senderBytes.length;
  return concatenate(header, senderBytes, new Uint8Array(ciphertext));
}
__name(encryptPayload, "encryptPayload");
async function vapidAuthorization(env, audience) {
  const point = p256Point(env.VAPID_PUBLIC_KEY);
  const privateKey = await crypto.subtle.importKey("jwk", {
    kty: "EC",
    crv: "P-256",
    x: encodeBase64Url(point.subarray(1, 33)),
    y: encodeBase64Url(point.subarray(33)),
    d: env.VAPID_PRIVATE_KEY
  }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = encodeBase64Url(encoder.encode(JSON.stringify({ alg: "ES256", typ: "JWT" })));
  const claims = encodeBase64Url(encoder.encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1e3) + 3600,
    sub: env.VAPID_SUBJECT
  })));
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, encoder.encode(unsigned));
  return `vapid t=${unsigned}.${encodeBase64Url(new Uint8Array(signature))}, k=${env.VAPID_PUBLIC_KEY}`;
}
__name(vapidAuthorization, "vapidAuthorization");
async function sendWebPush(env, subscription, payload, fetcher = fetch) {
  if (!pushConfigured(env)) throw new Error("Web Push keys are unavailable.");
  const endpoint = pushEndpoint(subscription.endpoint);
  const recipient = p256Point(subscription.p256dh);
  const auth = decodeBase64Url(subscription.auth, 16);
  if (!endpoint || !recipient || !auth) throw new Error("Invalid Web Push subscription.");
  const [body, authorization] = await Promise.all([
    encryptPayload(recipient, auth, payload),
    vapidAuthorization(env, endpoint.origin)
  ]);
  let response;
  try {
    response = await fetcher(endpoint.href, {
      method: "POST",
      // Cloudflare fetch supports manual redirects. Treat a provider redirect
      // as a failed delivery without sending the payload to another origin.
      redirect: "manual",
      signal: AbortSignal.timeout(5e3),
      headers: {
        Authorization: authorization,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "300",
        Urgency: "normal"
      },
      body
    });
  } catch {
    throw new Error("The Web Push provider request failed.");
  }

  await response.body?.cancel().catch(() => {
  });
  return response.status;
}
__name(sendWebPush, "sendWebPush");

// ../vendor-livechat/src/topic-notifications.js
var ACTIVITY_TTL = 5e4;
var ACTIVITY_RETENTION = 5 * 6e4;
var SUBSCRIPTION_LIMIT = 12;
var BATCH_SIZE = 24;
var CONNECTION_LIMIT = 6;
var JOB_AGE_LIMIT = 5 * 6e4;
var JOB_KEY = "topic-push";
var activeSession = `${sessionWindow("s", "?2")} AND s.password_version = u.password_version
  AND s.password_change_required = 0 AND u.temporary_password_expires_at IS NULL
  AND u.status = 'active' AND u.removal_batch IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM topic_notification_detached_sessions detached WHERE detached.session_hash = s.token_hash
  )`;
var canReadTopic = `(u.role IN ('admin','procurement') OR
  (u.role = 'vendor' AND p.status = 'open' AND p.is_hidden = 0 AND t.is_hidden = 0
   AND (tp.topic_id IS NULL OR EXISTS (
     SELECT 1 FROM topic_unlocks unlocked
     WHERE unlocked.session_token_hash = s.token_hash AND unlocked.topic_id = t.id
   ))))`;
var messageJoins = `JOIN topics t ON t.id = m.topic_id AND t.deleted_at IS NULL
  JOIN projects p ON p.id = t.project_id AND p.id = m.project_id
  LEFT JOIN topic_passwords tp ON tp.topic_id = t.id`;
var messageEligible = `m.id = ?1 AND m.visibility = 'visible' AND m.unread_eligible = 1
  AND m.sender_id <> u.id AND u.created_at <= m.created_at
  AND ${activeSession} AND ${canReadTopic}`;
var noActiveView = `NOT EXISTS (
  SELECT 1 FROM topic_notification_activity activity
  JOIN sessions viewer ON viewer.token_hash = activity.session_hash AND viewer.user_id = u.id
  WHERE activity.topic_id = t.id AND activity.updated_at > ?2 - ${ACTIVITY_TTL}
    AND ${sessionWindow("viewer", "?2")} AND viewer.password_version = u.password_version
    AND viewer.password_change_required = 0
    AND (u.role <> 'vendor' OR tp.topic_id IS NULL OR EXISTS (
      SELECT 1 FROM topic_unlocks unlocked
      WHERE unlocked.session_token_hash = viewer.token_hash AND unlocked.topic_id = t.id
    ))
)`;
async function notificationConfig(env, session) {
  const row = await env.DB.prepare(
    "SELECT notification_sound FROM topic_notification_preferences WHERE user_id = ?"
  ).bind(session.user.id).first();
  return {
    publicKey: pushConfigured(env) ? env.VAPID_PUBLIC_KEY : null,
    notificationSound: row?.notification_sound !== 0
  };
}
__name(notificationConfig, "notificationConfig");
async function notificationSessionDetached(env, session) {
  const detached = await env.DB.prepare(
    "SELECT 1 FROM topic_notification_detached_sessions WHERE session_hash = ?"
  ).bind(session.tokenHash).first();
  return Boolean(detached);
}
__name(notificationSessionDetached, "notificationSessionDetached");
async function saveNotificationSound(env, session, enabled) {
  const saved = await env.DB.prepare(
    `INSERT INTO topic_notification_preferences (user_id, notification_sound)
     SELECT u.id, ?3 FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?1 AND ${activeSession}
     ON CONFLICT(user_id) DO UPDATE SET notification_sound = excluded.notification_sound`
  ).bind(session.tokenHash, Date.now(), Number(enabled)).run();
  return Boolean(saved.meta.changes);
}
__name(saveNotificationSound, "saveNotificationSound");
async function subscriptionEnabled(env, session, endpoint) {
  const row = await env.DB.prepare(
    `SELECT 1 FROM topic_push_subscriptions
     WHERE endpoint = ? AND user_id = ? AND session_hash = ?`
  ).bind(endpoint, session.user.id, session.tokenHash).first();
  return Boolean(row);
}
__name(subscriptionEnabled, "subscriptionEnabled");
async function registerTopicPush(env, session, body, id) {
  const subscription = await validatePushSubscription(body);
  if (!subscription) return "invalid";
  const currentTime = Date.now();
  const [, saved] = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM topic_push_subscriptions
       WHERE user_id = ? AND session_hash IN (SELECT token_hash FROM sessions WHERE expires_at <= ?)`
    ).bind(session.user.id, currentTime),
    env.DB.prepare(
      `INSERT INTO topic_push_subscriptions (id, endpoint, user_id, session_hash, p256dh, auth, registered_at)
       SELECT ?3, ?4, u.id, s.token_hash, ?5, ?6, ?2
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?1 AND ${activeSession} AND
         ((SELECT COUNT(*) FROM topic_push_subscriptions WHERE user_id = u.id) < ${SUBSCRIPTION_LIMIT}
          OR EXISTS (SELECT 1 FROM topic_push_subscriptions WHERE endpoint = ?4 AND user_id = u.id))
       ON CONFLICT(endpoint) DO UPDATE SET id = excluded.id, user_id = excluded.user_id,
         session_hash = excluded.session_hash, p256dh = excluded.p256dh, auth = excluded.auth,
         registered_at = excluded.registered_at
       WHERE topic_push_subscriptions.session_hash <> excluded.session_hash
          OR topic_push_subscriptions.p256dh <> excluded.p256dh OR topic_push_subscriptions.auth <> excluded.auth
       RETURNING id`
    ).bind(session.tokenHash, currentTime, id, subscription.endpoint, subscription.p256dh, subscription.auth)
  ]);
  if (saved.results?.length || await subscriptionEnabled(env, session, subscription.endpoint)) return "saved";
  return "unavailable";
}
__name(registerTopicPush, "registerTopicPush");
async function removeTopicPush(env, session, endpoint) {
  await env.DB.prepare(
    `DELETE FROM topic_push_subscriptions WHERE endpoint = ? AND user_id = ? AND session_hash = ?`
  ).bind(endpoint, session.user.id, session.tokenHash).run();
}
__name(removeTopicPush, "removeTopicPush");
function detachTopicNotifications(env, oldSessionHash, replacementHash) {
  return [
    env.DB.prepare(
      `INSERT OR IGNORE INTO topic_notification_detached_sessions (session_hash)
       SELECT token_hash FROM sessions WHERE token_hash = ? AND expires_at > ?
       AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?)`
    ).bind(oldSessionHash, Date.now(), replacementHash),
    env.DB.prepare(
      `INSERT INTO topic_push_subscriptions (id, endpoint, user_id, session_hash, p256dh, auth, registered_at)
       SELECT 'ps_' || lower(hex(randomblob(16))), endpoint, user_id, ?2, p256dh, auth, registered_at
       FROM topic_push_subscriptions WHERE session_hash = ?1
       ON CONFLICT(endpoint) DO UPDATE SET session_hash = excluded.session_hash,
         user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         registered_at = excluded.registered_at`
    ).bind(oldSessionHash, replacementHash),
    env.DB.prepare(
      `DELETE FROM topic_notification_activity WHERE session_hash = ?
       AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?)`
    ).bind(oldSessionHash, replacementHash)
  ];
}
__name(detachTopicNotifications, "detachTopicNotifications");
async function recordNotificationActivity(env, session, { tabId, topicId, revision }) {
  const currentTime = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM topic_notification_activity WHERE session_hash = ? AND updated_at < ?"
    ).bind(session.tokenHash, currentTime - ACTIVITY_RETENTION),
    env.DB.prepare(
      `INSERT INTO topic_notification_activity (session_hash, tab_id, topic_id, revision, updated_at)
       SELECT s.token_hash, ?3, ?4, ?5, ?2
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?1 AND ${activeSession}
         AND ((SELECT COUNT(*) FROM topic_notification_activity WHERE session_hash = ?1) < 64
              OR EXISTS (SELECT 1 FROM topic_notification_activity WHERE session_hash = ?1 AND tab_id = ?3))
       ON CONFLICT(session_hash, tab_id) DO UPDATE SET topic_id = excluded.topic_id,
         revision = excluded.revision, updated_at = excluded.updated_at
       WHERE excluded.revision > topic_notification_activity.revision`
    ).bind(session.tokenHash, currentTime, tabId, topicId, revision)
  ]);
}
__name(recordNotificationActivity, "recordNotificationActivity");
async function eligibleNotificationTokens(env, messageId, tokens) {
  if (!tokens.length) return /* @__PURE__ */ new Set();
  const { results } = await env.DB.prepare(
    `SELECT s.token_hash FROM messages m ${messageJoins}
     JOIN json_each(?3) AS connected
     JOIN sessions s ON s.token_hash = connected.value JOIN users u ON u.id = s.user_id
     LEFT JOIN topic_notification_preferences pref ON pref.user_id = u.id
     WHERE ${messageEligible} AND ${noActiveView} AND COALESCE(pref.notification_sound, 1) = 1`
  ).bind(messageId, Date.now(), JSON.stringify(tokens)).all();
  return new Set((results || []).map((row) => row.token_hash));
}
__name(eligibleNotificationTokens, "eligibleNotificationTokens");
async function pushRecipients(env, messageId, cursor, ids = null) {
  const { results } = await env.DB.prepare(
    `SELECT b.id, b.endpoint, b.p256dh, b.auth, t.id AS topicId, t.title AS topicTitle,
            p.id AS projectId, m.body,
            CASE WHEN sender.role = 'vendor' THEN COALESCE(va.alias, 'Vendor') ELSE sender.name END AS senderName
     FROM messages m ${messageJoins}
     JOIN users sender ON sender.id = m.sender_id
     LEFT JOIN topic_vendor_aliases va ON va.topic_id = t.id AND va.user_id = sender.id
     JOIN topic_push_subscriptions b
     JOIN sessions s ON s.token_hash = b.session_hash AND s.user_id = b.user_id
     JOIN users u ON u.id = s.user_id
     LEFT JOIN message_reads receipt ON receipt.user_id = u.id AND receipt.message_id = m.id
     WHERE ${messageEligible} AND ${noActiveView} AND receipt.message_id IS NULL
       AND b.registered_at <= m.created_at AND b.id > ?3
       AND (?4 IS NULL OR b.id IN (SELECT value FROM json_each(?4)))
     ORDER BY b.id LIMIT ${BATCH_SIZE}`
  ).bind(messageId, Date.now(), cursor, ids ? JSON.stringify(ids) : null).all();
  return results || [];
}
__name(pushRecipients, "pushRecipients");
function notificationText(value, length) {
  return Array.from(value.replace(/\s+/gu, " ").trim()).slice(0, length).join("");
}
__name(notificationText, "notificationText");
async function deliverBatch(env, messageId, cursor) {
  const selected = await pushRecipients(env, messageId, cursor);
  for (let index = 0; index < selected.length; index += CONNECTION_LIMIT) {
    const ids = selected.slice(index, index + CONNECTION_LIMIT).map((row) => row.id);
    const current = await pushRecipients(env, messageId, cursor, ids);
    const invalid2 = /* @__PURE__ */ new Set();
    await Promise.all(current.map(async (row) => {
      try {
        const status = await sendWebPush(env, row, {
          messageId,
          topicTitle: notificationText(row.topicTitle, 160),
          senderName: notificationText(row.senderName, 120),
          preview: notificationText(row.body, 180),
          url: `/#/chat/${encodeURIComponent(row.projectId)}/${encodeURIComponent(row.topicId)}`
        });
        if (status === 404 || status === 410) invalid2.add(row.id);
        else if (status < 200 || status >= 300) console.warn("Topic push endpoint rejected delivery.", status);
      } catch {
        console.warn("Topic push transport failed.");
      }
    }));
    if (invalid2.size) {
      await env.DB.prepare(
        "DELETE FROM topic_push_subscriptions WHERE id IN (SELECT value FROM json_each(?))"
      ).bind(JSON.stringify([...invalid2])).run();
    }
  }
  return selected.length === BATCH_SIZE ? selected.at(-1).id : null;
}
__name(deliverBatch, "deliverBatch");
async function scheduleTopicPush(roomNamespace, messageId) {
  const room = roomNamespace.get(roomNamespace.idFromName(`topic-push:${messageId}`));
  const response = await room.fetch("https://chat-room.internal/topic-push", {
    method: "POST",
    body: messageId
  });
  if (!response.ok) throw new Error(`Topic push scheduling failed (${response.status}).`);
}
__name(scheduleTopicPush, "scheduleTopicPush");
async function enqueueTopicPush(env, storage, messageId) {
  if (!/^m_[0-9a-f]{32}$/.test(messageId) || !pushConfigured(env)) return;
  const recipient = await pushRecipients(env, messageId, "");
  if (!recipient.length) return;
  await storage.transaction(async (tx) => {
    if (await tx.get(JOB_KEY)) return;
    await tx.put(JOB_KEY, { messageId, cursor: "", expiresAt: Date.now() + JOB_AGE_LIMIT });
    await tx.setAlarm(Date.now());
  });
}
__name(enqueueTopicPush, "enqueueTopicPush");
async function runTopicPushJob(env, storage) {
  const job = await storage.get(JOB_KEY);
  if (!job) return;
  let cursor = null;
  if (Date.now() < job.expiresAt && pushConfigured(env)) {
    cursor = await deliverBatch(env, job.messageId, job.cursor);
  }
  await storage.transaction(async (tx) => {
    if (cursor) {
      await tx.put(JOB_KEY, { ...job, cursor });
      await tx.setAlarm(Date.now());
    } else {
      await tx.delete(JOB_KEY);
    }
  });
}
__name(runTopicPushJob, "runTopicPushJob");

// ../vendor-livechat/src/index.js
var SESSION_COOKIE = "vdp_session";
var TEMP_PASSWORD_TTL = 24 * 60 * 60 * 1e3;
var PASSWORD_CHANGE_SESSION_TTL = 15 * 60 * 1e3;
var REGISTRATION_CONSENT_VERSION = "2026-11-15-final-2";
var SUPPORT_PRESENCE_MS = 90 * 1e3;
var SUPPORT_RESPONSE_MS = 5 * 60 * 1e3;
var SUPPORT_GREETING = "Halo Bapak/Ibu,\n\nMohon menunggu beberapa saat. Saat ini seluruh agent kami sedang dalam proses melayani pelanggan lainnya. Agent kami akan segera tersedia untuk membantu kebutuhan Bapak/Ibu.\n\nTerima kasih telah menunggu dan atas pengertiannya.";
var PORTAL_PRESENCE_MS = 75 * 1e3;
var DIRECTORY_ROOM = "directory:v1";
var DIRECTORY_SIGNAL = JSON.stringify({ type: "directory_changed" });
var ANNOUNCEMENT_SIGNAL = JSON.stringify({ type: "announcement_changed" });
var DEFAULT_ANNOUNCEMENT = "Selamat datang di Vendor Discussion Portal SiCepat Ekspres.";
var MAX_MESSAGE = 5e3;
var MAX_FILES = 3;
var MAX_FILE_BYTES = 2 * 1024 * 1024;
var PROJECT_METADATA = { name: [5, 160], description: [1, 2e3], category: [0], period: [1] };
var TOPIC_METADATA = { title: [4, 160], description: [1, 1200] };
var json = /* @__PURE__ */ __name((data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...extra
  }
}), "json");
var error = /* @__PURE__ */ __name((message, status = 400) => json({ error: message }, status), "error");
var now = /* @__PURE__ */ __name(() => Date.now(), "now");
var makeId = /* @__PURE__ */ __name((prefix = "id") => `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`, "makeId");
async function touchPortalPresence(env, session) {
  if (!["vendor", "procurement"].includes(session.user.role)) return;
  const seenAt = now();
  const update = env.DB.prepare(
      `INSERT INTO portal_presence (user_id, session_hash, seen_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, session_hash) DO UPDATE SET seen_at = excluded.seen_at
       WHERE portal_presence.seen_at < excluded.seen_at - 10000`
    ).bind(session.user.id, session.tokenHash, seenAt);
  const cached = portalCountCache.get(env.DB);
  if (cached?.pending || cached?.until > seenAt) {
    const [previous] = await env.DB.batch([
      env.DB.prepare("SELECT seen_at FROM portal_presence WHERE user_id = ? AND session_hash = ?").bind(session.user.id, session.tokenHash),
      update
    ]);
    if (!(previous.results?.[0]?.seen_at >= seenAt - PORTAL_PRESENCE_MS)) portalCountCache.delete(env.DB);
  } else {
    const result = await update.run();
    // Another request may have started computing the count while the write was in flight.
    if (result.meta.changes) portalCountCache.delete(env.DB);
  }
  await maintainPortalPresence(env, seenAt);
}
__name(touchPortalPresence, "touchPortalPresence");
var portalPresenceMaintenance = /* @__PURE__ */ new WeakMap();
var portalCountCache = /* @__PURE__ */ new WeakMap();
async function maintainPortalPresence(env, timestamp) {
  if ((portalPresenceMaintenance.get(env.DB) || 0) > timestamp) return;
  portalPresenceMaintenance.set(env.DB, timestamp + 5 * 60 * 1e3);
  try {
    await env.DB.prepare("DELETE FROM portal_presence WHERE seen_at < ?").bind(timestamp - 5 * 60 * 1e3).run();
  } catch (err) {
    portalPresenceMaintenance.delete(env.DB);
    throw err;
  }
}
__name(maintainPortalPresence, "maintainPortalPresence");
async function portalOnlineCount(env) {
  const timestamp = now();
  const cached = portalCountCache.get(env.DB);
  if (cached?.pending) return cached.pending;
  if (cached && cached.until > timestamp) return cached.value;
  const entry = {};
  const pending = (async () => {
    // Keep recent heartbeats first so SQLite only checks sessions that may be online.
    const row = await env.DB.prepare(`SELECT COUNT(*) AS count
    FROM portal_presence p
    CROSS JOIN sessions s ON s.token_hash = p.session_hash AND s.user_id = p.user_id
    CROSS JOIN users u ON u.id = p.user_id
    WHERE p.seen_at >= ?1 AND ${sessionWindow("s", "?2")} AND s.password_change_required = 0
      AND s.password_version = u.password_version AND u.temporary_password_expires_at IS NULL
      AND u.removal_batch IS NULL AND u.status = 'active' AND u.role IN ('vendor','procurement')`).bind(timestamp - PORTAL_PRESENCE_MS, timestamp).first();
    const value = Number(row?.count || 0);
    if (portalCountCache.get(env.DB) === entry) {
      portalCountCache.set(env.DB, { until: Math.min(timestamp + 1e4, nextLogout(timestamp)), value });
    }
    return value;
  })();
  entry.pending = pending;
  portalCountCache.set(env.DB, entry);
  try {
    return await pending;
  } catch (err) {
    if (portalCountCache.get(env.DB) === entry) portalCountCache.delete(env.DB);
    throw err;
  }
}
__name(portalOnlineCount, "portalOnlineCount");
function parseMetadata(body, fields, { partial = false, defaults = {} } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const metadata = {};
  for (const [key, [minimum, maximum = Infinity]] of Object.entries(fields)) {
    if (partial && !Object.hasOwn(body, key)) continue;
    const input = Object.hasOwn(body, key) ? body[key] : defaults[key];
    if (typeof input !== "string") return null;
    const value = input.trim();
    if (value.length < minimum || value.length > maximum) return null;
    metadata[key] = value;
  }
  return Object.keys(metadata).length ? metadata : null;
}
__name(parseMetadata, "parseMetadata");
function parseCookies(request) {
  const raw = request.headers.get("Cookie") || "";
  return Object.fromEntries(
    raw.split(";").map((part) => {
      const i = part.indexOf("=");
      if (i < 0) return ["", ""];
      const key = part.slice(0, i).trim();
      try {
        return [key, decodeURIComponent(part.slice(i + 1).trim())];
      } catch {
        return ["", ""];
      }
    }).filter(([k]) => k)
  );
}
__name(parseCookies, "parseCookies");
function cookieHeader(token, expiresAt, secure = true) {
  const maxAge = Math.max(0, Math.ceil((expiresAt - now()) / 1000));
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax;${secure ? " Secure;" : ""} Max-Age=${maxAge}`;
}
__name(cookieHeader, "cookieHeader");
function clearCookieHeader(secure = true) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax;${secure ? " Secure;" : ""} Max-Age=0`;
}
__name(clearCookieHeader, "clearCookieHeader");
function bytesToB64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
__name(bytesToB64, "bytesToB64");
function randomToken(length) {
  return bytesToB64(crypto.getRandomValues(new Uint8Array(length))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
__name(randomToken, "randomToken");
function b64ToBytes(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
__name(b64ToBytes, "b64ToBytes");
async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToB64(new Uint8Array(digest));
}
__name(sha256, "sha256");
async function passwordHash(password, saltB64) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: b64ToBytes(saltB64),
      iterations: 1e5,
      hash: "SHA-256"
    },
    key,
    256
  );
  return bytesToB64(new Uint8Array(bits));
}
__name(passwordHash, "passwordHash");
function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
__name(constantTimeEqual, "constantTimeEqual");
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}
__name(sameOrigin, "sameOrigin");
async function getSessionByHash(tokenHash, env, allowPasswordChange = false, touch = false) {
  const currentTime = now();
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.name, u.role, u.status, s.expires_at AS storedExpiry, s.created_at AS sessionCreatedAt,
            COALESCE(s.last_activity, s.created_at) AS lastActivity,
            s.password_version AS passwordVersion, s.password_change_required AS passwordChangeRequired
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?1 AND ${sessionWindow("s", "?2")} AND u.status = 'active'
       AND s.password_version = u.password_version
       AND ((s.password_change_required = 0 AND u.temporary_password_expires_at IS NULL) OR
            (?3 AND s.password_change_required = 1 AND u.role IN ('procurement','vendor')
             AND u.temporary_password_expires_at > ?2))`
  ).bind(tokenHash, currentTime, Number(allowPasswordChange)).first();
  if (!row) return null;
  if (touch) await env.DB.prepare(`UPDATE sessions SET last_activity = ?1 WHERE token_hash = ?2`).bind(currentTime, tokenHash).run();
  const { storedExpiry, sessionCreatedAt, lastActivity, passwordVersion, passwordChangeRequired, ...user } = row;
  const expiresAt = sessionDeadline(sessionCreatedAt, storedExpiry, lastActivity);
  if (expiresAt <= now()) return null;
  return {
    user,
    tokenHash,
    expiresAt,
    lastActivity,
    passwordVersion,
    passwordChangeRequired: Boolean(passwordChangeRequired),
    sessionExpiresAt: expiresAt
  };
}
__name(getSessionByHash, "getSessionByHash");
async function getSession(request, env, allowPasswordChange = false) {
  const token = parseCookies(request)[SESSION_COOKIE];
  return token ? getSessionByHash(await sha256(token), env, allowPasswordChange) : null;
}
__name(getSession, "getSession");
async function touchSession(request, env) {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await getSessionByHash(tokenHash, env, true);
  if (!session) return null;
  await env.DB.prepare(`UPDATE sessions SET last_activity = ? WHERE token_hash = ?`).bind(now(), tokenHash).run();
  return session;
}
__name(touchSession, "touchSession");
async function currentSocketTokens(sockets, env, procurementOnly) {
  const tokens = [];
  for (const socket of sockets) {
    try {
      const attachment = socket.deserializeAttachment();
      if (attachment?.tokenHash && (!procurementOnly || isProcurement({ role: attachment.role }))) {
        tokens.push(attachment.tokenHash);
      }
    } catch {
    }
  }
  if (!tokens.length) return /* @__PURE__ */ new Set();
  const { results } = await env.DB.prepare(
    `SELECT s.token_hash
     FROM json_each(?1) AS connected JOIN sessions s ON s.token_hash = connected.value
     JOIN users u ON u.id = s.user_id
     WHERE ${sessionWindow("s", "?2")} AND s.password_change_required = 0
       AND u.status = 'active' AND u.temporary_password_expires_at IS NULL
       AND s.password_version = u.password_version`
  ).bind(JSON.stringify([...new Set(tokens)]), now()).all();
  return new Set((results || []).map((row) => row.token_hash));
}
__name(currentSocketTokens, "currentSocketTokens");
async function getUser(request, env) {
  return (await getSession(request, env))?.user || null;
}
__name(getUser, "getUser");
async function requireUser(request, env) {
  const user = await getUser(request, env);
  return user || null;
}
__name(requireUser, "requireUser");
function isProcurement(user) {
  return !!user && (user.role === "procurement" || user.role === "admin");
}
__name(isProcurement, "isProcurement");
function procurementDisplayName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return name.length >= 3 && name.length <= 120 ? name : null;
}
__name(procurementDisplayName, "procurementDisplayName");
function auditStatement(env, actorId, eventType, targetId = null, projectId = null, reason = null) {
  return env.DB.prepare(
    `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(makeId("au"), actorId || "system", eventType, targetId, projectId, reason, now());
}
__name(auditStatement, "auditStatement");
async function audit(env, actorId, eventType, targetId, projectId, reason) {
  await auditStatement(env, actorId, eventType, targetId, projectId, reason).run();
}
__name(audit, "audit");
async function authRateLimit(request, env, kind, limit, windowMs) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const cutoff = now() - windowMs;
  const attempt = await env.DB.prepare(
    `INSERT INTO auth_attempts (id, ip, kind, created_at)
     SELECT ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM auth_attempts WHERE ip = ? AND kind = ? AND created_at > ?) < ?`
  ).bind(makeId("at"), ip, kind, now(), ip, kind, cutoff, limit).run();
  if (!attempt.meta.changes) return false;
  await maintainAuthAttempts(env);
  return true;
}
__name(authRateLimit, "authRateLimit");
var authAttemptMaintenance = /* @__PURE__ */ new WeakMap();
async function maintainAuthAttempts(env) {
  const timestamp = now();
  if ((authAttemptMaintenance.get(env.DB) || 0) > timestamp) return;
  authAttemptMaintenance.set(env.DB, timestamp + 5 * 60 * 1e3);
  try {
    await env.DB.prepare("DELETE FROM auth_attempts WHERE created_at < ?").bind(timestamp - 24 * 60 * 60 * 1e3).run();
  } catch (err) {
    authAttemptMaintenance.delete(env.DB);
    throw err;
  }
}
__name(maintainAuthAttempts, "maintainAuthAttempts");
async function prepareSession(userId, env, {
  passwordVersion = 0,
  verifiedHash = null,
  temporaryPasswordExpiry = null
} = {}) {
  const token = randomToken(32);
  const tokenHash = await sha256(token);
  const createdAt = now();
  const restricted = temporaryPasswordExpiry !== null;
  const cutoff = nextLogout(createdAt);
  const expiresAt = restricted ? Math.min(createdAt + PASSWORD_CHANGE_SESSION_TTL, temporaryPasswordExpiry, cutoff) : cutoff;
  const statement = env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_activity, password_version, password_change_required)
     SELECT ?1, id, ?2, ?3, ?2, password_version, ?4 FROM users
     WHERE id = ?5 AND status = 'active' AND password_version = ?6
       AND (?7 IS NULL OR password_hash = ?7)
       AND ((?4 = 0 AND temporary_password_expires_at IS NULL) OR
            (?4 = 1 AND role IN ('procurement','vendor') AND temporary_password_expires_at > ?2))`
  ).bind(tokenHash, createdAt, expiresAt, Number(restricted), userId, passwordVersion, verifiedHash);
  return { token, tokenHash, expiresAt, statement };
}
__name(prepareSession, "prepareSession");
async function createSession(userId, env) {
  const { token, expiresAt, statement } = await prepareSession(userId, env);
  await statement.run();
  return { token, expiresAt };
}
__name(createSession, "createSession");
function normalizePhone(value) {
  let phone = String(value || "").trim().replace(/[ ()-]/g, "");
  if (phone.startsWith("0")) phone = "+62" + phone.slice(1);
  else if (phone.startsWith("62")) phone = "+" + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : "";
}
function recoveryProfile(body) {
  const email = String(body?.email || "").trim().toLowerCase();
  const phone = normalizePhone(body?.phone);
  const pin = String(body?.pin || "");
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 && /^\+[1-9]\d{7,14}$/.test(phone) && /^\d{6}$/.test(pin) ? { email, phone, pin } : null;
}
__name(recoveryProfile, "recoveryProfile");
async function captchaError(request, env, body, purpose) {
  if (localChallengeEnabled(request, env)) {
    return await verifyLocalChallenge(env.DB, purpose, body) ? null : error("Jawaban salah atau verifikasi lokal kedaluwarsa. Jawab pertanyaan baru.");
  }
  if (!env.RECAPTCHA_SITE_KEY || !env.RECAPTCHA_SECRET_KEY) return error("Verifikasi keamanan belum tersedia.", 503);
  const token = body?.["g-recaptcha-response"];
  if (typeof token !== "string" || !token || token.length > 8192) return error("Selesaikan reCAPTCHA.");
  try {
    const response = await fetch("https://www.google.com/recaptcha/api/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.RECAPTCHA_SECRET_KEY, response: token }), signal: AbortSignal.timeout(8e3) });
    const result = await response.json();
    const age = Date.now() - Date.parse(result.challenge_ts);
    if (response.ok && result.success === true && age >= -5e3 && age <= 12e4 && result.hostname === new URL(request.url).hostname) return null;
    return error("Verifikasi reCAPTCHA gagal. Coba kembali.");
  } catch {
    return error("Verifikasi keamanan sementara tidak tersedia.", 503);
  }
}
__name(captchaError, "captchaError");
function passwordResetSessionRequired() {
  return json({
    error: "Sesi ganti password berakhir atau tidak tersedia. Masuk kembali dengan password sementara.",
    code: "PASSWORD_RESET_SESSION_REQUIRED"
  }, 401);
}
__name(passwordResetSessionRequired, "passwordResetSessionRequired");
async function needsSetup(env) {
  const row = await env.DB.prepare(`SELECT EXISTS(SELECT 1 FROM users WHERE role = 'admin') AS has_admin`).first();
  return !row?.has_admin;
}
__name(needsSetup, "needsSetup");
async function joinProject(env, projectId, user) {
  if (user.role !== "vendor") return null;
  const found = await env.DB.prepare(
    `SELECT id FROM participants WHERE project_id = ? AND user_id = ?`
  ).bind(projectId, user.id).first();
  if (found) return found;
  const id = makeId("pa");
  const project = await env.DB.prepare(
    `INSERT INTO participants (id, project_id, user_id, alias, joined_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (project_id, user_id) DO NOTHING
     RETURNING (SELECT is_hidden FROM projects WHERE id = participants.project_id) AS project_hidden`
  ).bind(id, projectId, user.id, id, now()).first();
  if (!project) return;
  await audit(env, user.id, "project_join", projectId, projectId);
  await notifyDirectory(env, { publicChange: !project.project_hidden });
}
__name(joinProject, "joinProject");
var TOPIC_ALIAS_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function generateTopicAlias() {
  while (true) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    if (bytes.some((byte) => byte >= 248)) continue;
    const alias = Array.from(bytes, (byte) => TOPIC_ALIAS_ALPHABET[byte % TOPIC_ALIAS_ALPHABET.length]).join("");
    if (/[A-Z]/.test(alias) && /[a-z]/.test(alias) && /[0-9]/.test(alias)) return alias;
  }
}
__name(generateTopicAlias, "generateTopicAlias");
async function ensureTopicAliases(env, topicId, userIds) {
  const aliases = /* @__PURE__ */ new Map();
  const lookup = /* @__PURE__ */ __name((ids2) => env.DB.prepare(
    `SELECT a.user_id, a.alias FROM json_each(?1) AS selected
     JOIN topic_vendor_aliases a ON a.user_id = selected.value AND a.topic_id = ?2`
  ).bind(JSON.stringify(ids2), topicId), "lookup");
  const ids = [...new Set(userIds)];
  if (!ids.length) return aliases;
  const existing = await lookup(ids).all();
  for (const { user_id, alias } of existing.results || []) aliases.set(user_id, alias);
  let missing2 = ids.filter((userId) => !aliases.has(userId));
  for (let attempt = 0; missing2.length && attempt < 8; attempt++) {
    const values = JSON.stringify(missing2.map((userId) => [userId, generateTopicAlias()]));
    const [, assigned] = await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO topic_vendor_aliases (topic_id, user_id, alias)
         SELECT t.id, u.id, json_extract(candidate.value, '$[1]')
         FROM topics t JOIN json_each(?1) AS candidate
         JOIN users u ON u.id = json_extract(candidate.value, '$[0]') AND u.role = 'vendor'
         WHERE t.id = ?2 AND t.deleted_at IS NULL`
      ).bind(values, topicId),
      lookup(missing2)
    ]);
    for (const { user_id, alias } of assigned.results || []) aliases.set(user_id, alias);
    missing2 = missing2.filter((userId) => !aliases.has(userId));
    if (missing2.length && !await getTopicContext(env, topicId)) return aliases;
  }
  if (missing2.length) throw new Error("Tidak dapat membuat kode vendor untuk topik.");
  return aliases;
}
__name(ensureTopicAliases, "ensureTopicAliases");
async function getTopicContext(env, topicId) {
  return env.DB.prepare(
    `SELECT t.id AS topic_id, t.title AS topic_title, t.status AS topic_status,
            t.is_hidden AS topic_hidden, p.is_hidden AS project_hidden, t.reference_url,
            tp.topic_id IS NOT NULL AS is_private,
            p.id AS project_id, p.name AS project_name, p.status AS project_status
     FROM topics t JOIN projects p ON p.id = t.project_id
     LEFT JOIN topic_passwords tp ON tp.topic_id = t.id
     WHERE t.id = ? AND t.deleted_at IS NULL`
  ).bind(topicId).first();
}
__name(getTopicContext, "getTopicContext");
async function hydrateTimelineTopicLinks(env, updates) {
  if (!Array.isArray(updates)) return updates;
  const topicIds = [...new Set(updates.map((update) => typeof update?.topicId === "string" ? update.topicId.trim() : "").filter(Boolean))];
  if (!topicIds.length) {
    return updates.map((update) => ({ ...update, topicId: null, topicProjectId: null }));
  }
  const { results } = await env.DB.prepare(
    `SELECT t.id, t.project_id
     FROM topics t
     WHERE t.deleted_at IS NULL AND t.id IN (SELECT value FROM json_each(?))`
  ).bind(JSON.stringify(topicIds)).all();
  const topics = new Map((results || []).map((topic) => [topic.id, topic]));
  return updates.map((update) => {
    const topicId = typeof update?.topicId === "string" ? update.topicId.trim() : "";
    const topic = topics.get(topicId);
    return {
      ...update,
      topicId: topic ? topic.id : null,
      topicProjectId: topic ? topic.project_id : null
    };
  });
}
__name(hydrateTimelineTopicLinks, "hydrateTimelineTopicLinks");
function parseReferenceUrl(value) {
  if (value === null) return null;
  if (typeof value !== "string") return void 0;
  const url = value.trim();
  if (url.length > 2048 || !/^https:\/\//i.test(url) || /[\u0000-\u001f\u007f]/.test(url)) return void 0;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password || parsed.href.length > 2048) return void 0;
    return parsed.href;
  } catch {
    return void 0;
  }
}
__name(parseReferenceUrl, "parseReferenceUrl");
async function topicAccessError(env, context, session) {
  if (context && isProcurement(session.user)) return null;
  if (!context || context.topic_hidden || context.project_hidden) return error("Topik tidak ditemukan.", 404);
  if (session.user.role !== "vendor" || context.project_status !== "open") {
    return error("Project ditutup atau akses tidak tersedia.", 403);
  }
  if (!context.is_private) return null;
  const unlocked = await env.DB.prepare(
    `SELECT 1 FROM topic_unlocks
     WHERE session_token_hash = ? AND topic_id = ?`
  ).bind(session.tokenHash, context.topic_id).first();
  return unlocked ? null : json({
    error: "Masukkan password untuk membuka topik privat.",
    code: "TOPIC_LOCKED"
  }, 403);
}
__name(topicAccessError, "topicAccessError");
function decodeTopicPasswordKey(value) {
  try {
    const bytes = b64ToBytes(String(value || "").trim().replaceAll("-", "+").replaceAll("_", "/"));
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}
__name(decodeTopicPasswordKey, "decodeTopicPasswordKey");
async function topicPasswordKeys(env) {
  const keyBytes = decodeTopicPasswordKey(env.TOPIC_PASSWORD_KEY);
  if (!keyBytes) return null;
  const rootKey = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const encoder2 = new TextEncoder();
  const [encryptionBytes, digestBytes] = await Promise.all([
    crypto.subtle.sign("HMAC", rootKey, encoder2.encode("vendor-portal/topic-password/encryption/v1")),
    crypto.subtle.sign("HMAC", rootKey, encoder2.encode("vendor-portal/topic-password/digest/v1"))
  ]);
  const [encryption, digest] = await Promise.all([
    crypto.subtle.importKey("raw", encryptionBytes, "AES-GCM", false, ["encrypt", "decrypt"]),
    crypto.subtle.importKey("raw", digestBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  ]);
  return { encryption, digest };
}
__name(topicPasswordKeys, "topicPasswordKeys");
async function topicPasswordDigest(key, password) {
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(password));
  return bytesToB64(new Uint8Array(digest));
}
__name(topicPasswordDigest, "topicPasswordDigest");
function generateTopicPassword() {
  return bytesToB64(crypto.getRandomValues(new Uint8Array(12))).replaceAll("+", "-").replaceAll("/", "_");
}
__name(generateTopicPassword, "generateTopicPassword");
async function encryptTopicPassword(keys, topicId, password) {
  const encoder2 = new TextEncoder();
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const [digest, ciphertext] = await Promise.all([
    topicPasswordDigest(keys.digest, password),
    crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: encoder2.encode(topicId) },
      keys.encryption,
      encoder2.encode(password)
    )
  ]);
  return { digest, ciphertext: bytesToB64(new Uint8Array(ciphertext)), nonce: bytesToB64(nonce) };
}
__name(encryptTopicPassword, "encryptTopicPassword");
async function savePrivateTopic(env, topicId, topicStatement, manualPassword) {
  const keys = await topicPasswordKeys(env);
  if (!keys) return error("Password topik belum dikonfigurasi.", 503);
  for (let attempt = 0; attempt < 4; attempt++) {
    const password = manualPassword || generateTopicPassword();
    const { digest, ciphertext, nonce } = await encryptTopicPassword(keys, topicId, password);
    try {
      await env.DB.batch([
        topicStatement,
        env.DB.prepare(
          `INSERT INTO topic_passwords (topic_id, password_digest, encrypted_password, nonce)
           VALUES (?, ?, ?, ?)`
        ).bind(topicId, digest, ciphertext, nonce)
      ]);
      return null;
    } catch (err) {
      const duplicate = await env.DB.prepare(
        `SELECT 1 FROM topic_passwords WHERE password_digest = ?`
      ).bind(digest).first();
      if (!duplicate) throw err;
      if (manualPassword) return error("Password sudah digunakan oleh topik lain.", 409);
    }
  }
  return error("Gagal membuat password unik. Coba kembali.", 503);
}
__name(savePrivateTopic, "savePrivateTopic");
async function rotateTopicPassword(env, topicId, oldDigest, keys, actorId, projectId) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const password = generateTopicPassword();
    const { digest, ciphertext, nonce } = await encryptTopicPassword(keys, topicId, password);
    if (digest === oldDigest) continue;
    try {
      const [updated, revoked] = await env.DB.batch([
        env.DB.prepare(
          `UPDATE topic_passwords SET password_digest = ?, encrypted_password = ?, nonce = ?
           WHERE topic_id = ? AND password_digest = ?
             AND EXISTS (SELECT 1 FROM topics WHERE id = topic_passwords.topic_id AND deleted_at IS NULL)`
        ).bind(digest, ciphertext, nonce, topicId, oldDigest),
        env.DB.prepare(
          `DELETE FROM topic_unlocks WHERE topic_id = ?
           AND EXISTS (SELECT 1 FROM topic_passwords WHERE topic_id = ? AND nonce = ?)
           RETURNING session_token_hash`
        ).bind(topicId, topicId, nonce),
        env.DB.prepare(
          `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
           SELECT ?, ?, 'topic_password_rotate', ?, ?, ?
           WHERE EXISTS (SELECT 1 FROM topic_passwords WHERE topic_id = ? AND nonce = ?)`
        ).bind(makeId("a"), actorId, topicId, projectId, now(), topicId, nonce)
      ]);
      if (!updated.meta.changes) {
        if (!await getTopicContext(env, topicId)) return error("Topik tidak ditemukan.", 404);
        return error("Password sudah diperbarui. Muat ulang dan coba kembali.", 409);
      }
      await revokeConnections(env, { type: "revoke_topic_access" }, [topicId]);
      const sessions = (revoked.results || []).map((row) => row.session_token_hash);
      if (sessions.length) await notifyDirectory(env, { sessions });
      return json({ password });
    } catch (err) {
      const duplicate = await env.DB.prepare(
        `SELECT 1 FROM topic_passwords WHERE password_digest = ?`
      ).bind(digest).first();
      if (!duplicate) throw err;
    }
  }
  return error("Gagal membuat password unik. Coba kembali.", 503);
}
__name(rotateTopicPassword, "rotateTopicPassword");
async function broadcast(env, roomName, event, topicId = roomName) {
  const id = env.CHAT_ROOMS.idFromName(roomName);
  const stub = env.CHAT_ROOMS.get(id);
  const headers = { "content-type": "application/json" };
  if (topicId) headers["x-vdp-topic-id"] = topicId;
  await stub.fetch("https://chat-room.internal/broadcast", {
    method: "POST",
    headers,
    body: JSON.stringify(event)
  });
}
__name(broadcast, "broadcast");
async function notifyTopic(env, topicId, event) {
  try {
    await broadcast(env, topicId, event);
  } catch (error2) {
    console.error("Failed to notify chat room", error2);
  }
}
__name(notifyTopic, "notifyTopic");
async function notifyDirectory(env, change = {}) {
  try {
    const room = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(DIRECTORY_ROOM));
    const response = await room.fetch("https://chat-room.internal/directory-change", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(change)
    });
    if (!response.ok) console.error("Directory notification rejected:", response.status);
  } catch (error2) {
    console.error("Failed to notify directory", error2);
  }
}
__name(notifyDirectory, "notifyDirectory");
function topicIsListed(context) {
  return Boolean(context && !context.topic_hidden && !context.project_hidden);
}
__name(topicIsListed, "topicIsListed");
async function notifyDirectoryActivity(env, topicId) {
  try {
    const context = await getTopicContext(env, topicId);
    if (!context) return;
    if (!topicIsListed(context)) {
      await notifyDirectory(env);
    } else if (context.is_private) {
      await notifyDirectory(env, { unlockedTopicId: context.project_status === "open" ? topicId : null });
    } else {
      await notifyDirectory(env, { publicChange: true });
    }
  } catch (error2) {
    console.error("Failed to determine directory visibility", error2);
  }
}
__name(notifyDirectoryActivity, "notifyDirectoryActivity");
async function notifyTopicMessage(env, { topicId, messageId }) {
  const room = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(DIRECTORY_ROOM));
  const sound = room.fetch("https://chat-room.internal/directory-topic-notification", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ topicId, messageId })
  }).then((response) => {
    if (!response.ok) throw new Error(`Topic notification signal failed (${response.status}).`);
  }).catch(() => console.warn("Topic notification signal unavailable."));
  const push = pushConfigured(env) ? scheduleTopicPush(env.CHAT_ROOMS, messageId).catch(() => console.warn("Topic push scheduling unavailable.")) : null;
  await Promise.all([sound, push]);
}
__name(notifyTopicMessage, "notifyTopicMessage");
async function notificationSessionReplacement(request, env, replacementHash) {
  const previousToken = parseCookies(request)[SESSION_COOKIE];
  return previousToken ? detachTopicNotifications(env, await sha256(previousToken), replacementHash) : [];
}
__name(notificationSessionReplacement, "notificationSessionReplacement");
async function connectDirectory(request, env, url) {
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return error("WebSocket upgrade required.", 426);
  }
  const session = await getSession(request, env);
  if (url.searchParams.get("staff") === "1" && !isProcurement(session?.user)) {
    return error("Akses Procurement diperlukan.", 403);
  }
  const forwarded = new Request("https://chat-room.internal/directory-connect", request);
  const headers = forwarded.headers;
  headers.delete("Cookie");
  headers.set("x-vdp-directory-token", session?.tokenHash || "");
  headers.set("x-vdp-directory-expires", String(session?.expiresAt || 0));
  headers.set("x-vdp-directory-user", session?.user.id || "");
  headers.set("x-vdp-directory-role", session?.user.role || "");
  const clientIp = request.headers.get("CF-Connecting-IP") || "";
  headers.set("x-vdp-directory-client", /^[0-9a-f:.]{3,45}$/i.test(clientIp) ? await sha256(clientIp) : "");
  return env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(DIRECTORY_ROOM)).fetch(forwarded);
}
__name(connectDirectory, "connectDirectory");
async function revokeConnections(env, event, topicIds) {
  const targets = topicIds ?? (await env.DB.prepare(
    `SELECT id FROM topics WHERE deleted_at IS NULL`
  ).all()).results.map(({ id }) => id);
  for (const topicId of targets) {
    await notifyTopic(env, topicId, event);
  }
}
__name(revokeConnections, "revokeConnections");
async function revokeUserConnections(env, users) {
  const userIds = Array.isArray(users) ? users : [users];
  await revokeConnections(env, { type: "revoke_users", userIds });
}
__name(revokeUserConnections, "revokeUserConnections");
function projectMetadata(project, unreadCount = 0) {
  return {
    ...project,
    is_hidden: Boolean(project.is_hidden),
    is_pinned: project.pinned_at != null,
    unread_count: unreadCount
  };
}
__name(projectMetadata, "projectMetadata");
async function listProjects(env, staff = false, unreadByProject = /* @__PURE__ */ new Map()) {
  const topicFilter = staff ? "" : "AND t.is_hidden = 0";
  const messageTopicFilter = staff ? "" : "AND t.is_hidden = 0 AND NOT EXISTS (SELECT 1 FROM topic_passwords tp WHERE tp.topic_id = t.id)";
  const result = await env.DB.prepare(
    `WITH project_messages AS (
       SELECT t.project_id, SUM(ms.message_count) AS message_count, MAX(ms.last_message_at) AS last_activity
       FROM topics t JOIN topic_message_stats ms ON ms.topic_id = t.id
       WHERE t.deleted_at IS NULL ${messageTopicFilter} GROUP BY t.project_id
     )
     SELECT p.id, p.name, p.description, p.category, p.period, p.status, p.created_at, p.is_hidden, p.pinned_at,
       (SELECT COUNT(*) FROM topics t WHERE t.project_id = p.id AND t.deleted_at IS NULL ${topicFilter}) AS topic_count,
       (SELECT COUNT(*) FROM participants pa JOIN users u ON u.id = pa.user_id
        WHERE pa.project_id = p.id AND u.role = 'vendor') AS vendor_count,
       COALESCE(pm.message_count, 0) AS message_count,
       COALESCE(pm.last_activity, p.created_at) AS last_activity
     FROM projects p LEFT JOIN project_messages pm ON pm.project_id = p.id
     WHERE ? OR p.is_hidden = 0 ORDER BY p.pinned_at DESC, p.created_at DESC, p.id`
  ).bind(Number(staff)).all();
  return (result.results || []).map((project) => projectMetadata(project, unreadByProject.get(project.id)));
}
__name(listProjects, "listProjects");
async function getProject(env, projectId, staff = false) {
  const messageTopicFilter = staff ? "" : "AND t.is_hidden = 0 AND NOT EXISTS (SELECT 1 FROM topic_passwords tp WHERE tp.topic_id = t.id)";
  const project = await env.DB.prepare(
    `SELECT p.id, p.name, p.description, p.category, p.period, p.status, p.created_at, p.is_hidden, p.pinned_at,
       (SELECT COUNT(*) FROM participants pa WHERE pa.project_id = p.id) AS participant_count,
       (SELECT COALESCE(SUM(ms.message_count), 0) FROM topics t JOIN topic_message_stats ms ON ms.topic_id = t.id
        WHERE t.project_id = p.id AND t.deleted_at IS NULL ${messageTopicFilter}) AS message_count
     FROM projects p WHERE p.id = ? AND (? OR p.is_hidden = 0)`
  ).bind(projectId, Number(staff)).first();
  return project && projectMetadata(project);
}
__name(getProject, "getProject");
async function deleteProjectAndMoveTopics(env, sourceId, actorId, reason) {
  const logId = makeId("au");
  const destinationId = "(SELECT project_id FROM audit_logs WHERE id = ?2)";
  const [source, auditResult, moved, , removed, target] = await env.DB.batch([
    env.DB.prepare("SELECT id FROM projects WHERE id = ?").bind(sourceId),
    env.DB.prepare(
      `WITH source AS (SELECT * FROM projects WHERE id = ?1),
       target AS (
         SELECT p.id FROM projects p, source s WHERE p.id <> s.id
         AND (NOT EXISTS (SELECT 1 FROM files WHERE project_id = s.id AND topic_id IS NULL AND message_id IS NULL)
              OR ((s.is_hidden = 0 OR p.is_hidden = 1)
                  AND (s.status = 'open' OR p.status = 'closed' OR p.is_hidden = 1)))
         ORDER BY p.last_opened_at ASC, p.created_at ASC, p.id ASC LIMIT 1
       )
       INSERT INTO audit_logs(id, actor_id, event_type, target_id, project_id, reason, created_at)
       SELECT ?2, ?3, 'project_delete', s.id, t.id, ?4, ?5 FROM source s LEFT JOIN target t ON 1
       WHERE t.id IS NOT NULL OR
         (NOT EXISTS (SELECT 1 FROM topics WHERE project_id = s.id)
          AND NOT EXISTS (SELECT 1 FROM files WHERE project_id = s.id))`
    ).bind(sourceId, logId, actorId, reason, now()),
    env.DB.prepare(
      `UPDATE topics SET project_id = ${destinationId},
         is_hidden = CASE WHEN EXISTS (
           SELECT 1 FROM projects src, projects dest WHERE src.id = ?1 AND dest.id = ${destinationId}
           AND dest.is_hidden = 0 AND (src.is_hidden = 1 OR (src.status = 'closed' AND dest.status = 'open'))
         ) THEN 1 ELSE is_hidden END
       WHERE project_id = ?1 AND ${destinationId} IS NOT NULL RETURNING id, deleted_at`
    ).bind(sourceId, logId),
    // Topic-associated files follow their topic through the transfer trigger.
    env.DB.prepare(
      `UPDATE files SET project_id = ${destinationId} WHERE project_id = ?1
       AND topic_id IS NULL AND message_id IS NULL AND ${destinationId} IS NOT NULL`
    ).bind(sourceId, logId),
    env.DB.prepare(
      "DELETE FROM projects WHERE id = ?1 AND EXISTS (SELECT 1 FROM audit_logs WHERE id = ?2) RETURNING is_hidden"
    ).bind(sourceId, logId),
    env.DB.prepare("SELECT p.id, p.name FROM projects p JOIN audit_logs a ON p.id = a.project_id WHERE a.id = ?").bind(logId)
  ]);
  if (!auditResult.meta.changes) {
    if (!source.results.length) {
      return error("Project tidak ditemukan.", 404);
    }
    return error("Project masih memiliki konten. Sediakan project tujuan yang dapat menampung konten tersebut sebelum menghapusnya.", 409);
  }
  const topicIds = moved.results.filter((row) => row.deleted_at === null).map((row) => row.id);
  const destination = target.results[0] || null;
  await notifyDirectory(env, { publicChange: true });
  for (const id of topicIds) {
    await notifyTopic(env, id, { type: "topic_moved" });
  }
  return json({ ok: Boolean(removed.results.length), movedTopics: topicIds.length, destination: topicIds.length ? destination : null });
}
__name(deleteProjectAndMoveTopics, "deleteProjectAndMoveTopics");
async function listTopics(env, projectId, session, unreadByTopic = /* @__PURE__ */ new Map()) {
  const staff = isProcurement(session?.user);
  const result = await env.DB.prepare(
    `SELECT t.id, t.project_id, t.title, t.description, t.status, t.created_at, t.sort_order, t.is_hidden, t.pinned_at, t.is_priority,
       tp.topic_id IS NOT NULL AS is_private,
       CASE WHEN tp.topic_id IS NULL OR ? OR tu.topic_id IS NOT NULL
         THEN COALESCE(ms.message_count, 0)
       END AS message_count,
       CASE WHEN tp.topic_id IS NULL OR ? OR tu.topic_id IS NOT NULL
         THEN COALESCE(ms.last_message_at, t.created_at)
       END AS last_activity
     FROM topics t JOIN projects p ON p.id = t.project_id
     LEFT JOIN topic_message_stats ms ON ms.topic_id = t.id
     LEFT JOIN topic_passwords tp ON tp.topic_id = t.id
     LEFT JOIN topic_unlocks tu ON tu.topic_id = tp.topic_id AND tu.session_token_hash = ?
     WHERE t.project_id = ? AND t.deleted_at IS NULL AND (? OR (t.is_hidden = 0 AND p.is_hidden = 0))
     ORDER BY t.pinned_at DESC, t.sort_order, t.created_at, t.id`
  ).bind(Number(staff), Number(staff), session?.tokenHash || null, projectId, Number(staff)).all();
  return (result.results || []).map((topic) => ({
    ...topic,
    is_private: Boolean(topic.is_private),
    is_hidden: Boolean(topic.is_hidden),
    is_pinned: topic.pinned_at != null,
    is_priority: Boolean(topic.is_priority),
    unread_count: unreadByTopic.get(topic.id) || 0
  }));
}
__name(listTopics, "listTopics");
async function countUnreadMessages(env, session, { projectId = null, topicId = null } = {}) {
  const byProject = /* @__PURE__ */ new Map();
  const byTopic = /* @__PURE__ */ new Map();
  let totalUnread = 0;
  if (!session) return { byProject, byTopic, totalUnread };
  const staff = isProcurement(session.user);
  const params = staff ? [session.user.id] : [session.user.id, session.tokenHash];
  const scope = [];
  if (projectId !== null) {
    params.push(projectId);
    scope.push(`AND t.project_id = ?${params.length}`);
  }
  if (topicId !== null) {
    params.push(topicId);
    scope.push(`AND t.id = ?${params.length}`);
  }
  const { results } = await env.DB.prepare(
    `SELECT t.id AS topic_id, t.project_id,
       (SELECT COUNT(*) FROM messages m
        WHERE m.topic_id = t.id AND m.unread_eligible = 1 AND m.visibility = 'visible'
          AND m.sender_id <> ?1 AND m.created_at >= (SELECT created_at FROM users WHERE id = ?1)
          AND NOT EXISTS (SELECT 1 FROM message_reads r WHERE r.user_id = ?1 AND r.message_id = m.id)
       ) AS unread_count
     FROM topics t ${staff ? "" : "JOIN projects p ON p.id = t.project_id"}
     WHERE t.deleted_at IS NULL ${scope.join(" ")}
       ${staff ? "" : `AND p.status = 'open' AND p.is_hidden = 0 AND t.is_hidden = 0
         AND (NOT EXISTS (SELECT 1 FROM topic_passwords tp WHERE tp.topic_id = t.id)
              OR EXISTS (SELECT 1 FROM topic_unlocks tu WHERE tu.topic_id = t.id AND tu.session_token_hash = ?2))`}`
  ).bind(...params).all();
  for (const { project_id, topic_id, unread_count } of results || []) {
    if (!unread_count) continue;
    byTopic.set(topic_id, unread_count);
    byProject.set(project_id, (byProject.get(project_id) || 0) + unread_count);
    totalUnread += unread_count;
  }
  return { byProject, byTopic, totalUnread };
}
__name(countUnreadMessages, "countUnreadMessages");
var MESSAGE_PAGE_SIZE = 500;
async function filesForMessages(env, rows, user) {
  const filesByMessage = new Map(rows.map(({ id }) => [id, []]));
  if (!rows.length) return filesByMessage;
  const { results } = await env.DB.prepare(
    `SELECT f.message_id, f.id, f.name, f.mime, f.size, f.access, f.created_at
     FROM json_each(?) AS selected JOIN files f ON f.message_id = selected.value
     WHERE ? OR f.access = 'shared' OR f.owner_id = ?
     ORDER BY f.created_at`
  ).bind(JSON.stringify(rows.map(({ id }) => id)), Number(isProcurement(user)), user.id).all();
  for (const { message_id, ...file } of results || []) filesByMessage.get(message_id).push(file);
  return filesByMessage;
}
__name(filesForMessages, "filesForMessages");
async function formatMessages(env, context, user, { before = [], after = [], includeIds = [], messageId = null, includeReaderAlias = false } = {}) {
  const staff = isProcurement(user);
  const where = user.role === "admin" ? "" : " AND m.visibility = 'visible'";
  const [beforeTime = null, beforeId = null] = before;
  const [afterTime = null, afterId = null] = after;
  const includeChanged = after.length && includeIds.length;
  const incrementalSelection = includeChanged ? `WITH new_messages AS (
      SELECT m.* FROM messages m WHERE m.topic_id = ?2 ${where}
        AND (m.created_at, m.id) > (?7, ?8)
      ORDER BY m.created_at, m.id LIMIT ?6
    ), selected_messages AS (
      SELECT * FROM new_messages
      UNION
      SELECT m.* FROM json_each(?9) AS selected CROSS JOIN messages m ON m.id = selected.value
      WHERE m.topic_id = ?2 ${where}
    )` : "";
  const { results } = await env.DB.prepare(
    `${incrementalSelection}
     SELECT m.id, m.body, m.reply_to, m.visibility, m.mod_reason, m.created_at,
            u.id AS sender_id, u.name AS sender_name, u.role AS sender_role,
            va.alias AS sender_alias,
            m.unread_eligible = 1 AND m.visibility = 'visible' AND m.sender_id <> reader.id
              AND m.created_at >= reader.created_at AND r.message_id IS NULL AS is_unread
     FROM ${includeChanged ? "selected_messages" : "messages"} m
     JOIN users u ON u.id = m.sender_id
     JOIN topics t ON t.id = m.topic_id AND t.deleted_at IS NULL
     JOIN users reader ON reader.id = ?1
     LEFT JOIN message_reads r ON r.user_id = reader.id AND r.message_id = m.id
     LEFT JOIN topic_vendor_aliases va ON va.topic_id = m.topic_id AND va.user_id = m.sender_id
     WHERE m.topic_id = ?2 ${where}
       ${after.length && !includeChanged ? "AND (m.created_at, m.id) > (?7, ?8)" : ""}
       ${before.length ? "AND (m.created_at, m.id) < (?3, ?4)" : ""}
       ${messageId ? "AND m.id = ?5" : ""}
     ORDER BY m.created_at ${after.length ? "ASC" : "DESC"}, m.id ${after.length ? "ASC" : "DESC"} LIMIT ?6`
  ).bind(
    user.id,
    context.topic_id,
    beforeTime,
    beforeId,
    messageId,
    MESSAGE_PAGE_SIZE + 1,
    ...after.length ? [afterTime, afterId] : [],
    ...includeChanged ? [JSON.stringify(includeIds)] : []
  ).all();
  const rows = (results || []).slice(0, MESSAGE_PAGE_SIZE);
  if (!after.length) rows.reverse();
  const olderBefore = !after.length && results?.length > MESSAGE_PAGE_SIZE ? JSON.stringify([rows[0].created_at, rows[0].id]) : null;
  const last = rows.at(-1);
  const advancesCursor = last && (!after.length || last.created_at > afterTime || last.created_at === afterTime && last.id > afterId);
  const unread = rows.filter((row) => row.is_unread).map((row) => row.id);
  const missingVendorIds = rows.filter((row) => row.sender_role === "vendor" && !row.sender_alias).map((row) => row.sender_id);
  const readerIsVendor = includeReaderAlias && user.role === "vendor";
  if (readerIsVendor) missingVendorIds.push(user.id);
  const [files, aliases] = await Promise.all([
    filesForMessages(env, rows, user),
    ensureTopicAliases(env, context.topic_id, missingVendorIds)
  ]);
  const messages = rows.map((row) => {
    const vendor = row.sender_role === "vendor";
    const message = {
      id: row.id,
      body: row.body,
      replyTo: row.reply_to,
      visibility: row.visibility,
      modReason: user.role === "admin" ? row.mod_reason : null,
      createdAt: row.created_at,
      senderLabel: vendor ? row.sender_alias || aliases.get(row.sender_id) : row.sender_name,
      senderRole: vendor ? "vendor" : "procurement",
      isMine: row.sender_id === user.id,
      files: files.get(row.id)
    };
    if (staff) message.senderCompany = vendor ? row.sender_name : null;
    return message;
  });
  return {
    messages,
    older_before: olderBefore,
    next_cursor: advancesCursor ? JSON.stringify([last.created_at, last.id]) : after.length ? JSON.stringify(after) : null,
    has_more: Boolean(after.length && results?.length > MESSAGE_PAGE_SIZE),
    read_cursor: unread.length ? JSON.stringify(unread) : null,
    readerAlias: readerIsVendor ? aliases.get(user.id) || null : null
  };
}
__name(formatMessages, "formatMessages");
async function handleFileDownload(env, session, fileId) {
  const user = session.user;
  if (!env.FILES) return error("Penyimpanan lampiran belum diaktifkan. Chat teks tetap tersedia.", 503);
  const file = await env.DB.prepare(
    `SELECT f.*, m.visibility AS message_visibility, p.status AS project_status, p.is_hidden AS project_hidden,
            t.id AS effective_topic_id, t.is_hidden AS topic_hidden,
            t.deleted_at AS topic_deleted_at, tp.topic_id AS protected_topic_id
     FROM files f JOIN projects p ON p.id = f.project_id
     LEFT JOIN messages m ON m.id = f.message_id
     LEFT JOIN topics t ON t.id = COALESCE(f.topic_id, m.topic_id)
     LEFT JOIN topic_passwords tp ON tp.topic_id = t.id
     WHERE f.id = ?`
  ).bind(fileId).first();
  if (!file || file.message_visibility && file.message_visibility !== "visible" && user.role !== "admin" || file.topic_deleted_at !== null) return error("File tidak ditemukan.", 404);
  if (!isProcurement(user)) {
    if (file.project_hidden || file.topic_hidden) return error("File tidak ditemukan.", 404);
    if (user.role !== "vendor" || file.project_status !== "open") return error("Akses file ditolak.", 403);
    if (file.access !== "shared" && file.owner_id !== user.id) return error("File ini bersifat privat.", 403);
    if (file.protected_topic_id) {
      const accessError = await topicAccessError(env, {
        topic_id: file.protected_topic_id,
        project_status: file.project_status,
        is_private: true
      }, session);
      if (accessError) return accessError;
    }
  }
  const object = await env.FILES.get(file.object_key);
  if (!object || file.effective_topic_id && !await getTopicContext(env, file.effective_topic_id)) {
    return error("File tidak ditemukan.", 404);
  }
  const originalName = String(file.name).replace(/[\r\n]/g, "_");
  const safeName = originalName.replace(/[^\x20-\x7E"]/g, "_").replace(/"/g, "_");
  const encodedName = encodeURIComponent(originalName);
  return new Response(object.body, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(file.size),
      "content-disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
__name(handleFileDownload, "handleFileDownload");
function allowedUpload(file) {
  const name = String(file?.name || "").toLowerCase();
  return /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|csv|txt|md|jpg|jpeg|png|zip)$/i.test(name);
}
__name(allowedUpload, "allowedUpload");
async function uploadR2File(env, file, projectId, topicId, messageId, owner, access, originalFileId = null) {
  const id = makeId("f");
  const objectKey = `${projectId}/${topicId || "project"}/${id}`;
  const cleanName = String(file.name || "attachment").replace(/[\/\\\r\n]/g, "_").slice(0, 180);
  await env.FILES.put(objectKey, file.stream(), {
    httpMetadata: { contentType: file.type || "application/octet-stream" },
    customMetadata: { originalName: cleanName }
  });
  try {
    const inserted = await env.DB.prepare(
      `INSERT INTO files
       (id, project_id, topic_id, message_id, owner_id, name, mime, size, object_key, access, original_file_id, created_at)
       SELECT ?1, CASE WHEN ?3 IS NULL THEN ?2 ELSE (SELECT project_id FROM topics WHERE id = ?3) END,
              ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12
       WHERE ?3 IS NULL OR EXISTS (SELECT 1 FROM topics WHERE id = ?3 AND deleted_at IS NULL)`
    ).bind(
      id,
      projectId,
      topicId,
      messageId,
      owner.id,
      cleanName,
      file.type || "application/octet-stream",
      file.size,
      objectKey,
      access,
      originalFileId,
      now()
    ).run();
    if (!inserted.meta.changes) {
      await env.FILES.delete(objectKey);
      return null;
    }
  } catch (err) {
    await env.FILES.delete(objectKey);
    throw err;
  }
  return {
    id,
    name: cleanName,
    mime: file.type || "application/octet-stream",
    size: file.size,
    access,
    createdAt: now()
  };
}
__name(uploadR2File, "uploadR2File");
async function categoryRows(env, includeInactive = false) {
  const result = await env.DB.prepare(
    "SELECT c.id, c.name, c.is_active, c.sort_order, COUNT(p.id) AS usage_count FROM categories c LEFT JOIN projects p ON p.category = c.name WHERE (? = 1 OR c.is_active = 1) GROUP BY c.id ORDER BY c.sort_order, c.name COLLATE NOCASE"
  ).bind(includeInactive ? 1 : 0).all();
  return result.results || [];
}
__name(categoryRows, "categoryRows");
var supportAwaitingReply = `(SELECT stats.last_sender_role FROM support_thread_stats stats
  WHERE stats.vendor_id = c.vendor_id) = 'vendor'`;
function latestSupportConversationFor(vendorColumn) {
  return `(SELECT previous.id FROM support_conversations previous
  WHERE previous.vendor_id = ${vendorColumn}
  ORDER BY (previous.status <> 'closed') DESC,
           COALESCE(previous.last_message_at, previous.created_at) DESC, previous.rowid DESC LIMIT 1)`;
}
__name(latestSupportConversationFor, "latestSupportConversationFor");
var latestSupportConversation = latestSupportConversationFor("c.vendor_id");
var supportOfflineReplyAllowed = `c.status = 'closed' AND c.id = ${latestSupportConversation}
  AND ${supportAwaitingReply}`;
var supportVendorSessionFilter = `vs.user_id = c.vendor_id AND ${sessionWindow("vs", "?1")}
  AND vs.password_change_required = 0 AND vs.password_version = vu.password_version
  AND vu.temporary_password_expires_at IS NULL AND vu.status = 'active' AND vu.removal_batch IS NULL AND vu.role = 'vendor'`;
var supportVendorSessionActive = `EXISTS (
  SELECT 1 FROM sessions vs JOIN users vu ON vu.id = vs.user_id WHERE ${supportVendorSessionFilter}
)`;
var supportVendorSessionToken = `(SELECT vs.token_hash FROM sessions vs JOIN users vu ON vu.id = vs.user_id
  WHERE ${supportVendorSessionFilter} ORDER BY COALESCE(vs.last_activity, vs.created_at) DESC LIMIT 1)`;
async function getSupportConversation(env, conversationId, includeVendorContact = false) {
  const row = await env.DB.prepare(
    `SELECT c.id, c.vendor_id, c.assigned_to, c.status, c.created_at, c.updated_at, c.last_message_at, c.first_agent_reply_at, c.closed_at, COALESCE(${supportAwaitingReply}, 0) AS awaiting_reply,
     CASE WHEN c.status = 'closed' THEN c.id = ${latestSupportConversation} ELSE 0 END AS latest_closed,
     ${supportVendorSessionActive} AS vendor_online, v.name AS vendor_name, v.username AS vendor_username, a.name AS assigned_name ` + (includeVendorContact ? ", r.email AS vendor_email, r.phone AS vendor_phone " : "") + "FROM support_conversations c JOIN users v ON v.id = c.vendor_id " + (includeVendorContact ? "LEFT JOIN vendor_recovery r ON r.user_id = v.id " : "") + "LEFT JOIN users a ON a.id = c.assigned_to WHERE c.id = ?2"
  ).bind(now(), conversationId).first();
  if (!row) return null;
  const { latest_closed, ...conversation } = row;
  return {
    ...conversation,
    can_reply_offline: latest_closed && conversation.awaiting_reply,
    can_reopen: latest_closed && conversation.vendor_online
  };
}
__name(getSupportConversation, "getSupportConversation");
async function getSupportMessages(env, vendorId) {
  const result = await env.DB.prepare(
    `SELECT id, conversation_id, sender_id, sender_role, body, created_at, sender_name, is_automatic
     FROM (
       SELECT m.id, m.conversation_id, m.sender_id, m.sender_role, m.body, m.created_at,
              COALESCE(m.sender_name_snapshot, u.name) AS sender_name, 0 AS is_automatic, m.rowid AS sort_order
       FROM support_conversations c JOIN support_messages m ON m.conversation_id = c.id
       LEFT JOIN users u ON u.id = m.sender_id WHERE c.vendor_id = ?1
       UNION ALL
       SELECT 'auto_' || c.id, c.id, NULL, 'procurement', c.greeting_text, c.created_at, 'Procurement', 1, 0
       FROM support_conversations c WHERE c.vendor_id = ?1 AND c.greeting_text IS NOT NULL
     ) ORDER BY created_at, sort_order, id`
  ).bind(vendorId).all();
  return result.results || [];
}
__name(getSupportMessages, "getSupportMessages");
async function supportVendorUnreadCount(db, vendorId, since) {
  // Automatic greetings are displayed as Procurement messages at conversation creation.
  const result = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM support_conversations c JOIN support_messages m ON m.conversation_id = c.id
     WHERE c.vendor_id = ?1 AND m.sender_role = 'procurement' AND m.created_at > ?2)
    + (SELECT COUNT(*) FROM support_conversations c WHERE c.vendor_id = ?1
       AND c.greeting_text IS NOT NULL AND c.created_at > ?2) AS unread`).bind(vendorId, since).first();
  return result.unread;
}
async function supportUnreadTimestamps(db) {
  // Use the same active-first order as the full inbox, including its tie breaker.
  const result = await db.prepare(`SELECT c.vendor_id, c.last_message_at, c.created_at
    FROM support_thread_stats pending
    JOIN users v ON v.id = pending.vendor_id AND v.removal_batch IS NULL
    JOIN support_conversations c ON c.id = ${latestSupportConversationFor("pending.vendor_id")}
    WHERE pending.last_sender_role = 'vendor'`).all();
  return result.results;
}
async function countSupportAwaiting(env) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM support_thread_stats stats
     JOIN users v ON v.id = stats.vendor_id
     WHERE v.removal_batch IS NULL AND stats.last_sender_role = 'vendor'
       AND EXISTS (SELECT 1 FROM support_conversations c WHERE c.vendor_id = stats.vendor_id)`
  ).first();
  return row?.count || 0;
}
__name(countSupportAwaiting, "countSupportAwaiting");
function latestInboxRowid(vendorColumn) {
  // The existing vendor index gives the leading (open, activity) pair. Seeking that
  // exact pair backwards picks the largest rowid without sorting the vendor's ties.
  return `(SELECT c2.rowid FROM support_conversations c2 WHERE c2.vendor_id = ${vendorColumn}
    AND ((c2.status <> 'closed'), COALESCE(c2.last_message_at, c2.created_at)) = (
      SELECT (head.status <> 'closed'), COALESCE(head.last_message_at, head.created_at)
      FROM support_conversations head WHERE head.vendor_id = ${vendorColumn}
      ORDER BY (head.status <> 'closed') DESC, COALESCE(head.last_message_at, head.created_at) DESC LIMIT 1)
    ORDER BY c2.rowid DESC LIMIT 1)`;
}
async function supportInboxRows(env, wanted) {
  const unanswered = wanted === "unanswered";
  const history = wanted === "closed" || wanted === "history";
  const statsJoin = "LEFT JOIN support_thread_stats stats ON stats.vendor_id = c.vendor_id";
  let source, selection;
  const params = [];
  if (unanswered) {
    // Start with the pending vendors and reuse their stats for the response.
    source = `support_thread_stats stats CROSS JOIN users v ON v.id = stats.vendor_id
      CROSS JOIN support_conversations c ON c.rowid = ${latestInboxRowid("stats.vendor_id")}`;
    selection = "AND stats.last_sender_role = 'vendor'";
  } else if (wanted === "all" || history) {
    // Pick one conversation per vendor before joining its details, even if it has no messages.
    source = `(SELECT DISTINCT vendor_id FROM support_conversations) vendors
      CROSS JOIN users v ON v.id = vendors.vendor_id
      CROSS JOIN support_conversations c ON c.rowid = ${latestInboxRowid("vendors.vendor_id")}
      ${statsJoin}`;
    selection = history ? "AND c.status = 'closed'" : "";
  } else {
    // The unique partial index guarantees at most one waiting/active conversation per vendor.
    source = `support_conversations c JOIN users v ON v.id = c.vendor_id ${statsJoin}`;
    selection = "AND c.status IN ('waiting','active')";
    if (wanted !== "open") {
      selection += " AND c.status = ?1";
      params.push(wanted);
    }
  }
  const tie = history ? ", c.updated_at DESC, c.rowid" : ", c.id";
  const order = unanswered ? "awaiting_reply DESC, COALESCE(stats.first_unanswered_at, c.last_message_at, c.created_at) ASC, c.id" : "awaiting_reply DESC, CASE c.status WHEN 'waiting' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, COALESCE(c.last_message_at, c.created_at) DESC" + (wanted === "all" || history ? tie : "");
  const result = await env.DB.prepare(
    `SELECT c.id, c.vendor_id, c.assigned_to, c.status, c.created_at, c.updated_at,
            c.last_message_at, c.first_agent_reply_at, c.closed_at,
            v.name AS vendor_name, v.username AS vendor_username, a.name AS assigned_name,
            COALESCE(stats.last_sender_role = 'vendor', 0) AS awaiting_reply,
            c.status = 'closed' AND COALESCE(stats.last_sender_role = 'vendor', 0) AS can_reply_offline,
            stats.first_unanswered_at AS first_unanswered_at,
            stats.last_message_body AS last_message, COALESCE(stats.message_count, 0) AS message_count
     FROM ${source} LEFT JOIN users a ON a.id = c.assigned_to
     WHERE v.removal_batch IS NULL ${selection}
     ORDER BY ${order}`
  ).bind(...params).all();
  return result.results || [];
}
__name(supportInboxRows, "supportInboxRows");
async function supportAgentRows(env, ownId = null) {
  const result = await env.DB.prepare(
    `SELECT u.id, u.name, u.username, u.role,
            CASE WHEN EXISTS (${liveAgentSessions("u.id")}) THEN 'online' ELSE 'offline' END AS status,
            (SELECT COUNT(*) FROM support_conversations c WHERE c.assigned_to = u.id AND c.status = 'active') AS active_count
     FROM users u WHERE u.role IN ('procurement', 'admin') AND u.status = 'active' ${ownId ? "AND u.id = ?3" : ""} ORDER BY u.name COLLATE NOCASE`
  ).bind(now(), now() - SUPPORT_PRESENCE_MS, ...ownId ? [ownId] : []).all();
  return result.results || [];
}
__name(supportAgentRows, "supportAgentRows");
async function supportHistory(env, vendorId) {
  const result = await env.DB.prepare(
    "SELECT c.id, c.status, c.assigned_to, c.created_at, c.updated_at, c.last_message_at, a.name AS assigned_name, stats.last_message_body AS last_message, COALESCE(stats.message_count, 0) AS message_count FROM support_conversations c LEFT JOIN users a ON a.id = c.assigned_to LEFT JOIN support_conversation_stats stats ON stats.conversation_id = c.id WHERE c.vendor_id = ? ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 20"
  ).bind(vendorId).all();
  return result.results || [];
}
__name(supportHistory, "supportHistory");
async function supportBroadcast(env, roomName, event) {
  try {
    await broadcast(env, roomName, event, null);
  } catch (err) {
    console.warn("Support chat broadcast failed:", err);
  }
}
__name(supportBroadcast, "supportBroadcast");
function validSupportSession(userId, tokenHash, roles, time = "?1") {
  return `EXISTS (
    SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.user_id = ${userId} AND s.token_hash = ${tokenHash} AND ${sessionWindow("s", time)}
      AND s.password_change_required = 0 AND s.password_version = u.password_version
      AND u.temporary_password_expires_at IS NULL AND u.status = 'active' AND u.role IN (${roles})
  )`;
}
__name(validSupportSession, "validSupportSession");
var vendorSessionIsValid = validSupportSession("c.vendor_id", "c.vendor_session_hash", "'vendor'");
var vendorChatIsLive = `COALESCE(c.vendor_seen_at >= ?2, 0) AND ${vendorSessionIsValid}`;
function liveAgentSessions(userId) {
  return `SELECT agent.seen_at FROM support_agent_sessions agent
    JOIN sessions current ON current.token_hash = agent.token_hash
    WHERE current.user_id = ${userId} AND agent.seen_at >= ?2
      AND ${validSupportSession("current.user_id", "agent.token_hash", "'procurement', 'admin'")}`;
}
__name(liveAgentSessions, "liveAgentSessions");
function supportInactive() {
  return json({ error: "Sesi Live Chat Vendor sudah berakhir.", code: "SUPPORT_INACTIVE" }, 409);
}
__name(supportInactive, "supportInactive");
async function notifySupportChanges(env, rows, event) {
  if (!rows.length) return;
  const ids = [...new Set(rows.map(({ id }) => id))];
  await Promise.all(ids.map((id) => supportBroadcast(env, "support:" + id, event)));
  await supportBroadcast(env, "support_inbox", {
    type: "support_inbox_update",
    ...ids.length === 1 ? { conversationId: ids[0] } : { conversationIds: ids }
  });
}
__name(notifySupportChanges, "notifySupportChanges");
async function archiveInactiveSupport(env, { conversationId = null, vendorId = null } = {}) {
  const currentTime = now();
  const params = [currentTime, currentTime - SUPPORT_PRESENCE_MS];
  const scope = [];
  if (conversationId !== null) {
    params.push(conversationId);
    scope.push(`AND c.id = ?${params.length}`);
  }
  if (vendorId !== null) {
    params.push(vendorId);
    scope.push(`AND c.vendor_id = ?${params.length}`);
  }
  const { results = [] } = await env.DB.prepare(
    `UPDATE support_conversations AS c SET status = 'closed', closed_at = ?1, updated_at = ?1
     WHERE c.status IN ('waiting', 'active') AND NOT (${vendorChatIsLive})
       ${scope.join("\n       ")}
     RETURNING id`
  ).bind(...params).all();
  await notifySupportChanges(env, results, { type: "support_closed" });
}
__name(archiveInactiveSupport, "archiveInactiveSupport");
async function releaseStaleSupportAgents(env, conversationId = null) {
  const lastAgentMessage = `(SELECT last_agent_message_at FROM support_thread_stats stats WHERE stats.vendor_id = c.vendor_id)`;
  const firstUnanswered = `(SELECT first_unanswered_at FROM support_thread_stats stats WHERE stats.vendor_id = c.vendor_id)`;
  const currentTime = now();
  const params = [currentTime, currentTime - SUPPORT_PRESENCE_MS, currentTime - SUPPORT_RESPONSE_MS];
  const scope = conversationId === null ? "" : "AND c.id = ?4";
  if (conversationId !== null) params.push(conversationId);
  const { results = [] } = await env.DB.prepare(
    `UPDATE support_conversations AS c
     SET assigned_to = NULL, assigned_at = NULL, status = 'waiting', updated_at = ?1
     WHERE c.status = 'active' ${scope} AND ${vendorChatIsLive}
       AND (NOT EXISTS (${liveAgentSessions("c.assigned_to")})
         OR (MAX(COALESCE(c.assigned_at, c.updated_at), COALESCE(${firstUnanswered}, 0)) <= ?3
             AND (COALESCE(${lastAgentMessage}, 0) < COALESCE(c.assigned_at, c.updated_at)
                  OR ${firstUnanswered} IS NOT NULL)))
     RETURNING id`
  ).bind(...params).all();
  await notifySupportChanges(env, results, { type: "support_assignment", status: "waiting" });
}
__name(releaseStaleSupportAgents, "releaseStaleSupportAgents");
async function refreshSupportAfterRevocation(env, userId) {
  await archiveInactiveSupport(env, { vendorId: userId });
  await releaseStaleSupportAgents(env);
  await supportBroadcast(env, "support_inbox", { type: "support_inbox_update" });
}
__name(refreshSupportAfterRevocation, "refreshSupportAfterRevocation");
async function renewVendorSupport(env, session, conversationId = null) {
  const currentTime = now();
  return env.DB.prepare(
    `UPDATE support_conversations AS c SET vendor_seen_at = ?1
     WHERE c.vendor_id = ?3 AND c.vendor_session_hash = ?4 AND c.status IN ('waiting', 'active')
       AND (?5 IS NULL OR c.id = ?5) AND ${vendorChatIsLive}
     RETURNING id`
  ).bind(currentTime, currentTime - SUPPORT_PRESENCE_MS, session.user.id, session.tokenHash, conversationId).first();
}
__name(renewVendorSupport, "renewVendorSupport");
async function startProcurementChat(env, session, vendorId, message, requestId) {
  const { user, tokenHash } = session;
  const messageId = "sm_" + user.id + "_" + requestId;
  const openThread = await env.DB.prepare(
    `SELECT id FROM support_conversations WHERE vendor_id = ? AND status IN ('waiting', 'active')`
  ).bind(vendorId).first();
  if (openThread) {
    await archiveInactiveSupport(env, { conversationId: openThread.id });
    await releaseStaleSupportAgents(env, openThread.id);
  }
  const timestamp = now();
  const newId = makeId("sc");
  const params = [timestamp, user.id, tokenHash, vendorId, messageId];
  const eligible = `${validSupportSession("?2", "?3", "'procurement', 'admin'")}
    AND EXISTS (SELECT 1 FROM users WHERE id = ?4 AND role = 'vendor' AND status = 'active' AND removal_batch IS NULL)
    AND NOT EXISTS (SELECT 1 FROM support_messages WHERE id = ?5)`;
  const [, , , inserted, saved] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO support_agent_sessions(token_hash, seen_at)
      SELECT ?3, ?1 WHERE ${eligible}
      ON CONFLICT(token_hash) DO UPDATE SET seen_at = MAX(seen_at, excluded.seen_at)`).bind(...params),
    env.DB.prepare(
      `WITH recipient AS (
        SELECT (SELECT vs.token_hash FROM sessions vs WHERE vs.user_id = ?4
          AND ${validSupportSession("?4", "vs.token_hash", "'vendor'")}
          ORDER BY vs.created_at DESC LIMIT 1) AS session_hash
      )
      INSERT INTO support_conversations (id, vendor_id, assigned_to, assigned_at, status, created_at, updated_at,
        closed_at, vendor_session_hash, vendor_seen_at)
      SELECT ?6, ?4, ?2, ?1, CASE WHEN session_hash IS NULL THEN 'closed' ELSE 'active' END, ?1, ?1,
        CASE WHEN session_hash IS NULL THEN ?1 END, session_hash, CASE WHEN session_hash IS NOT NULL THEN ?1 END
      FROM recipient WHERE ${eligible}
        AND NOT EXISTS (SELECT 1 FROM support_conversations WHERE vendor_id = ?4 AND status IN ('active', 'waiting'))`
    ).bind(...params, newId),
    env.DB.prepare(`UPDATE support_conversations SET assigned_to = ?2, assigned_at = ?1, status = 'active', updated_at = ?1
      WHERE vendor_id = ?4 AND status = 'waiting' AND assigned_to IS NULL AND ${eligible}`).bind(...params),
    env.DB.prepare(
      `INSERT INTO support_messages (id, conversation_id, sender_id, sender_role, body, created_at, sender_name_snapshot)
      SELECT ?5, c.id, ?2, 'procurement', ?7, ?1, ?8 FROM support_conversations c
      WHERE c.vendor_id = ?4 AND c.assigned_to = ?2 AND (c.id = ?6 OR c.status = 'active') AND ${eligible}`
    ).bind(...params, newId, message, user.name),
    env.DB.prepare(`SELECT m.conversation_id, m.body, c.vendor_id FROM support_messages m
      JOIN support_conversations c ON c.id = m.conversation_id WHERE m.id = ? AND m.sender_id = ?`).bind(messageId, user.id),
    env.DB.prepare(`UPDATE support_conversations SET last_message_at = ?1, updated_at = ?1,
        first_agent_reply_at = COALESCE(first_agent_reply_at, ?1)
      WHERE id = (SELECT conversation_id FROM support_messages WHERE id = ?2 AND created_at = ?1)`).bind(timestamp, messageId)
  ]);
  const stored = saved.results[0];
  if (!stored) {
    const vendor = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'vendor' AND status = 'active' AND removal_batch IS NULL").bind(vendorId).first();
    if (!vendor) return error("Vendor aktif tidak ditemukan.", 404);
    return error("Percakapan ditangani agen lain atau sesi Anda berakhir. Muat ulang Live Chat.", 409);
  }
  if (stored.vendor_id !== vendorId || stored.body !== message) return error("Pesan telah dikirim dengan pilihan sebelumnya.", 409);
  const conversation = await getSupportConversation(env, stored.conversation_id);
  if (inserted.meta.changes) {
    await Promise.all([
      audit(env, user.id, "support_chat_start_by_procurement", conversation.id),
      notifySupportChanges(env, [{ id: conversation.id }], { type: "support_message", senderRole: "procurement", messageId }),
      notifyDirectory(env, { supportVendorId: vendorId, noticeId: messageId })
    ]);
  }
  return json({ conversation, existing: conversation.id !== newId }, inserted.meta.changes ? 201 : 200);
}
__name(startProcurementChat, "startProcurementChat");
async function forwardSupportSocket(request, env, session, conversationId = null) {
  const stub = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(conversationId ? "support:" + conversationId : "support_inbox"));
  const forwarded = new Request("https://chat-room.internal/support-connect", request);
  forwarded.headers.set("x-vdp-user-id", session.user.id);
  forwarded.headers.set("x-vdp-user-role", session.user.role);
  forwarded.headers.set("x-vdp-session-expires", String(session.expiresAt));
  forwarded.headers.set("x-vdp-session-hash", session.tokenHash);
  forwarded.headers.set("x-vdp-support-id", conversationId || "");
  return stub.fetch(forwarded);
}
__name(forwardSupportSocket, "forwardSupportSocket");
async function importBarang(db, records) {
  if (!Array.isArray(records) || records.length < 1 || records.length > 100) {
    return error("Pilih 1 sampai 100 barang untuk diimpor.", 400);
  }
  const ids = new Set();
  const codes = new Set();
  const encoded = [];
  for (const [index, item] of records.entries()) {
    const label = `Barang ke-${index + 1}`;
    if (!item || ["id", "itemCode", "itemName", "uom", "materialGroup"].some(
      key => typeof item[key] !== "string" || !item[key].trim()
    ) || item.id.length > 128 || typeof item.specification !== "string" ||
      !["Active", "Inactive"].includes(item.status) || !Number.isFinite(item.price) || item.price < 0) {
      return error(`${label}: periksa kolom wajib, status, dan harga.`, 400);
    }
    const code = item.itemCode.trim().toUpperCase();
    if (ids.has(item.id) || codes.has(code)) return error(`${label}: ID atau Item Code ganda dalam file.`, 400);
    ids.add(item.id);
    codes.add(code);
    const record = JSON.stringify({
      id: item.id, itemCode: code, itemName: item.itemName.trim().toUpperCase(),
      specification: item.specification.trim() || item.itemName.trim(), status: item.status,
      uom: item.uom.trim(), materialGroup: item.materialGroup.trim(), price: item.price
    });
    if (record.length > 32000) return error(`${label}: data melebihi batas panjang katalog.`, 400);
    encoded.push(record);
  }

  // Check conflicts and insert the whole file in one SQLite write statement.
  const result = await db.prepare(`
    WITH incoming(record) AS MATERIALIZED (VALUES ${encoded.map(() => "(?)").join(",")}),
    conflicts AS MATERIALIZED (
      SELECT 1 FROM portal_catalog WHERE kind='barang' AND (
        id IN (SELECT json_extract(record, '$.id') FROM incoming) OR
        upper(trim(json_extract(record, '$.itemCode'))) IN (SELECT json_extract(record, '$.itemCode') FROM incoming)
      ) LIMIT 1
    )
    INSERT INTO portal_catalog(kind,id,record)
    SELECT 'barang',json_extract(record, '$.id'),record FROM incoming
    WHERE NOT EXISTS (SELECT 1 FROM conflicts)
  `).bind(...encoded).run();
  return result.meta.changes ? json({ ok: true }, 201)
    : error("ID atau Item Code sudah ada di katalog. Muat ulang daftar dan periksa file.", 409);
}
async function portalCatalog(request, env, kind, bulkImport = false) {
  const user = await requireUser(request, env);
  if (!user) return error("Silakan masuk.", 401);
  if (!isProcurement(user)) return error("Akses khusus Procurement.", 403);
  if (request.method === "GET" && !bulkImport) {
    const params = new URL(request.url).searchParams;
    if (kind === "vendor" && params.has("historyFor")) {
      const history = await env.DB.prepare(
        "SELECT vendor_id,actor,action,changed_at FROM portal_vendor_catalog_changes WHERE vendor_id=? ORDER BY id DESC"
      ).bind(params.get("historyFor")).all();
      return json({ logs: history.results });
    }
    const records = env.DB.prepare("SELECT record FROM portal_catalog WHERE kind=? ORDER BY rowid").bind(kind);
    const queries = [records];
    if (kind === "vendor" && params.get("history") !== "0") {
      queries.push(env.DB.prepare("SELECT vendor_id,actor,action,changed_at FROM portal_vendor_catalog_changes ORDER BY id DESC"));
    }
    const [items, history] = await env.DB.batch(queries);
    return json({ records: items.results.map(row => JSON.parse(row.record)), logs: history?.results || [] });
  }
  if (request.method !== "POST") return error("Operasi tidak tersedia.", 405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return error("Origin tidak valid.", 403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return error("Data harus berformat JSON.", 415);
  const body = await request.json().catch(() => null);
  if (bulkImport) return importBarang(env.DB, body?.records);
  const record = body?.record;
  if (typeof body?.create !== "boolean" || !record || Array.isArray(record) || typeof record.id !== "string" || !record.id.trim() || record.id.length > 128) {
    return error("Data katalog tidak valid.", 400);
  }
  const required = { barang: ["itemCode","itemName"], alamat: ["addressCode","addressName"], vendor: ["companyName","vendorCode"] };
  if (kind === "barang" && typeof record.itemName === "string") record.itemName = record.itemName.toUpperCase();
  const encoded = JSON.stringify(record);
  if (encoded.length > 32000 || required[kind].some(key => typeof record[key] !== "string" || !record[key].trim())) {
    return error("Periksa kembali kolom wajib dan panjang data katalog.", 400);
  }
  let change;
  if (kind === "barang") {
    const codeAvailable = `NOT EXISTS (SELECT 1 FROM portal_catalog
      WHERE kind='barang' AND upper(trim(json_extract(record,'$.itemCode')))=?3)`;
    // Existing records with the same legacy code can still be edited in place.
    const query = body.create
      ? `INSERT INTO portal_catalog(kind,id,record) SELECT 'barang',?1,?2 WHERE ${codeAvailable}
         ON CONFLICT(kind,id) DO NOTHING`
      : `UPDATE portal_catalog SET record=?2 WHERE kind='barang' AND id=?1
         AND (upper(trim(json_extract(record,'$.itemCode')))=?3 OR ${codeAvailable})`;
    change = env.DB.prepare(query).bind(record.id, encoded, record.itemCode.trim().toUpperCase());
  } else {
    change = body.create
      ? env.DB.prepare("INSERT INTO portal_catalog(kind,id,record) VALUES(?,?,?) ON CONFLICT(kind,id) DO NOTHING").bind(kind, record.id, encoded)
      : env.DB.prepare("UPDATE portal_catalog SET record=? WHERE kind=? AND id=?").bind(encoded, kind, record.id);
  }
  const batch = [change];
  if (kind === "vendor") {
    batch.push(env.DB.prepare(
      "INSERT INTO portal_vendor_catalog_changes(vendor_id,actor,action,changed_at) SELECT ?,?,?,? WHERE changes()>0"
    ).bind(record.id, user.name, String(body.action || (body.create ? "Tambah vendor" : "Perbarui vendor")).slice(0,250), now()));
  }
  const [result] = await env.DB.batch(batch);
  if (result.meta.changes) return json({ ok: true });
  return error(kind === "barang" ? "Item Code sudah digunakan atau data telah berubah. Muat ulang daftar."
    : "Data telah berubah. Muat ulang daftar.", 409);
}
async function routeApi(request, env, executionContext) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  if ((method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() === "websocket") && !sameOrigin(request)) {
    return error("Origin tidak valid.", 403);
  }
  if (path === "/api/health" && method === "GET") {
    return json({ ok: true, service: "vendor-discussion-livechat", timestamp: now() });
  }
  if (path === "/api/catalog/barang/import") return portalCatalog(request, env, "barang", true);
  const catalog = /^\/api\/catalog\/(barang|alamat|vendor)$/.exec(path);
  if (catalog) return portalCatalog(request, env, catalog[1]);
  if (path === "/api/procurement/dashboard" && method === "GET") {
    return serveReoDashboard(request,env,await requireUser(request,env));
  }
  if (path === "/api/dashboard" && method === "GET") {
    const user = await requireUser(request, env);
    if (!user) return error("Silakan masuk.", 401);
    const staff = isProcurement(user);
    if (!staff && user.role !== "vendor") return error("Akses ditolak.", 403);
    function dateBoundary(name) {
      const day = url.searchParams.get(name);
      if (!day) return null;
      const utc = Date.parse(day + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(utc) ||
          new Date(utc).toISOString().slice(0, 10) !== day) return NaN;
      return utc - 7 * 3600000;
    }
    const from = dateBoundary("from"), until = dateBoundary("to");
    if (Number.isNaN(from) || Number.isNaN(until) || (from !== null && until !== null && from > until))
      return error("Rentang tanggal tidak valid.", 400);
    const start = from ?? 0, end = until === null ? Number.MAX_SAFE_INTEGER : until + 86400000;
    // Rank the entire authorized RFQ before selecting the viewer's row, using roomDetails' tie breakers.
    const filtered = from !== null || until !== null;
    const timestamp = now();
    const activity = staff ? await readStaffDashboardActivity(env.DB, start, end, filtered, timestamp)
      : (await env.DB.prepare(dashboardActivityQuery(false, filtered)).bind(start, end, timestamp, user.id).all()).results;
    return json({ activity, purchaseOrdersAvailable: false });
  }
  if (path === "/api/directory" && method === "GET") {
    const user = await requireUser(request, env);
    if (!user) return error("Silakan masuk.", 401);
    if (!isProcurement(user) && user.role !== "vendor") return error("Akses ditolak.", 403);
    const vendor = user.role === "vendor";
    const active = "u.status='active' AND u.removal_batch IS NULL";
    const agents = `SELECT u.id,u.name,u.role,EXISTS (${liveAgentSessions("u.id")}) AS online
      FROM users u WHERE ${active} AND u.role='procurement'`;
    const vendors = `SELECT u.id,u.name,u.role,0 AS online FROM users u
      WHERE ${active} AND u.role='vendor' ${vendor ? "AND u.id=?3" : ""}`;
    const people = env.DB.prepare(`${agents} UNION ALL ${vendors} ORDER BY name,id`);
    const timestamp = now();
    const query = people.bind(timestamp, timestamp - SUPPORT_PRESENCE_MS, ...(vendor ? [user.id] : []));
    return json({ people: (await query.all()).results });
  }
  if (path === "/api/auctions/drive/callback" && method === "GET") {
    let result;
    const cookieState = parseCookies(request).vdp_google_drive_state || "";
    const callbackState = url.searchParams.get("state") || "";
    const session = await getSession(request, env);
    if (!cookieState || !callbackState || !constantTimeEqual(cookieState, callbackState)) {
      result = { ok: false, message: "State keamanan tidak cocok. Mulai lagi dari tombol Hubungkan Google Drive di browser yang sama." };
    } else if (!session || session.user.role !== "admin") {
      result = { ok: false, message: "Sesi Super Admin tidak ditemukan. Masuk kembali, lalu mulai Hubungkan Google Drive lagi." };
    } else {
      try {
        result = await finishGoogleDriveAuthorization(env, request.url);
      } catch {
        result = { ok: false, message: "Koneksi ke Google Drive belum selesai. Coba hubungkan kembali." };
      }
    }
    const safe = String(result.message || "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const title = result.ok ? "Google Drive terhubung" : "Koneksi Google Drive belum selesai";
    return new Response(`<!doctype html><html lang="id"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title}</title><link rel="stylesheet" href="/views/portal.css">
      </head><body><main class="drive-callback"><section class="card">
      <h1>${title}</h1><p>${safe}</p><a class="btn btn-primary" href="/#/reverse-auction">Kembali ke Submit Penawaran</a>
      </section></main></body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  if (path === "/api/auctions/drive/status" && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan masuk.", 401);
    if (session.user.role !== "admin") return error("Pengaturan Google Drive khusus Super Admin.", 403);
    return json(await googleDriveConnectionStatus(env, request.url));
  }
  if (method === "POST" && ["/api/auctions/drive/prepare", "/api/auctions/drive/check-upload"].includes(path)) {
    const session = await getSession(request, env);
    if (!session) return error("Silakan masuk.", 401);
    if (session.user.role !== "admin") return error("Pengaturan Google Drive khusus Super Admin.", 403);
    if (!await authRateLimit(request, env, "auction-drive-maintenance", 6, 6e4)) return error("Tunggu sebentar sebelum mencoba lagi.", 429);
    try {
      if (path.endsWith("/prepare")) {
        const folder = await ensureGoogleDriveDestination(env);
        return json({ message: "Folder dokumen penawaran siap.", name: folder.name });
      }
      await checkAuctionUpload(env);
      return json({ message: "PDF uji berhasil diunggah dan dibaca kembali. File uji sudah dipindahkan ke Sampah." });
    } catch (cause) {
      console.error("auction_drive_maintenance_failed", String(cause?.message || cause).slice(0, 200));
      return error(cause instanceof DriveError ? cause.message : "Pemeriksaan Drive belum berhasil. Periksa status folder dan coba lagi.", 503);
    }
  }
  if (path === "/api/auctions/drive/connect" && ["GET", "POST"].includes(method)) {
    if (method === "GET" && request.headers.get("sec-fetch-site") === "cross-site") return error("Permintaan koneksi Drive harus dimulai dari portal.", 403);
    const session = await getSession(request, env);
    if (!session) return error("Silakan masuk.", 401);
    if (session.user.role !== "admin") return error("Pengaturan Google Drive khusus Super Admin.", 403);
    try {
      const authorization = await beginGoogleDriveAuthorization(env, request.url, session.user);
      const stateCookie = `vdp_google_drive_state=${encodeURIComponent(authorization.state)}; Path=/api/auctions/drive/callback; HttpOnly; SameSite=Lax;${url.protocol === "https:" ? " Secure;" : ""} Max-Age=600`;
      if (method === "GET") return new Response(null, { status: 302, headers: { location: authorization.url, "set-cookie": stateCookie, "cache-control": "no-store" } });
      return json({ url: authorization.url }, 200, { "set-cookie": stateCookie });
    } catch (cause) {
      return error(cause.message || "Konfigurasi Google Drive belum siap.", 503);
    }
  }
  if (path === "/api/local-challenge" && method === "GET") {
    if (!localChallengeEnabled(request, env)) return error("Halaman tidak ditemukan.", 404);
    const purpose = url.searchParams.get("purpose");
    if (!validChallengePurpose(purpose)) return error("Tujuan verifikasi tidak valid.");
    if (!await authRateLimit(request, env, "local-challenge", 60, 6e4)) {
      return error("Terlalu banyak permintaan verifikasi. Tunggu sebentar.", 429);
    }
    return json(await issueLocalChallenge(env.DB, purpose), 200, { "Cache-Control": "no-store" });
  }
  if (path === "/api/auctions" || path.startsWith("/api/auctions/")) {
    const user = (await getSession(request, env))?.user;
    const operation = /^\/api\/auctions\/([^/]+)\/(operations|revise|edit|questions|answer|discussion|remove-post)$/.exec(path);
    if (operation) return auctionOperations(request, env.DB, user, operation[1], operation[2]);
    return auctionApi(request, env, user, executionContext);
  }
  if (path === "/api/team" && method === "GET") {
    if (!await requireUser(request, env)) return error("Masuk untuk melihat Our Team.", 401);
    return json({ document: ourTeamDocument }, 200, { "cache-control": "private, no-store" });
  }
  if (path.startsWith("/api/push/")) {
    const session = await getSession(request, env);
    if (!session || await notificationSessionDetached(env, session)) {
      return error("Silakan login untuk mengelola notifikasi.", 401);
    }
    if (path === "/api/push/config" && method === "GET") {
      return json(await notificationConfig(env, session));
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return error("Data notifikasi tidak valid.");
    if (body.expectedUserId != null && body.expectedUserId !== session.user.id) {
      return error("Sesi akun telah berubah.", 409);
    }
    const endpoint = typeof body.endpoint === "string" && body.endpoint.length <= 4096 ? body.endpoint : null;
    if (path === "/api/push/status" && method === "POST") {
      return json({ enabled: Boolean(endpoint && await subscriptionEnabled(env, session, endpoint)) });
    }
    if (path === "/api/push/subscribe" && method === "POST") {
      if (!pushConfigured(env)) return error("Web Push belum dikonfigurasi.", 503);
      if (!endpoint) return error("Subscription Web Push tidak valid.");
      const outcome = await registerTopicPush(env, session, body, makeId("ps"));
      if (outcome === "invalid") return error("Subscription Web Push tidak valid.");
      if (outcome !== "saved") return error("Sesi sudah berakhir atau batas perangkat tercapai.", 409);
      return json({ enabled: true });
    }
    if (path === "/api/push/subscribe" && method === "DELETE") {
      if (!endpoint) return error("Subscription Web Push tidak valid.");
      await removeTopicPush(env, session, endpoint);
      return json({ enabled: false });
    }
    if (path === "/api/push/preferences" && method === "PATCH") {
      if (typeof body.notificationSound !== "boolean") return error("Pengaturan suara tidak valid.");
      if (!await saveNotificationSound(env, session, body.notificationSound)) return error("Sesi sudah berakhir.", 401);
      return json({ notificationSound: body.notificationSound });
    }
    if (path === "/api/push/activity" && method === "PATCH") {
      const { tabId, topicId, revision } = body;
      if (typeof tabId !== "string" || !/^[a-zA-Z0-9_-]{8,80}$/.test(tabId) || !Number.isSafeInteger(revision) || revision < 1 || topicId !== null && (typeof topicId !== "string" || topicId.length < 1 || topicId.length > 160)) {
        return error("Aktivitas tab tidak valid.");
      }
      if (topicId !== null) {
        const accessError = await topicAccessError(env, await getTopicContext(env, topicId), session);
        if (accessError) return accessError;
      }
      await recordNotificationActivity(env, session, { tabId, topicId, revision });
      return json({ ok: true });
    }
    return error("Endpoint notifikasi tidak ditemukan.", 404);
  }
  if (path === "/api/presence" && method === "PATCH") {
    const session = await getSession(request, env, true);
    if (!session?.user || session.passwordChangeRequired) return error("Silakan login untuk memperbarui presence.", 401);
    await touchPortalPresence(env, session);
    if (url.searchParams.get("count") === "0") return json({ ok: true });
    return json({ online: await portalOnlineCount(env) });
  }
  if (path === "/api/session/activity" && method === "PATCH") {
    const session = await touchSession(request, env);
    if (!session) return error("Sesi sudah berakhir. Silakan masuk kembali.", 401);
    return json({ sessionExpiresAt: session.sessionExpiresAt, serverTime: now() });
  }
  if (path === "/api/presence" && method === "GET") {
    return json({ online: await portalOnlineCount(env) });
  }
  if (path === "/api/directory/ws" && method === "GET") {
    return connectDirectory(request, env, url);
  }
  if (path === "/api/announcement" && method === "GET") {
    const announcement = await env.DB.prepare("SELECT text FROM portal_announcement WHERE id = 1").first();
    return json({ text: announcement?.text || DEFAULT_ANNOUNCEMENT });
  }
  if (path === "/api/announcement" && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement dan Super Admin yang dapat mengubah pengumuman.", 403);
    const body = await request.json().catch(() => null);
    const input = body?.text;
    const announcement = typeof input === "string" ? input.trim() : "";
    if (!announcement || announcement.length > 1e3 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(input)) {
      return error("Tulis pengumuman dalam satu baris dengan maksimal 1.000 karakter.");
    }
    const [, saved] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at)
         SELECT ?, ?, 'announcement_update', 'portal_announcement', ?
         WHERE NOT EXISTS (SELECT 1 FROM portal_announcement WHERE id = 1 AND text = ?)`
      ).bind(makeId("au"), user.id, now(), announcement),
      env.DB.prepare(
        `INSERT INTO portal_announcement (id, text, updated_at) VALUES (1, ?, ?)
         ON CONFLICT (id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at
         WHERE portal_announcement.text <> excluded.text`
      ).bind(announcement, now())
    ]);
    if (saved.meta.changes) {
      const notification = notifyDirectory(env, { announcementChange: true });
      if (executionContext) executionContext.waitUntil(notification);
      else await notification;
    }
    return json({ text: announcement });
  }
  if (path === "/api/timeline-topics" && method === "GET") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement dan Super Admin yang dapat memilih topik untuk Update Pengadaan.", 403);
    const { results } = await env.DB.prepare(
      `SELECT t.id, t.project_id, t.title, p.name AS project_name, t.status,
              t.is_hidden AS topic_hidden, p.is_hidden AS project_hidden
       FROM topics t JOIN projects p ON p.id = t.project_id
       WHERE t.deleted_at IS NULL
       ORDER BY p.name COLLATE NOCASE, t.pinned_at DESC, t.sort_order, t.created_at, t.id`
    ).all();
    return json({ topics: (results || []).map((topic) => ({
      ...topic,
      topic_hidden: Boolean(topic.topic_hidden),
      project_hidden: Boolean(topic.project_hidden)
    })) });
  }
  if (path === "/api/timeline-updates" && method === "GET") {
    const [row, user] = await Promise.all([
      env.DB.prepare("SELECT content_json, updated_at FROM portal_timeline_updates WHERE id = 1").first(),
      getUser(request, env)
    ]);
    const updates = row ? await hydrateTimelineTopicLinks(env, JSON.parse(row.content_json)) : null;
    return json({ updates, revision: row?.updated_at ?? 0, canEdit: user?.role === "admin" });
  }
  if (path === "/api/timeline-updates" && method === "PUT") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat mengubah Update Pengadaan.", 403);
    const body = await request.json().catch(() => null);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0 || body.revision >= Number.MAX_SAFE_INTEGER) {
      return error("Muat ulang daftar update sebelum menyimpan perubahan.", 409);
    }
    if (!Array.isArray(body?.updates) || body.updates.length > 100) {
      return error("Daftar update tidak valid atau melebihi batas 100 kartu.");
    }
    const cleanText = /* @__PURE__ */ __name((value, max, required = false) => {
      if (typeof value !== "string") return required ? null : "";
      const text = value.trim();
      if (required && !text || text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text)) return null;
      return text;
    }, "cleanText");
    const updates = [];
    const linkedTopicIds = /* @__PURE__ */ new Set();
    for (const item of body.updates) {
      const year = cleanText(String(item?.year ?? ""), 4, true);
      const date = cleanText(item?.date, 40, true);
      const suppliedStatus = item?.status;
      const status = suppliedStatus === void 0 ? /\bclose(?:d)?\b|\[close\]/iu.test(`${item?.title ?? ""} ${item?.description ?? ""}`) ? "closed" : "open" : suppliedStatus;
      const title = cleanText(item?.title, 160, true);
      const description = cleanText(item?.description, 2e3, true);
      const tags = Array.isArray(item?.tags) ? item.tags.slice(0, 8).map((tag) => cleanText(tag, 50, true)) : [];
      const metricValue = cleanText(item?.metricValue, 40);
      const metricLabel = cleanText(item?.metricLabel, 100);
      const suppliedTopicId = item?.topicId;
      const topicId = suppliedTopicId === void 0 || suppliedTopicId === null ? null : typeof suppliedTopicId === "string" ? cleanText(suppliedTopicId, 100) : null;
      if (!year || !/^\d{4}$/.test(year) || !date || !["open", "closed"].includes(status) || !title || !description || metricValue === null || metricLabel === null || suppliedTopicId !== void 0 && suppliedTopicId !== null && topicId === null || item?.tags !== void 0 && !Array.isArray(item.tags) || Array.isArray(item?.tags) && item.tags.length > 8 || tags.includes(null)) {
        return error("Periksa kembali tanggal, judul, isi, dan topik yang terhubung pada setiap kartu.");
      }
      const linkedTopicId = topicId || null;
      if (linkedTopicId) linkedTopicIds.add(linkedTopicId);
      updates.push({ year, date, status, title, description, tags, metricValue, metricLabel, topicId: linkedTopicId });
    }
    if (linkedTopicIds.size) {
      const { results } = await env.DB.prepare(
        `SELECT id FROM topics
         WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))`
      ).bind(JSON.stringify([...linkedTopicIds])).all();
      if ((results || []).length !== linkedTopicIds.size) {
        return error("Salah satu topik yang dipilih sudah tidak tersedia. Muat ulang daftar topik lalu pilih kembali.", 409);
      }
    }
    const content = JSON.stringify(updates);
    const revision = body.revision;
    const nextRevision = Math.max(now(), revision + 1);
    const [, saved, latest] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at)
         SELECT ?, ?, 'timeline_updates_update', 'portal_timeline_updates', ?
         WHERE COALESCE((SELECT updated_at FROM portal_timeline_updates WHERE id = 1), 0) = ?
           AND NOT EXISTS (SELECT 1 FROM portal_timeline_updates WHERE id = 1 AND content_json = ?)`
      ).bind(makeId("au"), user.id, now(), revision, content),
      env.DB.prepare(
        `INSERT INTO portal_timeline_updates (id, content_json, updated_at)
         SELECT 1, ?, ? WHERE COALESCE((SELECT updated_at FROM portal_timeline_updates WHERE id = 1), 0) = ?
         ON CONFLICT (id) DO UPDATE SET content_json = excluded.content_json, updated_at = excluded.updated_at
         WHERE portal_timeline_updates.content_json <> excluded.content_json`
      ).bind(content, nextRevision, revision),
      env.DB.prepare("SELECT updated_at, content_json = ? AS matches FROM portal_timeline_updates WHERE id = 1").bind(content)
    ]);
    const stored = latest.results[0];
    if (!stored?.matches) return error("Kartu telah diubah pengguna lain. Muat ulang daftar untuk melihat perubahan terbaru.", 409);
    return json({ updates: await hydrateTimelineTopicLinks(env, updates), revision: stored.updated_at, saved: !!saved.meta.changes });
  }
  if (path === "/api/vendor/profile" && method === "GET") {
    const user = await requireUser(request, env);
    if (user?.role !== "vendor") return error("Akses khusus vendor.", 403);
    const profile = await env.DB.prepare(
      `SELECT u.name, u.username, u.status, u.created_at, u.last_login,
              r.phone, r.email, m.supplier_code, (length(r.pin_hash) > 0) AS has_pin
       FROM users u LEFT JOIN vendor_recovery r ON r.user_id = u.id
       LEFT JOIN vendor_supplier_map m ON m.user_id = u.id WHERE u.id = ?`
    ).bind(user.id).first();
    return json(profile, 200, {"Cache-Control":"private, no-store"});
  }
  if (path === "/api/session" && method === "GET") {
    const session = await getSession(request, env, true);
    const recoveryProfile2 = session?.user?.role === "vendor" ? await env.DB.prepare("SELECT email, phone, length(pin_hash)>0 AS has_pin FROM vendor_recovery WHERE user_id = ?").bind(session.user.id).first() : null;
    return json({
      user: session && !session.passwordChangeRequired ? session.user : null,
      vendorProfile: session?.user?.role === "vendor" ? {
        email: recoveryProfile2?.email || "",
        phone: recoveryProfile2?.phone || "",
        recoveryProfileComplete: !!(recoveryProfile2?.email && recoveryProfile2.phone && recoveryProfile2.has_pin)
      } : null,
      sessionExpiresAt: session?.sessionExpiresAt || null,
      needsSetup: await needsSetup(env),
      passwordChangeRequired: session?.passwordChangeRequired ?? false,
      captchaSiteKey: env.RECAPTCHA_SITE_KEY || null,
      localChallenge: localChallengeEnabled(request, env),
      registrationConsentVersion: REGISTRATION_CONSENT_VERSION,
      serverTime: now()
    });
  }
  if (path === "/api/setup" && method === "POST") {
    if (!await needsSetup(env)) return error("Setup admin sudah pernah dilakukan.", 409);
    if (!env.SETUP_SECRET) return error("SETUP_SECRET belum dikonfigurasi di Cloudflare.", 503);
    const body = await request.json().catch(() => ({}));
    if (!constantTimeEqual(String(body.secret || ""), env.SETUP_SECRET)) return error("Setup secret salah.", 403);
    const username = String(body.username || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const password = String(body.password || "");
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return error("Username admin harus 3\u201330 karakter: huruf, angka, titik, strip, underscore.");
    if (name.length < 3 || name.length > 100) return error("Nama admin harus 3\u2013100 karakter.");
    if (password.length < 12) return error("Password admin minimal 12 karakter.");
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await passwordHash(password, salt);
    const id = makeId("u");
    try {
      await env.DB.prepare(
        `INSERT INTO users (id, username, name, password_hash, password_salt, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'admin', 'active', ?)`
      ).bind(id, username, name, passHash, salt, now()).run();
    } catch {
      return error("Username sudah digunakan atau admin gagal dibuat.", 409);
    }
    const { token, expiresAt } = await createSession(id, env);
    await audit(env, id, "admin_setup", id);
    return json({ user: { id, username, name, role: "admin", status: "active" }, sessionExpiresAt: expiresAt, serverTime: now() }, 201, {
      "set-cookie": cookieHeader(token, expiresAt, new URL(request.url).protocol === "https:")
    });
  }
  if (path === "/api/register" && method === "POST") {
    const windowMs = 60 * 60 * 1000;
    if (!await authRateLimit(request, env, "register", 10, windowMs)) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const oldest = await env.DB.prepare("SELECT MIN(created_at) AS first_attempt FROM auth_attempts WHERE ip=? AND kind='register' AND created_at>?")
        .bind(ip, now()-windowMs).first();
      const seconds = Math.max(1, Math.ceil(((oldest?.first_attempt ?? (now()-windowMs)) + windowMs - now())/1000));
      return json({error: "Batas 10 percobaan registrasi per jam tercapai. Coba lagi dalam " + Math.ceil(seconds/60) + " menit."},429,{"Retry-After":String(seconds)});
    }
    const body = await request.json().catch(() => null);
    const challenge = await captchaError(request, env, body, "register");
    if (challenge) return challenge;
    const username = String(body?.username || "").trim().toLowerCase();
    const name = vendorDisplayName(body?.company || body?.name);
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return error("Username harus 3\u201330 karakter: huruf, angka, titik, strip, underscore.");
    if (!name) return error("Gunakan format Nama Perusahaan - Nama Anda, maksimal 120 karakter.");
    if (password.length < 10) return error("Password minimal 10 karakter.");
    const profile = recoveryProfile(body);
    if (!profile) return error("Periksa email, nomor WhatsApp dan PIN 6 digit.");
    const pinSalt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const pinHash = await passwordHash(profile.pin, pinSalt);
    const consent = body?.consent;
    if (consent?.etiquette !== true || consent?.dataUse !== true || consent?.confidentiality !== true) {
      return error("Setujui aturan diskusi, penggunaan data, dan kerahasiaan untuk mendaftar.");
    }
    if (consent.version !== REGISTRATION_CONSENT_VERSION) {
      return error("Versi persetujuan telah berubah. Muat ulang formulir registrasi.", 409);
    }
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await passwordHash(password, salt);
    const id = makeId("u");
    const acceptedAt = now();
    const { token, tokenHash, expiresAt, statement: sessionStatement } = await prepareSession(id, env);
    const detachNotifications = await notificationSessionReplacement(request, env, tokenHash);
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO users (id, username, name, password_hash, password_salt, role, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'vendor', 'active', ?)`
        ).bind(id, username, name, passHash, salt, acceptedAt),
        env.DB.prepare("INSERT INTO vendor_recovery VALUES(?,?,?,?,?)").bind(id, profile.email, profile.phone, pinHash, pinSalt),
        env.DB.prepare(
          `INSERT INTO registration_consents (user_id, policy_version, etiquette, data_use, confidentiality, accepted_at)
           VALUES (?, ?, 1, 1, 1, ?)`
        ).bind(id, REGISTRATION_CONSENT_VERSION, acceptedAt),
        sessionStatement,
        ...detachNotifications,
        auditStatement(env, id, "vendor_register", id)
      ]);
    } catch (err) {
      if (err.message?.includes("vendor_recovery.email")) return error("Kombinasi kontak sudah digunakan.", 409);
      if (err.message?.includes("UNIQUE constraint failed: users.username")) {
        return error("Username sudah terdaftar.", 409);
      }
      throw err;
    }
    await notifyDirectory(env, { adminChange: true });
    return json({ user: { id, username, name, role: "vendor", status: "active" }, sessionExpiresAt: expiresAt, serverTime: now() }, 201, {
      "set-cookie": cookieHeader(token, expiresAt, new URL(request.url).protocol === "https:")
    });
  }
  if (path === "/api/login" && method === "POST") {
    if (!await authRateLimit(request, env, "login", 20, 10 * 60 * 1e3)) {
      return error("Terlalu banyak percobaan login. Coba kembali dalam beberapa menit.", 429);
    }
    const body = await request.json().catch(() => null);
    const challenge = await captchaError(request, env, body, "login");
    if (challenge) return challenge;
    const username = String(body?.username || "").trim().toLowerCase();
    const password = typeof body?.password === "string" ? body.password : "";
    const userRow = await env.DB.prepare(
      `SELECT id, username, name, password_hash, password_salt, role, status,
              password_version, temporary_password_expires_at
       FROM users WHERE username = ?`
    ).bind(username).first();
    if (!userRow) return error("Username atau password salah.", 401);
    const candidate = await passwordHash(password, userRow.password_salt);
    if (!constantTimeEqual(candidate, userRow.password_hash)) return error("Username atau password salah.", 401);
    if (userRow.status !== "active") return error("Akun tidak aktif. Hubungi Procurement.", 403);
    const temporaryPasswordExpiry = userRow.temporary_password_expires_at;
    if (temporaryPasswordExpiry !== null && temporaryPasswordExpiry <= now()) {
      return error("Password sementara telah kedaluwarsa. Hubungi Super Admin.", 401);
    }
    const { token, tokenHash, expiresAt, statement } = await prepareSession(userRow.id, env, {
      passwordVersion: userRow.password_version,
      verifiedHash: userRow.password_hash,
      temporaryPasswordExpiry
    });
    const detachNotifications = await notificationSessionReplacement(request, env, tokenHash);
    const [, inserted] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(userRow.id),
      statement,
      ...detachNotifications,
      env.DB.prepare(
        `INSERT INTO topic_notification_preferences (user_id, notification_sound)
         VALUES (?, 1)
         ON CONFLICT(user_id) DO UPDATE SET notification_sound = 1`
      ).bind(userRow.id),
      env.DB.prepare(
        `UPDATE users SET last_login = ? WHERE id = ?
         AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?)`
      ).bind(now(), userRow.id, tokenHash),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at)
         SELECT ?, user_id, 'login', user_id, ? FROM sessions WHERE token_hash = ?`
      ).bind(makeId("au"), now(), tokenHash)
    ]);
    if (!inserted.meta.changes) return error("Username atau password salah.", 401);
    await notifyDirectory(env, { adminChange: true });
    const cookie = cookieHeader(token, expiresAt, url.protocol === "https:");
    if (temporaryPasswordExpiry !== null) {
      return json({ passwordChangeRequired: true, sessionExpiresAt: expiresAt, serverTime: now() }, 200, { "set-cookie": cookie });
    }
    return json({
      user: {
        id: userRow.id,
        username: userRow.username,
        name: userRow.name,
        role: userRow.role,
        status: userRow.status
      },
      sessionExpiresAt: expiresAt, serverTime: now()
    }, 200, { "set-cookie": cookie });
  }
  if (path === "/api/change-password" && method === "POST") {
    const session = await getSession(request, env, true);
    if (!session?.passwordChangeRequired) return passwordResetSessionRequired();
    const body = await request.json().catch(() => null);
    const password = body?.password;
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      return error("Password baru harus 12\u2013128 karakter.");
    }
    const temporary = await env.DB.prepare(
      `SELECT password_hash, password_salt FROM users
       WHERE id = ? AND password_version = ? AND temporary_password_expires_at > ?`
    ).bind(session.user.id, session.passwordVersion, now()).first();
    if (!temporary) return passwordResetSessionRequired();
    const candidate = await passwordHash(password, temporary.password_salt);
    if (constantTimeEqual(candidate, temporary.password_hash)) {
      return error("Password baru harus berbeda dari password sementara.");
    }
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await passwordHash(password, salt);
    const passwordVersion = session.passwordVersion + 1;
    const { token, expiresAt, statement } = await prepareSession(session.user.id, env, { passwordVersion, verifiedHash: passHash });
    const changedAt = now();
    const [updated, , , created] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE users
         SET password_hash = ?1, password_salt = ?2, password_version = password_version + 1,
             temporary_password_expires_at = NULL, last_login = ?3
         WHERE id = ?4 AND role IN ('procurement','vendor') AND status = 'active'
           AND password_version = ?5 AND temporary_password_expires_at > ?3
           AND EXISTS (
             SELECT 1 FROM sessions WHERE token_hash = ?6 AND user_id = users.id
               AND password_version = users.password_version AND password_change_required = 1 AND ${sessionWindow("sessions", "?3")}
           )
         RETURNING id, username, name, role, status`
      ).bind(passHash, salt, changedAt, session.user.id, session.passwordVersion, session.tokenHash),
      env.DB.prepare(
        `DELETE FROM sessions WHERE user_id = ?1
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2 AND password_version = ?3)`
      ).bind(session.user.id, passHash, passwordVersion),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at)
         SELECT ?, id, role || '_password_changed', id, ? FROM users
         WHERE id = ? AND password_hash = ? AND password_version = ?`
      ).bind(makeId("au"), changedAt, session.user.id, passHash, passwordVersion),
      statement
    ]);
    const user = updated.results?.[0];
    if (!user || !created.meta.changes) return passwordResetSessionRequired();
    await notifyDirectory(env, { adminChange: true });
    return json({ user, sessionExpiresAt: expiresAt, serverTime: now() }, 200, { "set-cookie": cookieHeader(token, expiresAt, url.protocol === "https:") });
  }
  if (path === "/api/logout" && method === "POST") {
    const token = parseCookies(request)[SESSION_COOKIE];
    if (token) {
      const tokenHash = await sha256(token);
      const session = await env.DB.prepare(`SELECT user_id FROM sessions WHERE token_hash = ?`).bind(tokenHash).first();
      const result = await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
      if (result.meta.changes) await revokeConnections(env, { type: "revoke_session", tokenHash });
      if (session?.user_id) {
        await refreshSupportAfterRevocation(env, session.user_id);
        await supportBroadcast(env, "support_inbox", { type: "revoke_session", tokenHash });
      }
    }
    return json({ ok: true }, 200, { "set-cookie": clearCookieHeader(new URL(request.url).protocol === "https:") });
  }
  if (path === "/api/search" && method === "GET") {
    const query = url.searchParams.get("q");
    if (!query?.trim()) return json({ projects: [], topics: [] });
    const session = await getSession(request, env);
    const staff = isProcurement(session?.user);
    const unread = await countUnreadMessages(env, session);
    return json({
      ...await searchDirectory(env, query, () => listProjects(env, staff, unread.byProject), staff, unread.byTopic),
      total_unread: unread.totalUnread
    });
  }
  if (path === "/api/categories" && method === "GET") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat melihat kategori aktif.", 403);
    return json({ categories: await categoryRows(env, false) });
  }
  if (path === "/api/admin/categories" && method === "GET") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengelola kategori.", 403);
    return json({ categories: await categoryRows(env, true) });
  }
  if (path === "/api/admin/categories" && method === "POST") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengelola kategori.", 403);
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    if (name.length < 2 || name.length > 80) return error("Nama kategori harus 2\u201380 karakter.");
    const duplicate = await env.DB.prepare("SELECT id FROM categories WHERE name = ? COLLATE NOCASE").bind(name).first();
    if (duplicate) return error("Nama kategori sudah digunakan.", 409);
    const order = await env.DB.prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM categories").first();
    const id = makeId("cat");
    await env.DB.prepare(
      "INSERT INTO categories (id, name, is_active, sort_order, created_at, updated_at) VALUES (?, ?, 1, ?, ?, ?)"
    ).bind(id, name, order?.n || 1, now(), now()).run();
    await audit(env, user.id, "category_create", id, null, name);
    await notifyDirectory(env);
    return json({ category: { id, name, is_active: 1, sort_order: order?.n || 1, usage_count: 0 } }, 201);
  }
  if (path === "/api/admin/categories/reorder" && method === "POST") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengelola kategori.", 403);
    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    const current = await env.DB.prepare("SELECT id FROM categories ORDER BY sort_order, name").all();
    const existing = (current.results || []).map((row) => row.id);
    if (ids.length !== existing.length || new Set(ids).size !== existing.length || ids.some((id) => !existing.includes(id))) {
      return error("Daftar urutan kategori tidak valid.");
    }
    await env.DB.batch(ids.map(
      (id, index) => env.DB.prepare("UPDATE categories SET sort_order = ?, updated_at = ? WHERE id = ?").bind(index + 1, now(), id)
    ));
    await audit(env, user.id, "category_reorder", null, null, "Kategori diurutkan ulang.");
    await notifyDirectory(env);
    return json({ categories: await categoryRows(env, true) });
  }
  const categoryMatch = path.match(/^\/api\/admin\/categories\/([^/]+)$/);
  if (categoryMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengelola kategori.", 403);
    const categoryId = decodeURIComponent(categoryMatch[1]);
    const category = await env.DB.prepare("SELECT id, name, is_active, sort_order FROM categories WHERE id = ?").bind(categoryId).first();
    if (!category) return error("Kategori tidak ditemukan.", 404);
    const body = await request.json().catch(() => ({}));
    const name = body.name === void 0 ? category.name : String(body.name || "").trim();
    const active = body.is_active === void 0 ? category.is_active : body.is_active ? 1 : 0;
    const order = body.sort_order === void 0 ? category.sort_order : Number(body.sort_order);
    if (name.length < 2 || name.length > 80) return error("Nama kategori harus 2\u201380 karakter.");
    if (!Number.isInteger(order) || order < 1 || order > 1e4) return error("Urutan kategori tidak valid.");
    if (name !== category.name) {
      const duplicate = await env.DB.prepare("SELECT id FROM categories WHERE name = ? COLLATE NOCASE AND id <> ?").bind(name, categoryId).first();
      if (duplicate) return error("Nama kategori sudah digunakan.", 409);
    }
    if (!active && category.is_active) {
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM categories WHERE is_active = 1").first();
      if ((count?.n || 0) <= 1) return error("Minimal satu kategori harus tetap aktif.", 409);
    }
    const statements = [
      env.DB.prepare("UPDATE categories SET name = ?, is_active = ?, sort_order = ?, updated_at = ? WHERE id = ?").bind(name, active, order, now(), categoryId)
    ];
    if (name !== category.name) {
      statements.push(env.DB.prepare("UPDATE projects SET category = ? WHERE category = ? RETURNING is_hidden").bind(name, category.name));
    }
    const [, projects] = await env.DB.batch(statements);
    await audit(env, user.id, "category_update", categoryId, null, "Kategori diperbarui.");
    await notifyDirectory(env, { publicChange: projects?.results.some((project) => !project.is_hidden) });
    return json({ category: await env.DB.prepare("SELECT id, name, is_active, sort_order FROM categories WHERE id = ?").bind(categoryId).first() });
  }
  if (categoryMatch && method === "DELETE") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengelola kategori.", 403);
    const categoryId = decodeURIComponent(categoryMatch[1]);
    const category = await env.DB.prepare("SELECT id, name, is_active FROM categories WHERE id = ?").bind(categoryId).first();
    if (!category) return error("Kategori tidak ditemukan.", 404);
    const usage = await env.DB.prepare("SELECT COUNT(*) AS n FROM projects WHERE category = ?").bind(category.name).first();
    const inUse = usage?.n || 0;
    const body = await request.json().catch(() => ({}));
    let replacement = null;
    if (inUse > 0) {
      const replacementId = String(body.replacementId || "");
      if (!replacementId) return error("Kategori sedang digunakan. Pilih kategori pengganti.", 409);
      replacement = await env.DB.prepare("SELECT id, name, is_active FROM categories WHERE id = ?").bind(replacementId).first();
      if (!replacement || replacement.id === category.id || !replacement.is_active) {
        return error("Kategori pengganti harus berbeda dan berstatus aktif.");
      }
    }
    if (category.is_active) {
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM categories WHERE is_active = 1").first();
      if ((count?.n || 0) <= 1) return error("Minimal satu kategori harus tetap aktif.", 409);
    }
    const statements = [];
    if (replacement) {
      statements.push(env.DB.prepare("UPDATE projects SET category = ? WHERE category = ? RETURNING is_hidden").bind(replacement.name, category.name));
    }
    statements.push(env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(categoryId));
    const [projects] = await env.DB.batch(statements);
    await audit(env, user.id, "category_delete", categoryId, null, replacement ? "Diganti ke " + replacement.name : "Kategori dihapus.");
    await notifyDirectory(env, { publicChange: Boolean(replacement && projects.results.some((project) => !project.is_hidden)) });
    return json({ ok: true, movedProjects: inUse, replacement: replacement?.name || null });
  }
  if (path === "/api/topics/unread" && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Masuk untuk melihat pesan yang belum dibaca.", 401);
    const { totalUnread } = await countUnreadMessages(env, session);
    return json({ unread_count: totalUnread });
  }
  if (path === "/api/workspace/topics" && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Masuk untuk melihat daftar topik.", 401);
    const staff = isProcurement(session.user);
    const { results } = await env.DB.prepare(
        `WITH directory_topics AS (
           SELECT t.id AS topic_id, t.title AS topic_title, t.description AS topic_description,
                  t.status AS topic_status, t.created_at, t.pinned_at, t.is_hidden, t.is_priority,
                  p.id AS project_id, p.name AS project_name, p.status AS project_status,
                  p.category AS project_category, p.is_hidden AS project_hidden,
                  tp.topic_id IS NOT NULL AS is_private,
                  (?1 OR (p.status = 'open' AND (tp.topic_id IS NULL OR tu.topic_id IS NOT NULL))) AS can_read
           FROM topics t JOIN projects p ON p.id = t.project_id
           LEFT JOIN topic_passwords tp ON tp.topic_id = t.id
           LEFT JOIN topic_unlocks tu ON tu.topic_id = tp.topic_id AND tu.session_token_hash = ?2
           WHERE t.deleted_at IS NULL AND (?1 OR (t.is_hidden = 0 AND p.is_hidden = 0))
         )
         SELECT d.*,
                CASE WHEN d.can_read THEN COALESCE(ms.message_count, 0) END AS message_count,
                CASE WHEN d.can_read THEN ms.last_message_at END AS last_activity,
                CASE WHEN d.can_read THEN ms.last_message_body END AS last_message,
                CASE WHEN d.can_read THEN (
                  SELECT COUNT(*) FROM messages m
                  WHERE m.topic_id = d.topic_id AND m.unread_eligible = 1 AND m.visibility = 'visible'
                    AND m.sender_id <> ?3 AND m.created_at >= (SELECT created_at FROM users WHERE id = ?3)
                    AND NOT EXISTS (SELECT 1 FROM message_reads r WHERE r.user_id = ?3 AND r.message_id = m.id)
                ) ELSE 0 END AS unread_count
         FROM directory_topics d LEFT JOIN topic_message_stats ms ON ms.topic_id = d.topic_id
         ORDER BY d.pinned_at DESC, last_activity DESC, d.created_at DESC, d.topic_id`
      ).bind(Number(staff), session.tokenHash, session.user.id).all();
    const totalUnread = results.reduce((total, topic) => total + topic.unread_count, 0);
    return json({ total_unread: totalUnread, topics: (results || []).map((topic) => ({
      ...topic,
      is_hidden: Boolean(topic.is_hidden),
      project_hidden: Boolean(topic.project_hidden),
      is_private: Boolean(topic.is_private),
      is_pinned: topic.pinned_at != null,
      is_priority: Boolean(topic.is_priority),
      can_read: Boolean(topic.can_read)
    })) });
  }
  if (path === "/api/public/auctions" && method === "GET") {
    const timestamp = Date.now();
    await env.DB.prepare("UPDATE auctions SET status='closed',status_actor_id=NULL WHERE status='live' AND deadline<=? AND id NOT IN (SELECT auction_id FROM auction_deletions)").bind(timestamp).run();
    const { results } = await env.DB.prepare(
      "SELECT a.id,a.status,a.deadline,r.reference,r.title FROM visible_auctions a JOIN auction_rfqs r ON r.id=a.rfq_id WHERE a.status='live' AND a.deadline>? AND NOT EXISTS(SELECT 1 FROM auction_extensions x WHERE x.auction_id=a.id) ORDER BY a.deadline ASC,a.id LIMIT 100"
    ).bind(timestamp).all();
    return json({ auctions: results, serverTime: timestamp }, 200, { "cache-control": "no-store" });
  }
  if (path === "/api/public/topics" && method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT t.id,t.project_id,t.title,t.description,t.status,t.created_at,
         p.name AS project_name,p.category AS project_category,
         COALESCE(ms.message_count,0) AS message_count
       FROM topics t JOIN projects p ON p.id=t.project_id
       LEFT JOIN topic_message_stats ms ON ms.topic_id=t.id
       LEFT JOIN topic_passwords tp ON tp.topic_id=t.id
       WHERE t.deleted_at IS NULL AND t.is_hidden=0 AND p.is_hidden=0 AND p.status='open' AND tp.topic_id IS NULL
       ORDER BY t.pinned_at DESC,t.created_at DESC,t.id LIMIT 100`
    ).all();
    return json({ topics: results }, 200, { "cache-control": "no-store" });
  }
  if (path === "/api/projects" && method === "GET") {
    const session = await getSession(request, env);
    const { byProject, totalUnread } = await countUnreadMessages(env, session);
    return json({ projects: await listProjects(env, isProcurement(session?.user), byProject), total_unread: totalUnread });
  }
  if (path === "/api/projects" && method === "POST") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat membuat project.", 403);
    const body = await request.json().catch(() => null);
    const metadata = parseMetadata(body, PROJECT_METADATA, { defaults: { category: "Lainnya" } });
    if (!metadata) return error("Lengkapi nama, deskripsi, dan periode project.");
    const { name, description, category, period } = metadata;
    const categoryRow = await env.DB.prepare("SELECT name FROM categories WHERE name = ? COLLATE NOCASE AND is_active = 1").bind(category || "Lainnya").first();
    if (!categoryRow) return error("Pilih kategori aktif dari daftar.");
    const id = makeId("p");
    await env.DB.prepare(
      `INSERT INTO projects (id, name, description, category, period, status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
    ).bind(id, name, description, categoryRow.name, period, user.id, now()).run();
    await audit(env, user.id, "project_create", id, id);
    await notifyDirectory(env, { publicChange: true });
    return json({ project: await getProject(env, id) }, 201);
  }
  const projectMatch = path.match(/^\/api\/projects\/([^/]+)$/);
  if (projectMatch && method === "GET") {
    const projectId = decodeURIComponent(projectMatch[1]);
    const session = await getSession(request, env);
    const user = session?.user;
    const staff = isProcurement(user);
    const project = await getProject(env, projectId, staff);
    if (!project) return error("Project tidak ditemukan.", 404);
    if (url.searchParams.get("opened") === "1") {
      await env.DB.prepare(
        "UPDATE projects SET last_opened_at = ?1 WHERE id = ?2 AND (last_opened_at IS NULL OR last_opened_at < ?1)"
      ).bind(now(), projectId).run();
    }
    if (user?.role === "vendor" && project.status === "open") await joinProject(env, projectId, user);
    const topicSession = staff || project.status === "open" ? session : null;
    const unread = await countUnreadMessages(env, topicSession, { projectId });
    project.unread_count = unread.byProject.get(projectId) || 0;
    return json({
      project,
      topics: await listTopics(env, projectId, topicSession, unread.byTopic)
    });
  }
  if (projectMatch && method === "DELETE") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat menghapus project.", 403);
    const body = await request.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 300) return error("Isi alasan penghapusan, maksimal 300 karakter.");
    return deleteProjectAndMoveTopics(env, decodeURIComponent(projectMatch[1]), user.id, reason);
  }
  if (projectMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengedit project.", 403);
    const projectId = decodeURIComponent(projectMatch[1]);
    const body = await request.json().catch(() => null);
    const metadata = parseMetadata(body, PROJECT_METADATA, { partial: true });
    if (!metadata) return error("Nama, deskripsi, kategori, atau periode project tidak valid.");
    const { name = null, description = null, category = null, period = null } = metadata;
    const [updated] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE projects
         SET name = COALESCE(?, name), description = COALESCE(?, description),
             category = COALESCE(?, category), period = COALESCE(?, period)
         WHERE id = ?`
      ).bind(name, description, category === "" ? "Lainnya" : category, period, projectId),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
         SELECT ?, ?, 'project_edit', id, id, ? FROM projects WHERE id = ?`
      ).bind(makeId("au"), user.id, now(), projectId)
    ]);
    if (!updated.meta.changes) return error("Project tidak ditemukan.", 404);
    const project = await getProject(env, projectId, true);
    await notifyDirectory(env, { publicChange: !project.is_hidden });
    if (name !== null) {
      const topics = await listTopics(env, projectId, { user });
      await Promise.all(topics.map(({ id }) => notifyTopic(env, id, { type: "topic_metadata" })));
    }
    return json({ project });
  }
  const projectPinMatch = path.match(/^\/api\/projects\/([^/]+)\/pin$/);
  if (projectPinMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat menyematkan project.", 403);
    const projectId = decodeURIComponent(projectPinMatch[1]);
    const { pinned } = await request.json().catch(() => null) || {};
    if (typeof pinned !== "boolean") return error("Status sematan project tidak valid.");
    const timestamp = now();
    const [audited, updated] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
         SELECT ?, ?, ?, id, id, ? FROM projects
         WHERE id = ? AND (pinned_at IS NOT NULL) <> ?`
      ).bind(makeId("au"), user.id, pinned ? "project_pin" : "project_unpin", timestamp, projectId, Number(pinned)),
      env.DB.prepare(
        `UPDATE projects SET pinned_at = CASE WHEN ? THEN COALESCE(pinned_at, ?) ELSE NULL END
         WHERE id = ? RETURNING pinned_at, is_hidden`
      ).bind(Number(pinned), timestamp, projectId)
    ]);
    const project = updated.results?.[0];
    if (!project) return error("Project tidak ditemukan.", 404);
    if (audited.meta.changes) await notifyDirectory(env, { publicChange: !project.is_hidden });
    return json({ is_pinned: project.pinned_at != null, pinned_at: project.pinned_at });
  }
  const projectVisibilityMatch = path.match(/^\/api\/projects\/([^/]+)\/visibility$/);
  if (projectVisibilityMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengubah visibilitas project.", 403);
    const projectId = decodeURIComponent(projectVisibilityMatch[1]);
    const { hidden } = await request.json().catch(() => null) || {};
    if (typeof hidden !== "boolean") return error("Visibilitas project tidak valid.");
    const changed = await env.DB.prepare(
      `UPDATE projects SET is_hidden = ?1 WHERE id = ?2 AND is_hidden <> ?1`
    ).bind(Number(hidden), projectId).run();
    if (!changed.meta.changes) {
      return await getProject(env, projectId, true) ? json({ is_hidden: hidden }) : error("Project tidak ditemukan.", 404);
    }
    await audit(env, user.id, hidden ? "project_hide" : "project_show", projectId, projectId);
    await notifyDirectory(env, { publicChange: true });
    if (hidden) {
      const topics = await env.DB.prepare(
        `SELECT id FROM topics WHERE project_id = ? AND deleted_at IS NULL`
      ).bind(projectId).all();
      await revokeConnections(env, { type: "revoke_topic_access" }, topics.results.map(({ id }) => id));
    }
    return json({ is_hidden: hidden });
  }
  const projectStatusMatch = path.match(/^\/api\/projects\/([^/]+)\/status$/);
  if (projectStatusMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengubah status project.", 403);
    const projectId = decodeURIComponent(projectStatusMatch[1]);
    const project = await getProject(env, projectId, true);
    if (!project) return error("Project tidak ditemukan.", 404);
    const body = await request.json().catch(() => ({}));
    if (!["open", "closed"].includes(body.status)) return error("Status project tidak valid.");
    await env.DB.prepare(`UPDATE projects SET status = ? WHERE id = ?`).bind(body.status, projectId).run();
    await audit(env, user.id, body.status === "closed" ? "project_close" : "project_reopen", projectId, projectId);
    const topics = await listTopics(env, projectId, { user });
    await notifyDirectory(env, { publicChange: !project.is_hidden });
    for (const topic of topics) await notifyTopic(env, topic.id, { type: "project_status", status: body.status });
    return json({ project: await getProject(env, projectId, true) });
  }
  const projectTopicsMatch = path.match(/^\/api\/projects\/([^/]+)\/topics$/);
  if (projectTopicsMatch && method === "POST") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat membuat topik.", 403);
    const projectId = decodeURIComponent(projectTopicsMatch[1]);
    const project = await getProject(env, projectId, true);
    if (!project) return error("Project tidak ditemukan.", 404);
    if (project.status !== "open") return error("Project Closed tidak menerima topik baru.", 403);
    const body = await request.json().catch(() => null);
    const metadata = parseMetadata(body, TOPIC_METADATA);
    if (!metadata) return error("Lengkapi judul dan deskripsi topik.");
    const { title, description } = metadata;
    if (body.is_private !== void 0 && typeof body.is_private !== "boolean") {
      return error("Jenis topik tidak valid.");
    }
    if (body.password !== void 0 && typeof body.password !== "string") {
      return error("Password topik tidak valid.");
    }
    const isPrivate = body.is_private === true;
    const password = (body.password || "").trim();
    if (password && (!isPrivate || password.length < 8 || password.length > 128)) {
      return error("Password topik privat harus 8\u2013128 karakter.");
    }
    const sort = await env.DB.prepare(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM topics WHERE project_id = ?`).bind(projectId).first();
    const id = makeId("t");
    const topicStatement = env.DB.prepare(
      `INSERT INTO topics (id, project_id, title, description, status, created_by, created_at, sort_order)
       VALUES (?, ?, ?, ?, 'open', ?, ?, ?)`
    ).bind(id, projectId, title, description, user.id, now(), sort?.n || 1);
    if (isPrivate) {
      const creationError = await savePrivateTopic(env, id, topicStatement, password);
      if (creationError) return creationError;
    } else {
      await topicStatement.run();
    }
    await audit(env, user.id, "topic_create", id, projectId);
    await notifyDirectory(env, { publicChange: !project.is_hidden, noticeId: id });
    return json({ topic: {
      id,
      project_id: projectId,
      title,
      description,
      status: "open",
      is_private: isPrivate,
      is_hidden: false,
      message_count: 0
    } }, 201);
  }
  const topicMatch = path.match(/^\/api\/topics\/([^/]+)$/);
  if (topicMatch && method === "DELETE") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat menghapus topik.", 403);
    const topicId = decodeURIComponent(topicMatch[1]);
    const body = await request.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 300) return error("Isi alasan penghapusan, maksimal 300 karakter.");
    const deletedAt = now();
    const [, deleted] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, reason, created_at)
         SELECT ?, ?, 'topic_delete', id, project_id, ?, ?
         FROM topics WHERE id = ? AND deleted_at IS NULL`
      ).bind(makeId("au"), user.id, reason, deletedAt, topicId),
      env.DB.prepare(
        `UPDATE topics SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL
         RETURNING is_hidden AS topic_hidden, (SELECT is_hidden FROM projects WHERE id = topics.project_id) AS project_hidden`
      ).bind(deletedAt, topicId)
    ]);
    if (!deleted.results[0]) return error("Topik tidak ditemukan.", 404);
    await Promise.all([
      notifyTopic(env, topicId, { type: "topic_deleted" }),
      notifyDirectory(env, { publicChange: topicIsListed(deleted.results[0]) })
    ]);
    return json({ ok: true });
  }
  if (topicMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengedit topik.", 403);
    const topicId = decodeURIComponent(topicMatch[1]);
    const body = await request.json().catch(() => null);
    const metadata = parseMetadata(body, { ...TOPIC_METADATA, project_id: [1, 100] }, { partial: true });
    if (!metadata) return error("Judul atau deskripsi topik tidak valid.");
    const { title = null, description = null, project_id: destination = null } = metadata;
    const previous = await getTopicContext(env, topicId);
    if (!previous) return error("Topik tidak ditemukan.", 404);
    if (body.expected_project_id !== void 0 && body.expected_project_id !== previous.project_id)
      return error("Project topik telah berubah. Muat ulang sebelum mengedit.", 409);
    const moving = destination !== null && destination !== previous.project_id;
    const [updated] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE topics SET title = COALESCE(?1, title), description = COALESCE(?2, description),
           sort_order = CASE WHEN project_id <> ?3 THEN
             (SELECT COALESCE(MAX(t.sort_order), 0) + 1 FROM topics t WHERE t.project_id = ?3)
             ELSE sort_order END,
           is_hidden = CASE WHEN project_id <> ?3 AND EXISTS (
             SELECT 1 FROM projects src, projects dst WHERE src.id = topics.project_id AND dst.id = ?3
               AND (src.is_hidden = 1 OR (src.status = 'closed' AND dst.status = 'open'))
           ) THEN 1 ELSE is_hidden END,
           project_id = ?3
         WHERE id = ?4 AND project_id = ?5 AND deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM projects WHERE id = ?3)
         RETURNING id, project_id, title, description, status, created_at, sort_order, is_hidden,
           (SELECT is_hidden FROM projects WHERE id = topics.project_id) AS project_hidden,
           (SELECT status FROM projects WHERE id = topics.project_id) AS project_status,
           EXISTS (SELECT 1 FROM topic_passwords tp WHERE tp.topic_id = topics.id) AS is_private`
      ).bind(title, description, destination ?? previous.project_id, topicId, previous.project_id),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, reason, created_at)
         SELECT ?, ?, ?, id, project_id, ?, ? FROM topics WHERE id = ? AND changes() = 1`
      ).bind(
        makeId("au"),
        user.id,
        moving ? "topic_move" : "topic_edit",
        moving ? JSON.stringify({ previousProjectId: previous.project_id }) : null,
        now(),
        topicId
      )
    ]);
    const topic = updated.results[0];
    if (!topic) return error("Topik atau project tujuan telah berubah. Muat ulang pilihan project.", 409);
    const { project_hidden, project_status, ...metadataResult } = topic;
    if (moving && (project_hidden || project_status === "closed"))
      await revokeConnections(env, { type: "revoke_topic_access" }, [topicId]);
    await Promise.all([
      notifyTopic(env, topicId, { type: "topic_metadata" }),
      notifyDirectory(env, { publicChange: topicIsListed(previous) || topicIsListed({ topic_hidden: topic.is_hidden, project_hidden }) })
    ]);
    return json({ topic: { ...metadataResult, is_hidden: Boolean(topic.is_hidden), is_private: Boolean(topic.is_private) } });
  }
  const topicReferenceMatch = path.match(/^\/api\/topics\/([^/]+)\/reference$/);
  if (topicReferenceMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement dan Super Admin yang dapat mengubah link referensi.", 403);
    const topicId = decodeURIComponent(topicReferenceMatch[1]);
    const body = await request.json().catch(() => null);
    const referenceUrl = parseReferenceUrl(body?.url);
    if (referenceUrl === void 0) return error("Gunakan URL HTTPS yang valid, maksimal 2048 karakter.");
    const [audited, updated] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
         SELECT ?, ?, ?, id, project_id, ? FROM topics
         WHERE id = ? AND deleted_at IS NULL AND reference_url IS NOT ?`
      ).bind(makeId("au"), user.id, referenceUrl === null ? "topic_reference_clear" : "topic_reference_set", now(), topicId, referenceUrl),
      env.DB.prepare(
        `UPDATE topics SET reference_url = ? WHERE id = ? AND deleted_at IS NULL`
      ).bind(referenceUrl, topicId)
    ]);
    if (!updated.meta.changes) return error("Topik tidak ditemukan.", 404);
    if (audited.meta.changes) await notifyTopic(env, topicId, { type: "topic_reference" });
    return json({ referenceUrl });
  }
  const topicUnlockMatch = path.match(/^\/api\/topics\/([^/]+)\/unlock$/);
  if (topicUnlockMatch && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk membuka topik.", 401);
    const topicId = decodeURIComponent(topicUnlockMatch[1]);
    const context = await getTopicContext(env, topicId);
    if (!context) return error("Topik tidak ditemukan.", 404);
    if (isProcurement(session.user)) return json({ ok: true });
    if (context.topic_hidden || context.project_hidden) return error("Topik tidak ditemukan.", 404);
    if (session.user.role !== "vendor" || context.project_status !== "open") {
      return error("Project ditutup atau akses tidak tersedia.", 403);
    }
    if (!context.is_private) return json({ ok: true });
    if (!await authRateLimit(request, env, `topic_unlock:${topicId}`, 10, 10 * 60 * 1e3)) {
      return error("Terlalu banyak percobaan. Coba kembali dalam beberapa menit.", 429);
    }
    const body = await request.json().catch(() => ({}));
    const password = typeof body?.password === "string" ? body.password.trim() : "";
    if (password.length < 8 || password.length > 128) return error("Password topik salah.", 403);
    const keys = await topicPasswordKeys(env);
    if (!keys) return error("Password topik belum dikonfigurasi.", 503);
    const record = await env.DB.prepare(
      `SELECT password_digest FROM topic_passwords WHERE topic_id = ?`
    ).bind(topicId).first();
    const candidate = await topicPasswordDigest(keys.digest, password);
    if (!constantTimeEqual(candidate, record?.password_digest)) return error("Password topik salah.", 403);
    const grant = await env.DB.prepare(
      `INSERT INTO topic_unlocks (session_token_hash, topic_id)
       SELECT s.token_hash, tp.topic_id
       FROM sessions s JOIN users u ON u.id = s.user_id
       JOIN topic_passwords tp ON tp.topic_id = ? AND tp.password_digest = ?
       JOIN topics t ON t.id = tp.topic_id
       JOIN projects p ON p.id = t.project_id
       WHERE s.token_hash = ? AND ${sessionWindow("s", "?4")} AND u.status = 'active'
         AND t.deleted_at IS NULL AND t.is_hidden = 0 AND p.is_hidden = 0 AND p.status = 'open'
       ON CONFLICT (session_token_hash, topic_id) DO UPDATE SET topic_id = excluded.topic_id`
    ).bind(topicId, candidate, session.tokenHash, now()).run();
    if (!grant.meta.changes) return error("Password topik salah atau akses sudah berubah.", 403);
    await notifyDirectory(env, { sessions: [session.tokenHash] });
    return json({ ok: true });
  }
  const topicPasswordMatch = path.match(/^\/api\/topics\/([^/]+)\/password$/);
  if (topicPasswordMatch && (method === "GET" || method === "POST")) {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat melihat password topik.", 403);
    const topicId = decodeURIComponent(topicPasswordMatch[1]);
    const record = await env.DB.prepare(
      `SELECT tp.encrypted_password, tp.nonce, tp.password_digest, t.project_id
       FROM topic_passwords tp JOIN topics t ON t.id = tp.topic_id
       WHERE tp.topic_id = ? AND t.deleted_at IS NULL`
    ).bind(topicId).first();
    if (!record) return error("Password topik tidak ditemukan.", 404);
    const keys = await topicPasswordKeys(env);
    if (!keys) return error("Password topik belum dikonfigurasi.", 503);
    if (method === "POST") {
      return rotateTopicPassword(env, topicId, record.password_digest, keys, user.id, record.project_id);
    }
    const password = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(record.nonce), additionalData: new TextEncoder().encode(topicId) },
      keys.encryption,
      b64ToBytes(record.encrypted_password)
    );
    if (!await getTopicContext(env, topicId)) return error("Topik tidak ditemukan.", 404);
    return json({ password: new TextDecoder().decode(password) });
  }
  const topicPinMatch = path.match(/^\/api\/topics\/([^/]+)\/pin$/);
  if (topicPinMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat menyematkan topik.", 403);
    const topicId = decodeURIComponent(topicPinMatch[1]);
    const { pinned } = await request.json().catch(() => null) || {};
    if (typeof pinned !== "boolean") return error("Status sematan topik tidak valid.");
    const timestamp = now();
    const [audited, updated] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
         SELECT ?, ?, ?, id, project_id, ? FROM topics
         WHERE id = ? AND deleted_at IS NULL AND (pinned_at IS NOT NULL) <> ?`
      ).bind(makeId("au"), user.id, pinned ? "topic_pin" : "topic_unpin", timestamp, topicId, Number(pinned)),
      env.DB.prepare(
        `UPDATE topics SET pinned_at = CASE WHEN ? THEN COALESCE(pinned_at, ?) ELSE NULL END
         WHERE id = ? AND deleted_at IS NULL
         RETURNING pinned_at, is_hidden AS topic_hidden,
                   (SELECT is_hidden FROM projects WHERE id = topics.project_id) AS project_hidden`
      ).bind(Number(pinned), timestamp, topicId)
    ]);
    const topic = updated.results?.[0];
    if (!topic) return error("Topik tidak ditemukan.", 404);
    if (audited.meta.changes) await notifyDirectory(env, { publicChange: topicIsListed(topic) });
    return json({ is_pinned: topic.pinned_at != null, pinned_at: topic.pinned_at });
  }
  const topicVisibilityMatch = path.match(/^\/api\/topics\/([^/]+)\/visibility$/);
  const topicPriorityMatch = path.match(/^\/api\/topics\/([^/]+)\/priority$/);
  if (topicPriorityMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengatur priority topik.", 403);
    const topicId = decodeURIComponent(topicPriorityMatch[1]);
    const body = await request.json().catch(() => null) || {};
    if (typeof body.priority !== "boolean") return error("Status priority tidak valid.");
    const timestamp = now();
    const [audit2, updated] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO audit_logs (id, actor_id, event_type, target_id, project_id, created_at)
        SELECT ?, ?, ?, id, project_id, ? FROM topics WHERE id = ? AND deleted_at IS NULL AND is_priority <> ?`).bind(makeId("au"), user.id, body.priority ? "topic_priority" : "topic_unpriority", timestamp, topicId, Number(body.priority)),
      env.DB.prepare(`UPDATE topics SET is_priority = ? WHERE id = ? AND deleted_at IS NULL RETURNING is_priority, pinned_at, is_hidden AS topic_hidden, (SELECT is_hidden FROM projects WHERE id = topics.project_id) AS project_hidden`).bind(Number(body.priority), topicId)
    ]);
    const topic = updated.results?.[0];
    if (!topic) return error("Topik tidak ditemukan.", 404);
    if (audit2.meta.changes) await notifyDirectory(env, { publicChange: topicIsListed(topic) });
    return json({ is_priority: Boolean(topic.is_priority) });
  }
  if (topicVisibilityMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengubah visibilitas topik.", 403);
    const topicId = decodeURIComponent(topicVisibilityMatch[1]);
    const { hidden } = await request.json().catch(() => null) || {};
    if (typeof hidden !== "boolean") return error("Visibilitas topik tidak valid.");
    const result = await env.DB.prepare(
      `UPDATE topics SET is_hidden = ?1 WHERE id = ?2 AND deleted_at IS NULL AND is_hidden <> ?1
       RETURNING project_id, (SELECT is_hidden FROM projects WHERE id = topics.project_id) AS project_hidden`
    ).bind(Number(hidden), topicId).first();
    if (!result) {
      return await getTopicContext(env, topicId) ? json({ is_hidden: hidden }) : error("Topik tidak ditemukan.", 404);
    }
    await audit(env, user.id, hidden ? "topic_hide" : "topic_show", topicId, result.project_id);
    await notifyDirectory(env, { publicChange: !result.project_hidden });
    if (hidden) await revokeConnections(env, { type: "revoke_topic_access" }, [topicId]);
    return json({ is_hidden: hidden });
  }
  const topicStatusMatch = path.match(/^\/api\/topics\/([^/]+)\/status$/);
  if (topicStatusMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengubah status topik.", 403);
    const topicId = decodeURIComponent(topicStatusMatch[1]);
    const context = await getTopicContext(env, topicId);
    if (!context) return error("Topik tidak ditemukan.", 404);
    const body = await request.json().catch(() => ({}));
    if (!["open", "closed"].includes(body?.status)) return error("Status topik tidak valid.");
    const updated = await env.DB.prepare(
      `UPDATE topics SET status = ? WHERE id = ? AND deleted_at IS NULL`
    ).bind(body.status, topicId).run();
    if (!updated.meta.changes) return error("Topik tidak ditemukan.", 404);
    await audit(env, user.id, "topic_status", topicId, context.project_id);
    await Promise.all([
      notifyTopic(env, topicId, { type: "topic_status", status: body.status }),
      notifyDirectory(env, { publicChange: topicIsListed(context) })
    ]);
    return json({ ok: true, status: body.status });
  }
  const topicReadMatch = path.match(/^\/api\/topics\/([^/]+)\/read$/);
  if (topicReadMatch && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk menandai pesan dibaca.", 401);
    const topicId = decodeURIComponent(topicReadMatch[1]);
    const context = await getTopicContext(env, topicId);
    const accessError = await topicAccessError(env, context, session);
    if (accessError) return accessError;
    const body = await request.json().catch(() => null);
    const cursor = body?.cursor;
    let messageIds;
    if (typeof cursor === "string" && cursor.length <= MESSAGE_PAGE_SIZE * 164) {
      try {
        messageIds = JSON.parse(cursor);
      } catch {
      }
    }
    if (!Array.isArray(messageIds) || !messageIds.length || messageIds.length > MESSAGE_PAGE_SIZE || messageIds.some((id) => typeof id !== "string" || !id || id.length > 160)) {
      return error("Penanda pesan dibaca tidak valid.");
    }
    const marked = await env.DB.prepare(
      `INSERT OR IGNORE INTO message_reads (user_id, message_id)
       SELECT reader.id, m.id
       FROM json_each(?1) AS selected JOIN messages m ON m.id = selected.value
       JOIN topics t ON t.id = m.topic_id
       JOIN projects p ON p.id = t.project_id
       JOIN sessions s ON s.token_hash = ?2 AND ${sessionWindow("s", "?3")}
       JOIN users reader ON reader.id = s.user_id AND reader.status = 'active'
       LEFT JOIN topic_passwords tp ON tp.topic_id = t.id
       LEFT JOIN topic_unlocks tu ON tu.topic_id = tp.topic_id AND tu.session_token_hash = s.token_hash
       WHERE m.topic_id = ?4 AND t.deleted_at IS NULL AND m.unread_eligible = 1 AND m.visibility = 'visible'
         AND m.sender_id <> reader.id AND m.created_at >= reader.created_at
         AND (reader.role IN ('procurement', 'admin') OR
              (p.status = 'open' AND p.is_hidden = 0 AND t.is_hidden = 0
               AND (tp.topic_id IS NULL OR tu.topic_id IS NOT NULL)))`
    ).bind(JSON.stringify(messageIds), session.tokenHash, now(), topicId).run();
    const unread = await countUnreadMessages(env, session, { topicId });
    if (!await getTopicContext(env, topicId)) return error("Topik tidak ditemukan.", 404);
    if (marked.meta.changes) await notifyDirectory(env, { readerId: session.user.id });
    return json({ ok: true, unread_count: unread.byTopic.get(topicId) || 0 });
  }
  const topicLocationMatch = path.match(/^\/api\/topics\/([^/]+)\/location$/);
  if (topicLocationMatch && method === "GET") {
    const user = await requireUser(request, env);
    const context = await getTopicContext(env, decodeURIComponent(topicLocationMatch[1]));
    if (!context || !isProcurement(user) && !topicIsListed(context)) return error("Topik tidak ditemukan.", 404);
    return json({ project_id: context.project_id });
  }
  const topicMessagesMatch = path.match(/^\/api\/topics\/([^/]+)\/messages$/);
  if (topicMessagesMatch && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk membaca percakapan.", 401);
    const user = session.user;
    const topicId = decodeURIComponent(topicMessagesMatch[1]);
    const context = await getTopicContext(env, topicId);
    const accessError = await topicAccessError(env, context, session);
    if (accessError) return accessError;
    const historyCursor = url.searchParams.get("before");
    const incrementalCursor = url.searchParams.get("after");
    const includeText = url.searchParams.get("include");
    let includeIds = [];
    if (includeText != null) {
      try {
        includeIds = includeText.length <= 16400 ? JSON.parse(includeText) : null;
      } catch {
        includeIds = null;
      }
      if (incrementalCursor == null || !Array.isArray(includeIds) || includeIds.length > 100 || includeIds.some((id) => typeof id !== "string" || !id || id.length > 160)) {
        return error("Daftar pesan realtime tidak valid.");
      }
    }
    if (historyCursor != null && incrementalCursor != null) return error("Gunakan satu penanda riwayat pesan.");
    let before = [];
    let after = [];
    const cursorText = historyCursor ?? incrementalCursor;
    if (cursorText != null) {
      let cursor;
      try {
        cursor = cursorText.length <= 400 ? JSON.parse(cursorText) : null;
      } catch {
      }
      if (!Array.isArray(cursor) || cursor.length !== 2 || !Number.isSafeInteger(cursor[0]) || typeof cursor[1] !== "string" || !cursor[1] || cursor[1].length > 160) {
        return error("Penanda riwayat pesan tidak valid.");
      }
      if (historyCursor != null) before = cursor;
      else after = cursor;
    }
    if (user.role === "vendor") await joinProject(env, context.project_id, user);
    const { readerAlias, ...history } = await formatMessages(env, context, user, { before, after, includeIds, includeReaderAlias: true });
    const current = await getTopicContext(env, topicId);
    const currentAccessError = await topicAccessError(env, current, session);
    if (currentAccessError) return currentAccessError;
    return json({
      context: {
        topicId: current.topic_id,
        topicTitle: current.topic_title,
        topicStatus: current.topic_status,
        topicHidden: Boolean(current.topic_hidden),
        projectHidden: Boolean(current.project_hidden),
        projectId: current.project_id,
        projectName: current.project_name,
        projectStatus: current.project_status,
        myAlias: readerAlias,
        referenceUrl: current.reference_url
      },
      ...history
    });
  }
  if (topicMessagesMatch && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk mengirim pesan.", 401);
    const user = session.user;
    const topicId = decodeURIComponent(topicMessagesMatch[1]);
    const context = await getTopicContext(env, topicId);
    const accessError = await topicAccessError(env, context, session);
    if (accessError) return accessError;
    if (context.project_status !== "open") return error("Project Closed. Vendor tidak dapat mengirim pesan.", 403);
    if (user.role === "vendor" && context.topic_status !== "open") return error("Topik ditutup oleh Procurement.", 403);
    if (user.role === "vendor") await joinProject(env, context.project_id, user);
    else if (!isProcurement(user)) return error("Akses menulis tidak tersedia.", 403);
    const form = await request.formData();
    const body = String(form.get("body") || "").trim();
    const uploads = form.getAll("files").filter((file) => file && typeof file === "object" && "size" in file && file.size > 0);
    if (uploads.length && !env.FILES) return error("Upload lampiran sementara dinonaktifkan. Silakan kirim pesan teks.", 503);
    if (!body && !uploads.length) return error("Pesan atau lampiran wajib diisi.");
    if (body.length > MAX_MESSAGE) return error(`Pesan maksimal ${MAX_MESSAGE} karakter.`);
    if (uploads.length > MAX_FILES) return error(`Maksimal ${MAX_FILES} lampiran per pesan.`);
    for (const file of uploads) {
      if (file.size > MAX_FILE_BYTES) return error("Ukuran setiap lampiran maksimal 2 MB.");
      if (!allowedUpload(file)) return error("Format file tidak diizinkan. Gunakan PDF, Office, CSV, TXT, JPG, PNG, atau ZIP.");
    }
    const replyTo = String(form.get("replyTo") || "") || null;
    if (replyTo) {
      const parent = await env.DB.prepare(
        `SELECT id FROM messages WHERE id = ? AND topic_id = ? ${user.role === "admin" ? "" : "AND visibility = 'visible'"}`
      ).bind(replyTo, topicId).first();
      if (!parent) return error("Pesan yang dibalas tidak ditemukan di topik ini.", 400);
    }
    const messageId = makeId("m");
    const createdAt = now();
    const uploaded = [];
    const inserted = await env.DB.prepare(
      `INSERT INTO messages (id, project_id, topic_id, sender_id, body, reply_to, visibility, created_at, unread_eligible)
       SELECT ?, project_id, id, ?, ?, ?, 'visible', ?, 1
       FROM topics WHERE id = ? AND deleted_at IS NULL AND project_id = ?`
    ).bind(
      messageId,
      user.id,
      body || "(lampiran)",
      replyTo,
      createdAt,
      topicId,
      context.project_id
    ).run();
    if (!inserted.meta.changes) return error("Topik tidak ditemukan.", 404);
    try {
      for (const file of uploads) {
        const record = await uploadR2File(
          env,
          file,
          context.project_id,
          topicId,
          messageId,
          user,
          user.role === "vendor" ? "private" : "shared"
        );
        if (!record) return error("Topik tidak ditemukan.", 404);
        uploaded.push(record);
      }
    } catch (err) {
      for (const file of uploaded) {
        const row = await env.DB.prepare(`SELECT object_key FROM files WHERE id = ?`).bind(file.id).first();
        if (row?.object_key) await env.FILES.delete(row.object_key);
        await env.DB.prepare(`DELETE FROM files WHERE id = ?`).bind(file.id).run();
      }
      await env.DB.prepare(`DELETE FROM messages WHERE id = ?`).bind(messageId).run();
      throw err;
    }
    await audit(env, user.id, "message_send", messageId, context.project_id);
    await Promise.all([
      notifyTopic(env, topicId, { type: "message", messageId }),
      notifyDirectoryActivity(env, topicId)
    ]);
    const { messages } = await formatMessages(env, context, user, { messageId });
    if (!messages.length && !await getTopicContext(env, topicId)) return error("Topik tidak ditemukan.", 404);
    if (messages.length) {
      const delivery = notifyTopicMessage(env, { topicId, messageId }).catch(() => console.warn("Topic notifications unavailable."));
      if (executionContext) executionContext.waitUntil(delivery);
      else await delivery;
    }
    return json({ message: messages[0] || null }, 201);
  }
  const topicWsMatch = path.match(/^\/api\/topics\/([^/]+)\/ws$/);
  if (topicWsMatch && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Unauthorized", 401);
    const user = session.user;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return error("WebSocket upgrade required.", 426);
    const topicId = decodeURIComponent(topicWsMatch[1]);
    const context = await getTopicContext(env, topicId);
    const accessError = await topicAccessError(env, context, session);
    if (accessError) return accessError;
    if (user.role === "vendor") await joinProject(env, context.project_id, user);
    const id = env.CHAT_ROOMS.idFromName(topicId);
    const stub = env.CHAT_ROOMS.get(id);
    const forwarded = new Request("https://chat-room.internal/connect", request);
    forwarded.headers.set("x-vdp-user-id", user.id);
    forwarded.headers.set("x-vdp-user-role", user.role);
    forwarded.headers.set("x-vdp-session-expires", String(session.expiresAt));
    forwarded.headers.set("x-vdp-session-hash", session.tokenHash);
    forwarded.headers.set("x-vdp-topic-id", topicId);
    return stub.fetch(forwarded);
  }
  const moderateMatch = path.match(/^\/api\/messages\/([^/]+)\/moderate$/);
  if (moderateMatch && method === "POST") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat memoderasi pesan.", 403);
    const messageId = decodeURIComponent(moderateMatch[1]);
    const body = await request.json().catch(() => ({}));
    if (!["visible", "hidden", "deleted"].includes(body?.visibility)) return error("Status moderasi tidak valid.");
    const reason = String(body.reason || "").trim();
    if (body.visibility !== "hidden" && user.role !== "admin") return error("Akses khusus Superadmin.", 403);
    if (body.visibility === "deleted") {
      const result = await env.DB.batch([
        env.DB.prepare("INSERT INTO audit_logs(id,actor_id,event_type,target_id,project_id,reason,created_at) SELECT ?,?,'message_delete',m.id,m.project_id,json_object('topicId',m.topic_id,'actor',?, 'pendingFiles',json((SELECT json_group_array(object_key) FROM files WHERE message_id=m.id))),? FROM messages m WHERE m.id=?").bind(makeId("au"), user.id, user.name, now(), messageId),
        env.DB.prepare("UPDATE messages SET reply_to=NULL WHERE reply_to=?").bind(messageId),
        env.DB.prepare("DELETE FROM files WHERE message_id=? RETURNING object_key").bind(messageId),
        env.DB.prepare("DELETE FROM messages WHERE id=? RETURNING topic_id").bind(messageId)
      ]);
      const deleted = result[3].results[0];
      const auditEntry = await env.DB.prepare("SELECT id,reason FROM audit_logs WHERE event_type='message_delete' AND target_id=? ORDER BY created_at DESC LIMIT 1").bind(messageId).first();
      if (!deleted && !auditEntry) return error("Pesan tidak ditemukan.", 404);
      if (deleted) await Promise.all([notifyTopic(env, deleted.topic_id, { type: "moderation", messageId }), notifyDirectoryActivity(env, deleted.topic_id)]);
      const keys = JSON.parse(auditEntry.reason).pendingFiles || [];
      if (keys.length) {
        if (!env.FILES) return error("Pesan terhapus. Penyimpanan lampiran belum tersedia untuk pembersihan.", 503);
        await env.FILES.delete(keys);
        await env.DB.prepare("UPDATE audit_logs SET reason=json_remove(reason,'$.pendingFiles') WHERE id=?").bind(auditEntry.id).run();
      }
      return json({ ok: true });
    }
    if (body.visibility !== "visible" && reason.length < 5) return error("Alasan moderasi minimal 5 karakter.");
    const message = await env.DB.prepare(
      `UPDATE messages SET visibility = ?, mod_reason = ?, mod_by = ?, mod_at = ?
       WHERE id = ? AND EXISTS (SELECT 1 FROM topics WHERE id = messages.topic_id AND deleted_at IS NULL)
       RETURNING topic_id, project_id`
    ).bind(body.visibility, body.visibility === "visible" ? null : reason, user.id, now(), messageId).first();
    if (!message) return error("Pesan tidak ditemukan.", 404);
    await audit(env, user.id, "message_moderate", messageId, message.project_id, reason || null);
    await Promise.all([
      notifyTopic(env, message.topic_id, { type: "moderation", messageId }),
      notifyDirectoryActivity(env, message.topic_id)
    ]);
    return json({ ok: true });
  }
  if (path === "/api/admin/users/export" && method === "POST") {
    const actor = await requireUser(request, env);
    if (!["admin","procurement"].includes(actor?.role)) return error("Akses khusus Procurement.", 403);
    const { results } = await env.DB.prepare("SELECT u.id,u.name,u.username,u.role,u.status,u.created_at,u.last_login,u.updated_at,r.email,r.phone,m.supplier_code FROM users u LEFT JOIN vendor_recovery r ON r.user_id=u.id LEFT JOIN vendor_supplier_map m ON m.user_id=u.id WHERE u.role IN ('vendor','procurement') AND u.removal_batch IS NULL ORDER BY u.created_at,u.id").all();
    const workbook = userWorkbook(results, actor.role === "procurement");
    await audit(env, actor.id, "user_export_xlsx", null, null, null);
    const stamp = new Date(now() + 7 * 36e5).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "_");
    return new Response(workbook, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=SiCepat_User_Export_" + stamp + ".xlsx", "Cache-Control": "no-store" } });
  }
  if (path === "/api/admin/users" && method === "GET") {
    const user = await requireUser(request, env);
    if (!["admin","procurement"].includes(user?.role)) return error("Akses khusus Procurement.", 403);
    const result = await env.DB.prepare(
      `SELECT u.id, u.username, u.name, u.role, u.status, u.created_at, u.last_login, r.phone, m.supplier_code
       FROM users u
       LEFT JOIN vendor_recovery r ON r.user_id = u.id
       LEFT JOIN vendor_supplier_map m ON m.user_id = u.id
       WHERE u.role <> 'admin' AND u.removal_batch IS NULL ORDER BY u.created_at DESC`
    ).all();
    const users = result.results || [];
    const vendorTotal = users.reduce((count, account) => account.role === "vendor" ? count + 1 : count, 0);
    return json({ users, vendorTotal });
  }
  if (path === "/api/admin/users" && method === "POST") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat membuat akun Procurement.", 403);
    const body = await request.json().catch(() => ({}));
    const username = String(body.username || "").trim().toLowerCase();
    const name = procurementDisplayName(body.name);
    const password = String(body.password || "");
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return error("Username harus 3\u201330 karakter.");
    if (!name) return error("Nama harus 3\u2013120 karakter.");
    if (password.length < 10) return error("Password minimal 10 karakter.");
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await passwordHash(password, salt);
    const id = makeId("u");
    try {
      await env.DB.prepare(
        `INSERT INTO users (id, username, name, password_hash, password_salt, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'procurement', 'active', ?)`
      ).bind(id, username, name, passHash, salt, now()).run();
    } catch {
      return error("Username sudah digunakan.", 409);
    }
    await audit(env, user.id, "procurement_user_create", id);
    await notifyDirectory(env, { adminChange: true });
    return json({ user: { id, username, name, role: "procurement", status: "active" } }, 201);
  }
  if (path === "/api/vendor/profile" && method === "PATCH") {
    const user = await requireUser(request, env);
    if (user?.role !== "vendor") return error("Akses khusus vendor.", 403);
    if (!await authRateLimit(request, env, "enroll", 8, 36e5)) return error("Coba kembali nanti.", 429);
    const body = await request.json().catch(() => null);
    const phone = normalizePhone(body?.phone);
    if (!phone) return error("Masukkan nomor telepon yang valid.");
    const pin = body?.pin;
    const email = String(body?.email || "").trim().toLowerCase();
    if (pin !== undefined && !recoveryProfile({email,phone,pin})) return error("Periksa email pemulihan dan PIN 6 digit.");
    const row = await env.DB.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").bind(user.id).first();
    if (!row || !constantTimeEqual(await passwordHash(String(body.password || ""), row.password_salt), row.password_hash)) return error("Password salah.", 403);
    const salt = pin ? bytesToB64(crypto.getRandomValues(new Uint8Array(16))) : "";
    const hash = pin ? await passwordHash(pin, salt) : "";
    const pinUpdate = pin ? ", email=excluded.email, pin_hash=excluded.pin_hash, pin_salt=excluded.pin_salt" : "";
    try {
      const saved = await env.DB.prepare(`INSERT INTO vendor_recovery(user_id,email,phone,pin_hash,pin_salt)
        SELECT id,?,?,?,? FROM users WHERE id=? AND password_hash=?
        ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone${pinUpdate}`).bind(pin ? email : "",phone,hash,salt,user.id,row.password_hash).run();
      return saved.meta.changes ? json({phone}) : error("Silakan masuk kembali.",409);
    } catch (err) {
      if (String(err.message).includes("UNIQUE constraint")) return error("Kombinasi kontak sudah digunakan.",409);
      throw err;
    }
  }
  if (path === "/api/vendor/recovery-profile" && method === "POST") {
    const user = await requireUser(request, env);
    if (user?.role !== "vendor") return error("Akses khusus Vendor.", 403);
    if (!await authRateLimit(request, env, "enroll", 8, 36e5)) return error("Coba kembali nanti.", 429);
    const body = await request.json().catch(() => null), profile = recoveryProfile(body);
    if (!profile) return error("Periksa data pemulihan.");
    const row = await env.DB.prepare("SELECT password_hash,password_salt FROM users WHERE id=?").bind(user.id).first();
    if (!constantTimeEqual(await passwordHash(String(body.password || ""), row.password_salt), row.password_hash)) return error("Password salah.", 403);
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const saved = await env.DB.prepare("INSERT INTO vendor_recovery(user_id,email,phone,pin_hash,pin_salt) SELECT id,?,?,?,? FROM users WHERE id=? AND password_hash=? ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,phone=excluded.phone,pin_hash=excluded.pin_hash,pin_salt=excluded.pin_salt").bind(profile.email, profile.phone, await passwordHash(profile.pin, salt), salt, user.id, row.password_hash).run();
    return saved.meta.changes ? json({ ok: true, email: profile.email, phone: profile.phone, recoveryProfileComplete: true }) : error("Profil tidak berhasil disimpan.", 409);
  }
  if (path === "/api/recover" && method === "POST") {
    if (!await authRateLimit(request, env, "recover", 5, 36e5)) return error("Batas percobaan tercapai.", 429);
    const body = await request.json().catch(() => null);
    const challenge = await captchaError(request, env, body, "recover");
    if (challenge) return challenge;
    const profile = recoveryProfile(body);
    const row = profile && await env.DB.prepare("SELECT r.*,u.username,u.password_version FROM vendor_recovery r JOIN users u ON u.id=r.user_id WHERE r.email=? AND r.phone=? AND u.role='vendor' AND u.status='active' AND u.removal_batch IS NULL").bind(profile.email, profile.phone).first();
    const attemptKey = await sha256((profile?.email || "") + "|" + (profile?.phone || ""));
    const attempt = await env.DB.prepare("INSERT INTO auth_attempts(id,ip,kind,created_at) SELECT ?,?,'recovery-contact',? WHERE (SELECT COUNT(*) FROM auth_attempts WHERE ip=? AND kind='recovery-contact' AND created_at>?)<5").bind(makeId("at"), attemptKey, now(), attemptKey, now() - 36e5).run();
    const digest = await passwordHash(profile?.pin || "000000", row?.pin_salt || "AAAAAAAAAAAAAAAAAAAAAA==");
    if (!attempt.meta.changes || !row || !constantTimeEqual(digest, row.pin_hash)) {
      await env.DB.prepare("INSERT INTO audit_logs(id,actor_id,event_type,outcome,created_at) VALUES(?,'system','vendor_recovery_failed','failure',?)").bind(makeId("au"), now()).run();
      return error("Data verifikasi tidak sesuai. Silakan periksa kembali.");
    }
    const temporaryPassword = "Tmp-" + randomToken(24), salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16))), hash = await passwordHash(temporaryPassword, salt);
    const [changed] = await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash=?,password_salt=?,password_version=password_version+1,temporary_password_expires_at=? WHERE id=? AND password_version=? AND status='active' AND removal_batch IS NULL").bind(hash, salt, now() + TEMP_PASSWORD_TTL, row.user_id, row.password_version),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?1 AND EXISTS(SELECT 1 FROM users WHERE id=?1 AND password_hash=?2)").bind(row.user_id, hash),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_id,event_type,target_id,created_at) SELECT ?,id,'vendor_recovery_success',id,? FROM users WHERE id=? AND password_hash=?").bind(makeId("au"), now(), row.user_id, hash)
    ]);
    if (!changed.meta.changes) return error("Silakan ulangi verifikasi.", 409);
    await revokeConnections(env, { type: "revoke_password_sessions", userId: row.user_id, passwordVersion: row.password_version + 1 });
    return json({ username: row.username, temporaryPassword }, 200, { "Cache-Control": "no-store" });
  }
  const procurementResetMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/reset-password$/);
  if (procurementResetMatch && method === "POST") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat mereset password Procurement.", 403);
    const targetId = decodeURIComponent(procurementResetMatch[1]);
    const target = await env.DB.prepare(
      `SELECT id FROM users WHERE id = ? AND role IN ('vendor','procurement') AND status = 'active' AND removal_batch IS NULL`
    ).bind(targetId).first();
    if (!target) return error("Akun aktif tidak ditemukan.", 404);
    const temporaryPassword = `Tmp-${randomToken(24)}`;
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await passwordHash(temporaryPassword, salt);
    const resetAt = now();
    const [updated, revoked] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE users
         SET password_hash = ?, password_salt = ?, password_version = password_version + 1,
             temporary_password_expires_at = ?
         WHERE id = ? AND role IN ('vendor','procurement') AND status = 'active' AND removal_batch IS NULL
         RETURNING password_version`
      ).bind(passHash, salt, resetAt + TEMP_PASSWORD_TTL, targetId),
      env.DB.prepare(
        `DELETE FROM sessions WHERE user_id = ?1
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND password_hash = ?2)`
      ).bind(targetId, passHash),
      env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at)
         SELECT ?, ?, role || '_password_reset', id, ? FROM users
         WHERE id = ? AND password_hash = ?`
      ).bind(makeId("au"), user.id, resetAt, targetId, passHash)
    ]);
    const resetUser = updated.results?.[0];
    if (!resetUser) return error("Akun aktif tidak ditemukan.", 404);
    if (revoked.meta.changes) {
      const disconnect = revokeConnections(env, {
        type: "revoke_password_sessions",
        userId: targetId,
        passwordVersion: resetUser.password_version
      }).catch((err) => console.error("Failed to disconnect revoked Procurement sessions", err));
      if (executionContext) executionContext.waitUntil(disconnect);
      else await disconnect;
    }
    return json({ temporaryPassword });
  }
  const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (adminUserMatch && method === "DELETE") {
    const actor = await requireUser(request, env);
    if (actor?.role !== "admin") return error("Akses khusus Superadmin.", 403);
    const id = decodeURIComponent(adminUserMatch[1]), batch = makeId("remove");
    const [removed] = await env.DB.batch([
      env.DB.prepare("UPDATE users SET username=?,password_hash='',password_salt='',temporary_password_expires_at=NULL,password_version=password_version+1,status='blocked',removal_batch=? WHERE id=? AND role='procurement' AND removal_batch IS NULL RETURNING id").bind("removed:" + id, batch, id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?1 AND EXISTS(SELECT 1 FROM users WHERE id=?1 AND removal_batch=?2)").bind(id, batch),
      env.DB.prepare("INSERT INTO audit_logs(id,actor_id,event_type,target_id,created_at) SELECT ?,?,'procurement_account_delete',id,? FROM users WHERE id=? AND removal_batch=?").bind(makeId("au"), actor.id, now(), id, batch)
    ]);
    if (!removed.results.length) return error("Akun tidak ditemukan.", 404);
    await revokeUserConnections(env, [id]);
    await refreshSupportAfterRevocation(env, id);
    await notifyDirectory(env, { adminChange: true });
    return json({ ok: true });
  }
  if (adminUserMatch && method === "PATCH") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat mengubah nama pengguna.", 403);
    const targetId = decodeURIComponent(adminUserMatch[1]);
    const target = await env.DB.prepare(
      `SELECT name,username,role FROM users WHERE id = ? AND role IN ('vendor', 'procurement') AND removal_batch IS NULL`
    ).bind(targetId).first();
    if (!target) return error("Pengguna tidak ditemukan atau tidak dapat diubah.", 404);
    const body = await request.json().catch(() => null);
    const isVendor = target.role === "vendor";
    const hasCode=Boolean(body && Object.hasOwn(body,"supplier_code"));
    const code=hasCode && typeof body.supplier_code==="string" ? body.supplier_code.trim() : "";
    if(hasCode && (!isVendor || typeof body.supplier_code!=="string" || (body.supplier_code && !/^(?!0+$)[0-9]{1,10}$/.test(code))))return error("Kode supplier SAP harus 1–10 digit dan tidak boleh semuanya nol.",400);
    const name = isVendor ? vendorDisplayName(body?.name) : procurementDisplayName(body?.name);
    if (!name) {
      return error(isVendor ? "Gunakan format Nama Perusahaan - Nama Anda, maksimal 120 karakter." : "Nama harus 3\u2013120 karakter.");
    }
    const username = isVendor ? target.username : String(body?.username ?? target.username).trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return error("Username tidak valid.");
    let updated;
    try {
      [updated] = await env.DB.batch([
        env.DB.prepare(
          `UPDATE users SET name = ?,username=? WHERE id = ? AND role = ? AND removal_batch IS NULL
         RETURNING id, username, name, role, status, created_at, last_login`
        ).bind(name, username, targetId, target.role),
        ...(hasCode ? [
          env.DB.prepare("INSERT INTO audit_logs(id,actor_id,event_type,target_id,created_at,reason) SELECT ?,?,'vendor_supplier_edit',u.id,?,json_object('before',m.supplier_code,'after',NULLIF(?,'')) FROM users u LEFT JOIN vendor_supplier_map m ON m.user_id=u.id WHERE u.id=? AND u.role='vendor' AND u.removal_batch IS NULL AND COALESCE(m.supplier_code,'')<>?").bind(makeId("au"),user.id,now(),code,targetId,code),
          code ? env.DB.prepare("INSERT INTO vendor_supplier_map(user_id,supplier_code) SELECT id,? FROM users WHERE id=? AND role='vendor' AND removal_batch IS NULL ON CONFLICT(user_id) DO UPDATE SET supplier_code=excluded.supplier_code").bind(code,targetId)
            :env.DB.prepare("DELETE FROM vendor_supplier_map WHERE user_id=?").bind(targetId)
        ] : []),
        env.DB.prepare(
          `INSERT INTO audit_logs (id, actor_id, event_type, target_id, created_at, reason)
         SELECT ?, ?, ?, id, ?, ?
         FROM users WHERE id = ? AND role = ? AND removal_batch IS NULL`
        ).bind(makeId("au"), user.id, username === target.username ? "user_display_name_edit" : "procurement_name_username_edit", now(), JSON.stringify({ previousName: target.name, name, previousUsername: target.username, username }), targetId, target.role)
      ]);
    } catch (err) {
      if (String(err.message).includes("UNIQUE constraint")) return error("Username sudah digunakan.", 409);
      throw err;
    }
    const updatedUser = updated.results[0];
    if (!updatedUser) return error("Pengguna tidak ditemukan atau tidak dapat diubah.", 404);
    await notifyDirectory(env, { adminChange: true });
    return json({ user: hasCode ? {...updatedUser,supplier_code:code||null} : updatedUser });
  }
  if (path === "/api/admin/users/bulk-delete" && method === "POST") {
    const user = await requireUser(request, env);
    if (user?.role !== "admin") return error("Hanya Super Admin yang dapat menghapus akun vendor.", 403);
    const body = await request.json().catch(() => null);
    const ids = body?.ids;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (!Array.isArray(ids) || !ids.length || ids.length > 40 || new Set(ids).size !== ids.length || ids.some((id) => typeof id !== "string" || !/^u_[0-9a-f]{32}$/.test(id))) {
      return error("Pilih 1\u201340 akun vendor yang berbeda.");
    }
    if (!reason || reason.length > 300) return error("Isi alasan penghapusan, maksimal 300 karakter.");
    const removed = await removeVendorAccounts(env, user.id, ids, reason, makeId("remove"), now());
    if (removed.length !== ids.length) {
      return error("Pilihan memuat akun yang tidak tersedia atau dilindungi. Muat ulang daftar pengguna.", 409);
    }
    await revokeUserConnections(env, removed);
    await notifyDirectory(env, { adminChange: true });
    await supportBroadcast(env, "support_inbox", { type: "support_inbox_update" });
    return json({ deleted: removed.length });
  }
  const adminUserStatus = path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (adminUserStatus && method === "PATCH") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "admin") return error("Hanya Super Admin yang dapat mengubah status pengguna.", 403);
    const targetId = decodeURIComponent(adminUserStatus[1]);
    const target = await env.DB.prepare(`SELECT id, role FROM users WHERE id = ? AND removal_batch IS NULL`).bind(targetId).first();
    if (!target || target.role === "admin") return error("Pengguna tidak ditemukan atau tidak dapat diubah.", 404);
    const body = await request.json().catch(() => ({}));
    if (!["active", "inactive", "blocked"].includes(body.status)) return error("Status akun tidak valid.");
    const update = await env.DB.prepare(
      `UPDATE users SET status = ? WHERE id = ? AND removal_batch IS NULL`
    ).bind(body.status, targetId).run();
    if (!update.meta.changes) return error("Pengguna tidak ditemukan atau tidak dapat diubah.", 404);
    if (body.status !== "active") {
      await env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(targetId).run();
      await refreshSupportAfterRevocation(env, targetId);
      await revokeUserConnections(env, targetId);
    }
    await audit(env, user.id, "user_status_change", targetId, null, String(body.reason || ""));
    await notifyDirectory(env, { adminChange: true });
    return json({ ok: true, status: body.status });
  }
  if (path === "/api/live-chat/current" && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk membuka Live Chat.", 401);
    if (session.user.role !== "vendor") return error("Live Chat hanya tersedia untuk akun Vendor.", 403);
    await archiveInactiveSupport(env, { vendorId: session.user.id });
    const renewed = await renewVendorSupport(env, session);
    if (renewed) await releaseStaleSupportAgents(env, renewed.id);
    if (url.searchParams.has("unreadSince")) {
      const since = Number(url.searchParams.get("unreadSince"));
      if (!Number.isSafeInteger(since) || since < 0) return error("Waktu baca tidak valid.");
      return json({ unread: await supportVendorUnreadCount(env.DB, session.user.id, since) });
    }
    const conversation = renewed ? await getSupportConversation(env, renewed.id) : null;
    return json({
      conversation: conversation || null,
      messages: await getSupportMessages(env, session.user.id),
      ...(url.searchParams.get("history") === "0" ? {} : { history: await supportHistory(env, session.user.id) })
    });
  }
  if (path === "/api/live-chat/presence" && method === "PATCH") {
    const session = await getSession(request, env);
    if (!session) return error("Sesi Vendor berakhir.", 401);
    if (session.user.role !== "vendor") return error("Live Chat hanya tersedia untuk akun Vendor.", 403);
    const body = await request.json().catch(() => ({}));
    const conversationId = String(body.conversationId || "");
    if (!conversationId) return error("ID percakapan diperlukan.");
    await archiveInactiveSupport(env, { vendorId: session.user.id });
    if (!await renewVendorSupport(env, session, conversationId)) return supportInactive();
    await releaseStaleSupportAgents(env, conversationId);
    return json({ ok: true });
  }
  if (path === "/api/live-chat/history" && method === "GET") {
    const user = await requireUser(request, env);
    if (!user || user.role !== "vendor") return error("Live Chat hanya tersedia untuk akun Vendor.", 403);
    return json({ conversations: await supportHistory(env, user.id) });
  }
  if (path === "/api/live-chat/conversations" && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk membuka Live Chat.", 401);
    const { user, tokenHash } = session;
    if (user.role !== "vendor") return error("Live Chat hanya tersedia untuk akun Vendor.", 403);
    await archiveInactiveSupport(env, { vendorId: user.id });
    const existing = await renewVendorSupport(env, session);
    if (existing) {
      const conversation2 = await getSupportConversation(env, existing.id);
      return json({ conversation: conversation2, messages: await getSupportMessages(env, user.id) });
    }
    const conversationId = makeId("sc");
    const createdAt = now();
    const status = "waiting";
    try {
      await env.DB.prepare(
        `INSERT INTO support_conversations
         (id, vendor_id, status, created_at, updated_at, vendor_session_hash, vendor_seen_at, greeting_text)
         SELECT ?2, ?3, 'waiting', ?1, ?1, ?4, ?1, ?5
         WHERE ${validSupportSession("?3", "?4", "'vendor'")}`
      ).bind(createdAt, conversationId, user.id, tokenHash, SUPPORT_GREETING).run();
    } catch (err) {
      if (!String(err.message).includes("UNIQUE constraint")) throw err;
      const raced = await renewVendorSupport(env, session);
      if (!raced) return error("Live Chat sedang aktif di sesi Vendor lain.", 409);
      const conversation2 = await getSupportConversation(env, raced.id);
      return json({ conversation: conversation2, messages: await getSupportMessages(env, user.id) });
    }
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation) return error("Sesi Vendor berakhir.", 401);
    await audit(env, user.id, "support_chat_open", conversationId);
    await supportBroadcast(env, "support_inbox", { type: "support_started", conversationId, status });
    return json({ conversation, messages: await getSupportMessages(env, user.id) }, 201);
  }
  const supportConversationMatch = path.match(/^\/api\/live-chat\/conversations\/([^/]+)$/);
  if (supportConversationMatch && method === "GET") {
    const user = await requireUser(request, env);
    if (!user) return error("Silakan login untuk membuka Live Chat.", 401);
    const conversationId = decodeURIComponent(supportConversationMatch[1]);
    await archiveInactiveSupport(env, { conversationId });
    await releaseStaleSupportAgents(env, conversationId);
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation) return error("Percakapan Live Chat tidak ditemukan.", 404);
    if (!(isProcurement(user) || user.role === "vendor" && conversation.vendor_id === user.id)) return error("Akses percakapan ditolak.", 403);
    const canReply = isProcurement(user) && (conversation.status === "active" && conversation.assigned_to === user.id || Boolean(conversation.can_reply_offline));
    const detailedConversation = isProcurement(user) ? await getSupportConversation(env, conversationId, true) : conversation;
    return json({
      conversation: { ...detailedConversation, can_reply: canReply },
      ...url.searchParams.get("metadata") === "1" ? {} : { messages: await getSupportMessages(env, conversation.vendor_id) }
    });
  }
  const supportMessagesMatch = path.match(/^\/api\/live-chat\/conversations\/([^/]+)\/messages$/);
  if (supportMessagesMatch && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk mengirim pesan.", 401);
    const { user, tokenHash } = session;
    const conversationId = decodeURIComponent(supportMessagesMatch[1]);
    await archiveInactiveSupport(env, { conversationId });
    await releaseStaleSupportAgents(env, conversationId);
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation) return error("Percakapan Live Chat tidak ditemukan.", 404);
    if (!(isProcurement(user) || user.role === "vendor" && conversation.vendor_id === user.id)) return error("Akses percakapan ditolak.", 403);
    if (conversation.status === "closed" && (user.role === "vendor" || !conversation.can_reply_offline)) return supportInactive();
    if (isProcurement(user) && conversation.status !== "closed" && (conversation.status !== "active" || conversation.assigned_to !== user.id)) {
      return error("Hanya agen yang sudah mengambil chat ini yang dapat membalas.", 403);
    }
    const body = await request.json().catch(() => ({}));
    const message = String(body.body || "").trim();
    if (!message) return error("Isi pesan wajib diisi.");
    if (message.length > MAX_MESSAGE) return error("Pesan maksimal " + MAX_MESSAGE + " karakter.");
    const senderRole = user.role === "vendor" ? "vendor" : "procurement";
    const messageId = makeId("sm");
    const createdAt = now();
    const authorized = senderRole === "vendor" ? `c.status IN ('waiting', 'active') AND ${vendorChatIsLive} AND c.vendor_id = ?5 AND c.vendor_session_hash = ?8` : `((c.status = 'active' AND c.assigned_to = ?5 AND ${vendorChatIsLive}) OR (${supportOfflineReplyAllowed}))
         AND EXISTS (${liveAgentSessions("?5")})
         AND ${validSupportSession("?5", "?8", "'procurement', 'admin'")}`;
    const [insert] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO support_messages (id, conversation_id, sender_id, sender_role, body, created_at, sender_name_snapshot)
         SELECT ?3, c.id, ?5, ?6, ?7, ?1, ?9 FROM support_conversations c
         WHERE c.id = ?4 AND (${authorized})`
      ).bind(createdAt, createdAt - SUPPORT_PRESENCE_MS, messageId, conversationId, user.id, senderRole, message, tokenHash, senderRole === "procurement" ? user.name : null),
      env.DB.prepare(
        `UPDATE support_conversations SET updated_at = ?1, last_message_at = ?1,
           first_agent_reply_at = CASE WHEN ?2 = 'procurement' THEN COALESCE(first_agent_reply_at, ?1) ELSE first_agent_reply_at END,
           vendor_seen_at = CASE WHEN ?2 = 'vendor' THEN ?1 ELSE vendor_seen_at END
         WHERE id = ?3 AND EXISTS (SELECT 1 FROM support_messages WHERE id = ?4)`
      ).bind(createdAt, senderRole, conversationId, messageId)
    ]);
    if (!insert.meta?.changes) return supportInactive();
    await audit(env, user.id, "support_chat_message", messageId);
    await supportBroadcast(env, "support:" + conversationId, { type: "support_message", messageId, senderRole });
    await supportBroadcast(env, "support_inbox", { type: "support_inbox_update", conversationId });
    return json({ message: { id: messageId, conversation_id: conversationId, sender_id: user.id, sender_role: senderRole, body: message, created_at: createdAt, sender_name: user.name, is_automatic: 0 } }, 201);
  }
  if (path === "/api/admin/live-chat/unread" && method === "GET") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat melihat antrean Live Chat.", 403);
    return json({ awaitingCount: await countSupportAwaiting(env) });
  }
  if (path === "/api/admin/live-chat/conversations" && method === "GET") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat melihat antrean Live Chat.", 403);
    const wanted = url.searchParams.get("status") || "open";
    if (!["open", "waiting", "active", "closed", "all", "history", "unanswered", "dashboard"].includes(wanted)) return error("Filter status tidak valid.");
    await archiveInactiveSupport(env);
    await releaseStaleSupportAgents(env);
    if (wanted === "unanswered" && url.searchParams.get("fields") === "timestamps") {
      return json({ conversations: await supportUnreadTimestamps(env.DB) });
    }
    if (wanted === "dashboard") {
      const [threads, agents] = await Promise.all([
        supportInboxRows(env, "all"),
        supportAgentRows(env, user.role === "admin" ? null : user.id)
      ]);
      const conversations2 = threads.filter((row) => row.status === "waiting" || row.status === "active");
      const history = threads.filter((row) => row.status === "closed");
      const unanswered = threads.filter((row) => row.awaiting_reply).sort((a, b) => Number(a.first_unanswered_at || a.last_message_at || a.created_at) - Number(b.first_unanswered_at || b.last_message_at || b.created_at));
      return json({
        conversations: conversations2,
        history,
        unanswered,
        agents,
        awaitingCount: unanswered.length,
        unansweredCount: unanswered.length,
        activeCount: conversations2.length,
        historyCount: history.length,
        serverTime: now()
      });
    }
    const conversations = await supportInboxRows(env, wanted);
    const awaitingCount = wanted === "unanswered" ? conversations.length :
      wanted === "all" ? conversations.filter(row => row.awaiting_reply).length : await countSupportAwaiting(env);
    return json({ conversations, awaitingCount });
  }
  if (path === "/api/admin/live-chat/vendors" && method === "GET") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat memilih Vendor.", 403);
    const search = (url.searchParams.get("q") || "").trim().toLowerCase();
    if (search.length > 120) return error("Pencarian maksimal 120 karakter.");
    const { results } = await env.DB.prepare(
      `SELECT id, username, name FROM users
       WHERE role = 'vendor' AND status = 'active' AND removal_batch IS NULL
         AND (?1 = '' OR instr(lower(name), ?1) OR instr(lower(username), ?1))
       ORDER BY name COLLATE NOCASE, username LIMIT 51`
    ).bind(search).all();
    return json({ vendors: results.slice(0, 50), hasMore: results.length > 50 });
  }
  if (path === "/api/admin/live-chat/conversations" && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk membuka Live Chat.", 401);
    if (!isProcurement(session.user)) return error("Hanya Procurement yang dapat memulai percakapan.", 403);
    const body = await request.json().catch(() => ({}));
    const message = typeof body.body === "string" ? body.body.trim() : "";
    if (!message || message.length > MAX_MESSAGE) return error("Isi pesan pertama antara 1 dan " + MAX_MESSAGE + " karakter.");
    if (typeof body.vendorId !== "string" || !body.vendorId || body.vendorId.length > 120) return error("Pilih vendor terdaftar.");
    if (typeof body.requestId !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.requestId)) return error("Permintaan pesan tidak valid.");
    return startProcurementChat(env, session, body.vendorId, message, body.requestId);
  }
  if (path === "/api/admin/live-chat/agents" && method === "GET") {
    const user = await requireUser(request, env);
    if (user.role !== "admin") return error("Akses monitoring khusus Superadmin.", 403);
    return json({ agents: await supportAgentRows(env) });
  }
  if (path === "/api/admin/live-chat/availability" && method === "PATCH") {
    const session = await getSession(request, env);
    if (!session) return error("Sesi Procurement berakhir.", 401);
    const { user, tokenHash } = session;
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat membuka sesi agen.", 403);
    const updatedAt = now();
    const [previous, heartbeat] = await env.DB.batch([
      env.DB.prepare(`SELECT EXISTS (${liveAgentSessions("?3")}) AS is_live`).bind(updatedAt, updatedAt - SUPPORT_PRESENCE_MS, user.id),
      env.DB.prepare(
        `INSERT INTO support_agent_sessions (token_hash, seen_at)
         SELECT ?3, ?1 WHERE ${validSupportSession("?2", "?3", "'procurement', 'admin'")}
         ON CONFLICT(token_hash) DO UPDATE SET seen_at = MAX(support_agent_sessions.seen_at, excluded.seen_at)`
      ).bind(updatedAt, user.id, tokenHash)
    ]);
    if (!heartbeat.meta?.changes) return error("Sesi Procurement berakhir.", 401);
    if (!previous.results?.[0]?.is_live) {
      await supportBroadcast(env, "support_inbox", { type: "support_inbox_update", presenceChanged: true });
    }
    const vendors = await env.DB.prepare(`SELECT p.user_id, MAX(p.seen_at) AS seen_at
      FROM portal_presence p
      CROSS JOIN sessions s ON s.token_hash = p.session_hash AND s.user_id = p.user_id
      CROSS JOIN users u ON u.id = p.user_id
      WHERE p.seen_at >= ?1 AND ${sessionWindow("s", "?2")} AND s.password_change_required = 0
        AND s.password_version = u.password_version AND u.temporary_password_expires_at IS NULL
        AND u.removal_batch IS NULL AND u.status = 'active' AND u.role = 'vendor'
      GROUP BY p.user_id`).bind(updatedAt - PORTAL_PRESENCE_MS, updatedAt).all();
    return json({ ok: true, status: "online", serverTime: updatedAt, vendors: vendors.results.map(v => ({
      id: v.user_id, expiresAt: v.seen_at + PORTAL_PRESENCE_MS
    })) });
  }
  const supportClaimMatch = path.match(/^\/api\/admin\/live-chat\/conversations\/([^/]+)\/claim$/);
  if (supportClaimMatch && method === "POST") {
    const session = await getSession(request, env);
    if (!session) return error("Sesi Procurement berakhir.", 401);
    const { user, tokenHash } = session;
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mengambil percakapan.", 403);
    const conversationId = decodeURIComponent(supportClaimMatch[1]);
    await archiveInactiveSupport(env, { conversationId });
    await releaseStaleSupportAgents(env, conversationId);
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation) return error("Percakapan tidak tersedia.", 404);
    const reopening = conversation.status === "closed";
    if (reopening && !conversation.can_reopen) {
      return error(conversation.vendor_online ? "Hanya percakapan terbaru yang dapat dilanjutkan." : "Vendor belum online. Percakapan dapat diambil setelah Vendor membuka Live Chat.", 409);
    }
    if (!reopening && (conversation.status !== "waiting" || conversation.assigned_to)) return error("Percakapan sudah diambil agen lain.", 409);
    const claimedAt = now();
    const claimed = await env.DB.prepare(
      `UPDATE support_conversations AS c SET assigned_to = ?3, status = 'active', assigned_at = ?1, closed_at = NULL, updated_at = ?1,
         vendor_session_hash = CASE WHEN c.status = 'closed' THEN ${supportVendorSessionToken} ELSE c.vendor_session_hash END,
         vendor_seen_at = CASE WHEN c.status = 'closed' THEN ?1 ELSE c.vendor_seen_at END
       WHERE c.id = ?4 AND ((c.status = 'waiting' AND c.assigned_to IS NULL)
         OR (c.status = 'closed' AND c.id = ${latestSupportConversation} AND ${supportVendorSessionActive}))
         AND (c.status = 'closed' OR ${vendorChatIsLive})
         AND EXISTS (${liveAgentSessions("?3")})
         AND ${validSupportSession("?3", "?5", "'procurement', 'admin'")}`
    ).bind(claimedAt, claimedAt - SUPPORT_PRESENCE_MS, user.id, conversationId, tokenHash).run();
    if (!claimed.meta?.changes) return error("Chat sudah diambil, Vendor sedang tidak aktif, atau status Anda tidak aktif.", 409);
    await audit(env, user.id, "support_chat_claim", conversationId);
    await supportBroadcast(env, "support:" + conversationId, { type: "support_assignment", status: "active", agentId: user.id });
    await supportBroadcast(env, "support_inbox", { type: "support_inbox_update", conversationId });
    if (reopening) await notifyDirectory(env, { supportVendorId: conversation.vendor_id });
    return json({ conversation: await getSupportConversation(env, conversationId) });
  }
  const supportCloseMatch = path.match(/^\/api\/admin\/live-chat\/conversations\/([^/]+)\/close$/);
  if (supportCloseMatch && method === "POST") {
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat menutup percakapan.", 403);
    const conversationId = decodeURIComponent(supportCloseMatch[1]);
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation || conversation.status === "closed") return error("Percakapan tidak tersedia atau sudah ditutup.", 404);
    if (conversation.assigned_to && conversation.assigned_to !== user.id && user.role !== "admin") {
      return error("Hanya agen yang menangani atau Super Admin yang dapat menutup chat.", 403);
    }
    const result = await env.DB.prepare(
      `UPDATE support_conversations SET status = 'closed', closed_at = ?1, updated_at = ?1
       WHERE id = ?2 AND status IN ('waiting', 'active') AND (assigned_to IS NULL OR assigned_to = ?3 OR ?4)`
    ).bind(now(), conversationId, user.id, Number(user.role === "admin")).run();
    if (!result.meta?.changes) return error("Status chat telah berubah. Muat ulang antrean.", 409);
    await audit(env, user.id, "support_chat_close", conversationId);
    await supportBroadcast(env, "support:" + conversationId, { type: "support_closed" });
    await supportBroadcast(env, "support_inbox", { type: "support_inbox_update", conversationId });
    return json({ ok: true, status: "closed" });
  }
  const supportWsMatch = path.match(/^\/api\/live-chat\/conversations\/([^/]+)\/ws$/);
  if (supportWsMatch && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Unauthorized", 401);
    const { user } = session;
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return error("WebSocket upgrade required.", 426);
    const conversationId = decodeURIComponent(supportWsMatch[1]);
    const conversation = await getSupportConversation(env, conversationId);
    if (!conversation || !(isProcurement(user) || user.role === "vendor" && conversation.vendor_id === user.id)) {
      return error("Akses percakapan ditolak.", 403);
    }
    if (user.role === "vendor" && !await renewVendorSupport(env, session, conversationId)) return supportInactive();
    return forwardSupportSocket(request, env, session, conversationId);
  }
  if (path === "/api/admin/live-chat/ws" && method === "GET") {
    const session = await getSession(request, env);
    if (!isProcurement(session?.user)) return error("Hanya Procurement yang dapat membuka koneksi antrean.", 403);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return error("WebSocket upgrade required.", 426);
    return forwardSupportSocket(request, env, session);
  }
  const fileMatch = path.match(/^\/api\/files\/([^/]+)$/);
  if (fileMatch && method === "GET") {
    const session = await getSession(request, env);
    if (!session) return error("Silakan login untuk mengunduh file.", 401);
    return handleFileDownload(env, session, decodeURIComponent(fileMatch[1]));
  }
  const publishMatch = path.match(/^\/api\/files\/([^/]+)\/publish$/);
  if (publishMatch && method === "POST") {
    if (!env.FILES) return error("Penyimpanan lampiran belum diaktifkan.", 503);
    const user = await requireUser(request, env);
    if (!isProcurement(user)) return error("Hanya Procurement yang dapat mempublikasikan file sanitasi.", 403);
    const originalId = decodeURIComponent(publishMatch[1]);
    const original = await env.DB.prepare(
      `SELECT f.*, m.visibility AS message_visibility, COALESCE(f.topic_id, m.topic_id) AS effective_topic_id
       FROM files f LEFT JOIN messages m ON m.id = f.message_id
       LEFT JOIN topics t ON t.id = COALESCE(f.topic_id, m.topic_id)
       WHERE f.id = ? AND t.deleted_at IS NULL`
    ).bind(originalId).first();
    if (!original || original.message_visibility && original.message_visibility !== "visible" && user.role !== "admin" || original.access !== "private") return error("File privat tidak ditemukan.", 404);
    const form = await request.formData();
    const sanitized = form.get("file");
    if (!sanitized || typeof sanitized !== "object" || !("size" in sanitized) || sanitized.size < 1) {
      return error("Pilih file sanitasi pengganti.");
    }
    if (sanitized.size > MAX_FILE_BYTES) return error("Ukuran file maksimal 2 MB.");
    if (!allowedUpload(sanitized)) return error("Format file sanitasi tidak diizinkan.");
    const record = await uploadR2File(
      env,
      sanitized,
      original.project_id,
      original.effective_topic_id,
      original.message_id,
      user,
      "shared",
      original.id
    );
    if (!record) return error("File privat tidak ditemukan.", 404);
    await audit(env, user.id, "file_sanitized_publish", record.id, original.project_id);
    if (original.effective_topic_id) {
      await broadcast(env, original.effective_topic_id, { type: "file_published", fileId: record.id });
      if (!await getTopicContext(env, original.effective_topic_id)) return error("File privat tidak ditemukan.", 404);
    }
    return json({ file: record }, 201);
  }
  return error("Endpoint tidak ditemukan.", 404);
}
__name(routeApi, "routeApi");
async function servePortalMusic(request, assets) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const asset = await assets.fetch(new Request(new URL("/media/sicepat-melayani.mp3", request.url), {
    method: request.method,
    headers: { "accept-encoding": "identity" }
  }));
  if (!asset.ok || !asset.headers.get("content-type")?.startsWith("audio/mpeg")) {
    return error("File musik tidak tersedia.", 404);
  }
  const headers = new Headers(asset.headers);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "public, max-age=86400, no-transform");
  const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("range") || "");
  const ifRange = request.headers.get("if-range");
  const sameVersion = !ifRange || ifRange.startsWith('"') && ifRange === headers.get("etag") || ifRange === headers.get("last-modified");
  if (request.method === "HEAD" || !range || !sameVersion || !(range[1] || range[2])) {
    return new Response(asset.body, { status: 200, headers });
  }
  const [, first, last] = range;
  const audio = await asset.arrayBuffer();
  const length = audio.byteLength;
  const start = first ? Number(first) : Math.max(length - Number(last), 0);
  const end = first && last ? Math.min(Number(last), length - 1) : length - 1;
  headers.delete("content-encoding");
  if (start > end) {
    headers.set("content-range", `bytes */${length}`);
    headers.set("content-length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("content-range", `bytes ${start}-${end}/${length}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(audio.slice(start, end + 1), { status: 206, headers });
}
__name(servePortalMusic, "servePortalMusic");
var index_default = {
  async scheduled(event, env) {
    if (event.cron === LOGOUT_CRON) {
      await expireOlderSessions(env.DB, event.scheduledTime);
      portalCountCache.delete(env.DB);
      await notifyDirectory(env, { expireSessions: true });
      return;
    }
    await syncBidDocuments(env);
  },
  async fetch(request, env, executionContext) {
    const url = new URL(request.url);
    const legacyPaths = {auction:"reverse-auction",operasional:"projects","custom-2-rain":"custom-2","timeline-shell":"timeline"};
    const slug=url.pathname.slice(1).replace(/\.html$/,"");
    if(Object.hasOwn(legacyPaths,slug)){
      return new Response('<!doctype html><meta charset="utf-8"><script src="/views/redirect.js"></script>',{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
    }
    if (/^\/views\/(?:room|features|rain)(?:\.html)?\/?$/.test(url.pathname)) {
      const asset = await env.ASSETS.fetch(request);
      const headers = new Headers(asset.headers);
      headers.set("X-Frame-Options", "SAMEORIGIN");
      headers.set("Content-Security-Policy", "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; object-src 'none'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src 'self' https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://www.google.com/recaptcha/ ws: wss:; font-src 'self'");
      return new Response(asset.body, { status: asset.status, headers });
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        if (url.pathname === "/api/portal-music") return await servePortalMusic(request, env.ASSETS);
        const response = await routeApi(request, env, executionContext);
        if (request.method !== "GET" && response.ok && (["/api/login", "/api/logout"].includes(url.pathname) || url.pathname.startsWith("/api/admin/users/"))) {
          portalCountCache.delete(env.DB);
        }
        return response;
      } catch (err) {
        console.error("API error:", err);
        return error("Terjadi kesalahan server. Periksa Worker Logs untuk detail.", 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
var ChatRoom = class extends DurableObject {
  static {
    __name(this, "ChatRoom");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/directory-connect") return this.connectDirectory(request);
    if (url.pathname === "/directory-change" && request.method === "POST") {
      await this.notifyDirectory(await request.json());
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/directory-topic-notification" && request.method === "POST") {
      await this.notifyTopicMessage(await request.json());
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/topic-push" && request.method === "POST") {
      await enqueueTopicPush(this.env, this.ctx.storage, await request.text());
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/connect" || url.pathname === "/support-connect") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }
      const expiresAt = Number(request.headers.get("x-vdp-session-expires"));
      if (!Number.isSafeInteger(expiresAt) || expiresAt <= now()) {
        return new Response("Unauthorized", { status: 401 });
      }
      const userId = request.headers.get("x-vdp-user-id");
      const role = request.headers.get("x-vdp-user-role");
      const tokenHash = request.headers.get("x-vdp-session-hash");
      const topicId = request.headers.get("x-vdp-topic-id");
      const support = url.pathname === "/support-connect";
      const supportId = support ? request.headers.get("x-vdp-support-id") : null;
      return this.ctx.blockConcurrencyWhile(async () => {
        const session = await getSession(request, this.env);
        if (!session || session.tokenHash !== tokenHash || session.user.id !== userId || session.user.role !== role) {
          return new Response("Unauthorized", { status: 401 });
        }
        if (support) {
          if (supportId) {
            const conversation = await getSupportConversation(this.env, supportId);
            if (!conversation || conversation.status === "closed" || !isProcurement(session.user) && !await renewVendorSupport(this.env, session, supportId)) {
              return new Response("Forbidden", { status: 403 });
            }
          } else if (!isProcurement(session.user)) {
            return new Response("Forbidden", { status: 403 });
          }
        } else {
          const context = await getTopicContext(this.env, topicId);
          const accessError = await topicAccessError(this.env, context, session);
          if (accessError) return accessError;
        }
        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({ userId, role, tokenHash, expiresAt, topicId, support, supportId, passwordVersion: session.passwordVersion });
        return new Response(null, { status: 101, webSocket: client });
      });
    }
    if (url.pathname === "/broadcast" && request.method === "POST") {
      const sockets = this.ctx.getWebSockets();
      if (!sockets.length) return new Response(null, { status: 204 });
      const payload = await request.text();
      let event = {};
      try {
        event = JSON.parse(payload);
      } catch {
      }
      const topicId = request.headers.get("x-vdp-topic-id");
      const deleted = event.type === "topic_deleted" || topicId && !await getTopicContext(this.env, topicId);
      const revoked = event.type === "revoke_user" ? /* @__PURE__ */ new Set([event.userId]) : event.type === "revoke_users" ? new Set(event.userIds) : null;
      const revocationEvent = revoked || ["revoke_session", "revoke_topic_access", "revoke_password_sessions", "topic_moved"].includes(event.type);
      const validTokens = deleted || revocationEvent ? null : await currentSocketTokens(sockets, this.env, Boolean(topicId));
      for (const socket of sockets) {
        try {
          const attachment = socket.deserializeAttachment();
          if (deleted) {
            socket.close(1008, "Topic deleted");
            continue;
          }
          if (event.type === "revoke_session") {
            if (!attachment?.tokenHash || attachment.tokenHash === event.tokenHash) socket.close(1008, "Session revoked");
            continue;
          }
          if (event.type === "revoke_topic_access") {
            if (attachment?.role === "vendor") socket.close(1008, "Topic access changed");
            continue;
          }
          if (event.type === "topic_moved") {
            socket.close(1008, "Topic access changed");
            continue;
          }
          if (event.type === "revoke_password_sessions") {
            if (attachment?.userId === event.userId && (attachment.passwordVersion ?? 0) < event.passwordVersion) {
              socket.close(1008, "Session revoked");
            }
            continue;
          }
          if (revoked) {
            if (revoked.has(attachment?.userId)) socket.close(1008, "Session revoked");
            continue;
          }
          if (socketExpired(attachment, now())) {
            socket.close(1008, "Session expired");
            continue;
          }
          if ((attachment.support || isProcurement({ role: attachment.role })) && !validTokens?.has(attachment.tokenHash)) {
            socket.close(1008, "Session revoked");
            continue;
          }
          socket.send(payload);
          if (attachment.supportId && event.type === "support_closed") {
            socket.close(1e3, "Conversation closed");
          }
          if (event.type === "project_status" && event.status === "closed" && attachment.role === "vendor") {
            socket.close(1008, "Project closed");
          }
        } catch {
          try {
            socket.close(1011, "Broadcast failed");
          } catch {
          }
        }
      }
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  }
  connectDirectory(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const tokenHash = request.headers.get("x-vdp-directory-token") || null;
    const userId = request.headers.get("x-vdp-directory-user") || null;
    const role = request.headers.get("x-vdp-directory-role") || null;
    const client = request.headers.get("x-vdp-directory-client");
    const tags = ["directory"];
    if (tokenHash && userId) {
      tags.push(`directory:user:${userId}`);
      if (role === "vendor") tags.push("directory:vendor");
      else if (isProcurement({ role })) tags.push("directory:staff");
      if (role === "admin") tags.push("directory:admin");
    }
    if (client) {
      const tag = `directory:client:${client}`;
      if (this.ctx.getWebSockets(tag).length >= 48) {
        return new Response("Too many directory connections", { status: 429 });
      }
      tags.push(tag);
    }
    const [browser, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, tags);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    server.serializeAttachment({ tokenHash, directory: true, expiresAt: Number(request.headers.get("x-vdp-directory-expires")) });
    return new Response(null, { status: 101, webSocket: browser });
  }
  async alarm() {
    await runTopicPushJob(this.env, this.ctx.storage);
  }
  async notifyTopicMessage({ topicId, messageId }) {
    const sockets = this.ctx.getWebSockets("directory");
    const bySocket = [];
    for (const socket of sockets) {
      try {
        const attachment = socket.deserializeAttachment();
        if (socketExpired(attachment, now())) { socket.close(1008, "Session expired"); continue; }
        if (attachment?.tokenHash) bySocket.push([socket, attachment.tokenHash]);
      } catch {
      }
    }
    const tokens = [...new Set(bySocket.map(([, token]) => token))];
    const valid = await eligibleNotificationTokens(this.env, messageId, tokens);
    const signal = JSON.stringify({ type: "topic_notification", topicId, messageId });
    for (const [socket, token] of bySocket) {
      if (!valid.has(token)) continue;
      try {
        socket.send(signal);
      } catch {
        try {
          socket.close(1011, "Broadcast failed");
        } catch {
        }
      }
    }
  }
  async notifyDirectory({ publicChange, announcementChange, adminChange, readerId, sessions, unlockedTopicId, supportVendorId, noticeId, expireSessions }) {
    if (expireSessions) {
      for (const socket of this.ctx.getWebSockets("directory")) {
        try {
          if (socketExpired(socket.deserializeAttachment(), now())) socket.close(1008, "Session expired");
        } catch { /* Already closed. */ }
      }
      return;
    }
    let sockets;
    if (publicChange || announcementChange) {
      sockets = this.ctx.getWebSockets("directory");
    } else if (adminChange) {
      sockets = this.ctx.getWebSockets("directory:admin");
    } else if (supportVendorId) {
      sockets = this.ctx.getWebSockets(`directory:user:${supportVendorId}`);
    } else if (readerId) {
      sockets = this.ctx.getWebSockets(`directory:user:${readerId}`);
    } else {
      sockets = sessions ? [] : this.ctx.getWebSockets("directory:staff");
      if (sessions || unlockedTopicId) {
        const vendors = this.ctx.getWebSockets("directory:vendor");
        if (vendors.length) {
          const bySocket = vendors.map((socket) => [socket, socket.deserializeAttachment()?.tokenHash]);
          if (unlockedTopicId) {
            const connected = [...new Set(bySocket.map(([, token]) => token).filter(Boolean))];
            const { results } = await this.env.DB.prepare(
              `SELECT tu.session_token_hash FROM topic_unlocks tu
               JOIN json_each(?) AS connected ON connected.value = tu.session_token_hash
               JOIN topics t ON t.id = tu.topic_id JOIN projects p ON p.id = t.project_id
               WHERE tu.topic_id = ? AND t.deleted_at IS NULL
                 AND t.is_hidden = 0 AND p.is_hidden = 0 AND p.status = 'open'`
            ).bind(JSON.stringify(connected), unlockedTopicId).all();
            sessions = results.map((row) => row.session_token_hash);
          }
          const allowed = new Set(sessions);
          sockets.push(...bySocket.filter(([, token]) => allowed.has(token)).map(([socket]) => socket));
        }
      }
    }
    const valid = publicChange || announcementChange ? null : await currentSocketTokens(sockets, this.env, false);
    const signal = supportVendorId ? '{"type":"support_changed"}' : announcementChange ? ANNOUNCEMENT_SIGNAL : DIRECTORY_SIGNAL;
    for (const socket of sockets) {
      try {
        const attachment = socket.deserializeAttachment();
        if (socketExpired(attachment, now())) {
          socket.close(1008, "Session expired");
        } else if (valid && !valid.has(attachment?.tokenHash)) {
          socket.close(1008, "Session revoked");
        } else {
          socket.send(signal);
          if (noticeId && socket.deserializeAttachment()?.tokenHash) socket.send(JSON.stringify({
            type: "portal_notice", noticeId, scope: supportVendorId ? "support" : undefined
          }));
        }
      } catch {
        try {
          socket.close(1011, "Broadcast failed");
        } catch {
        }
      }
    }
  }
  async webSocketMessage(socket, message) {
    if (message === "authping") {
      try {
        const attachment = socket.deserializeAttachment();
        if (attachment?.directory) return;
        if (attachment?.topicId && !await getTopicContext(this.env, attachment.topicId)) {
          socket.close(1008, "Topic deleted");
          return;
        }
        if (socketExpired(attachment, now())) {
          socket.close(1008, "Session expired");
        } else if (!attachment.tokenHash || !await getSessionByHash(attachment.tokenHash, this.env)) {
          socket.close(1008, "Session revoked");
        } else if (attachment.supportId && attachment.role === "vendor" && !await renewVendorSupport(this.env, {
          user: { id: attachment.userId },
          tokenHash: attachment.tokenHash
        }, attachment.supportId)) {
          socket.close(1008, "Conversation closed");
        } else {
          socket.send("pong");
        }
      } catch {
        try {
          socket.close(1011, "Session check failed");
        } catch {
        }
      }
    }
  }
  webSocketClose(socket) {
    try {
      socket.close();
    } catch {
    }
  }
  webSocketError(socket) {
    try {
      socket.close(1011, "WebSocket error");
    } catch {
    }
  }
};
export {
  ChatRoom,
  index_default as default
};
