import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReverseAuctionPage from './ReverseAuctionPage';
import { createAuctionClock } from './auctionClock';
import { bidTotals, formatAuctionMoney } from '../auctionMoney';
import { getVendorAliasForAuction } from '../data/auctions';
import type {
  AuctionBid,
  AuctionBidItem,
  AuctionDetailsPayload,
  AuctionDiscussionMessage,
  AuctionHistoryItem,
  AuctionStatus,
  AuctionVendorItem,
  MasterAddress,
  MasterItem,
  PageRoute,
  ProcurementMember,
  ReverseAuction,
  SimulationRole,
  VendorContact,
} from '../types/chat';

type Person = { id: string; name: string; role: 'vendor' | 'procurement' | 'admin' };

interface ReverseAuctionRealProps {
  beginViewerCheck?: import('../auctionBadge').BeginViewerCheck;
  person: Person;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

type AuctionRow = {
  id: string;
  reference: string;
  title: string;
  specification: string;
  status: 'draft' | 'live' | 'paused' | 'closed' | 'cancelled';
  currency: string;
  deadline: number;
  extension?: ReverseAuction['extension'];
  was_extended?: 0 | 1;
  completed_at?: number | null;
  paused_remaining_ms: number | null;
  rfq_version: number;
  close_method: 'hard' | 'auto';
  extension_window: number;
  extension_seconds: number;
  extension_limit: number;
  bid_count: number;
  negotiated?: boolean;
  vendor_count: number;
  list_bid_count?: number;
  list_vendor_count?: number;
  my_acknowledged_at?: number | null;
  created_at: number;
};

type BidRow = { canCorrect?: boolean; bid_id: string; vendor_id: string; vendor_name: string; amount: number; created_at: number; bid_count: number; rank: number };
type AssignmentRow = { vendor_id: string; vendor_name: string; acknowledged_at: number | null; active?: boolean };
type EventRow = { excluded?: number; negotiation?: number; actor_id: string; id: string; type: string; created_at: number; detail: string; actor_name: string | null; filename: string | null };
type QuestionRow = { alias?: string; id: string; vendor_id: string; vendor_name: string; question: string; created_at: number; answer: string | null; answered_at: number | null };
type DiscussionRow = { alias?: string; id: string; actor_id: string; actor_name: string | null; actor_role: string | null; created_at: number; detail: string };
type RoomDetail = { auction: AuctionRow; bids: BidRow[]; bidItemSpecifications: { code: string; spec: string | null }[]; assignments: AssignmentRow[]; events: EventRow[]; revision: string; serverTime: number };

const STATUS_TO_UI: Record<AuctionRow['status'], AuctionStatus> = {
  draft: 'Draf',
  live: 'Live',
  paused: 'Paused',
  closed: 'Ditutup',
  cancelled: 'Dibatalkan',
};
const STATUS_FROM_UI: Record<AuctionStatus, AuctionRow['status']> = {
  Draf: 'draft',
  Live: 'live',
  Paused: 'paused',
  Ditutup: 'closed',
  Dibatalkan: 'cancelled',
};
const STATUS_LABEL: Record<string, string> = {
  draft: 'Draf',
  live: 'Live',
  paused: 'Dijeda',
  closed: 'Ditutup',
  cancelled: 'Dibatalkan',
};

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const RA_DATA_MARKER = '\n%%RA-DATA%%';
const DEFAULT_ADDRESS = 'Kantor PT SiCepat Ekspres Indonesia, Menara 2 BTN, Lantai 12, Jl. H. R. Rasuna Said No.1 Kel. Guntur, Kec. Setiabudi, Kota Jakarta Selatan, Daerah Khusus Ibukota Jakarta 12980';

// Spesifikasi lelang baru menyimpan data barang & alamat sebagai footer JSON tersembunyi.
function parseAuctionSpec(specification: string): {
  spec: string;
  qty: string;
  address: string;
  specItems?: { code: string; name: string; qty: number; uom: string; spec?: string }[];
  specNotes?: string;
  specAddressCode?: string;
} {
  const idx = specification.indexOf(RA_DATA_MARKER);
  if (idx === -1) return { spec: specification, qty: 'Sesuai spesifikasi', address: DEFAULT_ADDRESS };
  const spec = specification.slice(0, idx).trim();
  try {
    const data = JSON.parse(specification.slice(idx + RA_DATA_MARKER.length)) as {
      items?: { code: string; name: string; qty: number; uom: string; spec?: string }[];
      addr?: { code: string; name: string; detail: string };
      notes?: string;
    };
    const items = Array.isArray(data.items) ? data.items : [];
    const total = items.reduce((sum, i) => sum + (Number(i.qty) || 0), 0);
    const qty = items.length === 1
      ? `${items[0].qty} ${items[0].uom}`
      : items.length > 1
        ? `${items.length} barang · ${total} unit`
        : 'Sesuai spesifikasi';
    const address = data.addr?.detail ? `${data.addr.name} — ${data.addr.detail}` : DEFAULT_ADDRESS;
    let notes = typeof data.notes === 'string' ? data.notes : '';
    if (!notes) {
      const noteIdx = spec.indexOf('Catatan tambahan:');
      if (noteIdx !== -1) notes = spec.slice(noteIdx + 'Catatan tambahan:'.length).trim();
    }
    return { spec, qty, address, specItems: items.length ? items : undefined, specNotes: notes || undefined, specAddressCode: data.addr?.code || undefined };
  } catch {
    return { spec, qty: 'Sesuai spesifikasi', address: DEFAULT_ADDRESS };
  }
}

function wibParts(ms: number) {
  const d = new Date(ms + 7 * 3600 * 1000);
  return {
    day: d.getUTCDate(),
    month: MONTHS_ID[d.getUTCMonth()],
    year: d.getUTCFullYear(),
    hh: String(d.getUTCHours()).padStart(2, '0'),
    mm: String(d.getUTCMinutes()).padStart(2, '0'),
  };
}

function formatDateTimeWIB(ms: number): string {
  const p = wibParts(ms);
  return `${p.day} ${p.month} ${p.year}, ${p.hh}.${p.mm} WIB`;
}

function splitVendorName(full: string): { company: string; name: string } {
  const idx = full.lastIndexOf(' - ');
  if (idx < 0) return { company: full, name: full };
  return { company: full.slice(0, idx), name: full.slice(idx + 3) };
}

function deadlineLabel(row: AuctionRow): string {
  if (row.status === 'closed') {
    if (!row.completed_at) return 'Selesai · Waktu penutupan tidak tercatat';
    const date = new Date(row.completed_at);
    const day = date.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });
    const { hh, mm } = wibParts(row.completed_at);
    return `Selesai pada ${day}, ${hh}:${mm} WIB`;
  }
  if (row.status === 'cancelled') return 'Dibatalkan · Oleh Procurement';
  return `Batas: ${formatDateTimeWIB(row.deadline)}`;
}

