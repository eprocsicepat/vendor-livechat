// Update dirender lewat srcdoc. Ikuti tema portal saat halaman dibuka.
const portalTheme = window.frameElement?.ownerDocument.documentElement.dataset.portalTheme;
if (portalTheme === "dark" || portalTheme === "light") document.documentElement.dataset.theme = portalTheme;

const timeline = document.getElementById("timeline");
const track = timeline.querySelector(".track");
const trackFill = document.getElementById("trackFill");
let currentUpdates = [];
let topicCards = [];
let revision = 0;
let canEdit = false;
let saving = false;
let activeEditIndex = null;
let ticking = false;
let selectableTopics = null;
let selectableTopicsRequest = null;

const iconTemplates = [...timeline.querySelectorAll(".item:not(.next) .icon")]
  .map(icon => icon.innerHTML);

timeline.replaceChildren();
const toolbar = document.createElement("div");
toolbar.className = "timeline-tools";
toolbar.hidden = true;
toolbar.innerHTML = '<button type="button" class="manage-update" data-update-add>＋ Tambah Update</button>';
timeline.before(toolbar);

const editor = document.createElement("dialog");
editor.className = "update-editor";
editor.setAttribute("aria-labelledby", "update-editor-title");
const dateBubbleStyle = document.createElement("style");
dateBubbleStyle.textContent = `
  .date.status-open,.date.status-closed{color:#fff;animation:update-date-pulse 1.15s ease-in-out infinite}
  .date.status-open{background:#087443;border-color:#075f38}
  .date.status-closed{background:#c51635;border-color:#a80d28}
  @keyframes update-date-pulse{50%{filter:brightness(1.28);box-shadow:0 0 0 4px color-mix(in srgb,currentColor 15%,transparent)}}
  @media(prefers-reduced-motion:reduce){.date.status-open,.date.status-closed{animation:none}}
`;
document.head.append(dateBubbleStyle);
editor.innerHTML = `
  <form class="update-editor-form">
    <header><div><small>UPDATE PENGADAAN</small><h2 id="update-editor-title">Tambah update</h2></div><button type="button" class="editor-close" aria-label="Tutup">×</button></header>
    <label>Tanggal update<input name="date" type="date" required></label>
    <label>Status update<select name="status"><option value="open">Open</option><option value="closed">Close</option></select></label>
    <label>Judul<input name="title" maxlength="160" required></label>
    <label>Isi kartu<textarea name="description" maxlength="2000" rows="4" required></textarea></label>
    <label>Topik terhubung (opsional)<select name="topicId"><option value="">Tidak ada topik terhubung</option></select><small class="topic-link-help">Kartu akan membuka topik ini pada jendela chat baru.</small></label>
    <p class="editor-error" role="alert" hidden></p>
    <button type="button" class="editor-reload" hidden>Muat ulang daftar</button>
    <div class="editor-actions"><button type="button" class="editor-delete" hidden>Hapus update</button><span></span><button type="button" class="editor-cancel">Batal</button><button type="submit" class="manage-update">Simpan</button></div>
  </form>`;
