import {useChatViewport} from './useChatViewport';
import TopicCreateForm from './TopicCreateForm';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { PageRoute, ProcurementMember, SimulationRole, VendorContact } from '../types/chat';
import AppSidebar from './AppSidebar';

export interface TopikTopic {
  id: string;
  title: string;
  description: string;
  status: string;
  projectId: string;
  projectName: string;
  projectCategory: string;
  projectStatus: string;
  messageCount: number;
  lastActivity: number | null;
  lastMessage: string | null;
  unreadCount: number;
  canRead: boolean;
  isPrivate: boolean;
  isPinned: boolean;
}

export interface TopikMessage {
  id: string;
  body: string;
  createdAt: number;
  senderLabel: string;
  senderRole: 'vendor' | 'procurement';
  isMine: boolean;
  senderCompany?: string | null;
}

export interface TopikContext {
  topicTitle: string;
  topicStatus: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
}

interface TopikPageProps {
  userName: string;
  userAvatarUrl?: string;
  userRoleLabel: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  topics: TopikTopic[];
  totalUnread: number;
  onTopicCreated: (topic: TopikTopic) => void;
  selectedTopicId: string | null;
  onSelectTopic: (id: string | null) => void;
  messages: TopikMessage[];
  context: TopikContext | null;
  loadingMessages: boolean;
  hasOlder: boolean;
  loadingOlder: boolean;
  historyError: string;
  onRetry: () => void;
  onLoadOlder: () => void;
  onSendMessage: (topicId: string, text: string) => Promise<void>;
  onDeleteVendorMessage?: (topicId: string, messageId: string) => Promise<string>;
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

type TopikFilter = 'Semua' | 'Open' | 'Closed';

const clock = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const calendar = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
});
const clockWIB = (ms: number) => clock.format(ms);

function MessageTime({ms}: {ms: number}) {
  if (!Number.isFinite(ms) || !Number.isFinite(new Date(ms).getTime())) return <span>Waktu tidak tersedia</span>;
  return <time dateTime={new Date(ms).toISOString()} className="ml-auto text-right tabular-nums">
    {calendar.format(ms)} <span className="whitespace-nowrap">· {clockWIB(ms)} WIB</span>
  </time>;
}

function ConfirmVendorDelete({message, busy, cancel, confirm}: {
  message: TopikMessage; busy: boolean; cancel: () => void; confirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} aria-labelledby="vendor-delete-title" aria-describedby="vendor-delete-warning"
    className="m-auto w-[min(400px,calc(100vw-32px))] max-h-[85dvh] overflow-auto rounded-2xl border-0 p-4 text-[var(--spm-ink)] shadow-xl backdrop:bg-slate-950/40"
    onCancel={e=>{e.preventDefault(); if (!busy) cancel();}}>
    <h2 id="vendor-delete-title" className="font-bold">Hapus pesan vendor?</h2>
    <div className="my-3 rounded-xl border border-[var(--spm-rule)] bg-[var(--spm-control)] p-3 [overflow-wrap:anywhere]">
      <strong>{message.senderLabel}{message.senderCompany && ' · ' + message.senderCompany}</strong>
      <p className="my-2 line-clamp-3 whitespace-pre-wrap">{message.body || 'Pesan dengan lampiran'}</p>
      <MessageTime ms={message.createdAt}/>
    </div>
    <p id="vendor-delete-warning">Pesan ini beserta lampirannya akan dihapus permanen untuk semua peserta. Tindakan ini tidak bisa dibatalkan.</p>
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <button type="button" disabled={busy} className="min-h-[38px] rounded-lg border border-[var(--spm-rule)] px-4" onClick={cancel}>Batal</button>
      <button type="button" disabled={busy} className="min-h-[38px] rounded-lg bg-[#b71934] px-4 font-semibold text-white disabled:opacity-60" onClick={confirm}>
        {busy ? 'Menghapus…' : 'Hapus Permanen'}
      </button>
    </div>
  </dialog>;
}

function listTime(ms: number | null): string {
  if (!ms) return '';
  const d = new Date(ms + 7 * 3600 * 1000);
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  if (d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)) return clockWIB(ms);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

