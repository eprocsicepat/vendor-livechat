(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const statuses = {draft: "Draf", live: "Live", paused: "Dijeda", closed: "Ditutup", cancelled: "Dibatalkan"};
  const staffActions = {
    draft: [["live", "Mulai Submit Penawaran"], ["cancelled", "Batalkan Submit Penawaran"]],
    live: [["paused", "Jeda"], ["closed", "Tutup Submit Penawaran"], ["cancelled", "Batalkan Submit Penawaran"]],
    paused: [["live", "Lanjutkan Submit Penawaran"], ["closed", "Tutup Submit Penawaran"], ["cancelled", "Batalkan Submit Penawaran"]]
  };
  const state = {user: null, auctions: [], selected: new URLSearchParams(location.search).get("selected") || "", detail: null, offset: 0, revision: 0, busy: false, refreshing: false, statusFilter: "all"};
  const workspace = window.parent !== window && new URLSearchParams(location.search).has("workspace");
  let startCreate = new URLSearchParams(location.search).has("create");
  function publishList(auctions) {
    if (workspace) window.parent.postMessage({
      type: "auction-list",
      serverTime: Date.now() + state.offset,
      auctions: auctions.map(({id, reference, title, deadline, status, bid_count, vendor_count, my_acknowledged_at}) =>
        ({id, reference, title, deadline, status, bid_count, vendor_count, my_acknowledged_at}))
    }, location.origin);
  }
  let finalReport = null;
  let pendingBid = null;
  let driveStatusUserId = "";
  const dateTime = value => new Intl.DateTimeFormat("id-ID", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta"}).format(value) + " WIB";
  const dateTimeShort = value => new Intl.DateTimeFormat("id-ID", {day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta"}).format(value).replace(",", "") + " WIB";
  // The portal stores Super Admin accounts with the "admin" role.
  const isStaff = () => ["procurement", "admin"].includes(state.user?.role);
  const url = (id, action) => "/api/auctions/" + encodeURIComponent(id) + (action ? "/" + action : "");
  const statusName = status => statuses[status] || status;
  const statusFilters = [
    ["all", "Semua", () => true],
    ["live", "Live", a => ["live", "paused"].includes(a.status)],
    ["draft", "Draf", a => a.status === "draft"],
    ["closed", "Ditutup", a => ["closed", "cancelled"].includes(a.status)],
  ];
  // The API records sen/cents for IDR and USD. Display defaults for IDR differ across browsers.
  const digits = currency => ["IDR", "USD"].includes(currency) ? 2 : new Intl.NumberFormat("id-ID", {style: "currency", currency}).resolvedOptions().maximumFractionDigits;
  const money = (amount, currency) => new Intl.NumberFormat("id-ID", {style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: digits(currency)}).format(amount / 10 ** digits(currency));
  // Harga penawaran selalu exclude PPN; tarif efektif umum yang dipakai 11%.
  const PPN_RATE = 0.11;
  const ppnOf = amount => Math.round(amount * PPN_RATE);

  let clientInfoPromise = null;
  function collectClientInfo() {
    clientInfoPromise ||= (async () => {
      const info = {
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
        lang: navigator.language || "",
        platform: navigator.userAgentData?.platform || navigator.platform || "",
        mobile: navigator.userAgentData?.mobile ?? /Mobi|Android/i.test(navigator.userAgent),
        screen: screen.width + "x" + screen.height + " @" + (devicePixelRatio || 1) + "x",
        cores: navigator.hardwareConcurrency || null,
        memory: navigator.deviceMemory || null,
        touch: navigator.maxTouchPoints || 0,
      };
      info.geo = await new Promise(resolve => {
        if (!navigator.geolocation) return resolve({ error: "unsupported" });
        navigator.geolocation.getCurrentPosition(
          p => resolve({ lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }),
          e => resolve({ error: e.code === 1 ? "denied" : "unavailable" }),
          { timeout: 5000, maximumAge: 300000 }
        );
      });
      return JSON.stringify(info);
    })();
    return clientInfoPromise;
  }

  async function api(path, data) {
    const options = {credentials: "same-origin", cache: "no-store"};
    if (data instanceof FormData) Object.assign(options,{method:"POST",body:data});
    else if (data !== undefined) Object.assign(options, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(data)});
    let response;
    try { response = await fetch(path, options); }
    catch { throw new Error("Server Submit Penawaran belum dapat dihubungi. Periksa koneksi dan coba lagi."); }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw Object.assign(new Error(result?.error || "Server Submit Penawaran belum dapat memproses permintaan."), {status: response.status});
    return result;
  }

  function message(text, error = false) {
    $("feedback").textContent = text;
    $("feedback").classList.toggle("error", error);
    if (error) $("feedback").scrollIntoView({block:"center"});
  }
  function clearRoom() {
    state.detail = null;
    finalReport = null;
    pendingBid = null;
    $("detail").hidden = true;
    $("amount").value = "";
    $("bid-document").value = "";
    $("form-dialog").close();
    for (const id of ["title", "ref", "spec", "members", "events", "bids", "form-fields",
      "report-title", "report-ref", "report-spec", "report-results"]) $(id).replaceChildren();
  }
  function failure(error) {
    if ([401, 403].includes(error.status)) {
      clearRoom();
      state.user = null;
      state.auctions = [];
      publishList([]);
      state.selected = "";
      state.revision++;
      driveStatusUserId = "";
      for (const id of ["identity", "auctions", "detail", "new", "drive-setup"]) $(id).hidden = true;
    } else if (error.status === 404) clearRoom();
    message(error.message || "Gagal menghubungi server. Coba lagi.", true);
  }

  function table(target, headings, rows, empty) {
    const wrap = document.createElement("div");
    if (!rows.length) {
      wrap.className = "empty";
      wrap.textContent = empty;
    } else {
      wrap.className = "tbl-wrap";
      const table = document.createElement("table");
      table.className = "tbl";
      const header = table.createTHead().insertRow();
      for (const heading of headings) {
        const th = document.createElement("th"); th.scope = "col"; th.textContent = heading; header.append(th);
      }
      const body = table.createTBody();
      for (const row of rows) {
        const tr = body.insertRow();
        row.forEach((value, i) => {
          const td = tr.insertCell();
          td.dataset.label = headings[i] || "";
          td.append(value instanceof Node ? value : String(value));
        });
      }
      wrap.append(table);
    }
    $(target).replaceChildren(wrap);
  }

  function addAction(label, action, primary = false) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "btn " + (primary ? "p" : ""); button.textContent = label;
    button.addEventListener("click", action); $("actions").append(button);
  }

  function bidQuota(detail) {
    const submissions = detail.events.filter(event => event.type === "bid");
    const used = Math.max(detail.bids[0]?.bid_count || 0, submissions.length);
    const negotiation = !!detail.auction.extension;
    const remaining = negotiation
      ? (used >= 1 && used <= 2 && !submissions.some(e => e.negotiation) ? 1 : 0)
      : Math.max(0, 2 - used);
    const reason = negotiation ? (used ? "Jatah nego habis." : "Nego memerlukan penawaran awal.")
      : used > 2 ? "Jatah habis." : "Batas 2 penawaran tercapai. Nego hanya melalui undangan Perpanjangan Terbatas.";
    return { used, remaining, negotiation, reason };
  }

  function controls() {
    const {auction, assignment, bids} = state.detail;
    const open = ["draft", "live", "paused"].includes(auction.status);
    $("actions").replaceChildren();
    $("bid-form").hidden = true;
    $("vendor-offer-requirements").hidden = true;
    if (isStaff()) {
      $("operation").hidden = !open;
      $("action-title").textContent = "Kontrol Procurement";
      for (const [status, label] of staffActions[auction.status] || []) {
        addAction(label, () => {
          if (["cancelled", "closed"].includes(status) && !confirm(label + " ini? Penawaran baru akan ditutup.")) return;
          mutate("status", {status}, "Status Submit Penawaran diperbarui.");
        }, status === "live");
      }
      if (open && !bids.length) addAction("Revisi RFQ", revisionDialog);
      return;
    }
    $("operation").hidden = false;
    $("vendor-offer-requirements").hidden = false;
    const { remaining, negotiation, reason } = bidQuota(state.detail);
    $("action-title").textContent = negotiation ? "Nego Anda" : "Penawaran Anda";
    const acknowledged = Boolean(assignment?.acknowledged_at);
    const help = document.createElement("p");
    if (!open) help.textContent = "Penerimaan penawaran sudah berakhir.";
    else if (!remaining) help.textContent = reason;
    else if (!acknowledged) help.textContent = "Baca spesifikasi RFQ di atas dan konfirmasikan sebelum mengirim penawaran.";
    else if (auction.status === "live") help.textContent = bids.length ? "Masukkan harga yang lebih rendah dari penawaran terakhir Anda." : "RFQ sudah dikonfirmasi. Masukkan penawaran pertama Anda.";
    else help.textContent = "RFQ sudah dikonfirmasi. Penawaran tersedia saat Submit Penawaran berlangsung.";
    if (open && remaining) help.textContent += negotiation ? " Kesempatan nego 1 kali." : " Sisa " + remaining + " dari 2 penawaran.";
    $("actions").append(help);
    if (!remaining) return;
    if (open && !acknowledged) addAction("Saya sudah membaca RFQ", async () => mutate("ack", {rfqVersion: auction.rfq_version, clientInfo: await collectClientInfo()}, "Konfirmasi RFQ tersimpan."), true);
    if (auction.status === "live" && acknowledged) {
      $("bid-form").hidden = false;
      $("bid-form").querySelector('button[type="submit"]').textContent = negotiation ? "Kirim nego" : "Kirim penawaran";
      $("amount-label").textContent = "Penawaran Harga (" + auction.currency + " - Excl PPN)";
      const unit = String(1 / 10 ** digits(auction.currency));
      $("amount").step = unit; $("amount").min = unit;
    }
  }

  function eventText(event, currency) {
    let detail = {};
    try { detail = JSON.parse(event.detail || "{}"); } catch {}
    switch (event.type) {
      case "created": return "Sesi Submit Penawaran dibuat";
      case "ack": return "RFQ dikonfirmasi";
      case "bid": return (event.negotiation ? "Nego " : "Penawaran ") + money(detail.amount, currency);
      case "restricted_extension": return "Perpanjangan Terbatas untuk nego";
      case "lifecycle": return statusName(detail.from) + " → " + statusName(detail.to);
      case "extended": case "extension": return "Batas waktu diperpanjang";
      case "revision": case "revised": return "RFQ direvisi";
      case "vendor_added": return "Vendor diundang · " + detail.vendorName;
      case "vendor_removed": return "Undangan dicabut · " + detail.vendorName;
      case "question": return "Pertanyaan diajukan";
      case "answer": return "Pertanyaan dijawab";
      default: return event.type;
    }
  }

  function renderCountdown() {
    const display = $("live-countdown"), auction = state.detail?.auction;
    if (!auction || auction.status !== "live") { display.hidden = true; return; }
    const secondsLeft = Math.max(0, Math.ceil((auction.deadline - (Date.now() + state.offset)) / 1000));
    const hours = Math.floor(secondsLeft / 3600), minutes = Math.floor(secondsLeft % 3600 / 60), seconds = secondsLeft % 60;
    display.textContent = [hours, minutes, seconds].map(value => String(value).padStart(2, "0")).join(":");
    display.setAttribute("aria-label", `Sisa waktu ${hours} jam ${minutes} menit ${seconds} detik`);
    display.hidden = false;
  }

  function fillPrintMeta() {
    if (!isStaff() || !state.detail) return false;
    const {auction, bids = [], assignments = [], events = []} = state.detail;
    const final = document.body.classList.contains("final-report") && finalReport;
    const report = final ? finalReport.report : null;
    const results = final ? finalReport.results : bids;
    const amounts = results.map(r => r.amount).filter(a => a != null);
    const closedEvent = [...events].reverse().find(e => {
      try { return e.type === "lifecycle" && JSON.parse(e.detail || "{}").to === "closed"; } catch { return false; }
    });
    $("print-doc-title").textContent = final ? "Laporan Akhir Submit Penawaran" : "Ringkasan Submit Penawaran";
    $("print-created-at").textContent = "Dicetak " + dateTime(Date.now() + state.offset) + " · oleh " + state.user.name;
    $("pm-ref").textContent = report?.reference ?? auction.reference;
    $("pm-version").textContent = "v" + (report?.rfq_version ?? auction.rfq_version);
    $("pm-status").textContent = statusName(auction.status);
    $("pm-currency").textContent = auction.currency;
    $("pm-deadline").textContent = dateTime(auction.deadline);
    $("pm-closed").textContent = report ? dateTime(report.closed_at) : closedEvent ? dateTime(closedEvent.created_at) : "—";
    $("pm-vendors").textContent = String(final ? results.length : assignments.length);
    $("pm-bids").textContent = String(results.reduce((total, r) => total + (r.bid_count || 0), 0));
    const best = amounts.length ? Math.min(...amounts) : null;
    $("pm-rate").textContent = (PPN_RATE * 100) + "%";
    $("pm-best").textContent = best != null ? money(best, auction.currency) : "Belum ada penawaran";
    $("pm-ppn").textContent = best != null ? money(ppnOf(best), auction.currency) : "—";
    $("pm-incl").textContent = best != null ? money(best + ppnOf(best), auction.currency) : "—";
    $("print-ppn-note").textContent = "Seluruh harga penawaran exclude PPN. Nominal PPN memakai tarif 11% dari harga terbaik; harga include PPN = harga terbaik + PPN 11%.";
    return true;
  }
  function printSummary() {
    if (!fillPrintMeta()) return;
    document.body.classList.add("auction-print");
    window.print();
  }

  function paintDetail(next) {
    const {auction, assignments = [], bids, events} = next;
    const changed = state.detail?.auction.id !== auction.id || state.detail?.auction.rfq_version !== auction.rfq_version ||
      state.detail?.auction.extension?.eventId !== auction.extension?.eventId;
    state.detail = next;
    $("detail").hidden = false;
    $("title").textContent = auction.title;
    $("status").className = "chip " + auction.status;
    $("status").textContent = auction.status === "live" ? "Live" : statusName(auction.status);
    $("ref").textContent = auction.reference;
    $("version").textContent = "RFQ v" + auction.rfq_version;
    $("spec").textContent = auction.specification;
    const ending = auction.status === "live" || auction.status === "draft"
      ? "Sesi Submit Penawaran ditutup saat batas waktu tercapai"
      : auction.status === "paused" ? "Submit Penawaran dijeda" : auction.status === "cancelled" ? "Submit Penawaran dibatalkan" : "Submit Penawaran ditutup";
    const deadline = auction.status === "paused"
      ? "Sisa waktu saat dijeda · " + Math.ceil((auction.paused_remaining_ms || 0) / 60000) + " menit"
      : "Batas penawaran · " + dateTime(auction.deadline);
    $("deadline").textContent = ending + " - " + deadline;
    $("closing-rules").textContent = auction.close_method === "auto"
      ? "Bid pada " + auction.extension_window + " detik terakhir memperpanjang waktu Submit Penawaran selama " + auction.extension_seconds + " detik. Perpanjangan terpakai " + auction.extensions_used + " dari " + auction.extension_limit + "."
      : "";
    $("closing-rules").hidden = auction.close_method !== "auto" || auction.status === "closed" || auction.status === "cancelled";
    $("print").hidden = !isStaff();
    $("sent-all").hidden = !isStaff();
    $("report-print").hidden = !isStaff();
    $("report").hidden = true;
    if (changed || auction.status !== "closed") {
      finalReport = null;
      $("report-actions").hidden = true;
      for (const id of ["report-title","report-ref","report-spec","report-results"]) $(id).textContent = "";
    }
    $("ranking-title").textContent = isStaff() ? "Peringkat penawaran" : "Penawaran terbaik Anda";
    $("participants").hidden = !isStaff();
    const negotiations = new Map();
    for (const e of events) {
      if (e.type === "bid" && e.negotiation && !e.excluded) negotiations.set(e.actor_id, (negotiations.get(e.actor_id) || 0) + 1);
    }
    table("bids", ["Peringkat", ...(isStaff() ? ["Vendor"] : []), "Excl. PPN", "PPN 11%", "Incl. PPN", "Bid", "Waktu"], bids.map(b =>
      [b.rank, ...(isStaff() ? [b.vendor_name] : []), money(b.amount, auction.currency), money(ppnOf(b.amount), auction.currency), money(b.amount + ppnOf(b.amount), auction.currency),
        negotiations.has(b.vendor_id) ? `${b.bid_count - negotiations.get(b.vendor_id)} Bid + ${negotiations.get(b.vendor_id)} Nego` : b.bid_count, dateTimeShort(b.created_at)]
    ), "Belum ada penawaran.");
    $("bids").dataset.staff = isStaff() ? "1" : "0";
    if (isStaff()) {
      table("members", ["Vendor", "Konfirmasi RFQ"], assignments.map(v => [v.vendor_name, v.acknowledged_at ? dateTime(v.acknowledged_at) : "Menunggu konfirmasi"]), "Belum ada vendor.");
      $("vendor-audit").hidden = false;
      table("vendor-audit-table", ["Vendor", "Aksi", "Waktu", "IP", "Perangkat", "Lokasi"], (next.audit || []).map(r =>
        [r.vendor_name, r.action === "ack" ? "Konfirmasi RFQ" : "Penawaran", dateTime(r.created_at), r.ip || "—", deviceLabel(r), locationLabel(r)]
      ), "Belum ada jejak audit. Aksi sebelum fitur ini aktif tidak tercatat.");
    }
    table("events", ["Waktu", "Aktivitas", "Pelaku"], [...events].reverse().map(e =>
      [dateTime(e.created_at), eventDescription(e,auction), e.actor_name || "Sistem"]
    ), "Belum ada aktivitas.");
    if (changed) { $("amount").value = ""; $("bid-document").value = ""; pendingBid = null; }
    renderCountdown();
    controls();
  }

  function auditInfo(row) {
    try { return JSON.parse(row.client_info || "{}"); } catch { return {}; }
  }
  function deviceLabel(row) {
    const info = auditInfo(row), ua = row.user_agent || "";
    const pick = re => { const m = re.exec(ua); return m ? m[1].split(".")[0] : ""; };
    const browser = pick(/Edg\/([\d.]+)/) ? "Edge " + pick(/Edg\/([\d.]+)/)
      : pick(/OPR\/([\d.]+)/) ? "Opera " + pick(/OPR\/([\d.]+)/)
      : pick(/Firefox\/([\d.]+)/) ? "Firefox " + pick(/Firefox\/([\d.]+)/)
      : pick(/Chrome\/([\d.]+)/) ? "Chrome " + pick(/Chrome\/([\d.]+)/)
      : pick(/Version\/([\d.]+).*Safari/) ? "Safari " + pick(/Version\/([\d.]+)/) : "Browser lain";
    const os = /Windows NT/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : info.platform || "?";
    return browser + " · " + os + (info.mobile ? " · Mobile" : " · Desktop") + (info.screen ? " · " + info.screen : "");
  }
  function locationLabel(row) {
    const info = auditInfo(row), geo = info.geo;
    const base = geo && geo.lat != null ? geo.lat + ", " + geo.lon + " (±" + geo.acc + " m)"
      : geo?.error === "denied" ? "Izin lokasi ditolak"
      : geo?.error === "unsupported" ? "Perangkat tidak mendukung lokasi"
      : geo?.error ? "Lokasi tidak tersedia" : "Lokasi tidak diminta";
    return base + (info.tz ? " · TZ " + info.tz : "");
  }

  function eventDescription(event, auction) {
    const text = eventText(event,auction.currency);
    if (!event.filename) return text;
    const line = document.createElement("span"), link = document.createElement("a");
    link.href = url(auction.id,"document")+"?bid="+encodeURIComponent(event.id);
    link.download = event.filename;
    link.textContent = event.filename;
    line.append(text," · ",link);
    return line;
  }
  async function refresh() {
    const revision = ++state.revision;
    const currentSelected = state.selected;
    const currentRevision = state.detail?.auction.id === currentSelected ? state.detail.revision : null;
    const query = new URLSearchParams();
    if (currentSelected) query.set("selected",currentSelected);
    if (currentRevision) query.set("revision",currentRevision);
    const queryString = query.toString();
    const suffix = queryString ? "?" + queryString : "";
    const {auctions, user, serverTime, selectedDetail} = await api("/api/auctions" + suffix);
    if (revision !== state.revision) return;
    if (state.user && (user.id !== state.user.id || user.role !== state.user.role)) {
      clearRoom();
      state.selected = "";
    }
    state.offset = serverTime - Date.now();
    state.user = user; state.auctions = auctions;
    publishList(auctions);
    const activeFilter = isStaff() || state.statusFilter !== "draft" ? state.statusFilter : "all";
    const filterFn = (statusFilters.find(f => f[0] === activeFilter) || statusFilters[0])[2];
    const visible = auctions.filter(filterFn);
    const filtersEl = $("auction-filters");
    filtersEl.hidden = auctions.length === 0;
    const pillMarkup = statusFilters.filter(f => isStaff() || f[0] !== "draft").map(([value, label, test]) => `<button type="button" data-filter="${value}" aria-pressed="${activeFilter === value}">${label}<span class="count">${auctions.filter(test).length}</span></button>`).join("");
    if (filtersEl.dataset.pills !== pillMarkup) { filtersEl.innerHTML = pillMarkup; filtersEl.dataset.pills = pillMarkup; }
    const staff = isStaff();
    if (user.role !== "admin") {
      $("drive-setup").hidden = true;
      driveStatusUserId = "";
    } else if (driveStatusUserId !== user.id) {
      driveStatusUserId = user.id;
      refreshDriveStatus();
    }
    $("page-title").textContent = staff ? "Konsol Procurement" : "War Room";
    $("identity").hidden = false;
    $("name").textContent = user.name;
    $("avatar").textContent = (user.name || "").split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase();
    $("role").textContent = {admin: "Super Admin", procurement: "Procurement", vendor: "Vendor"}[user.role];
    $("list-title").textContent = staff ? "Daftar Submit Penawaran" : "Undangan Submit Penawaran Anda";
    $("new").hidden = !staff;
    $("auctions").hidden = false;
    if (state.selected && !visible.some(a => a.id === state.selected)) {
      clearRoom();
      state.selected = "";
    }
    if (!state.selected) state.selected = visible[0]?.id || "";
    const picker = $("picker");
    const labels = visible.map(a => a.reference + " · " + a.title + " — " + statusName(a.status));
    if (picker.options.length !== visible.length || visible.some((a, i) => picker.options[i]?.value !== a.id || picker.options[i]?.text !== labels[i]))
      picker.replaceChildren(...visible.map((a, i) => new Option(labels[i], a.id)));
    picker.value = state.selected;
    picker.hidden = !state.selected; $("no-auctions").hidden = Boolean(state.selected);
    if (!state.selected) {
      $("no-auctions").textContent = auctions.length ? "Tidak ada lelang dengan filter ini. Coba pilih filter lain." : (staff ? "Belum ada Submit Penawaran. Gunakan Buat Sesi Submit Penawaran untuk membuat RFQ dan mengundang vendor." : "Belum ada undangan Submit Penawaran untuk akun Anda.");
      $("detail").hidden = true; state.detail = null;
      return;
    }
    let result = selectedDetail?.auction?.id === state.selected ? selectedDetail : null;
    if (selectedDetail?.unchanged && selectedDetail.auctionId === state.selected &&
        state.detail?.auction.id === state.selected && state.detail.revision === selectedDetail.revision) {
      result = state.detail;
    }
    if (!result) result = await api(url(state.selected));
    if (revision !== state.revision || result.auction.id !== state.selected) return;
    if (result !== state.detail && (!state.detail || JSON.stringify({...state.detail, serverTime: 0}) !== JSON.stringify({...result, serverTime: 0}))) paintDetail(result);
    $("detail").hidden = false;
    if (result.auction.status === "closed" && finalReport?.report.auction_id !== result.auction.id) {
      const snapshot = await api(url(result.auction.id, "report"));
      if (revision !== state.revision || snapshot.report.auction_id !== state.selected) return;
      finalReport = snapshot;
      $("report-title").textContent = snapshot.report.title;
      $("report-ref").textContent = snapshot.report.reference + " · RFQ v" + snapshot.report.rfq_version + " · Ditutup " + dateTime(snapshot.report.closed_at);
      $("report-spec").textContent = snapshot.report.specification;
      table("report-results", reportHeadings(), reportRows(snapshot), "Belum ada penawaran.");
      $("report-actions").hidden = false;
    }
  }

  async function refreshDriveStatus() {
    const panel = $("drive-setup"), text = $("drive-setup-message"), button = $("drive-connect"), callback = $("drive-callback-url");
    const check = $("drive-check-upload");
    panel.hidden = false;
    text.textContent = "Memeriksa koneksi Google Drive…";
    button.hidden = true;
    button.dataset.action = "connect";
    check.hidden = true;
    callback.hidden = true;
    try {
      const status = await api("/api/auctions/drive/status");
      if (state.user?.role !== "admin") { panel.hidden = true; return; }
      if (!status.storageReady) {
        text.textContent = "Penyimpanan koneksi Drive belum siap. Muat ulang setelah pembaruan server selesai.";
      } else if (!status.redirectValid) {
        text.textContent = "Redirect URI Cloudflare harus sama persis dan didaftarkan di Google Cloud OAuth.";
        callback.textContent = "Gunakan Redirect URI ini: " + status.callbackUrl;
        callback.hidden = false;
      } else if (!status.configured) {
        text.textContent = "Konfigurasi koneksi Google Drive belum lengkap. Periksa pengaturan portal.";
        callback.textContent = "Redirect URI: " + status.callbackUrl;
        callback.hidden = false;
      } else if (!status.authorized) {
        text.textContent = "Akun Google Drive belum dihubungkan. Hubungkan akun yang memiliki akses ke folder tujuan.";
        button.textContent = "Hubungkan Google Drive";
        button.hidden = false;
      } else if (!status.folderReady) {
        text.textContent = status.folderMessage || "Folder dokumen penawaran belum siap.";
        button.dataset.action = status.canPrepareFolder ? "prepare" : "connect";
        button.textContent = status.canPrepareFolder ? "Siapkan folder dokumen" : "Hubungkan ulang";
        button.hidden = false;
      } else {
        text.textContent = status.folderMessage || "Google Drive terhubung dan folder dokumen penawaran siap.";
        check.hidden = false;
        button.textContent = "Hubungkan ulang";
        button.hidden = false;
      }
      if (status.callbackUrl) { callback.textContent = "Redirect URI Google OAuth: " + status.callbackUrl; callback.hidden = false; }
    } catch (error) {
      text.textContent = error.message || "Status Google Drive belum dapat diperiksa.";
    }
  }

  function reportHeadings() { return ["Peringkat", "Vendor", "Harga terbaik", "Jumlah bid", "Konfirmasi RFQ"]; }
  function reportRows(snapshot) {
    return snapshot.results.map(v => [v.rank ?? "—", v.vendor_name, v.amount == null ? "Belum menawar" : money(v.amount, snapshot.report.currency),
      v.bid_count, v.acknowledged_at ? dateTime(v.acknowledged_at) : "Belum dikonfirmasi"]);
  }
  function reportFile() {
    const {report} = finalReport;
    const rows = [["RFQ", report.reference], ["Judul", report.title], ["Versi", report.rfq_version], ["Spesifikasi", report.specification],
      ["Ditutup", dateTime(report.closed_at)], ["Mata uang", report.currency], [], reportHeadings(), ...reportRows(finalReport)];
    const escapeCell = value => {
      let cell = String(value ?? "");
      if (/^[\s]*[=+@-]/.test(cell)) cell = "'" + cell;
      return '"' + cell.replaceAll('"', '""') + '"';
    };
    return "\uFEFF" + rows.map(row => row.map(escapeCell).join(",")).join("\r\n");
  }
  function download(content, extension, type) {
    const link = document.createElement("a");
    const objectURL = URL.createObjectURL(new Blob([content], {type}));
    link.href = objectURL;
    link.download = "Laporan-" + finalReport.report.reference.replace(/[^\w.-]/g, "-").slice(0, 80) + extension;
    link.click(); setTimeout(() => URL.revokeObjectURL(objectURL), 30000);
  }
  $("report-download").onclick = () => {if (finalReport) download(reportFile(), ".csv", "text/csv;charset=utf-8");};
  $("report-email").onclick = () => {
    if (!finalReport) return;
    const boundary = "auction_" + crypto.randomUUID();
    let bytes = "";
    for (const byte of new TextEncoder().encode(reportFile())) bytes += String.fromCharCode(byte);
    const attachment = btoa(bytes).match(/.{1,76}/g).join("\r\n");
    const draft = ["X-Unsent: 1", "Subject: Laporan akhir Submit Penawaran", "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="' + boundary + '"', "", "--" + boundary, "Content-Type: text/plain; charset=utf-8",
      "", "Terlampir laporan hasil Submit Penawaran.", "", "--" + boundary, 'Content-Type: text/csv; charset=utf-8; name="laporan.csv"',
      "Content-Transfer-Encoding: base64", 'Content-Disposition: attachment; filename="laporan.csv"', "", attachment, "--" + boundary + "--", ""];
    download(draft.join("\r\n"), ".eml", "message/rfc822");
  };
  $("report-print").onclick = () => {if (finalReport && isStaff()) {document.body.classList.add("final-report"); printSummary();}};
  window.addEventListener("afterprint", () => document.body.classList.remove("final-report", "auction-print"));


  function beginDialog(title, mode, fields) {
    const form = $("auction-form");
    form.dataset.mode = mode; form.dataset.id = state.selected;
    form.dataset.version = String(state.detail?.auction.rfq_version || "");
    $("form-error").hidden = true; $("dialog-title").textContent = title;
    $("submit-form").disabled = false; $("close-dialog").disabled = false;
    $("form-fields").innerHTML = fields; // Only fixed form templates are used here.
    $("form-dialog").showModal();
  }

  const vendorField = `<fieldset class="vendor-picker">
    <legend>Vendor yang diundang</legend>
    <div class="vendor-picker-tools">
      <label class="field">Cari vendor<input class="inp" id="vendor-search" type="search" placeholder="Cari nama atau username vendor"></label>
      <label class="vendor-select-all"><input type="checkbox" id="vendor-select-all"> Pilih semua vendor</label>
    </div>
    <p class="vendor-selection-count" id="vendor-selection-count" aria-live="polite"></p>
    <div class="vendor-options" id="vendor-options">Memuat vendor…</div>
  </fieldset>`;

  function createDialog() {
    if (!isStaff()) return;
    beginDialog("Buat Sesi Submit Penawaran", "create", `
      <p class="help">Nomor RFQ dibuat otomatis oleh sistem saat Simpan pertama kali (format YYYYMMDDHHmm WIB).</p>
      <label class="field">Judul Submit Penawaran<input class="inp" name="title" required maxlength="240"></label>
      <label class="field">Spesifikasi RFQ<textarea class="inp" name="specification" required maxlength="4000"></textarea></label>
      <div class="two"><label class="field">Mata uang<select name="currency" class="inp"><option>IDR</option><option>USD</option></select></label>
      <div class="two deadline-fields"><label class="field">Tanggal<input type="date" name="deadlineDate" class="inp" required></label>
      <label class="field">Jam<input type="time" name="deadlineTime" class="inp" required></label></div></div>
      <label class="field">Metode penutupan<select name="closeMethod" class="inp"><option value="hard">Tutup saat batas waktu</option><option value="auto">Perpanjangan otomatis</option></select></label>
      <div id="extension-settings" class="stack" hidden>
        <label class="field">Perpanjang bila ada bid dalam (detik terakhir)<input class="inp" name="extensionWindow" type="number" min="1" max="86400" value="120" required></label>
        <label class="field">Durasi perpanjangan (detik)<input class="inp" name="extensionSeconds" type="number" min="1" max="86400" value="120" required></label>
        <label class="field">Maksimum perpanjangan<input class="inp" name="extensionLimit" type="number" min="1" max="100" value="3" required></label>
      </div>
      ${vendorField}`);
    const form = $("auction-form");
    form.elements.closeMethod.onchange = () => $("extension-settings").hidden = form.elements.closeMethod.value !== "auto";
    void loadVendorOptions();
  }

  function editVendorsDialog() {
    if (!isStaff() || !state.detail || state.busy) return;
    beginDialog("Edit vendor undangan", "vendors", vendorField);
    void loadVendorOptions(state.detail.auction.id);
  }

  async function loadVendorOptions(auctionId) {
    const options = $("vendor-options");
    $("submit-form").disabled = true;
    try {
      const [{vendors}, detail] = await Promise.all([
        api("/api/auctions/vendors"), auctionId ? api(url(auctionId)) : null
      ]);
      if (!options.isConnected || !$("form-dialog").open) return;
      const assigned = new Set(detail?.assignments.map(v => v.vendor_id));
      const choices = new Map(vendors.map(v => [v.id, v]));
      for (const member of detail?.assignments || []) {
        if (!choices.has(member.vendor_id)) choices.set(member.vendor_id, {id: member.vendor_id, name: member.vendor_name});
      }
      options.textContent = choices.size ? "" : "Belum ada akun vendor aktif.";
      for (const vendor of choices.values()) {
        const label = document.createElement("label");
        const box = document.createElement("input"); box.type = "checkbox"; box.name = "vendor"; box.value = vendor.id;
        box.defaultChecked = assigned.has(vendor.id);
        label.append(box, document.createTextNode(vendor.username ? vendor.name + " (@" + vendor.username + ")" : vendor.name)); options.append(label);
      }
      const search = $("vendor-search");
      const selectAll = $("vendor-select-all");
      const selectionCount = $("vendor-selection-count");
      const updateVendorSelection = () => {
        const boxes = [...options.querySelectorAll('input[name="vendor"]')];
        const selected = boxes.filter(box => box.checked).length;
        selectionCount.textContent = selected + " dari " + boxes.length + " vendor dipilih";
        selectAll.checked = boxes.length > 0 && selected === boxes.length;
        selectAll.indeterminate = selected > 0 && selected < boxes.length;
      };
      search.addEventListener("input", () => {
        const query = search.value.trim().toLocaleLowerCase("id");
        for (const label of options.querySelectorAll("label")) {
          label.hidden = !label.textContent.toLocaleLowerCase("id").includes(query);
        }
      });
      search.addEventListener("keydown", event => {
        if (event.key === "Enter") event.preventDefault();
      });
      selectAll.addEventListener("change", () => {
        for (const box of options.querySelectorAll('input[name="vendor"]')) box.checked = selectAll.checked;
        updateVendorSelection();
      });
      options.addEventListener("change", event => {
        if (event.target.matches('input[name="vendor"]')) updateVendorSelection();
      });
      updateVendorSelection();
      $("submit-form").disabled = !choices.size;
    } catch (error) {
      if (!options.isConnected || !$("form-dialog").open) return;
      if ([401,403,404].includes(error.status)) failure(error);
      else showFormError(error);
    }
  }

  function revisionDialog() {
    beginDialog("Revisi RFQ", "revise", `
      <label class="field">Spesifikasi RFQ<textarea class="inp" name="specification" maxlength="4000" required></textarea></label>
      <label class="field">Alasan revisi<textarea class="inp" name="reason" maxlength="1000" required></textarea></label>
      <p class="help">Vendor perlu mengonfirmasi versi baru. Submit Penawaran yang sedang berlangsung akan dijeda.</p>`);
    $("auction-form").elements.specification.value = state.detail.auction.specification;
  }
  function showFormError(error) {
    $("form-error").textContent = error.message;
    $("form-error").hidden = false;
  }
  $("new").onclick = createDialog;
  $("drive-connect").onclick = async event => {
    if (!isStaff()) return;
    const button = event.currentTarget, text = $("drive-setup-message");
    button.disabled = true;
    try {
      if (button.dataset.action === "prepare") {
        text.textContent = "Menyiapkan folder dokumen penawaran…";
        await api("/api/auctions/drive/prepare", {});
        await refreshDriveStatus();
        return;
      }
      const authorization = await api("/api/auctions/drive/connect", {});
      const navigationTarget = window.top && window.top !== window ? window.top : window;
      navigationTarget.location.assign(authorization.url);
    } catch (error) {
      text.textContent = error.message || "Google Drive belum dapat dihubungkan.";
    } finally { button.disabled = false; }
  };
  $("drive-check-upload").onclick = async event => {
    if (!isStaff()) return;
    const button = event.currentTarget, text = $("drive-setup-message");
    button.disabled = true;
    $("drive-connect").disabled = true;
    text.textContent = "Menguji unggahan PDF ke folder dokumen penawaran…";
    try {
      const result = await api("/api/auctions/drive/check-upload", {});
      text.textContent = result.message || "Uji unggah PDF berhasil.";
    } catch (error) {
      text.textContent = error.message || "Uji unggah PDF belum berhasil.";
    } finally {
      button.disabled = false;
      $("drive-connect").disabled = false;
    }
  };
  $("edit-vendors").onclick = editVendorsDialog;
  $("close-dialog").onclick = () => $("form-dialog").close();
  $("form-dialog").oncancel = event => { if (state.busy) event.preventDefault(); };
  $("auction-form").onsubmit = async event => {
    event.preventDefault();
    if (state.busy || !isStaff() || $("submit-form").disabled) return;
    const form = event.currentTarget;
    const create = form.dataset.mode === "create";
    const editingVendors = form.dataset.mode === "vendors";
    const values = Object.fromEntries(new FormData(form));
    const vendorIds = new FormData(form).getAll("vendor");
    if (create && !vendorIds.length) return showFormError(new Error("Pilih minimal satu vendor."));
    state.busy = true; state.revision++;
    $("submit-form").disabled = true; $("close-dialog").disabled = true;
    let saved = false;
    try {
      if (create) {
        const deadline = new Date(values.deadlineDate + "T" + values.deadlineTime).getTime();
        if (!values.deadlineDate || !values.deadlineTime || !Number.isFinite(deadline) || deadline <= Date.now() + state.offset) {
          throw new Error("Pilih tanggal dan jam batas penawaran di masa depan.");
        }
        const created = await api("/api/auctions", {
          title: values.title.trim(), specification: values.specification.trim(),
          currency: values.currency, deadline, vendorIds, closeMethod: values.closeMethod,
          extensionWindow: Number(values.extensionWindow), extensionSeconds: Number(values.extensionSeconds), extensionLimit: Number(values.extensionLimit)
        });
        state.selected = created.id; state.detail = null; $("detail").hidden = true;
      } else if (editingVendors) {
        const changes = {add: [], remove: []};
        for (const box of form.querySelectorAll('input[name="vendor"]')) {
          if (box.checked !== box.defaultChecked) changes[box.checked ? "add" : "remove"].push(box.value);
        }
        if (!changes.add.length && !changes.remove.length) {
          $("form-dialog").close();
          return;
        }
        await api(url(form.dataset.id, "vendors"), changes);
      } else {
        await api(url(form.dataset.id, "revise"), {specification: values.specification.trim(), reason: values.reason.trim(), rfqVersion: Number(form.dataset.version)});
      }
      saved = true; $("form-dialog").close();
      await refresh();
      message(create ? "Sesi Submit Penawaran dibuat dan undangan vendor tersimpan." : editingVendors ? "Daftar vendor undangan diperbarui." : "Revisi RFQ tersimpan.");
    } catch (error) {
      if (saved) message("Tersimpan. Tampilan akan dimuat ulang saat koneksi tersedia.", true);
      else if ([401,403,404].includes(error.status)) failure(error);
      else showFormError(error);
    } finally {state.busy = false; $("submit-form").disabled = false; $("close-dialog").disabled = false;}
  };

  async function mutate(action, body, success) {
    if (state.busy || !state.detail || state.selected !== state.detail.auction.id) return;
    state.busy = true; state.revision++;
    const id = state.selected;
    $("operation").inert = true;
    let saved = false;
    try {
      const result = await api(url(id, action), body);
      if (action === "bid" && !result.id) throw new Error("Pengiriman belum terkonfirmasi. Periksa riwayat penawaran Anda.");
      saved = true;
      if (action === "bid") { $("amount").value = ""; $("bid-document").value = ""; pendingBid = null; }
      await refresh();
      message(success);
    } catch (error) {
      if (saved) message("Tersimpan. Tampilan akan dimuat ulang saat koneksi tersedia.", true);
      else {
        failure(error);
        if (error.status === 409) await refresh().catch(failure);
      }
    } finally {state.busy = false; $("operation").inert = false;}
  }

  function formatBidAmountInput(input) {
    const raw = input.value;
    const cursor = input.selectionStart ?? raw.length;
    const beforeCursor = raw.slice(0, cursor).replace(/[^\d,]/g, "");
    const comma = raw.indexOf(",");
    const whole = (comma < 0 ? raw : raw.slice(0, comma)).replace(/\D/g, "");
    const places = digits(state.detail?.auction.currency || "IDR");
    const fraction = comma < 0 || places === 0 ? "" : raw.slice(comma + 1).replace(/\D/g, "").replace(/,/g, "").slice(0, places);
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    const hasDecimal = comma >= 0 && places > 0;
    input.value = grouped + (hasDecimal ? "," + fraction : "");

    const digitsBeforeComma = beforeCursor.split(",")[0].replace(/\D/g, "").length;
    let nextCursor = 0;
    if (beforeCursor.includes(",") && hasDecimal) {
      const fractionBefore = beforeCursor.split(",").slice(1).join("").replace(/\D/g, "").length;
      nextCursor = grouped.length + 1 + Math.min(fractionBefore, fraction.length);
    } else if (digitsBeforeComma > 0) {
      let seen = 0;
      for (let index = 0; index < grouped.length; index++) {
        if (/\d/.test(grouped[index])) seen++;
        if (seen === digitsBeforeComma) { nextCursor = index + 1; break; }
      }
    }
    input.setSelectionRange(nextCursor, nextCursor);
  }

  $("amount").addEventListener("input", event => formatBidAmountInput(event.currentTarget));
  $("bid-form").onsubmit = async event => {
    event.preventDefault();
    const {auction, bids} = state.detail;
    const { used, remaining, negotiation, reason } = bidQuota(state.detail);
    if (!remaining) return message(reason, true);
    const extensionId = auction.extension?.eventId;
    const raw = $("amount").value;
    const [whole = "", ...fractionParts] = raw.split(",");
    const integer = whole.replace(/\D/g, "");
    const fraction = fractionParts.join("");
    const places = digits(auction.currency);
    if (!integer || !/^\d*$/.test(fraction) || fraction.length > places || (fractionParts.length && places === 0)) {
      return message("Masukkan harga yang valid dalam " + auction.currency + ".", true);
    }
    const amount = Number(integer + fraction.padEnd(places, "0"));
    if (!Number.isSafeInteger(amount) || amount <= 0) return message("Masukkan harga yang valid dalam " + auction.currency + ".", true);
    if (!Number.isSafeInteger(amount) || amount < 1 || (bids.length && amount >= bids[0].amount)) return message("Harga harus positif dan lebih rendah dari penawaran Anda sebelumnya.", true);
    const file = $("bid-document").files[0];
    if (file && (file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name))) return message("Pilih PDF maksimal 5 MB.",true);
    const confirmed = await window.uiConfirm({
      title: negotiation ? "Kirim harga nego?" : used ? "Kirim penawaran ini?" : "Kirim penawaran pertama?",
      message: negotiation ? "Ini satu-satunya kesempatan nego untuk RFQ ini. Harga harus lebih rendah dari penawaran terakhir Anda."
        : "Maksimal 2 penawaran per vendor per RFQ. Harga berikutnya harus lebih rendah. Setelah 1 atau 2 penawaran, Anda bisa nego 1 kali jika diundang melalui Perpanjangan Terbatas.",
      amount: money(amount, auction.currency),
      amountNote: "Harga Excl PPN",
      rows: [
        negotiation ? ["Nego", "1 dari 1"] : ["Penawaran", (used + 1) + " dari 2"],
        ["Dokumen dasar harga", file ? file.name : "Tidak dilampirkan"],
        ["Batas penawaran", dateTime(auction.deadline)]
      ],
      confirmText: negotiation ? "Kirim nego" : "Kirim penawaran",
      cancelText: "Batal"
    });
    if (!confirmed) return;
    const unchanged = () => state.selected === auction.id && state.detail?.auction.id === auction.id &&
      state.detail.auction.rfq_version === auction.rfq_version && state.detail.auction.extension?.eventId === extensionId &&
      bidQuota(state.detail).used === used;
    if (!unchanged()) {
      return message("Submit Penawaran atau RFQ berubah. Periksa kembali penawaran Anda.", true);
    }
    if (!pendingBid || pendingBid.fields.amount !== amount || pendingBid.fields.rfqVersion !== auction.rfq_version ||
        pendingBid.fields.extensionId !== extensionId || pendingBid.file !== file) {
      pendingBid = {fields: {amount, rfqVersion: auction.rfq_version, requestId: crypto.randomUUID(),
        ...(negotiation ? {negotiation:true, extensionId} : {})}, file};
    }
    let payload = pendingBid.fields;
    const clientInfo = await collectClientInfo();
    if (pendingBid?.fields !== payload || !unchanged()) return message("RFQ berubah. Periksa kembali sebelum mengirim.", true);
    if (file) {
      payload = new FormData();
      for (const [key,value] of Object.entries(pendingBid.fields)) payload.append(key,value);
      payload.append("clientInfo", clientInfo);
      payload.append("document",file);
    } else payload = {...pendingBid.fields, clientInfo};
    mutate("bid", payload, negotiation ? "Harga nego tersimpan." : "Penawaran tersimpan.");
  };
  $("picker").onchange = async event => {
    state.selected = event.target.value;
    state.detail = null; $("detail").hidden = true; message("");
    try {await refresh();} catch (error) {failure(error);}
  };
  $("auction-filters").onclick = event => {
    const button = event.target.closest("button[data-filter]");
    if (!button || button.dataset.filter === state.statusFilter) return;
    state.statusFilter = button.dataset.filter;
    state.detail = null; $("detail").hidden = true;
    refresh().catch(error => failure(error));
  };
  function base64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return (btoa(binary).match(/.{1,76}/g) || []).join("\r\n");
  }
  function latestBidDocuments(events) {
    const latest = new Map();
    for (const e of events) if (e.type === "bid" && e.filename && /\.pdf$/i.test(e.filename)) latest.set(e.actor_id || e.actor_name, e);
    return latest.values();
  }
  async function fetchSummaryAttachment(auctionId) {
    const params = new URLSearchParams({at: String(Date.now() + state.offset)});
    const response = await fetch(url(auctionId, "summary-pdf") + "?" + params, {credentials: "same-origin"});
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(error?.error || "PDF ringkasan gagal diambil (HTTP " + response.status + ").");
    }
    const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/pdf") throw new Error("Format ringkasan yang diterima bukan PDF.");
    return new Uint8Array(await response.arrayBuffer());
  }

  async function sendAllAttachment() {
    if (!isStaff() || !state.detail) return;
    const button = $("sent-all");
    button.disabled = true;
    try {
      const {auction, events = []} = state.detail;
      const summaryBytes = await fetchSummaryAttachment(auction.id);
      const attachments = [{name: "Ringkasan " + auction.reference + ".pdf", bytes: summaryBytes}];
      for (const e of latestBidDocuments(events)) {
        const name = e.actor_name || "Vendor";
        const response = await fetch(url(auction.id, "document") + "?bid=" + encodeURIComponent(e.id), {credentials: "same-origin"});
        if (!response.ok) throw new Error("Dokumen " + name + " gagal diambil (HTTP " + response.status + ").");
        const dot = e.filename.lastIndexOf(".");
        const base = dot > 0 ? e.filename.slice(0, dot) : e.filename;
        const ext = dot > 0 ? e.filename.slice(dot) : "";
        attachments.push({name: base + " " + name + ext, bytes: new Uint8Array(await response.arrayBuffer())});
      }
      const boundary = "----SiCepatAuction" + Date.now().toString(36);
      const head = [
        "From: " + state.user.name + " <procurement@localhost>",
        "To: Procurement@sicepat.com",
        "Subject: Ringkasan Submit Penawaran " + auction.reference + " - " + auction.title,
        "X-Unsent: 1",
        "MIME-Version: 1.0",
        "Content-Type: multipart/mixed; boundary=\"" + boundary + "\"",
        "",
        "--" + boundary,
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        "Yth. Bapak/Ibu,",
        "",
        "Proses Submit Penawaran untuk RFQ " + auction.reference + " telah selesai. Terlampir ringkasan hasil dan dokumen penawaran terbaru dari masing-masing vendor.",
        "",
        "Dokumen ini merupakan hasil penarikan (generate) secara otomatis dari sistem SiCepat Auction setelah proses bidding dinyatakan selesai.",
        "",
        "Sebagai informasi:",
        "- Seluruh nilai penawaran yang tercantum belum termasuk PPN.",
        "- Nominal PPN sebesar 11% dan total harga termasuk PPN telah dicantumkan dalam dokumen ringkasan.",
        "",
        "Mohon dapat dilakukan pengecekan dan peninjauan lebih lanjut sebagai bagian dari proses tindak lanjut internal.",
        "",
        "Demikian kami sampaikan. Terima kasih atas perhatian dan kerja samanya.",
        "",
      ];
      const parts = [];
      for (const a of attachments) parts.push("--" + boundary, "Content-Type: application/pdf; name=\"" + a.name + "\"", "Content-Transfer-Encoding: base64", "Content-Disposition: attachment; filename=\"" + a.name + "\"", "", base64(a.bytes), "");
      parts.push("--" + boundary + "--", "");
      const blob = new Blob([head.join("\r\n") + parts.join("\r\n")], {type: "message/rfc822"});
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "Draf Email " + auction.reference + ".eml";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      message("Draf email terunduh dengan " + attachments.length + " lampiran PDF.");
    } catch (error) { message(error.message || "Draf email gagal dibuat.", true); }
    finally { button.disabled = false; }
  }

  $("print").onclick = printSummary;
  $("sent-all").onclick = sendAllAttachment;

  let pollTimer = 0;
  const pollDelay = () => state.auctions.some(auction => auction.status === "live") ? 5000 : 15000;
  function schedulePoll(delay = pollDelay()) {
    clearTimeout(pollTimer);
    pollTimer = 0;
    if (!document.hidden) pollTimer = setTimeout(() => void poll(), delay);
  }
  async function poll() {
    if (document.hidden) return;
    if (state.refreshing || state.busy) { schedulePoll(); return; }
    state.refreshing = true;
    try {
      await refresh();
      if(startCreate && isStaff()){startCreate=false;createDialog();}
      if ($("feedback").textContent === "Memuat data Submit Penawaran…" || $("feedback").dataset.networkError === "true") message("");
      delete $("feedback").dataset.networkError;
    } catch (error) {
      failure(error); $("feedback").dataset.networkError = "true";
    } finally {
      state.refreshing = false;
      schedulePoll();
    }
  }
  const clock = new Intl.DateTimeFormat("id-ID", {timeStyle: "medium", timeZone: "Asia/Jakarta"});
  setInterval(() => {if (state.user) $("clock").textContent = clock.format(Date.now() + state.offset) + " WIB";}, 1000);
  setInterval(renderCountdown, 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { clearTimeout(pollTimer); pollTimer = 0; }
    else void poll();
  });
  poll();
})();


