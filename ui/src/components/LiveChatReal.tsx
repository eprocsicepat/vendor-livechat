import { useEffect, useMemo, useRef, useState } from 'react';
import {notifyNativeChat} from '../nativeNotifications';
import {updateUnread,chatReadAt,markChatRead} from '../unread';
import LiveChatPage from './LiveChatPage';
import type {
  DirectThread,
  PageRoute,
  ProcurementMember,
  SimulationRole,
  ThreadMessage,
  VendorContact,
} from '../types/chat';

type Person = { id: string; name: string; role: 'vendor' | 'procurement' | 'admin' };

type SupportMessage = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  sender_role: 'vendor' | 'procurement';
  body: string;
  created_at: number;
  sender_name: string;
  is_automatic: number;
};

type SupportConversation = {
  id: string;
  vendor_id: string;
  assigned_to: string | null;
  status: 'waiting' | 'active' | 'closed';
  created_at: number;
  updated_at: number;
  last_message_at: number | null;
  awaiting_reply: number;
  vendor_online: number;
  vendor_name: string;
  vendor_username: string;
  assigned_name: string | null;
  can_reply_offline?: number | boolean;
  can_reopen?: number | boolean;
  vendor_email?: string;
  vendor_phone?: string;
};

type InboxRow = {
  id: string;
  vendor_id: string;
  assigned_to: string | null;
  status: 'waiting' | 'active' | 'closed';
  created_at: number;
  updated_at: number;
  last_message_at: number | null;
  closed_at: number | null;
  vendor_name: string;
  vendor_username: string;
  assigned_name: string | null;
  awaiting_reply: number;
  can_reply_offline: number;
  last_message: string | null;
  message_count: number;
};

type Prefs = Record<string, { muted?: boolean; fav?: boolean }>;
type Timestamps = Record<string, number>;

const DESK_ID = 'procurement-desk';
const PRESENCE_INTERVAL = 45_000;

async function api(path: string, data?: unknown, method?: string) {
  const response = await fetch('/api/' + path, data === undefined && !method ? {} : {
    method: method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data ?? {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(result.error || 'Permintaan gagal') as Error & { code?: string };
    err.code = result.code;
    throw err;
  }
  return result;
}

const messageTimestamp = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function fmtListTime(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(ms);
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function loadJson<T>(key: string): T {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') as T;
  } catch {
    return {} as T;
  }
}

function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* penyimpanan lokal penuh — abaikan */
  }
}