export default function TopikPage({
  userName,
  userAvatarUrl,
  userRoleLabel,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  topics,
  totalUnread,
  selectedTopicId,
  onSelectTopic,
  onTopicCreated,
  messages,
  context,
  loadingMessages, hasOlder, loadingOlder, historyError, onRetry, onLoadOlder,
  onSendMessage,
  onDeleteVendorMessage,
  onNavigate,
  onSignOut,
}: TopikPageProps) {
  const chatViewport = useChatViewport();
  const [creating,setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TopikFilter>('Semua');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendErrors, setSendErrors] = useState<Record<string, string>>({});
  const [sendingTopics, setSendingTopics] = useState<Set<string>>(new Set());
  const pendingSends = useRef(new Set<string>());
  const draft = selectedTopicId ? drafts[selectedTopicId] ?? '' : '';
  const sending = !!selectedTopicId && sendingTopics.has(selectedTopicId);
  const [cards, setCards] = useState(() => {
    try { return localStorage.getItem('vdp-topic-view') !== 'list'; }
    catch { return true; }
  });
  const [project, setProject] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const closeInfoRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const scrollTopic = useRef<string | null>(null);
  const previousTop = useRef<{ id: string; offset: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{topicId: string; id: string} | null>(null);
  const [moderation, setModeration] = useState<{topicId: string; text: string} | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletePending = useRef(false);
  const target = deleteTarget && deleteTarget.topicId === selectedTopicId && onDeleteVendorMessage
    ? messages.find(m => m.id === deleteTarget.id && m.senderRole === 'vendor') : undefined;

  async function confirmDeletion() {
    if (deletePending.current || !selectedTopicId || !target || !onDeleteVendorMessage) return;
    const topicId = selectedTopicId;
    deletePending.current = true;
    setDeleting(true);
    try {
      const text = await onDeleteVendorMessage(topicId, target.id);
      setModeration({topicId, text});
    } catch (error) {
      setModeration({topicId, text: error instanceof Error ? error.message : 'Periksa kembali status penghapusan.'});
    } finally {
      setDeleteTarget(null);
      deletePending.current = false;
      setDeleting(false);
    }
  }

  const selectedTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) ?? null,
    [topics, selectedTopicId]
  );

  const conversationOpen = creating || Boolean(selectedTopic);
  const gallery = cards && !conversationOpen;
  const projects = useMemo(() => {
    const names = new Map(topics.map(t => [t.projectId, t.projectName || 'Tanpa nama']));
    return Array.from(names).sort((a,b) => a[1].localeCompare(b[1], 'id'));
  }, [topics]);
  const activeProject = projects.some(([id]) => id === project) ? project : '';

  function changeView(showCards: boolean) {
    setCards(showCards);
    try { localStorage.setItem('vdp-topic-view', showCards ? 'cards' : 'list'); }
    catch { /* Pilihan tetap berlaku selama halaman ini terbuka. */ }
    if (showCards && selectedTopicId) onSelectTopic(null);
  }

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topics.filter((t) => {
      if (activeProject && t.projectId !== activeProject) return false;
      if (filter === 'Open' && t.status !== 'open') return false;
      if (filter === 'Closed' && t.status === 'open') return false;
      if (q && !t.title.toLowerCase().includes(q) && !(t.projectName || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [topics, search, filter, activeProject]);

  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || loadingMessages || !selectedTopicId) return;
    if (scrollTopic.current !== selectedTopicId) {
      scrollTopic.current = selectedTopicId;
      previousTop.current = null;
      nearBottom.current = true;
    }
    if (previousTop.current && !loadingOlder) {
      const anchor = previousTop.current;
      const row = box.querySelector<HTMLElement>('[data-message-id="' + CSS.escape(anchor.id) + '"]');
      if (row) box.scrollTop += row.getBoundingClientRect().top - anchor.offset;
      previousTop.current = null;
    } else if (!previousTop.current && nearBottom.current) {
      box.scrollTop = box.scrollHeight;
    }
  }, [messages, selectedTopicId, loadingMessages, loadingOlder, selectedTopic, creating]);

  function loadPrevious() {
    const box = scrollRef.current;
    if (!box || loadingOlder) return;
    const top = box.getBoundingClientRect().top;
    const row = Array.from(box.querySelectorAll<HTMLElement>('[data-message-id]')).find(node => node.getBoundingClientRect().bottom >= top);
    if (row?.dataset.messageId) previousTop.current = { id: row.dataset.messageId, offset: row.getBoundingClientRect().top };
    onLoadOlder();
  }

  // Tutup panel info saat berpindah topik.
  useEffect(() => {
    setInfoOpen(false);
    setDeleteTarget(null);
    setModeration(null);
  }, [selectedTopicId]);

  useEffect(() => {
    if (!infoOpen) return;
    const trigger = document.activeElement;
    closeInfoRef.current?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected && !document.querySelector('dialog[open]')) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [infoOpen]);

  const canWrite =
    !!selectedTopic &&
    selectedTopic.canRead &&
    !!context && context.projectStatus === 'open' &&
    (simulationRole === 'procurement' || context.topicStatus === 'open');

  const handleSelect = (id: string) => {
    setCreating(false);
    onSelectTopic(id);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    const topicId = selectedTopicId;
    if (!topicId || !text || !canWrite || pendingSends.current.has(topicId)) return;
    pendingSends.current.add(topicId);
    setSendingTopics(new Set(pendingSends.current));
    setSendErrors(prev => ({ ...prev, [topicId]: '' }));
    try {
      await onSendMessage(topicId, text);
      setDrafts(prev => prev[topicId] === draft ? { ...prev, [topicId]: '' } : prev);
    } catch (error) {
      setSendErrors(prev => ({ ...prev, [topicId]: error instanceof Error ? error.message : 'Gagal mengirim pesan.' }));
    } finally {
      pendingSends.current.delete(topicId);
      setSendingTopics(new Set(pendingSends.current));
    }
  };

  return (
    <div ref={chatViewport} className="topics-shell h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row overflow-hidden">
      <AppSidebar
        activePage="workspace"
        userName={userName}
        userAvatarUrl={userAvatarUrl}
        userRoleLabel={userRoleLabel}
        simulationRole={simulationRole}
        activeVendorId={activeVendorId}
        activeProcurementId={activeProcurementId}
        vendors={vendors}
        procurementMembers={procurementMembers}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />

      <div className="portal-topics flex-1 flex overflow-hidden min-w-0 min-h-0" data-view={gallery ? 'cards' : 'list'}>
        {/* Daftar topik (kiri) */}
        <section
          className={`${
            conversationOpen ? 'hidden @min-[48rem]:flex' : 'flex'
          } w-full @min-[48rem]:w-80 @min-[60rem]:w-96 bg-white border-r border-[#dee2e6] flex-col shrink-0 min-h-0 overflow-hidden`}
        >
          <div className="topic-tools p-3 border-b border-[#dee2e6] space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[0.95rem] font-bold text-[#212529] m-0">Topik Diskusi</h2>
              {totalUnread > 0 && (
                <span className="text-[0.7rem] font-semibold bg-[#d01f3c] text-white rounded-full px-2 py-0.5">
                  {totalUnread} baru
                </span>
              )}
              {simulationRole !== 'vendor' && (
                <div className="ml-auto flex items-center gap-1">
                <button type="button" onClick={()=>setCreating(true)} aria-label="Buat topik baru" title="Buat topik baru" className="inline-flex items-center justify-center rounded p-1.5 text-slate-600 hover:bg-slate-100"><i aria-hidden="true" className="bi bi-plus-lg"/></button>
                <details className="relative" onKeyDown={event => {
                  if (event.key === 'Escape') {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }
                }} onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                }}>
                  <summary aria-label="Opsi topik" title="Opsi topik" className="list-none cursor-pointer rounded p-1.5 text-slate-500 hover:bg-slate-100"><i aria-hidden="true" className="bi bi-three-dots-vertical"/></summary>
                  <a href="#/workspace-full" className="absolute right-0 z-10 block whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm">Semua fitur topik</a>
                </details>
                </div>
              )}
            </div>
            <div className="topic-view">
              <div role="group" aria-label="Tampilan topik">
                <button type="button" aria-pressed={gallery} disabled={creating} onClick={() => changeView(true)}>
                  <i aria-hidden="true" className="bi bi-grid"/> Kartu
                </button>
                <button type="button" aria-pressed={!gallery} onClick={() => changeView(false)}>
                  <i aria-hidden="true" className="bi bi-list-ul"/> Daftar
                </button>
              </div>
              <select aria-label="Filter project" value={activeProject} onChange={e=>setProject(e.target.value)}>
                <option value="">Semua project</option>
                {projects.map(([id,name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari topik atau project..."
              aria-label="Cari topik"
              className="w-full bg-[#f8f9fa] border border-[#dee2e6] rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#d01f3c]"
            />
            <div className="flex gap-1.5 text-[0.72rem] font-semibold">
              {(['Semua', 'Open', 'Closed'] as TopikFilter[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={`flex-1 py-1 px-2 rounded border-0 cursor-pointer transition ${
                    filter === key ? 'bg-[#212529] text-white' : 'bg-[#f1f3f5] text-[#495057] hover:bg-[#e9ecef]'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          <div className="topic-list flex-1 overflow-y-auto divide-y divide-[#f1f3f5] min-h-0">
            {filteredTopics.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6c757d]">Tidak ada topik ditemukan.</div>
            ) : (
              filteredTopics.map((t) => {
                const isSelected = t.id === selectedTopicId;
                const preview = t.canRead ? t.lastMessage || `${t.messageCount} pesan` : 'Topik privat / terkunci';
                const status = (
                  <span className={`topic-status shrink-0 text-[0.62rem] font-semibold px-1.5 py-0.5 rounded ${
                    t.status === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {t.status === 'open' ? 'Open' : 'Closed'}
                  </span>
                );
                const privacy = t.isPrivate && (
                  <span className="shrink-0 text-[0.62rem] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
                    Privat
                  </span>
                );
                return (
                  <button
                    key={t.id}
                    aria-pressed={isSelected}
                    type="button"
                    onClick={() => {if(t.isPrivate && !t.canRead){location.hash='/chat/'+encodeURIComponent(t.projectId)+'/'+encodeURIComponent(t.id);return;}handleSelect(t.id);}}
                    className={`w-full text-left p-3.5 cursor-pointer transition border-y-0 border-r-0 border-l-4 space-y-1 block ${
                      isSelected
                        ? 'bg-red-50/70 border-[#d01f3c]'
                        : 'bg-white hover:bg-[#f8f9fa] border-transparent'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0 grow">
                        {t.isPinned && <i className="bi bi-pin-angle-fill text-[#d01f3c] text-[0.7rem] shrink-0" />}
                        <span className="text-[0.82rem] font-bold text-[#212529] truncate" title={t.title}>{t.title}</span>
                      </span>
                      {!!t.lastActivity && <span className="text-[0.68rem] text-[#6c757d] shrink-0 tabular-nums">{listTime(t.lastActivity)}</span>}
                      {!gallery && status}
                    </span>
                    {gallery && <span className="block text-[0.72rem] text-[#6c757d] truncate">
                      {t.projectName}
                    </span>}
                    <span className="topic-summary flex items-center gap-2">
                      {!gallery && t.projectName && <>
                        <span className="topic-project font-semibold truncate" title={t.projectName}>{t.projectName}</span>
                        <span className="topic-separator" aria-hidden="true">-</span>
                      </>}
                      <span className="grow text-[0.72rem] text-[#495057] truncate" title={preview}>
                        {preview}
                      </span>
                      {!gallery && privacy}
                      {t.unreadCount > 0 && (
                        <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-[#d01f3c] text-white text-[0.65rem] font-bold inline-flex items-center justify-center">
                          {t.unreadCount}<span className="sr-only"> pesan belum dibaca</span>
                        </span>
                      )}
                    </span>
                    {gallery && <span className="flex items-center gap-1.5 pt-0.5">
                      {status}
                      {t.canRead && <span className="topic-count">{t.messageCount} pesan</span>}
                      {privacy}
                    </span>}
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Chat topik (kanan) */}
        <main
          onKeyDown={event => {
            if (infoOpen && event.key === 'Escape' && !event.defaultPrevented &&
                !document.querySelector('dialog[open],[aria-modal="true"]')) {
              event.stopPropagation();
              setInfoOpen(false);
            }
          }}
          className={`${
            conversationOpen ? 'flex' : 'hidden @min-[48rem]:flex'
          } relative flex-1 flex-col overflow-hidden bg-[#f8f9fa] min-w-0 min-h-0`}
        >
          {creating ? <TopicCreateForm onCancel={()=>setCreating(false)} onCreated={topic=>{setCreating(false);setSearch('');setFilter('Semua');setProject('');onTopicCreated(topic)}}/> : !selectedTopic ? (
            <div className="flex-1 bg-[#f8f9fa] flex flex-col items-center justify-center p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-[#e9ecef] text-[#6c757d] flex items-center justify-center mb-4">
                <i className="bi bi-chat-square-text text-2xl" />
              </div>
              <p className="text-[1.125rem] font-semibold text-[#212529] m-0 mb-1">Topik Diskusi SiCepat</p>
              <p className="text-[0.9rem] text-[#6c757d] m-0 max-w-sm">
                Pilih satu topik di sebelah kiri untuk membaca percakapan dan mengirim pesan.
              </p>
            </div>
          ) : (
            <>
              <header data-active-topic={selectedTopicId || undefined} className="px-4 py-[0.6rem] bg-white border-b border-[#dee2e6] flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectTopic(null)}
                  aria-label="Kembali ke daftar topik"
                  className="@min-[48rem]:hidden text-[#495057] bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-arrow-left" />
                </button>
                <button
                  type="button"
                  onClick={() => setInfoOpen((prev) => !prev)}
                  aria-label="Buka info topik"
                  className="min-w-0 flex-1 cursor-pointer bg-transparent border-0 p-0 text-left"
                >
                  <span className="block text-[0.9rem] font-bold text-[#212529] truncate">{selectedTopic.title}</span>
                  <span className="block text-[0.72rem] text-[#6c757d] truncate">
                    {selectedTopic.projectName} · {selectedTopic.status === 'open' ? 'Open' : 'Closed'}
                    {selectedTopic.isPrivate ? ' · Privat' : ''}
                  </span>
                </button>
                <button type="button" onClick={() => setInfoOpen((prev) => !prev)}
                  aria-label="Info topik"
                  className="shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <i className="bi bi-info-circle md:hidden" aria-hidden="true"/>
                  <span className="hidden md:inline">Informasi Lengkap</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTopic(null)}
                  aria-label="Tutup percakapan"
                  className="hidden @min-[48rem]:inline-flex text-[#6c757d] hover:text-[#212529] bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-x-lg" />
                </button>
              </header>

              {target && <ConfirmVendorDelete message={target} busy={deleting}
                cancel={()=>setDeleteTarget(null)} confirm={confirmDeletion}/>}
              {moderation?.topicId === selectedTopic.id && (
                <div role="status" className="flex items-center gap-2 border-b border-[var(--spm-rule)] bg-[var(--spm-control)] px-4 py-1 text-[var(--spm-ink)]">
                  <span className="flex-1">{moderation.text}</span>
                  <button type="button" className="size-[38px]" aria-label="Tutup pemberitahuan" onClick={()=>setModeration(null)}>✕</button>
                </div>
              )}
              <div ref={scrollRef} onScroll={e => {
                const box = e.currentTarget;
                nearBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
              }} className="flex-1 overflow-y-auto px-[4%] py-4 min-h-0 space-y-3">
                {historyError && <p className="text-center text-xs text-red-700" role="alert">
                  {historyError} <button type="button" className="underline" onClick={onRetry}>Coba lagi</button>
                </p>}
                {hasOlder && <div className="text-center"><button type="button" disabled={loadingOlder}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs" onClick={loadPrevious}>
                  {loadingOlder ? 'Memuat…' : 'Muat pesan sebelumnya'}
                </button></div>}
                {loadingMessages ? (
                  <p className="text-center text-xs text-[#6c757d] py-8 m-0">Memuat percakapan...</p>
                ) : messages.length === 0 && !historyError ? (
                  <p className="text-center text-xs text-[#6c757d] py-8 m-0">Belum ada pesan pada topik ini.</p>
                ) : (
                  messages.map((m) => {
                    const isProc = m.senderRole === 'procurement';
                    return (
                      <div key={m.id} data-message-id={m.id} className={`flex ${isProc ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-[0.85rem] leading-relaxed shadow-xs ${
                            isProc
                              ? 'bg-[#d01f3c] text-white rounded-br-sm'
                              : 'bg-white text-[#212529] border border-[#e9ecef] rounded-bl-sm'
                          }`}
                        >
                          <p className={`m-0 mb-0.5 text-[0.7rem] font-bold ${isProc ? 'text-white/80' : 'text-[#495057]'}`}>
                            {m.senderLabel}
                            {m.senderCompany ? ` · ${m.senderCompany}` : ''}
                          </p>
                          <p className="m-0 whitespace-pre-wrap break-words">{m.body}</p>
                          <p className="m-0 mt-1 flex items-center gap-2 leading-snug">
                            {onDeleteVendorMessage && m.senderRole === 'vendor' && (
                              <button type="button" disabled={deleting}
                                aria-label={'Hapus pesan vendor dari ' + m.senderLabel} title="Hapus pesan vendor"
                                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-lg px-2 font-semibold text-[var(--spm-accent)] hover:bg-rose-500/10 focus-visible:outline disabled:opacity-50"
                                onClick={()=>{setModeration(null);setDeleteTarget({topicId:selectedTopic.id,id:m.id});}}>
                                <i aria-hidden="true" className="bi bi-trash3"/><span className="hidden sm:inline">Hapus</span>
                              </button>
                            )}
                            <MessageTime ms={m.createdAt}/>
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="shrink-0 border-t border-[#dee2e6] bg-white px-[4%] py-3">
                {selectedTopicId && sendErrors[selectedTopicId] && <p role="alert" className="text-xs text-red-700">{sendErrors[selectedTopicId]}</p>}
                {canWrite ? (
                  <form onSubmit={handleSend} className="flex items-end gap-2">
                    <textarea
                      value={draft}
                      onChange={e => {
                        const value = e.target.value;
                        if (selectedTopicId) setDrafts(prev => ({ ...prev, [selectedTopicId]: value }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSend(e);
                        }
                      }}
                      rows={1}
                      placeholder="Tulis pesan... (Enter untuk kirim)"
                      aria-label="Tulis pesan topik"
                      className="flex-1 min-w-0 bg-[#f8f9fa] border border-[#dee2e6] rounded-xl px-3.5 py-2 text-[0.85rem] resize-none focus:outline-none focus:border-[#d01f3c] max-h-32"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || sending}
                      aria-label="Kirim pesan"
                      className="bg-[#d01f3c] hover:bg-[#bb1a35] disabled:opacity-45 disabled:cursor-not-allowed text-white w-10 h-10 rounded-full border-0 cursor-pointer inline-flex items-center justify-center shrink-0"
                    >
                      <i className="bi bi-send-fill" />
                    </button>
                  </form>
                ) : (
                  <p className="m-0 text-center text-xs text-[#6c757d]">
                    {selectedTopic.projectStatus !== 'open'
                      ? 'Project ditutup — tidak dapat mengirim pesan.'
                      : selectedTopic.status !== 'open'
                        ? 'Topik ditutup oleh Procurement.'
                        : 'Anda tidak memiliki akses menulis ke topik ini.'}
                  </p>
                )}
              </div>

              {/* Info topik slide-over (seperti Info kontak Live Chat) */}
              {infoOpen && (
                <div
                  onClick={() => setInfoOpen(false)}
                  className="absolute inset-0 bg-black/25 z-10"
                  aria-hidden="true"
                />
              )}
              <div
                aria-label="Info topik"
                aria-hidden={!infoOpen}
                inert={!infoOpen}
                className={`absolute top-0 bottom-0 right-0 w-[400px] max-w-full bg-[#343a40] text-[#c2c7d0] border-l border-white/10 transition-transform duration-200 ease-in-out flex flex-col z-20 ${
                  infoOpen ? 'translate-x-0 shadow-[-4px_0_20px_rgba(0,0,0,0.25)]' : 'translate-x-full pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 font-semibold text-white shrink-0">
                  <button
                    type="button"
                    aria-label="Tutup info topik"
                    ref={closeInfoRef}
                    onClick={() => setInfoOpen(false)}
                    className="bg-transparent border-0 text-[#c2c7d0] hover:text-white text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-white/10"
                  >
                    <i className="bi bi-x-lg" />
                  </button>
                  <span>Info topik</span>
                </div>
                <div className="flex-1 overflow-y-auto px-4 pb-6">
                  <div className="w-[120px] h-[120px] rounded-full mt-6 mb-3 mx-auto flex items-center justify-center bg-[#d01f3c] text-white">
                    <i className="bi bi-chat-square-text text-[3rem]" />
                  </div>
                  <p className="text-center m-0 px-2 text-[1.15rem] font-semibold text-white [overflow-wrap:anywhere]">
                    {selectedTopic.title}
                  </p>
                  <p className="text-center mt-[0.1rem] mb-0 px-4 text-[#8b929a] text-[0.9rem]">
                    {selectedTopic.projectName} · {selectedTopic.status === 'open' ? 'Open' : 'Closed'}
                    {selectedTopic.isPrivate ? ' · Privat' : ''}
                  </p>
                  <div className="mt-6 border-t border-white/10 pt-4">
                    <h3 className="m-0 mb-2 text-[0.8rem] font-semibold uppercase tracking-wide text-[#8b929a]">Keterangan topik</h3>
                    <p className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere] text-[0.9rem] leading-relaxed text-[#e9ecef]">
                      {selectedTopic.description.trim() ? selectedTopic.description : 'Belum ada keterangan untuk topik ini.'}
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