function secondsLeft(row: AuctionRow, serverTime: number): number {
  if (row.status === 'live') return Math.max(0, Math.ceil((row.deadline - serverTime) / 1000));
  if (row.status === 'paused') return Math.max(0, Math.floor((row.paused_remaining_ms ?? 0) / 1000));
  return 0;
}

function ruleLabel(row: AuctionRow): string {
  if (row.extension) return 'Perpanjangan untuk vendor terpilih hingga ' + formatDateTimeWIB(row.deadline);
  if (row.close_method === 'auto') {
    return `Perpanjangan otomatis ${row.extension_seconds} detik bila penawaran masuk ${row.extension_window} detik terakhir (maks. ${row.extension_limit}x)`;
  }
  return 'Sesi Submit Penawaran ditutup saat batas waktu tercapai';
}

function rowCreateOptions(row: AuctionRow) {
  return {
    currency: row.currency,
    deadline: row.deadline,
    closeMethod: row.close_method,
    extensionWindow: row.extension_window,
    extensionSeconds: row.extension_seconds,
    extensionLimit: row.extension_limit,
    vendorIds: [] as string[],
  };
}

function describeEvent(e: EventRow, currency: string, vendorNames: ReadonlyMap<string, string>): string {
  let detail: Record<string, unknown> = {};
  try {
    detail = JSON.parse(e.detail || '{}');
  } catch {
    detail = {};
  }
  switch (e.type) {
    case 'vendor_post_removed':
      return 'Postingan vendor dihapus dari Diskusi';
    case 'bid_excluded':
      return 'Penawaran dikeluarkan dari peringkat dan perhitungan RFQ';
    case 'created':
      return 'Sesi Submit Penawaran dibuat';
    case 'restricted_extension': {
      const names = Array.isArray(detail.vendorIds) ? detail.vendorIds.map(id => vendorNames.get(id) ?? id) : [];
      return 'RFQ diperpanjang hingga ' + formatDateTimeWIB(Number(detail.deadline)) + (names.length ? ' · ' + names.join(', ') : '');
    }
    case 'lifecycle': {
      const from = STATUS_LABEL[String(detail.from)] ?? String(detail.from ?? '');
      const to = STATUS_LABEL[String(detail.to)] ?? String(detail.to ?? '');
      return `Status diubah dari ${from} menjadi ${to}`;
    }
    case 'bid': {
      const amount = typeof detail.amount === 'number' ? formatAuctionMoney(detail.amount, currency) : '';
      return `${e.negotiation ? 'Nego' : 'Penawaran'} ${amount}${e.excluded ? ' · Dikeluarkan dari peringkat' : ''}`;
    }
    case 'ack':
      return 'Konfirmasi penerimaan RFQ';
    case 'vendor_added':
      return `Vendor ditambahkan · ${String(detail.vendorName ?? '')}`;
    case 'vendor_removed':
      return `Vendor dikeluarkan · ${String(detail.vendorName ?? '')}`;
    case 'revision':
      return `Revisi RFQ${detail.version ? ` v${detail.version}` : ''}${detail.reason ? ` · ${detail.reason}` : ''}`;
    case 'question':
      return `Pertanyaan vendor · ${String(detail.question ?? '')}`;
    case 'answer':
      return `Jawaban procurement · ${String(detail.answer ?? '')}`;
    default:
      return e.type;
  }
}