function initialsOf(name: string): string {
  return name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

export default function LiveChatReal({
  person,
  directoryVendors,
  procurementMembers,
  onNavigate,
  onSignOut,
}: {
  person: Person;
  directoryVendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}) {
  const isVendor = person.role === 'vendor';
  const simulationRole: SimulationRole = isVendor ? 'vendor' : 'procurement';

  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState('');
  const [conversation, setConversation] = useState<SupportConversation | null>(null);
  const [vendorMessages, setVendorMessages] = useState<SupportMessage[]>([]);
  const [rows, setRows] = useState<InboxRow[]>([]);
  const [onlineUntil, setOnlineUntil] = useState<Timestamps>({});
  useEffect(() => {
    const next = Math.min(...Object.values(onlineUntil));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setOnlineUntil(old =>
      Object.fromEntries(Object.entries(old).filter(([, expiry]) => expiry > Date.now()))
    ), Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [onlineUntil]);
  const [loaded, setLoaded] = useState<Record<string, { conv: SupportConversation; messages: SupportMessage[] }>>({});
  const [activeVendor, setActiveVendor] = useState<string | null>(null);
  const [prefs] = useState<Prefs>(() => loadJson('vdp-lc-prefs'));
  const [readAt, setReadAt] = useState<Timestamps>(() => loadJson('vdp-lc-read'));
  const [clearedAt] = useState<Timestamps>(() => loadJson('vdp-lc-cleared'));

  const toastTimer = useRef<number | undefined>(undefined);
  const convRef = useRef<SupportConversation | null>(null);
  const activeVendorRef = useRef<string | null>(null);
  const rowsRef = useRef<InboxRow[]>([]);
  const refreshRef = useRef<() => void>(() => {});
  const refreshTimer = useRef<number | undefined>(undefined);
  const firstInboxRef = useRef(true);

  convRef.current = conversation;
  activeVendorRef.current = activeVendor;
  rowsRef.current = rows;

  function showToast(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 4500);
  }

  function scheduleRefresh() {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => refreshRef.current(), 400);
  }

  function toThreadMessage(m: SupportMessage): ThreadMessage {
    const name = m.sender_name || (m.sender_role === 'vendor' ? 'Vendor' : 'Procurement');
    const member = m.sender_role === 'procurement'
      ? procurementMembers.find((x) => x.name === name)
      : undefined;
    return {
      sender: m.sender_role,
      senderName: name,
      senderRoleLabel: m.sender_role === 'procurement' ? member?.section ?? 'Procurement' : undefined,
      text: m.body,
      time: messageTimestamp.format(m.created_at) + ' WIB',
    };
  }

  // ---- Vendor: muat percakapan + pesan, presence heartbeat ----
  useEffect(() => {
    if (!isVendor) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const r = await api('live-chat/current');
        if (stopped) return;
        setConversation(r.conversation || null);
        setVendorMessages(r.messages || []);
        // Halaman chat vendor terbuka = pesan terlihat: tandai dibaca.
        markChatRead([person.id]);
        updateUnread(window.portalUnread?.topic||0,0);
      } catch (e) {
        if (!stopped) showToast((e as Error).message);
      } finally {
        if (!stopped) setReady(true);
      }
    };
    refreshRef.current = () => void refresh();
    void refresh();
    const heartbeat = window.setInterval(() => {
      const c = convRef.current;
      if (c && c.status !== 'closed') {
        void api('live-chat/presence', { conversationId: c.id }, 'PATCH').catch(() => {});
      }
    }, PRESENCE_INTERVAL);
    return () => {
      stopped = true;
      window.clearInterval(heartbeat);
    };
  }, [isVendor, person.id]);

  // ---- Vendor: WebSocket percakapan (pesan baru, assignment, closed) ----
  useEffect(() => {
    if (!isVendor || !conversation || conversation.status === 'closed') return;
    let disposed = false;
    let ws: WebSocket | null = null;
    let retry: number | undefined;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/live-chat/conversations/${encodeURIComponent(conversation.id)}/ws`);
      ws.onmessage = () => scheduleRefresh();
      ws.onclose = () => {
        if (!disposed) retry = window.setTimeout(connect, 3000);
      };
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      ws?.close();
    };
  }, [isVendor, conversation?.id, conversation?.status]);

  // ---- Procurement: inbox + heartbeat agen + WS antrean ----
  useEffect(() => {
    if (isVendor) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const r = await api('admin/live-chat/conversations?status=all');
        if (stopped) return;
        const inbox: InboxRow[] = r.conversations || [];
        setRows(inbox);
        let readMap = chatReadAt();
        if (firstInboxRef.current) {
          // Inbox dilihat = dibaca: badge antrean hilang saat halaman dibuka.
          firstInboxRef.current = false;
          const at = Date.now();
          readMap = { ...readMap };
          for (const row of inbox) readMap[row.vendor_id] = at;
          saveJson('vdp-lc-read', readMap);
          setReadAt(readMap);
        }
        const chatUnread = inbox.filter((row) => row.awaiting_reply && (row.last_message_at ?? row.created_at) > (readMap[row.vendor_id] ?? 0)).length;
        updateUnread(window.portalUnread?.topic||0,chatUnread);
        const openVendor = activeVendorRef.current;
        if (openVendor) {
          const row = (r.conversations || []).find((x: InboxRow) => x.vendor_id === openVendor);
          if (row) {
            const detail = await api(`live-chat/conversations/${encodeURIComponent(row.id)}`);
            if (!stopped && detail.conversation) {
              setLoaded((prev) => ({
                ...prev,
                [openVendor]: { conv: detail.conversation, messages: detail.messages || [] },
              }));
            }
          }
        }
      } catch (e) {
        if (!stopped) showToast((e as Error).message);
      } finally {
        if (!stopped) setReady(true);
      }
    };
    refreshRef.current = () => void refresh();
    let sequence = 0;
    const presence = async () => {
      if (document.hidden) return;
      const request = ++sequence;
      const start = Date.now();
      try {
        const data = await api('admin/live-chat/availability', {}, 'PATCH');
        if (!stopped && request === sequence && Array.isArray(data.vendors)) {
          setOnlineUntil(Object.fromEntries(data.vendors.map((v: {id:string;expiresAt:number}) =>
            [v.id, start + v.expiresAt - data.serverTime])));
        }
      } catch { /* Existing indicators expire locally when offline. */ }
    };
    void presence();
    void refresh();
    const heartbeat = window.setInterval(presence, PRESENCE_INTERVAL);
    document.addEventListener('visibilitychange', presence);
    let disposed = false;
    let ws: WebSocket | null = null;
    let retry: number | undefined;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/admin/live-chat/ws`);
      ws.onmessage = event => {
        try {const notice=JSON.parse(event.data);if(notice.type==='support_started' && typeof notice.conversationId==='string')notifyNativeChat(notice.conversationId);}catch{}
        scheduleRefresh();
      };
      ws.onclose = () => {
        if (!disposed) retry = window.setTimeout(connect, 3000);
      };
    };
    connect();
    return () => {
      stopped = true;
      disposed = true;
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', presence);
      window.clearTimeout(retry);
      ws?.close();
    };
  }, [isVendor]);

  // ---- Procurement: muat pesan saat kontak dipilih ----
  useEffect(() => {
    if (isVendor || !activeVendor) return;
    const row = rowsRef.current.find((r) => r.vendor_id === activeVendor);
    if (!row) return;
    let stopped = false;
    void api(`live-chat/conversations/${encodeURIComponent(row.id)}`)
      .then((detail) => {
        if (stopped || !detail.conversation) return;
        setLoaded((prev) => ({
          ...prev,
          [activeVendor]: { conv: detail.conversation, messages: detail.messages || [] },
        }));
      })
      .catch((e) => {
        if (!stopped) showToast((e as Error).message);
      });
    return () => {
      stopped = true;
    };
  }, [isVendor, activeVendor]);

  // ---- Kirim pesan ----
  async function sendVendorMessage(text: string) {
    let conv = convRef.current;
    if (!conv || conv.status === 'closed') {
      const r = await api('live-chat/conversations', {});
      conv = r.conversation;
      setConversation(conv);
      if (r.messages) setVendorMessages(r.messages);
    }
    if (!conv) throw new Error('Percakapan tidak tersedia.');
    try {
      const r = await api(`live-chat/conversations/${encodeURIComponent(conv.id)}/messages`, { body: text });
      setVendorMessages((prev) => [...prev, r.message]);
    } catch (e) {
      if ((e as Error & { code?: string }).code !== 'SUPPORT_INACTIVE') throw e;
      const renewed = await api('live-chat/conversations', {});
      setConversation(renewed.conversation);
      if (renewed.messages) setVendorMessages(renewed.messages);
      const r = await api(`live-chat/conversations/${encodeURIComponent(renewed.conversation.id)}/messages`, { body: text });
      setVendorMessages((prev) => [...prev, r.message]);
    }
  }

  async function sendProcurementMessage(vendorId: string, text: string) {
    const row = rowsRef.current.find((r) => r.vendor_id === vendorId);
    const conv = loaded[vendorId]?.conv ?? row;
    if (!conv) throw new Error('Percakapan tidak ditemukan.');
    const needsClaim = conv.status === 'waiting'
      || (conv.status === 'active' && conv.assigned_to !== person.id)
      || (conv.status === 'closed' && !conv.can_reply_offline);
    if (needsClaim) {
      await api(`admin/live-chat/conversations/${encodeURIComponent(conv.id)}/claim`, {});
    }
    const r = await api(`live-chat/conversations/${encodeURIComponent(conv.id)}/messages`, { body: text });
    setLoaded((prev) => {
      const existing = prev[vendorId];
      return {
        ...prev,
        [vendorId]: {
          conv: existing?.conv ?? (conv as SupportConversation),
          messages: [...(existing?.messages ?? []), r.message],
        },
      };
    });
    scheduleRefresh();
  }

  function handleSendMessage(vendorId: string, text: string) {
    const task = isVendor ? sendVendorMessage(text) : sendProcurementMessage(vendorId, text);
    task.catch((e) => showToast((e as Error).message));
  }

  // ---- Preferensi lokal (dibaca) ----
  function markRead(vendorId: string) {
    if (isVendor) return;
    setReadAt((prev) => {
      const next = { ...prev, [vendorId]: Date.now() };
      saveJson('vdp-lc-read', next);
      return next;
    });
  }

  function markAllRead() {
    if (isVendor) return;
    setReadAt((prev) => {
      const next = { ...prev };
      for (const row of rowsRef.current) next[row.vendor_id] = Date.now();
      saveJson('vdp-lc-read', next);
      return next;
    });
  }

  // ---- Mapping ke props LiveChatPage ----
  const vendorClear = clearedAt[person.id] ?? 0;
  const visibleVendorMessages = useMemo(
    () => vendorMessages.filter((m) => m.created_at > vendorClear),
    [vendorMessages, vendorClear]
  );

  const threads: Record<string, DirectThread> = useMemo(() => {
    if (isVendor) {
      const mapped = visibleVendorMessages.map(toThreadMessage);
      const last = visibleVendorMessages[visibleVendorMessages.length - 1];
      return {
        [person.id]: {
          messages: mapped,
          messageCount: mapped.length,
          lastTime: last ? fmtListTime(last.created_at) : '',
          unreadForVendor: 0,
          unreadForProcurement: 0,
          updatedAt: last?.created_at ?? 0,
          lastPreview: last?.body ?? '',
          lastSender: last?.sender_role,
          lastSenderName: last?.sender_name,
        },
      };
    }
    const result: Record<string, DirectThread> = {};
    for (const row of rows) {
      const entry = loaded[row.vendor_id];
      const clear = clearedAt[row.vendor_id] ?? 0;
      const rawMessages = entry ? entry.messages.filter((m) => m.created_at > clear) : [];
      const lastActivity = row.last_message_at ?? row.created_at;
      const unread = row.awaiting_reply && lastActivity > (readAt[row.vendor_id] ?? 0) ? 1 : 0;
      result[row.vendor_id] = {
        messages: rawMessages.map(toThreadMessage),
        messageCount: entry ? rawMessages.length : undefined,
        lastTime: fmtListTime(lastActivity),
        unreadForVendor: 0,
        unreadForProcurement: unread,
        updatedAt: lastActivity,
        lastPreview: lastActivity > clear ? row.last_message ?? '' : '',
        lastSender: row.awaiting_reply ? 'vendor' : 'procurement',
        lastSenderName: row.awaiting_reply ? row.vendor_name : row.assigned_name ?? 'Procurement',
      };
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVendor, person.id, visibleVendorMessages, rows, loaded, readAt, clearedAt, procurementMembers]);

  const conversationVendors: VendorContact[] = useMemo(() => {
    if (isVendor) {
      const own=directoryVendors.find(v=>v.id===person.id);
      return [own || {id:person.id,name:person.name,initials:initialsOf(person.name),company:person.name,avatarUrl:'',email:'',phone:'',colorClass:'bg-[#cff4fc] text-[#087990]' as const,online:true,muted:false,fav:false,baseTime:'',baseUnread:0,basePreview:'',assignedProcurementId:'',defaultMessages:[]}];
    }
    return rows.map((row) => {
      const entry = loaded[row.vendor_id];
      return {
        id: row.vendor_id,
        initials: initialsOf(row.vendor_name),
        avatarUrl: '',
        name: row.vendor_name,
        company: row.vendor_username,
        email: entry?.conv?.vendor_email ?? '',
        phone: entry?.conv?.vendor_phone ?? '',
        colorClass: 'bg-[#cff4fc] text-[#087990]' as const,
        online: (onlineUntil[row.vendor_id] ?? 0) > Date.now(),
        muted: Boolean(prefs[row.vendor_id]?.muted),
        fav: Boolean(prefs[row.vendor_id]?.fav),
        baseTime: fmtListTime(row.last_message_at ?? row.created_at),
        baseUnread: 0,
        basePreview: row.last_message ?? '',
        assignedProcurementId: row.assigned_to ?? '',
        defaultMessages: [],
      };
    });
  }, [isVendor, person.id, person.name, directoryVendors, rows, loaded, prefs, onlineUntil]);

  if (!ready) {
    return (
      <div className="min-h-dvh bg-[#f8f9fa] flex items-center justify-center">
        <p className="text-[#6c757d] text-sm">Memuat live chat…</p>
      </div>
    );
  }

  return (
    <div className="relative">
      <LiveChatPage
        account={person}
        simulationRole={simulationRole}
        activeVendorId={isVendor ? person.id : directoryVendors[0]?.id ?? ''}
        activeProcurementId={isVendor ? procurementMembers[0]?.id ?? '' : person.id}
        vendors={conversationVendors}
        procurementMembers={procurementMembers}
        procurementDeskMuted={Boolean(prefs[DESK_ID]?.muted)}
        procurementDeskFav={Boolean(prefs[DESK_ID]?.fav)}
        threads={threads}
        onSendMessage={handleSendMessage}
        onMarkThreadRead={markRead}
        onMarkAllRead={markAllRead}
        onNavigate={onNavigate}
        onActiveThreadVendorChange={setActiveVendor}
        onSignOut={onSignOut}
      />
      {toast && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#343a40] text-white text-[0.85rem] px-4 py-2.5 rounded-lg shadow-lg max-w-[90vw]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}