document.body.append(editor);

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeCard(update, index) {
  const item = makeElement("article", "item right in-view");
  const node = makeElement("span", "node");
  node.setAttribute("aria-hidden", "true");
  node.append(makeElement("span", "node-core"));
  item.append(node, makeElement("span", "connector"));

  const card = makeElement("div", canEdit ? "card editable" : "card");
  card.addEventListener("pointermove", event => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    card.style.setProperty("--my", `${event.clientY - rect.top}px`);
  });
  if (canEdit && update.kind !== "topic") {
    const edit = makeElement("button", "card-edit", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", `Ubah update: ${update.title}`);
    edit.dataset.updateEdit = String(update.editIndex);
    card.append(edit);
  }
  const head = makeElement("div", "card-head");
  const icon = makeElement("span", "icon");
  icon.innerHTML = iconTemplates[index % Math.max(1, iconTemplates.length)] || "";
  const heading = makeElement("h3");
  if (update.topicId) {
    const link = makeElement("a", "card-topic-link", update.title);
    const url = new URL("/", document.baseURI);
    url.hash = `/workspace/${encodeURIComponent(update.topicId)}`;
    link.href = url.href;
    link.setAttribute("aria-label", `Buka topik ${update.title} di ruang diskusi`);
    link.addEventListener("click", event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      // Buka chat topik di tampilan workspace pada jendela yang sama (bukan jendela baru).
      const destination = `#/workspace/${encodeURIComponent(update.topicId)}`;
      try { window.top.location.hash = destination; }
      catch { window.location.href = link.href; }
    });
    heading.append(link);
  } else {
    heading.textContent = update.title;
  }
  const date = makeElement("span", `date status-${updateStatus(update)}`, updateDateLabel(update));
  head.append(icon, date, heading);
  card.append(head);
  if (update.source) card.append(makeElement("p", "card-source", update.source));
  const body = String(update.description || "");
  if (body.trim()) {
    const description=makeElement("p");
    const details=body.split(/\s*\|\s*(?=(?:[\p{Extended_Pictographic}\uFE0F\s]*)?(?:Wilayah|Mulai Pekerjaan|Status)\s*:)/iu);
    details.forEach((detail,i)=>description.append(makeElement("span","update-detail-line",(i?" ":"")+detail)));
    card.append(description);
  }
  if (canEdit && update.kind !== "topic" && !update.topicProjectId) card.append(makeElement("small", "topic-link-help", "Belum terhubung ke topik"));
  item.append(card);
  return item;
}

function updateDateValue(update) {
  const value = String(update.date || "").trim();
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) return parsed;
  const match = value.match(/^(\d{1,2})\s+([A-Za-z.]+)\s+(\d{4})$/);
  if (!match) return 0;
  const months = { JAN:0, FEB:1, MAR:2, APR:3, MAY:4, MEI:4, JUN:5, JUL:6, AUG:7, AGU:7, SEP:8, OCT:9, OKT:9, NOV:10, DEC:11, DES:11 };
  const month = months[match[2].replace(/\.$/, "").slice(0, 3).toUpperCase()];
  return month === undefined ? 0 : Date.UTC(Number(match[3]), month, Number(match[1]));
}

function updateYear(update) {
  const timestamp = updateDateValue(update);
  return timestamp ? String(new Date(timestamp).getUTCFullYear()) : String(update.year || "");
}

function updateDateInput(update) {
  const value = String(update.date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const timestamp = updateDateValue(update);
  if (timestamp) return new Date(timestamp).toISOString().slice(0, 10);
  const year = String(update.year || "").match(/^\d{4}$/)?.[0];
  return year ? `${year}-01-01` : "";
}

function updateDateLabel(update) {
  const date = updateDateInput(update);
  if (!date) return String(update.date || "");
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", { day:"2-digit", month:"short", year:"numeric", timeZone:"UTC" })
    .format(Date.UTC(year, month - 1, day)).replace(/\./g, "").toLocaleUpperCase("id-ID");
}

function updateStatus(update) {
  if (update.status === "open" || update.status === "closed") return update.status;
  return /\bclose(?:d)?\b|\[close\]/iu.test(`${update.title || ""} ${update.description || ""}`) ? "closed" : "open";
}

function setTopicOptions(selectedId = "", loading = false) {
  const select = editor.querySelector('select[name="topicId"]');
  const selected = String(selectedId || "");
  const options = [{ value: "", label: loading ? "Memuat daftar topik…" : "Tidak ada topik terhubung" }];
  if (selectableTopics) {
    selectableTopics.forEach(topic => {
      const visibility = topic.topic_hidden || topic.project_hidden ? " — tersembunyi" : "";
      const status = topic.status === "closed" ? " — ditutup" : "";
      options.push({ value: topic.id, label: `${topic.project_name} — ${topic.title}${status}${visibility}` });
    });
  } else if (selected) {
    options.push({ value: selected, label: "Topik terhubung saat ini" });
  }
  select.replaceChildren(...options.map(option => {
    const node = document.createElement("option");
    node.value = option.value;
    node.textContent = option.label;
    return node;
  }));
  select.value = selected;
  select.disabled = loading;
}

async function loadSelectableTopics() {
  if (selectableTopics) return selectableTopics;
  if (!selectableTopicsRequest) {
    selectableTopicsRequest = fetch("/api/timeline-topics", { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !Array.isArray(data.topics)) throw new Error(data.error || "Daftar topik tidak dapat dimuat.");
        selectableTopics = data.topics;
        return selectableTopics;
      })
      .finally(() => { selectableTopicsRequest = null; });
  }
  return selectableTopicsRequest;
}