async function apiJson<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, body === undefined ? { signal } : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error((data as { error?: string } | null)?.error || 'Permintaan gagal.');
  return data as T;
}

export default function ReverseAuctionReal({
  person,
  vendors,
  procurementMembers,
  onNavigate,
  onSignOut,
  beginViewerCheck,
}: ReverseAuctionRealProps) {
  const isVendor = person.role === 'vendor';
  const simulationRole: SimulationRole = isVendor ? 'vendor' : 'procurement';
  const { company } = splitVendorName(person.name);

  const [rows, setRows] = useState<AuctionRow[]>([]);
  const [clock] = useState(createAuctionClock);
  const [serverTime, setServerTime] = useState(() => Date.now());
  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [discussionRows, setDiscussionRows] = useState<DiscussionRow[]>([]);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const pendingBid = useRef<{ payload: string; file?: File; requestId: string } | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [initialRef, setInitialRef] = useState<string | null>(null);
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [masterAddresses, setMasterAddresses] = useState<MasterAddress[]>([]);
  const [invitableVendors, setInvitableVendors] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (isVendor) return;
    let cancelled = false;
    // Keep each available directory usable even if another request fails.
    void Promise.allSettled([
      apiJson<{ records: MasterItem[] }>('/api/catalog/barang')
        .then(data => { if (!cancelled) setMasterItems(data.records); }),
      apiJson<{ records: MasterAddress[] }>('/api/catalog/alamat')
        .then(data => { if (!cancelled) setMasterAddresses(data.records); }),
      apiJson<{ vendors: { id: string; name: string }[] }>('/api/auctions/vendors')
        .then(data => { if (!cancelled) setInvitableVendors(data.vendors); }),
    ]);
    return () => { cancelled = true; };
  }, [isVendor]);

  const initialUuidRef = useRef<string | null>(new URLSearchParams(location.search).get('selected'));
  const listRevisionRef = useRef<string | null>(null);
  const revisionRef = useRef<string | null>(null);
  const selectedUuidRef = useRef<string | null>(null);
  const errorTimerRef = useRef<number | undefined>(undefined);
  const activeRequest = useRef<AbortController | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const lastCreate = useRef<{ payload: string; requestId: string } | null>(null);

  selectedUuidRef.current = selectedUuid;

  const showError = useCallback((msg: string) => {
    if (errorTimerRef.current !== undefined) window.clearTimeout(errorTimerRef.current);
    setErrorToast(msg);
    errorTimerRef.current = window.setTimeout(() => setErrorToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    const uuid = selectedUuidRef.current;
    const current = () => !request.signal.aborted && selectedUuidRef.current === uuid;
    const confirmViewer = beginViewerCheck?.();
    try {
      const params = new URLSearchParams({badge:'1'});
      if (listRevisionRef.current) params.set('listRevision', listRevisionRef.current);
      if (uuid) {
        params.set('selected', uuid);
        if (revisionRef.current) params.set('revision', revisionRef.current);
      }
      const query = params.toString();
      const data = await apiJson<{ user?: {id:string;role:string}; auctions: AuctionRow[] | null; listRevision?: string; badge?: {cursor:number;unread:number}; serverTime: number; selectedDetail: (RoomDetail & { unchanged?: boolean }) | null }>(
        '/api/auctions' + (query ? '?' + query : ''), undefined, request.signal
      );
      if (!current()) return;
      confirmViewer?.(data.user?.id, data.user?.role);
      if (data.auctions) {
        setRows(data.auctions);
        setServerTime(data.serverTime);
      }
      clock.sync(data.serverTime);
      listRevisionRef.current = data.listRevision ?? null;
      if (!document.hidden && data.badge) window.dispatchEvent(new CustomEvent('auction-list-visible', { detail: data.badge }));
      if (initialUuidRef.current && data.auctions) {
        const match = data.auctions.find((a) => a.id === initialUuidRef.current);
        if (match) {
          setInitialRef(match.reference);
          initialUuidRef.current = null;
        }
      }
      if (!data.selectedDetail) {
        revisionRef.current = null;
        setDetail(null);
        setQuestions(prev => prev.length ? [] : prev);
        setDiscussionRows(prev => prev.length ? [] : prev);
      } else if (!data.selectedDetail.unchanged) {
        revisionRef.current = null;
        setDetail(data.selectedDetail);
        try {
          const ops = await apiJson<{ questions: QuestionRow[]; discussion?: DiscussionRow[] }>(`/api/auctions/${data.selectedDetail.auction.id}/operations`, undefined, request.signal);
          if (!current()) return;
          setQuestions(ops.questions);
          setDiscussionRows(ops.discussion ?? []);
          revisionRef.current = data.selectedDetail.revision;
        } catch {
          if (current()) {
            setQuestions([]);
            setDiscussionRows([]);
          }
        }
      }
    } catch (e) {
      if (current()) {
        confirmViewer?.();
        showError((e as Error).message);
      }
    } finally {
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }, [showError, beginViewerCheck, clock]);

  refreshRef.current = refresh;

  useEffect(() => {
    revisionRef.current = null;
    setDetail(null);
    setQuestions([]);
    setDiscussionRows([]);
    const poll = () => {
      if (!document.hidden && !activeRequest.current) void refresh();
    };
    poll();
    const timer = window.setInterval(poll, 8000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [selectedUuid, refresh]);

  useEffect(() => () => {
    if (errorTimerRef.current !== undefined) window.clearTimeout(errorTimerRef.current);
  }, []);

  const refToUuid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of rows) map[row.reference] = row.id;
    return map;
  }, [rows]);

  const auctions = useMemo<ReverseAuction[]>(
    () =>
      rows.map((row) => ({
        id: row.reference,
        rfq: `RFQ v${row.rfq_version}`,
        title: row.title,
        status: STATUS_TO_UI[row.status],
        extension: row.extension,
        everExtended: row.was_extended === 1,
        secondsLeft: secondsLeft(row, serverTime),
        deadline: deadlineLabel(row),
        rule: ruleLabel(row),
        ...parseAuctionSpec(detail?.auction.id === row.id ? detail.auction.specification : row.specification),
        createOptions: rowCreateOptions(row),
        bidCount: row.bid_count,
        // Vendor history also includes submissions removed from the ranking.
        myBidSubmissions: isVendor ? Math.max(row.bid_count, detail?.auction.id === row.id
          ? detail.events.filter(e => e.type === 'bid' && e.actor_id === person.id).length : 0) : undefined,
        myNegotiationUsed: isVendor && (row.negotiated || (detail?.auction.id === row.id &&
          detail.events.some(e => e.type === 'bid' && e.actor_id === person.id && e.negotiation))),
        vendorCount: row.vendor_count,
        listTotals: {
          bids: row.list_bid_count ?? row.bid_count,
          invitedVendors: row.list_vendor_count ?? row.vendor_count,
        },
        bids: [],
        history: [],
        myParticipation: isVendor ? row.bid_count > 0 || row.my_acknowledged_at != null : undefined,
        vendors: isVendor ? [{ name: person.name, status: row.bid_count > 0 ? 'Sudah Bid' as const : row.my_acknowledged_at != null ? 'RFQ Dikonfirmasi' as const : 'Menunggu konfirmasi' as const }] : [],
        discussions: [],
      })),
    [rows, detail, serverTime, isVendor, person.name, person.id]
  );

  const selectedAuctionDetails = useMemo<AuctionDetailsPayload | undefined>(() => {
    if (!detail || detail.auction.id !== selectedUuid) return undefined;
    const fileByVendor: Record<string, string> = {};
    // Excluded submissions use a slot, but stay out of the ranking totals.
    const submissions = new Map<string, number>();
    const negotiated = new Set<string>();
    const rankedNegotiations = new Map<string, number>();
    for (const e of detail.events) {
      if (e.type !== 'bid') continue;
      submissions.set(e.actor_id, (submissions.get(e.actor_id) ?? 0) + 1);
      if (e.negotiation) negotiated.add(e.actor_id);
      if (e.excluded) continue;
      if (e.negotiation) rankedNegotiations.set(e.actor_id, (rankedNegotiations.get(e.actor_id) ?? 0) + 1);
      if (e.filename && e.actor_name) fileByVendor[e.actor_name] = e.filename;
    }
    const bidVendorIds = new Set(detail.bids.map((b) => b.vendor_id));
    const bids: AuctionBid[] = detail.bids.map((b) => {
      let taxable = true;
      let items: AuctionBidItem[] | undefined;
      const bidEvent = detail.events.find((e) => e.id === b.bid_id);
      if (bidEvent?.detail) {
        try {
          const parsed = JSON.parse(bidEvent.detail) as { items?: AuctionBidItem[]; taxMode?: string };
          taxable = parsed.taxMode !== "non_ppn";
          if (Array.isArray(parsed.items) && parsed.items.length) items = parsed.items;
        } catch {
          // Detail lama tanpa JSON valid; abaikan rincian.
        }
      }
      const taxMode = taxable ? "ppn" : "non_ppn";
      const { tax, total } = bidTotals(b.amount, taxMode);
      return {
        rank: b.rank,
        vendor: b.vendor_name,
        excl: formatAuctionMoney(b.amount, detail.auction.currency),
        exclNumeric: b.amount,
        taxMode,
        ppn: formatAuctionMoney(tax, detail.auction.currency),
        incl: formatAuctionMoney(total, detail.auction.currency),
        count: b.bid_count,
        negotiationCount: rankedNegotiations.get(b.vendor_id) ?? 0,
        time: formatDateTimeWIB(b.created_at),
        file: fileByVendor[b.vendor_name] ?? 'Penawaran_Vendor.pdf',
        bidId: b.bid_id,
        canCorrect: b.canCorrect,
        ...(items ? { items } : {}),
      };
    });
    const vendors: AuctionVendorItem[] = detail.assignments.map((a) => ({
      id: a.vendor_id, name: a.vendor_name, active: a.active,
      canNegotiate: [1, 2].includes(submissions.get(a.vendor_id) ?? 0) && !negotiated.has(a.vendor_id),
      status: bidVendorIds.has(a.vendor_id)
        ? 'Sudah Bid'
        : a.acknowledged_at
          ? 'RFQ Dikonfirmasi'
          : 'Menunggu konfirmasi',
      confirmedAt: a.acknowledged_at ? formatDateTimeWIB(a.acknowledged_at) : undefined,
    }));
    const vendorNames = new Map(detail.assignments.map(a => [a.vendor_id, a.vendor_name]));
    const history: AuctionHistoryItem[] = detail.events
      .filter((e) => e.type !== 'discussion')
      .slice()
      .reverse()
      .map((e) => ({
        time: formatDateTimeWIB(e.created_at),
        text: describeEvent(e, detail.auction.currency, vendorNames),
        actor: e.actor_name ?? 'Sistem',
        highlight: e.type === 'bid',
        ...(e.type === 'bid' && e.filename ? {
          documentUrl: `/api/auctions/${encodeURIComponent(detail.auction.id)}/document?bid=${encodeURIComponent(e.id)}`,
          filename: e.filename,
        } : {}),
      }));
    const discussions: (AuctionDiscussionMessage & { sentAt: number })[] = [];
    for (const q of questions) {
      const vendorKey = q.vendor_id ?? (isVendor ? person.id : q.vendor_name);
      const parts = splitVendorName(q.vendor_name);
      if (q.question) discussions.push({
        id: q.id,
        source: 'question',
        senderRole: 'vendor',
        vendorId: vendorKey,
        alias: q.alias ?? getVendorAliasForAuction(detail.auction.reference, vendorKey),
        vendorCompany: parts.company,
        vendorName: parts.name,
        text: q.question,
        time: formatDateTimeWIB(q.created_at),
        sentAt: q.created_at,
      });
      if (q.answer && q.answered_at) {
        discussions.push({
          id: `${q.id}-answer`,
          senderRole: 'procurement',
          alias: 'PR',
          procurementPic: 'Tim Procurement',
          text: q.answer,
          time: formatDateTimeWIB(q.answered_at),
          sentAt: q.answered_at,
        });
      }
    }
    for (const d of discussionRows) {
      let payload: { text?: string; name?: string; role?: string } = {};
      try {
        payload = JSON.parse(d.detail) as typeof payload;
      } catch {
        continue;
      }
      const text = String(payload.text ?? '');
      if (!text) continue;
      if (payload.role === 'vendor') {
        const name = d.actor_name ?? '';
        const vendorKey = d.actor_id ?? (isVendor ? person.id : name);
        const parts = splitVendorName(name);
        discussions.push({
          id: d.id,
          source: 'event',
          senderRole: 'vendor',
          vendorId: vendorKey,
          alias: d.alias ?? getVendorAliasForAuction(detail.auction.reference, vendorKey),
          vendorCompany: parts.company,
          vendorName: parts.name,
          text,
          time: formatDateTimeWIB(d.created_at),
          sentAt: d.created_at,
        });
      } else {
        discussions.push({
          id: d.id,
          senderRole: 'procurement',
          alias: 'PR',
          procurementPic: d.actor_name ?? 'Tim Procurement',
          text,
          time: formatDateTimeWIB(d.created_at),
          sentAt: d.created_at,
        });
      }
    }
    discussions.sort((a, b) => a.sentAt - b.sentAt);
    const bidItemSpecifications = new Map((detail.bidItemSpecifications ?? []).map(item => [item.code, item.spec] as const));
    return { bids, bidItemSpecifications, history, vendors, discussions, bidDocIdsByVendor: {}, vendorDocIdsByName: {} };
  }, [detail, questions, discussionRows, selectedUuid, isVendor, person.id]);

  const handleSelectedAuctionChange = useCallback(
    (referenceId: string | null) => {
      setSelectedUuid(referenceId ? refToUuid[referenceId] ?? null : null);
    },
    [refToUuid]
  );

  const requireUuid = (auction: ReverseAuction): string => {
    const uuid = refToUuid[auction.id];
    if (!uuid) throw new Error('Lelang tidak ditemukan. Muat ulang halaman.');
    return uuid;
  };

  const handleUpdateAuctions = useCallback((updater: (prev: ReverseAuction[]) => ReverseAuction[]) => {
    // Reconcile local edits with the server even if a mutation fails.
    listRevisionRef.current = null;
    setRows((prev) => {
      const mapped = prev.map((row) => ({
        id: row.reference,
        rfq: `RFQ v${row.rfq_version}`,
        title: row.title,
        status: STATUS_TO_UI[row.status],
        secondsLeft: secondsLeft(row, serverTime),
        deadline: deadlineLabel(row),
        rule: ruleLabel(row),
        ...parseAuctionSpec(row.specification),
        bids: [],
        history: [],
        vendors: [],
        discussions: [],
      }));
      const next = updater(mapped);
      const byRef = new Map(next.map((a) => [a.id, a]));
      return prev.map((row) => {
        const updated = byRef.get(row.reference);
        if (!updated) return row;
        return {
          ...row,
          title: updated.title,
          specification: updated.spec,
          status: STATUS_FROM_UI[updated.status],
        };
      });
    });
  }, [serverTime]);

  const handleCreateAuction = async (created: ReverseAuction) => {
    const opts = created.createOptions;
    let vendorIds: string[];
    let currency = 'IDR';
    let deadline = Date.now() + 6 * 3600 * 1000;
    let closeMethod: 'hard' | 'auto' = 'hard';
    let extensionWindow = 120;
    let extensionSeconds = 120;
    let extensionLimit = 3;
    if (opts) {
      if (!opts.vendorIds.length) throw new Error('Pilih minimal satu vendor yang diundang.');
      vendorIds = opts.vendorIds;
      currency = opts.currency;
      deadline = opts.deadline;
      closeMethod = opts.closeMethod;
      extensionWindow = opts.extensionWindow;
      extensionSeconds = opts.extensionSeconds;
      extensionLimit = opts.extensionLimit;
    } else {
      const { vendors: available } = await apiJson<{ vendors: { id: string; name: string }[] }>('/api/auctions/vendors');
      const wanted = created.vendors.map((v) => v.name.toLowerCase());
      vendorIds = available.filter((v) => wanted.includes(v.name.toLowerCase())).map((v) => v.id);
      if (!vendorIds.length) vendorIds = available.map((v) => v.id);
    }
    if (!vendorIds.length) throw new Error('Belum ada vendor aktif untuk diundang.');
    const body = {
      title: created.title,
      specification: created.spec,
      currency,
      deadline,
      vendorIds,
      closeMethod,
      extensionWindow,
      extensionSeconds,
      extensionLimit,
      initialStatus: created.status === 'Live' ? 'live' : 'draft',
    };
    const payload = JSON.stringify(body);
    if (lastCreate.current?.payload !== payload) {
      lastCreate.current = { payload, requestId: crypto.randomUUID() };
    }
    const result = await apiJson<{ id: string; reference: string }>('/api/auctions', {
      ...body, requestId: lastCreate.current.requestId,
    });
    lastCreate.current = null;
    revisionRef.current = null;
    await refreshRef.current();
    return result.reference;
  };

  const handleEditAuction = async (updated: ReverseAuction, reason: string) => {
    const uuid = requireUuid(updated);
    const opts = updated.createOptions;
    if (!opts) throw new Error('Data perubahan tidak lengkap.');
    const rfqVersion = detail?.auction.id === uuid ? detail.auction.rfq_version : rows.find((r) => r.id === uuid)?.rfq_version;
    if (!rfqVersion) throw new Error('Versi RFQ belum termuat. Coba lagi.');
    await apiJson(`/api/auctions/${uuid}/edit`, {
      title: updated.title,
      specification: updated.spec,
      currency: opts.currency,
      deadline: opts.deadline,
      closeMethod: opts.closeMethod,
      extensionWindow: opts.extensionWindow,
      extensionSeconds: opts.extensionSeconds,
      extensionLimit: opts.extensionLimit,
      reason,
      rfqVersion,
    });
    revisionRef.current = null;
    await refreshRef.current();
  };

  const handleChangeAuctionStatus = async (auction: ReverseAuction, newStatus: AuctionStatus) => {
    if (isVendor) {
      // Penutupan otomatis ditangani server; vendor tidak boleh mengubah status.
      await refreshRef.current();
      return;
    }
    const uuid = requireUuid(auction);
    await apiJson(`/api/auctions/${uuid}/status`, { status: STATUS_FROM_UI[newStatus] });
    revisionRef.current = null;
    await refreshRef.current();
  };

  const handleSubmitAuctionBid = async (auction: ReverseAuction, numericAmount: number, _fileName: string, file?: File, items?: AuctionBidItem[], taxMode = "ppn") => {
    const uuid = requireUuid(auction);
    const rfqVersion = detail?.auction.id === uuid ? detail.auction.rfq_version : rows.find((r) => r.id === uuid)?.rfq_version;
    if (!rfqVersion) throw new Error('Versi RFQ belum termuat. Coba lagi.');
    if (!rows.find(row => row.id === uuid)?.my_acknowledged_at) {
      const ack = await apiJson<{ok: boolean}>(`/api/auctions/${uuid}/ack`, { rfqVersion });
      if (ack?.ok !== true) throw new Error('Konfirmasi RFQ belum diterima. Penawaran belum dikirim.');
    }
    // Keep the same ID for a manual retry of the same draft after a lost response.
    const extensionId = auction.extension?.eventId;
    const payload = JSON.stringify([uuid, person.id, rfqVersion, extensionId, numericAmount, taxMode, items]);
    if (pendingBid.current?.payload !== payload || pendingBid.current.file !== file) {
      pendingBid.current = { payload, file, requestId: crypto.randomUUID() };
    }
    const { requestId } = pendingBid.current;
    const fields = { amount: numericAmount, taxMode, rfqVersion, requestId,
      ...(extensionId ? { negotiation: true, extensionId } : {}) };
    let body: FormData | string;
    if (file) {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.set(name, String(value));
      if (items?.length) form.set('items', JSON.stringify(items));
      form.set('document', file, file.name);
      body = form;
    } else {
      body = JSON.stringify({ ...fields, ...(items?.length ? { items } : {}) });
    }
    const response = await fetch(`/api/auctions/${uuid}/bid`, {
      method: 'POST', body, headers: file ? undefined : { 'Content-Type': 'application/json' },
    }).catch(() => null);
    const result = await response?.json().catch(() => null);
    const confirmed = response?.ok && result?.id === `${uuid}/${person.id}/${requestId}`;
    if (confirmed) {
      pendingBid.current = null;
      // Keep the counter accurate even when the subsequent list refresh fails.
      if (response.status === 201) setRows(previous => previous.map(row => row.id === uuid
        ? { ...row, negotiated: !!extensionId, bid_count: Math.max(row.bid_count, (auction.bidCount ?? 0) + 1) } : row));
    }
    revisionRef.current = null;
    listRevisionRef.current = null;
    await refreshRef.current();
    if (!confirmed) {
      if (!response?.ok && typeof result?.error === 'string') throw new Error(result.error);
      throw new Error('Pengiriman belum terkonfirmasi. Periksa riwayat penawaran sebelum mencoba lagi.');
    }
  };

  const handleSendAuctionDiscussion = async (auction: ReverseAuction, msg: AuctionDiscussionMessage) => {
    const uuid = requireUuid(auction);
    if (msg.senderRole === 'vendor') {
      await apiJson(`/api/auctions/${uuid}/questions`, { question: msg.text });
    } else {
      const ops = await apiJson<{ questions: QuestionRow[] }>(`/api/auctions/${uuid}/operations`);
      const pending = ops.questions
        .filter((q) => !q.answered_at)
        .sort((a, b) => a.created_at - b.created_at)[0];
      if (pending) {
        await apiJson(`/api/auctions/${uuid}/answer`, { questionId: pending.id, answer: msg.text });
      } else {
        await apiJson(`/api/auctions/${uuid}/discussion`, { text: msg.text });
      }
    }
    revisionRef.current = null;
    await refreshRef.current();
  };

  const handleChangeInvitation = async (auction: ReverseAuction, ids: string[], invite: boolean) => {
    const uuid = requireUuid(auction);
    await apiJson(`/api/auctions/${uuid}/vendors`, {add: invite ? ids : [], remove: invite ? [] : ids});
    revisionRef.current = null;
    await refreshRef.current();
  };

  return (
    <>
      <ReverseAuctionPage
        userName={person.name}
        userRoleLabel={isVendor ? company : person.role === 'admin' ? 'Super Admin' : 'Procurement'}
        simulationRole={simulationRole}
        activeVendorId={isVendor ? person.id : vendors[0]?.id ?? ''}
        activeProcurementId={isVendor ? procurementMembers[0]?.id ?? '' : person.id}
        vendors={vendors}
        procurementMembers={procurementMembers}
        summaryPdfUrl={selectedUuid ? '/api/auctions/' + encodeURIComponent(selectedUuid) + '/summary-pdf?inline=1' : undefined}
        onDownloadDraft={async auction => {
          const id = requireUuid(auction);
          if (!detail || detail.auction.id !== id) throw new Error('Tunggu rincian penawaran selesai dimuat.');
          const update = await apiJson<RoomDetail | { unchanged: true }>(
            '/api/auctions/' + encodeURIComponent(id) + '?revision=' + encodeURIComponent(detail.revision)
          );
          const snapshot = 'unchanged' in update ? detail : update;
          const { downloadDraft } = await import('../auctionDraft');
          await downloadDraft(id, snapshot.auction.reference, snapshot.auction.title, snapshot.events, snapshot.auction.status);
        }}
        masterItems={masterItems}
        masterAddresses={masterAddresses}
        invitableVendors={invitableVendors}
        auctions={auctions}
        clock={clock}
        selectedAuctionDetails={selectedAuctionDetails}
        detailReference={detail?.auction.reference}
        onSelectedAuctionChange={handleSelectedAuctionChange}
        onOpenBidDetail={() => {
          if (!selectedUuidRef.current || !revisionRef.current) return;
          revisionRef.current = null;
          void refresh();
        }}
        onUpdateAuctions={handleUpdateAuctions}
        onCreateAuction={handleCreateAuction}
        onEditAuction={handleEditAuction}
        onChangeAuctionStatus={handleChangeAuctionStatus}
        onSubmitAuctionBid={handleSubmitAuctionBid}
        onSendAuctionDiscussion={handleSendAuctionDiscussion}
        onRemoveVendorPost={!isVendor ? async (auction, msg) => {
          const uuid = requireUuid(auction);
          await apiJson('/api/auctions/' + encodeURIComponent(uuid) + '/remove-post', {
            messageId: msg.id, source: msg.source,
          });
          if (selectedUuidRef.current !== uuid) return;
          if (msg.source === 'question') {
            setQuestions(old => old.map(q => q.id === msg.id ? {...q, question: ''} : q)
              .filter(q => q.question || q.answered_at));
          } else {
            setDiscussionRows(old => old.filter(d => d.id !== msg.id));
          }
          revisionRef.current = null;
          await refreshRef.current();
        } : undefined}
        onCorrectBid={!isVendor ? async (auction, bidId) => {
          const uuid = requireUuid(auction);
          await apiJson('/api/auctions/' + encodeURIComponent(uuid) + '/correct-bid', {
            bidId, reference: auction.id,
          });
          listRevisionRef.current = null;
          revisionRef.current = null;
          await refreshRef.current();
        } : undefined}
        onExtendAuction={person.role === 'admin' ? async (auction, vendorIds, deadline) => {
          const uuid = requireUuid(auction);
          const result = await apiJson<{ok: boolean}>('/api/auctions/' + encodeURIComponent(uuid) + '/extend', { vendorIds, deadline });
          if (result?.ok !== true) throw new Error('Perpanjangan belum terkonfirmasi. Periksa status RFQ sebelum mencoba lagi.');
          listRevisionRef.current = null;
          revisionRef.current = null;
          await refreshRef.current();
        } : undefined}
        onDeleteAuction={person.role === 'admin' ? async auction => {
          const uuid = requireUuid(auction);
          await apiJson('/api/auctions/' + uuid + '/delete', {reference: auction.id});
          setRows(previous => previous.filter(row => row.id !== uuid));
          revisionRef.current = null;
          await refreshRef.current();
        } : undefined}
        onChangeInvitation={handleChangeInvitation}
        initialAuctionIdToOpen={initialRef}
        onConsumeInitialAuctionId={() => setInitialRef(null)}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />
      {errorToast && (
        <div className="fixed bottom-5 left-5 bg-rose-700 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg z-[60] no-print">
          {errorToast}
        </div>
      )}
    </>
  );
}