async function populateTopicOptions(selectedId) {
  setTopicOptions(selectedId, true);
  try {
    await loadSelectableTopics();
    setTopicOptions(selectedId);
  } catch (error) {
    setTopicOptions(selectedId);
    const message = editor.querySelector(".editor-error");
    message.textContent = error.message || "Daftar topik tidak dapat dimuat.";
    message.hidden = false;
  }
}

function topicEntries() {
  const linked = new Set(currentUpdates.map(update => update.topicId).filter(Boolean));
  return topicCards
    .filter(topic => topic.can_read && !topic.is_hidden && !topic.project_hidden && !linked.has(topic.topic_id))
    .map(topic => {
      // Tanggal kartu = tanggal topik dibuat (bukan aktivitas terakhir).
      const timestamp = Number(topic.created_at || topic.last_activity) || 0;
      const date = timestamp ? new Date(timestamp).toISOString().slice(0, 10) : "";
      const description = String(topic.topic_description || "").trim() || String(topic.last_message || "").trim();
      const count = Number(topic.message_count || 0);
      return {
        kind: "topic",
        year: date.slice(0, 4),
        date,
        status: topic.topic_status === "closed" ? "closed" : "open",
        title: topic.topic_title,
        source: `${topic.project_name} · ${count} pesan`,
        description,
        topicId: topic.topic_id,
      };
    })
    // Topik aktif di atas (terbaru dibuat dulu), topik closed di bawahnya.
    .sort((a, b) => (a.status === b.status ? 0 : a.status === "open" ? -1 : 1) || updateDateValue(b) - updateDateValue(a));
}

function renderUpdates() {
  const updates = currentUpdates.map((update, editIndex) => ({ ...update, kind: "update", editIndex }));
  updates.sort((a, b) => updateYear(b).localeCompare(updateYear(a), "en", { numeric: true }) || updateDateValue(b) - updateDateValue(a));
  const entries = [...topicEntries(), ...updates];
  const content = entries.length ? [track] : [makeElement("p", "updates-empty", "Belum ada update pengadaan.")];
  let previousYear = "";
  entries.forEach((entry, index) => {
    const yearLabel = updateYear(entry);
    if (yearLabel !== previousYear) {
      const year = makeElement("div", "year in-view");
      year.dataset.reveal = "";
      year.append(makeElement("span", "", yearLabel));
      content.push(year);
      previousYear = yearLabel;
    }
    content.push(makeCard(entry, index));
  });
  timeline.replaceChildren(...content);
  updateProgress();
}

function updateProgress() {
  const rect = timeline.getBoundingClientRect();
  const top = rect.top + scrollY;
  const tip = Math.min(Math.max(scrollY + innerHeight * .62, top), top + rect.height);
  trackFill.style.height = `${Math.max(0, tip - top)}px`;
  timeline.querySelectorAll(".node").forEach(node => {
    const r = node.getBoundingClientRect();
    node.classList.toggle("active", r.top + scrollY + r.height / 2 <= tip + 2);
  });
  ticking = false;
}

function openEditor(index = null) {
  if (!canEdit || saving) return;
  activeEditIndex = index;
  const form = editor.querySelector("form");
  const update = index === null ? {
    year: String(new Date().getFullYear()), date: "", status: "open", title: "", description: "", topicId: null,
  } : currentUpdates[index];
  editor.querySelector("#update-editor-title").textContent = index === null ? "Tambah update" : "Ubah update";
  form.elements.date.value = updateDateInput(update);
  form.elements.status.value = updateStatus(update);
  for (const name of ["title", "description"]) form.elements[name].value = update[name] || "";
  editor.querySelector(".editor-delete").hidden = index === null;
  editor.querySelector(".editor-error").hidden = true;
  editor.querySelector(".editor-reload").hidden = true;
  void populateTopicOptions(update.topicId);
  editor.showModal();
  form.elements.title.focus();
}

async function saveUpdates(proposedUpdates) {
  if (saving || !canEdit) return;
  saving = true;
  const controls = [...editor.querySelectorAll("button, input, textarea, select")];
  controls.forEach(control => { control.disabled = true; });
  const error = editor.querySelector(".editor-error");
  error.hidden = true;
  try {
    const response = await fetch("/api/timeline-updates", {
      method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ updates: proposedUpdates.map(update => ({ year:updateYear(update), date:updateDateInput(update), status:updateStatus(update), title:update.title, description:update.description, topicId:update.topicId || null })), revision }),
    });
    const result = await response.json();
    editor.querySelector(".editor-reload").hidden = response.status !== 409;
    if (!response.ok) throw new Error(result.error || "Update tidak dapat disimpan.");
    currentUpdates = result.updates;
    revision = result.revision;
    editor.close();
    renderUpdates();
  } catch (cause) {
    error.textContent = cause.message || "Terjadi gangguan saat menyimpan update.";
    error.hidden = false;
  } finally {
    saving = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

toolbar.addEventListener("click", () => openEditor());
timeline.addEventListener("click", event => {
  const button = event.target.closest("[data-update-edit]");
  if (button) openEditor(Number(button.dataset.updateEdit));
});
editor.querySelector(".editor-close").addEventListener("click", () => editor.close());
editor.querySelector(".editor-cancel").addEventListener("click", () => editor.close());
editor.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
editor.querySelector(".editor-reload").addEventListener("click", () => {
  editor.close();
  void loadUpdates();
});
editor.querySelector("form").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const date = form.elements.date.value;
  const update = {
    year: date.slice(0, 4),
    date,
    status: form.elements.status.value,
    title: form.elements.title.value.trim(),
    description: form.elements.description.value.trim(),
    topicId: form.elements.topicId.value || null,
  };
  const proposed = [...currentUpdates];
  if (activeEditIndex === null) proposed.push(update);
  else proposed[activeEditIndex] = update;
  void saveUpdates(proposed);
});
editor.querySelector(".editor-delete").addEventListener("click", () => {
  if (activeEditIndex === null) return;
  void saveUpdates(currentUpdates.filter((_, index) => index !== activeEditIndex));
});

async function fetchTopicCards() {
  try {
    const response = await fetch("/api/workspace/topics", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data.topics) ? data.topics : [];
  } catch {
    return [];
  }
}

async function loadUpdates() {
  canEdit = false;
  toolbar.hidden = true;
  topicCards = [];
  timeline.replaceChildren(makeElement("p", "updates-loading", "Memuat update pengadaan…"));
  try {
    const response = await fetch("/api/timeline-updates", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error("Tidak dapat memuat Update Pengadaan.");
    const data = await response.json();
    if (!Number.isSafeInteger(data.revision) || (data.updates !== null && !Array.isArray(data.updates))) {
      throw new Error("Daftar update belum tersedia.");
    }
    canEdit = data.canEdit === true;
    currentUpdates = data.updates ?? [];
    revision = data.revision;
    topicCards = await fetchTopicCards();
    toolbar.hidden = !canEdit;
    renderUpdates();
  } catch {
    canEdit = false;
    toolbar.hidden = true;
    const retry = makeElement("button", "manage-update", "Coba lagi");
    retry.type = "button";
    retry.addEventListener("click", loadUpdates, { once: true });
    timeline.replaceChildren(makeElement("p", "updates-error", "Update pengadaan belum dapat dimuat."), retry);
  }
}

addEventListener("scroll", () => {
  if (!ticking) { requestAnimationFrame(updateProgress); ticking = true; }
}, { passive: true });
addEventListener("resize", updateProgress);
addEventListener("load", updateProgress);
void loadUpdates();
