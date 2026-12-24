import AuctionInvitations from './AuctionInvitations';
import AuctionExtension from './AuctionExtension';
import './auctionSummary.css';
import AuctionConfirmation from './AuctionConfirmation';
import { bidTotals, formatAuctionMoney, lowestBidTotal, parseBidPrice } from '../auctionMoney';
import { formatAuctionCountdown } from '../auctionTime';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from 'react';
import { createAuctionClock, type AuctionClock } from './auctionClock';
import { compareAuctionsByUrgency, getVendorAliasForAuction } from '../data/auctions';
import type {
  AuctionBid,
  AuctionBidItem,
  AuctionDetailsPayload,
  AuctionDiscussionMessage,
  AuctionStatus,
  MasterAddress,
  MasterItem,
  PageRoute,
  ProcurementMember,
  ReverseAuction,
  SimulationRole,
  VendorContact,
} from '../types/chat';
import AppSidebar from './AppSidebar';

const bidTaxLabel = (bid: AuctionBid) => bid.taxMode === "non_ppn" ? "Non PPN" : "PPN 11%";
const regularBidLimit = 2;

interface ReverseAuctionPageProps {
  summaryPdfUrl?: string;
  onDownloadDraft?: (auction: ReverseAuction) => Promise<void>;
  userName: string;
  userAvatarUrl?: string;
  userRoleLabel: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  masterItems?: MasterItem[];
  masterAddresses?: MasterAddress[];
  invitableVendors?: { id: string; name: string }[];
  auctions: ReverseAuction[];
  clock?: AuctionClock;
  selectedAuctionDetails?: AuctionDetailsPayload;
  detailReference?: string;
  onSelectedAuctionChange?: (auctionId: string | null) => void;
  onOpenBidDetail?: () => void;
  onUpdateAuctions: (updater: (prev: ReverseAuction[]) => ReverseAuction[]) => void;
  onCreateAuction?: (auction: ReverseAuction) => Promise<string>;
  onEditAuction?: (updated: ReverseAuction, reason: string) => Promise<void>;
  onChangeAuctionStatus?: (
    auction: ReverseAuction,
    newStatus: AuctionStatus,
    historyText?: string,
    nextDeadline?: string,
    nextSecondsLeft?: number
  ) => Promise<void>;
  onSubmitAuctionBid?: (
    auction: ReverseAuction,
    numericAmount: number,
    fileName: string,
    file?: File,
    items?: AuctionBidItem[], taxMode?: "ppn" | "non_ppn"
  ) => Promise<void>;
  onSendAuctionDiscussion?: (
    auction: ReverseAuction,
    msg: AuctionDiscussionMessage
  ) => Promise<void>;
  onRemoveVendorPost?: (auction: ReverseAuction, msg: AuctionDiscussionMessage) => Promise<void>;
  onCorrectBid?: (auction: ReverseAuction, bidId: string) => Promise<void>;
  onDeleteAuction?: (auction: ReverseAuction) => Promise<void>;
  onExtendAuction?: (auction: ReverseAuction, vendorIds: string[], deadline: number) => Promise<void>;
  onChangeInvitation?: (auction: ReverseAuction, ids: string[], invite: boolean) => Promise<void>;
  onLogAttachmentsSent?: (
    auction: ReverseAuction,
    targetEmail: string,
    fileCount: number
  ) => Promise<void>;
  initialAuctionIdToOpen?: string | null;
  onConsumeInitialAuctionId?: () => void;
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

type AuctionFilter = 'Semua' | 'Live' | 'Draf' | 'Ditutup' | 'Di Ikuti';
type DetailTab = 'ringkasan' | 'detail' | 'diskusi' | 'riwayat' | 'vendor';

interface DriveStatus {
  folderReady: boolean;
  pendingDocuments?: number;
  folderName?: string;
  folderMessage?: string;
  canPrepareFolder: boolean;
  authorized: boolean;
  storageReady: boolean;
  configured: boolean;
  callbackUrl: string;
}

function driveFolderNote(status: DriveStatus) {
  if (status.folderReady) {
    return status.folderName ? `Folder siap menerima dokumen penawaran: ${status.folderName}.` : 'Folder siap menerima dokumen penawaran.';
  }
  if (status.folderMessage) {
    return status.canPrepareFolder ? `${status.folderMessage} Pilih Uji unggah PDF untuk menyiapkan dan menguji folder.` : status.folderMessage;
  }
  if (!status.storageReady) return 'Periksa penyimpanan konfigurasi Google Drive di Cloudflare.';
  if (!status.configured) return 'Lengkapi konfigurasi Google Drive dan periksa Redirect URI di Cloudflare.';
  if (!status.authorized) return 'Hubungkan akun Google Drive untuk menyalin dokumen penawaran ke folder tujuan.';
  return 'Folder belum siap. Gunakan Uji unggah PDF untuk memeriksa akses.';
}

async function downloadBidPdf(url: string, filename: string) {
  const response = await fetch(url);
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || 'Lampiran belum dapat diunduh. Coba lagi.');
  }
  const pdf = await response.blob();
  if (pdf.type.split(';')[0] !== 'application/pdf' || await pdf.slice(0, 5).text() !== '%PDF-') {
    throw new Error('File yang diterima bukan PDF. Silakan hubungi Procurement.');
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(pdf);
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const SUMMARY_MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatDateTimeWIB(ms: number): string {
  const d = new Date(ms + 7 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${SUMMARY_MONTHS_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}.${mm} WIB`;
}

function wasExtended(auction: ReverseAuction): boolean {
  return Boolean(auction.everExtended || auction.extension);
}

const closedLabels = {
  extended: 'Pernah diperpanjang',
  regular: 'Tanpa perpanjangan',
  cancelled: 'Dibatalkan',
} as const;

type ClosedGroup = keyof typeof closedLabels;

function closedGroup(auction: ReverseAuction): ClosedGroup | null {
  if (auction.status === 'Dibatalkan') return 'cancelled';
  if (auction.status !== 'Ditutup') return null;
  return wasExtended(auction) ? 'extended' : 'regular';
}

function ClosedFilter({
  active, counts, selected, onSelect, onActivate, className,
}: {
  active: boolean;
  counts: Record<ClosedGroup, number>;
  selected: ClosedGroup[];
  onSelect: (groups: ClosedGroup[]) => void;
  onActivate: () => void;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const groups = (Object.keys(closedLabels) as ClosedGroup[]).filter(
    key => key !== 'cancelled' || counts.cancelled > 0 || selected.includes(key)
  );
  const total = counts.extended + counts.regular + counts.cancelled;
  const count = selected.length ? selected.reduce((n, key) => n + counts[key], 0) : total;
  const expanded = active && open;
  const finish = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!active) setOpen(false);
    if (!expanded) return;
    const dismiss = (event: PointerEvent | FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [active, expanded]);

  return (
    <div ref={root} className="relative flex flex-1 min-w-fit"
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          event.stopPropagation();
          finish();
        }
      }}>
      <button ref={trigger} type="button" className={className}
        aria-expanded={expanded}
        title={selected.length ? selected.map(key => closedLabels[key]).join(', ') : 'Semua RFQ ditutup'}
        onClick={() => { onActivate(); setOpen(!expanded); }}>
        Ditutup {selected.length && count !== total ? `${count}/${total}` : total}
        <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" fill="none"
          className={`inline-block ml-0.5 align-middle transition-transform ${expanded ? 'rotate-180' : ''}`}>
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {expanded && (
        <div role="group" aria-label="Filter RFQ ditutup"
          className="absolute right-0 top-full z-30 mt-1.5 w-60 max-w-[calc(100vw-2rem)] max-h-[max(7rem,calc(100dvh-14rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg text-left text-xs text-slate-800">
          {groups.map(key => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2.5 hover:bg-slate-50">
              <input type="checkbox" checked={selected.includes(key)}
                aria-label={closedLabels[key]} className="h-4 w-4 shrink-0 accent-slate-900"
                onChange={event => onSelect(event.target.checked
                  ? [...selected, key] : selected.filter(item => item !== key))} />
              <span className="flex-1 font-medium">{closedLabels[key]}</span>
              <span className="tabular-nums text-slate-500">{counts[key]}</span>
            </label>
          ))}
          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2">
            <button type="button" className="cursor-pointer rounded-lg px-2 py-1.5 text-slate-600 hover:bg-slate-100"
              onClick={() => onSelect([])}>Reset</button>
            <button type="button" className="cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
              onClick={finish}>Selesai</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status, extended }: { status: AuctionStatus; extended?: boolean }) {
  if (status === 'Ditutup' && extended) {
    return (
      <span title="Pernah diperpanjang" className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-900 whitespace-nowrap shrink-0">
        <span aria-hidden="true">✓ </span>Ditutup<span className="sr-only"> · Pernah diperpanjang</span>
      </span>
    );
  }
  if (status === 'Live') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 whitespace-nowrap shrink-0">
        LIVE
      </span>
    );
  }
  if (status === 'Paused') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700 whitespace-nowrap shrink-0">
        JEDA
      </span>
    );
  }
  if (status === 'Draf') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700 whitespace-nowrap shrink-0">
        DRAF
      </span>
    );
  }
  if (status === 'Dibatalkan') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 whitespace-nowrap shrink-0">
        DIBATALKAN
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 whitespace-nowrap shrink-0">
      Ditutup
    </span>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bidBreakdown(count: number, negotiations = 0): string {
  return negotiations ? `${count - negotiations} Bid + ${negotiations} Nego` : `${count} Bid`;
}

function buildSummaryHtml(auction: ReverseAuction, userName: string): string {
  const esc = escapeHtml;
  const best = auction.bids[0];
  const totalBids = auction.bids.reduce((sum, b) => sum + b.count, 0);
  const closedEntry = auction.history.find((h) => h.text.includes('menjadi Ditutup'));
  const closedAt = auction.status === 'Ditutup' ? closedEntry?.time ?? '—' : '—';
  const batas = auction.deadline.replace(/^Batas:\s*/, '');
  const addressLines = auction.address.split(/,\s*(.+)/);
  const printedAt = formatDateTimeWIB(Date.now());

  const summaryCells: Array<[string, string]> = [
    ['Referensi RFQ', auction.id],
    ['Versi RFQ', auction.rfq.replace(/^RFQ\s*/i, '')],
    ['Status', auction.status],
    ['Mata Uang', auction.createOptions?.currency ?? 'IDR'],
    ['Batas Penawaran', batas],
    ['Ditutup Pada', closedAt],
    ['Vendor Diundang', String(auction.vendors.length)],
    ['Total Penawaran', bidBreakdown(totalBids, auction.bids.reduce((sum, b) => sum + (b.negotiationCount ?? 0), 0))],
    ['Pilihan pajak', 'PPN 11% atau Non PPN'],
    ['Subtotal penawaran terbaik', best?.excl ?? '—'],
    [best ? bidTaxLabel(best) : 'Pajak', best?.ppn ?? '—'],
    ['Harga Include PPN', best?.incl ?? '—'],
  ];

  const rankingRows = auction.bids.length
    ? auction.bids
        .map(
          (b) => `<tr>
            <td class="bold">${b.rank}</td>
            <td>${esc(b.vendor)}</td>
            <td class="num">${esc(b.excl)}</td>
            <td class="num">${bidTaxLabel(b)} · ${esc(b.ppn)}</td>
            <td class="num bold">${esc(b.incl)}</td>
            <td class="num">${bidBreakdown(b.count, b.negotiationCount)}</td>
            <td>${esc(b.time)}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="7" class="empty">Belum ada penawaran.</td></tr>';

  const discussionRows = auction.discussions.length
    ? auction.discussions
        .map((m) => {
          const sender =
            m.senderRole === 'vendor'
              ? `${m.alias} · ${m.vendorCompany || m.vendorName || 'Vendor'}`
              : `Procurement · ${m.procurementPic || 'Tim Procurement'}`;
          return `<tr>
            <td class="nowrap">${esc(m.time)}</td>
            <td>${esc(sender)}</td>
            <td>${esc(m.text)}</td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="3" class="empty">Belum ada diskusi pada lelang ini.</td></tr>';

  const historyRows = auction.history.length
    ? auction.history
        .map(
          (h) => `<tr>
            <td class="nowrap">${esc(h.time)}</td>
            <td>${esc(h.text)}</td>
            <td>${esc(h.actor)}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="3" class="empty">Belum ada riwayat.</td></tr>';

  const vendorRows = auction.vendors.length
    ? auction.vendors
        .map(
          (v) => `<tr>
            <td>${esc(v.name)}</td>
            <td>${v.confirmedAt ? `<span class="bold">${esc(v.confirmedAt)}</span>` : esc(v.status)}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="2" class="empty">Belum ada vendor diundang.</td></tr>';

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Ringkasan ${esc(auction.id)} — ${esc(auction.title)}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Source Sans 3', 'Segoe UI', Arial, sans-serif; color: #212529; margin: 0; font-size: 12px; line-height: 1.45; }
  .letterhead { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #d01f3c; padding-bottom: 10px; margin-bottom: 14px; }
  .letterhead img { height: 46px; width: auto; }
  h1 { font-size: 20px; margin: 0; }
  .print-meta { margin-left: auto; text-align: right; font-size: 11px; color: #626c76; }
  .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; background: #dee2e6; border: 1px solid #dee2e6; border-radius: 8px; overflow: hidden; margin-bottom: 8px; }
  .summary-grid > div { background: #fff; padding: 8px 10px; }
  .label { font-size: 9.5px; letter-spacing: .06em; text-transform: uppercase; color: #626c76; font-weight: 600; display: block; }
  .value { font-weight: 700; font-size: 12.5px; }
  .note { font-size: 10.5px; color: #626c76; margin: 6px 0 14px; }
  .item-card { border: 1px solid #dee2e6; border-radius: 8px; padding: 12px 14px; margin-bottom: 6px; }
  .item-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
  .badge { display: inline-block; border: 1px solid #212529; border-radius: 999px; padding: 1px 10px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
  .ref { font-size: 11px; color: #626c76; }
  .item-title { font-size: 16px; font-weight: 700; margin: 4px 0 8px; }
  .field { margin: 6px 0; }
  .field .label { margin-bottom: 2px; }
  .preline { white-space: pre-line; }
  h2 { font-size: 14px; margin: 18px 0 8px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  th, td { border: 1px solid #dee2e6; padding: 5px 8px; text-align: left; vertical-align: top; }
  th { background: #f8f9fa; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  td.nowrap { white-space: nowrap; }
  tr { break-inside: avoid; }
  .bold { font-weight: 700; }
  .empty { color: #626c76; font-style: italic; text-align: center; }
</style>
</head>
<body>
  <div class="letterhead">
    <img src="/kop-surat-sei.png" alt="SiCepat Ekspres">
    <h1>Ringkasan Submit Penawaran</h1>
    <div class="print-meta">Dicetak ${esc(printedAt)}<br>oleh ${esc(userName)}</div>
  </div>

  <div class="summary-grid">
    ${summaryCells.map(([label, value]) => `<div><span class="label">${esc(label)}</span><span class="value">${esc(value)}</span></div>`).join('')}
  </div>
  <p class="note">Total penawaran mengikuti pilihan pajak vendor. Untuk Non PPN, nominal pajak adalah nol.</p>

  <div class="item-card">
    <div class="item-head">
      <span class="badge">${esc(auction.status)}</span>
      <span class="ref">${esc(auction.id)} · ${esc(auction.rfq)}</span>
    </div>
    <div class="ref">${esc(auction.status)} · ${esc(auction.deadline)}</div>
    <div class="item-title">${esc(auction.title)}</div>
    <div class="field"><span class="label">Spesifikasi</span>${esc(auction.spec)}</div>
    <div class="field"><span class="label">Jumlah</span>${esc(auction.qty)}</div>
    <div class="field"><span class="label">Alamat Kirim</span><span class="preline">${esc(addressLines[0])}${addressLines[1] ? '\n' + esc(addressLines[1]) : ''}</span></div>
  </div>

  <h2>1. Peringkat penawaran</h2>
  <table>
    <thead><tr><th>Peringkat</th><th>Vendor</th><th class="num">Excl. PPN</th><th class="num">Pajak</th><th class="num">Incl. PPN</th><th class="num">Bid</th><th>Waktu</th></tr></thead>
    <tbody>${rankingRows}</tbody>
  </table>

  <h2>2. Diskusi</h2>
  <table>
    <thead><tr><th>Waktu</th><th>Pengirim</th><th>Pesan</th></tr></thead>
    <tbody>${discussionRows}</tbody>
  </table>

  <h2>3. Riwayat Submit Penawaran</h2>
  <table>
    <thead><tr><th>Waktu</th><th>Aktivitas</th><th>Pelaku</th></tr></thead>
    <tbody>${historyRows}</tbody>
  </table>

  <h2>4. Vendor yang diundang</h2>
  <table>
    <thead><tr><th>Vendor</th><th>Konfirmasi RFQ</th></tr></thead>
    <tbody>${vendorRows}</tbody>
  </table>
</body>
</html>`;
}

const noTicks = () => () => {};

function Countdown({ clock, auction, className }: {clock: AuctionClock; auction: ReverseAuction; className: string}) {
  const ref = useRef<HTMLSpanElement>(null);
  const subscribe = useCallback((listener: () => void) => {
    if (auction.status !== 'Live' || !ref.current) return noTicks();
    return clock.observe(ref.current, listener);
  }, [clock, auction.status]);
  const seconds = useSyncExternalStore(subscribe, () => clock.remaining(auction), () => auction.secondsLeft);
  return <span ref={ref} className={className}>{formatAuctionCountdown(seconds)}</span>;
}

export default function ReverseAuctionPage({
  userName,
  userAvatarUrl,
  userRoleLabel,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  masterItems = [],
  masterAddresses = [],
  invitableVendors = [],
  auctions,
  clock: serverClock,
  selectedAuctionDetails: loadedDetails,
  detailReference,
  onSelectedAuctionChange,
  onOpenBidDetail,
  onUpdateAuctions,
  onCreateAuction,
  onEditAuction,
  onChangeAuctionStatus,
  onSubmitAuctionBid,
  onSendAuctionDiscussion,
  onDeleteAuction,
  onRemoveVendorPost,
  onCorrectBid,
  onExtendAuction,
  onChangeInvitation,
  onLogAttachmentsSent, summaryPdfUrl, onDownloadDraft,
  initialAuctionIdToOpen,
  onConsumeInitialAuctionId,
  onNavigate,
  onSignOut,
}: ReverseAuctionPageProps) {
  const [selectedId, setSelectedId] = useState<string>(() => initialAuctionIdToOpen ?? '');
  const selectedAuctionDetails = !detailReference || detailReference === selectedId ? loadedDetails : undefined;
  const [currentFilter, setCurrentFilter] = useState<AuctionFilter>('Live');
  const [closedGroups, setClosedGroups] = useState<ClosedGroup[]>([]);
  const [auctionSearch, setAuctionSearch] = useState('');
  const [currentTab, setCurrentTab] = useState<DetailTab>('ringkasan');
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [bidMode, setBidMode] = useState(false);
  const firstBidDialog = useRef<HTMLDialogElement>(null);
  const sendingBid = useRef(false);
  const [bidPending, setBidPending] = useState(false);
  const [bidError, setBidError] = useState('');
  const [previewBid, setPreviewBid] = useState<AuctionBid | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [sendAttachmentsOpen, setSendAttachmentsOpen] = useState(false);
  const [inDetailMobile, setInDetailMobile] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create auction form state
  const [newTitle, setNewTitle] = useState('');
  const [newSpec, setNewSpec] = useState('');
  const [newStatus, setNewStatus] = useState<'Live' | 'Draf'>('Live');
  const [newItems, setNewItems] = useState<{ code: string; name: string; uom: string; qty: number }[]>([]);
  const [newAddressCode, setNewAddressCode] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [newCurrency, setNewCurrency] = useState('IDR');
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [newCloseMethod, setNewCloseMethod] = useState<'hard' | 'auto'>('hard');
  const [extWindow, setExtWindow] = useState(120);
  const [extSeconds, setExtSeconds] = useState(120);
  const [extLimit, setExtLimit] = useState(3);
  const [newVendorIds, setNewVendorIds] = useState<string[]>([]);
  const [vendorQuery, setVendorQuery] = useState('');

  // Submit bid form state
  const [taxMode, setTaxMode] = useState<"ppn" | "non_ppn">("ppn");
  const [bidAmountRaw, setBidAmountRaw] = useState('33500000');
  const [bidItemPrices, setBidItemPrices] = useState<Record<string, string>>({});
  const [bidDocFile, setBidDocFile] = useState<File | null>(null);

  // Google Drive interactive state
  const isDriveAdmin = simulationRole === 'procurement' && userRoleLabel === 'Super Admin';
  const [driveStatus, setDriveStatus] = useState<DriveStatus | null>(null);
  const [driveCheck, setDriveCheck] = useState<{ ready: boolean; note: string } | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const driveRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!driveModalOpen || !isDriveAdmin) return;
    const request = new AbortController();
    driveRequest.current = request;
    async function loadDriveStatus() {
      try {
        const response = await fetch('/api/auctions/drive/status', { signal: request.signal, cache: 'no-store' });
        const result = await response.json().catch(() => null);
        if (!response.ok || typeof result?.folderReady !== 'boolean') {
          throw new Error(result?.error || 'Status folder gagal dimuat. Tutup dan buka kembali pengaturan Drive.');
        }
        if (!request.signal.aborted) setDriveStatus(result);
      } catch (error) {
        if (!request.signal.aborted) setDriveCheck({ ready: false, note: error instanceof Error ? error.message : 'Status folder gagal dimuat.' });
      } finally {
        if (!request.signal.aborted) setDriveBusy(false);
      }
    }
    void loadDriveStatus();
    return () => {
      request.abort();
      driveRequest.current = null;
    };
  }, [driveModalOpen, isDriveAdmin]);

  const openDriveSettings = () => {
    setDriveStatus(null);
    setDriveCheck(null);
    setDriveBusy(true);
    setDriveModalOpen(true);
  };

  async function testDriveUpload() {
    const request = driveRequest.current;
    if (!isDriveAdmin || !request || driveBusy) return;
    setDriveBusy(true);
    setDriveCheck({ ready: false, note: 'Sedang menguji unggahan PDF…' });
    try {
      const response = await fetch('/api/auctions/drive/check-upload', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: request.signal,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.message) throw new Error(result?.error || 'Uji unggah gagal.');
      if (!request.signal.aborted) setDriveCheck({ ready: true, note: result.message });
    } catch (error) {
      if (!request.signal.aborted) setDriveCheck({ ready: false, note: error instanceof Error ? error.message : 'Uji unggah gagal.' });
    } finally {
      if (!request.signal.aborted) setDriveBusy(false);
    }
  }

  const driveReady = driveCheck?.ready ?? driveStatus?.folderReady ?? false;
  const driveNote = driveCheck?.note ?? (driveStatus ? driveFolderNote(driveStatus) : 'Memeriksa akses folder Google Drive…');

  // Lampiran penawaran: PDF terbaru dari tiap vendor (diunduh dari dokumen asli).

  // Discussion composer state & refs
  const [discussionDraft, setDiscussionDraft] = useState('');
  const [clock] = useState(() => serverClock ?? createAuctionClock());
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [extending, setExtending] = useState(false);
  const discussionEndRef = useRef<HTMLDivElement | null>(null);
  const discussionTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const auctionButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const toastTimerRef = useRef<number | null>(null);
  const autoClosedRef = useRef<Set<string>>(new Set());

  const activeVendorObj = useMemo(
    () => vendors.find((v) => v.id === activeVendorId) ?? vendors[0],
    [vendors, activeVendorId]
  );

  // Close role-specific modals and reset draft when role or active actor changes
  useEffect(() => {
    setDiscussionDraft('');
    if (discussionTextareaRef.current) {
      discussionTextareaRef.current.style.height = 'auto';
    }
    setCreateMode(false);
    setEditMode(false);
    setSendAttachmentsOpen(false);
    setDriveModalOpen(false);
    setBidMode(false);
    setClosedGroups([]);
    if (simulationRole === 'procurement') {
      setCurrentFilter((prev) => (prev === 'Di Ikuti' ? 'Semua' : prev));
    } else {
      setCurrentFilter((prev) => (prev === 'Draf' || prev === 'Ditutup' ? 'Semua' : prev));
    }
  }, [simulationRole, activeVendorId, activeProcurementId]);

  // Reset discussion draft & vendor filters cleanly when switching selected auction
  useEffect(() => {
    setDiscussionDraft('');
    if (discussionTextareaRef.current) {
      discussionTextareaRef.current.style.height = 'auto';
    }
  }, [selectedId]);

  // Close active modal on Escape
  useEffect(() => {
    const anyModal =
      driveModalOpen ||
      createMode ||
      editMode ||
      bidMode ||
      previewBid !== null ||
      printModalOpen ||
      sendAttachmentsOpen;
    if (!anyModal) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (firstBidDialog.current?.open || sendingBid.current) return;
        setDriveModalOpen(false);
        setCreateMode(false);
        setEditMode(false);
        setBidMode(false);
        setPreviewBid(null);
        setPrintModalOpen(false);
        setSendAttachmentsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    driveModalOpen,
    createMode,
    editMode,
    bidMode,
    previewBid,
    printModalOpen,
    sendAttachmentsOpen,
  ]);

  useLayoutEffect(() => {
    if (serverClock) return;
    clock.syncLocal(auctions);
    for (const a of auctions) {
      if (a.status === 'Live' && a.secondsLeft > 0) {
        autoClosedRef.current.delete(a.id);
      }
    }
  }, [auctions, clock, serverClock]);

  // The server compares its own deadline, including extensions accepted since the last refresh.
  useEffect(() => {
    if (serverClock || onChangeAuctionStatus || !auctions.some(a => a.status === 'Live')) return;
    return clock.subscribe(() => {
      for (const a of auctions) {
        if (a.status !== 'Live') continue;
        if (clock.remaining(a) <= 0 && !autoClosedRef.current.has(a.id)) {
          autoClosedRef.current.add(a.id);
          onUpdateAuctions((prev) =>
            prev.map((item) =>
              item.id === a.id
                ? {
                    ...item,
                    secondsLeft: 0,
                    status: 'Ditutup',
                    deadline: 'Selesai · Batas waktu habis',
                    history: [
                      {
                        time: 'Baru saja',
                        text: 'Submit Penawaran ditutup otomatis saat batas waktu tercapai',
                        actor: 'Sistem',
                      },
                      ...item.history,
                    ],
                  }
                : item
            )
          );
        }
      }
    });
  }, [auctions, onChangeAuctionStatus, onUpdateAuctions, clock, serverClock]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const isAuctionFollowedByActiveVendor = useCallback((a: ReverseAuction): boolean => {
    if (a.myParticipation !== undefined) return a.myParticipation;
    if (!activeVendorObj) return false;
    const companyLower = activeVendorObj.company.toLowerCase();
    const fullLower = `${activeVendorObj.company} - ${activeVendorObj.name}`.toLowerCase();
    const matchesVendorName = (label: string) => {
      const lower = label.toLowerCase().trim();
      return (
        lower === fullLower ||
        (companyLower.length > 0 &&
          (lower === companyLower || lower.startsWith(`${companyLower} - `)))
      );
    };

    const vendorList =
      selectedAuctionDetails && selectedId === a.id ? selectedAuctionDetails.vendors : a.vendors;
    const bidList =
      selectedAuctionDetails && selectedId === a.id ? selectedAuctionDetails.bids : a.bids;

    if (bidList.some((b) => matchesVendorName(b.vendor))) {
      return true;
    }
    return vendorList.some(
      (v) => matchesVendorName(v.name) && v.status !== 'Menunggu konfirmasi'
    );
  }, [activeVendorObj, selectedAuctionDetails, selectedId]);

  const roleVisibleAuctions = useMemo(() => {
    if (simulationRole !== 'vendor') {
      return auctions;
    }
    return auctions.filter((a) => a.status === 'Live' ||
      (a.status === 'Ditutup' && isAuctionFollowedByActiveVendor(a)));
  }, [auctions, simulationRole, isAuctionFollowedByActiveVendor]);

  const inAllTab = useCallback((a: ReverseAuction) =>
    simulationRole !== 'vendor' || a.status === 'Live', [simulationRole]);

  const filterCounts = useMemo(
    () => ({
      Semua: roleVisibleAuctions.filter(inAllTab).length,
      Live: roleVisibleAuctions.filter((a) => a.status === 'Live' || a.status === 'Paused').length,
      Draf: roleVisibleAuctions.filter((a) => a.status === 'Draf').length,
      Ditutup: roleVisibleAuctions.reduce<Record<ClosedGroup, number>>((counts, auction) => {
        const group = closedGroup(auction);
        if (group) counts[group]++;
        return counts;
      }, { extended: 0, regular: 0, cancelled: 0 }),
      'Di Ikuti': roleVisibleAuctions.filter(isAuctionFollowedByActiveVendor).length,
    }),
    [roleVisibleAuctions, inAllTab, isAuctionFollowedByActiveVendor]
  );

  const filteredAuctions = useMemo(() => {
    const q = auctionSearch.trim().toLowerCase();
    return roleVisibleAuctions
      .filter((a) => {
        const matchQ =
          a.title.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.deadline.toLowerCase().includes(q) ||
          a.spec.toLowerCase().includes(q);
        if (!matchQ) return false;
        if (currentFilter === 'Semua') return inAllTab(a);
        if (currentFilter === 'Live') return a.status === 'Live' || a.status === 'Paused';
        if (currentFilter === 'Draf') return a.status === 'Draf';
        if (currentFilter === 'Di Ikuti') return isAuctionFollowedByActiveVendor(a);
        const group = closedGroup(a);
        return group !== null && (!closedGroups.length || closedGroups.includes(group));
      })
      .sort(compareAuctionsByUrgency);
  }, [
    roleVisibleAuctions,
    auctionSearch,
    currentFilter,
    closedGroups,
    inAllTab,
    isAuctionFollowedByActiveVendor,
  ]);

  const baseSelectedAuction = useMemo(
    () => roleVisibleAuctions.find((a) => a.id === selectedId),
    [roleVisibleAuctions, selectedId]
  );

  useEffect(() => {
    if (!initialAuctionIdToOpen) return;
    const match = roleVisibleAuctions.find((a) => a.id === initialAuctionIdToOpen);
    if (!match) return;
    setSelectedId(match.id);
    setCurrentFilter(match.status === 'Live' || match.status === 'Paused' ? 'Live' :
      simulationRole === 'vendor' ? 'Di Ikuti' : 'Semua');
    setAuctionSearch('');
    setCurrentTab('ringkasan');
    setInDetailMobile(true);
    requestAnimationFrame(() => {
      auctionButtonRefs.current[match.id]?.scrollIntoView({ block: 'nearest' });
    });
    onConsumeInitialAuctionId?.();
  }, [initialAuctionIdToOpen, roleVisibleAuctions, simulationRole, onConsumeInitialAuctionId]);

  useEffect(() => {
    onSelectedAuctionChange?.(baseSelectedAuction?.id ?? null);
  }, [baseSelectedAuction?.id, onSelectedAuctionChange]);

  const selectedAuction = useMemo(() => {
    if (!baseSelectedAuction) return undefined;
    if (!selectedAuctionDetails) return baseSelectedAuction;
    return {
      ...baseSelectedAuction,
      bids: selectedAuctionDetails.bids,
      history: selectedAuctionDetails.history,
      vendors: selectedAuctionDetails.vendors,
      discussions: selectedAuctionDetails.discussions,
    };
  }, [baseSelectedAuction, selectedAuctionDetails]);

  const lowestIncl = useMemo(() => lowestBidTotal(selectedAuction?.bids ?? []), [selectedAuction?.bids]);
  const submitted = selectedAuction?.myBidSubmissions ?? (onSubmitAuctionBid
    ? selectedAuction?.bidCount
    : selectedAuction?.bids.find(b => b.vendor === `${userRoleLabel} - ${userName}`)?.count) ?? 0;
  const isNegotiation = !!selectedAuction?.extension;
  const quotaReady = !onSubmitAuctionBid || !!selectedAuctionDetails;
  const remainingBids = !quotaReady ? 0 : isNegotiation
    ? (submitted >= 1 && submitted <= regularBidLimit && !selectedAuction?.myNegotiationUsed ? 1 : 0)
    : Math.max(0, regularBidLimit - submitted);
  const needsConfirmation = isNegotiation || !submitted;
  const quotaLabel = !quotaReady ? 'Memeriksa riwayat…'
    : isNegotiation ? (remainingBids ? 'Kesempatan nego 1 kali' : submitted ? 'Jatah nego habis' : 'Belum ada penawaran awal')
    : remainingBids ? `Sisa ${remainingBids} dari ${regularBidLimit} penawaran`
    : submitted > regularBidLimit ? 'Jatah habis' : 'Batas 2 penawaran tercapai';
  // Never carry a PDF or a pending confirmation to another RFQ, revision or window.
  useEffect(() => {
    setBidMode(false);
    setBidDocFile(null);
    setBidError('');
  }, [selectedAuction?.id, selectedAuction?.rfq, selectedAuction?.extension?.eventId]);
  // Update controls at the deadline, without rendering the entire list on every tick.
  const biddingOpen = useSyncExternalStore(
    selectedAuction?.status === 'Live' ? clock.subscribe : noTicks,
    () => selectedAuction?.status === 'Live' && clock.remaining(selectedAuction) > 0,
    () => false
  );

  useEffect(() => {
    if (selectedAuction?.status !== 'Ditutup') setExtending(false);
    if (selectedAuction?.status !== 'Live') setBidMode(false);
    if (simulationRole === 'vendor' && selectedAuction?.status === 'Ditutup') {
      setCurrentFilter('Di Ikuti');
    }
  }, [selectedAuction?.status, simulationRole]);

  const summaryHtml = useMemo(
    () => (printModalOpen && selectedAuction ? buildSummaryHtml(selectedAuction, userName) : ''),
    [printModalOpen, selectedAuction, userName]
  );

  const printFrame = useRef<HTMLIFrameElement>(null);
  const printDialog = useRef<HTMLDialogElement>(null);
  const summaryVisible = printModalOpen && !!selectedAuction;
  useLayoutEffect(() => {
    const dialog = printDialog.current;
    if (!summaryVisible || !dialog) return;
    // Native modal keeps floating controls outside the preview and restores focus on close.
    dialog.showModal();
    return () => dialog.close();
  }, [summaryVisible]);
  const [draftBusy, setDraftBusy] = useState(false);
  const handlePrintNow = () => {
    if (summaryPdfUrl) {
      printFrame.current?.contentWindow?.print();
      return;
    }
    if (!summaryHtml) return;
    const win = window.open('', '_blank', 'width=980,height=760');
    if (!win) {
      showToast('Popup diblokir browser. Izinkan popup untuk mencetak ringkasan.');
      return;
    }
    win.document.open();
    win.document.write(summaryHtml);
    win.document.close();
    window.setTimeout(() => {
      win.focus();
      win.print();
    }, 400);
  };

  useEffect(() => {
    if (currentTab !== 'diskusi') return;
    discussionEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [currentTab, selectedId, selectedAuction?.discussions.length]);



  const auctionCurrency = selectedAuction?.createOptions?.currency ?? 'IDR';
  const formatMoney = (amount: number) => formatAuctionMoney(amount, auctionCurrency);
  const bidHasItems = !!selectedAuction?.specItems?.length;
  const pricedItems = selectedAuction?.specItems?.map(item => ({
    ...item, unitPrice: parseBidPrice(bidItemPrices[item.code] ?? '', 1e12),
  })) ?? [];
  const bidItems = pricedItems.filter((item): item is AuctionBidItem => item.unitPrice !== null);
  const aggregatePrice = parseBidPrice(bidAmountRaw);
  const bidTotalExcl = bidHasItems
    ? bidItems.reduce((sum, item) => sum + item.unitPrice * item.qty, 0)
    : aggregatePrice ?? 0;
  const pricesValid = Number.isSafeInteger(bidTotalExcl) &&
    (bidHasItems ? bidItems.length === pricedItems.length : aggregatePrice !== null);
  const { tax: previewPpn, total: previewIncl } = bidTotals(bidTotalExcl, taxMode);

  const formIsEdit = editMode && !!selectedAuction;
  const formLegacyEdit = formIsEdit && !selectedAuction!.specItems?.length;
  const showDetail = inDetailMobile && (createMode || Boolean(selectedAuction));

  const handleSelectAuction = (id: string) => {
    if (sendingBid.current) return;
    setCreateMode(false);
    setEditMode(false);
    setSelectedId(id);
    setInDetailMobile(true);
  };

  const resetAuctionForm = () => {
    setNewTitle('');
    setNewSpec('');
    setNewItems([]);
    setNewAddressCode('');
    setItemQuery('');
    setNewStatus('Live');
    setNewCurrency('IDR');
    setNewDate('');
    setNewTime('');
    setNewCloseMethod('hard');
    setExtWindow(120);
    setExtSeconds(120);
    setExtLimit(3);
    setNewVendorIds([]);
    setVendorQuery('');
    setEditReason('');
  };

  const openCreateForm = () => {
    setCreateMode(true);
    setEditMode(false);
    setSelectedId('');
    setInDetailMobile(true);
  };

  const openEditForm = () => {
    const a = selectedAuction;
    if (!a) return;
    setNewTitle(a.title);
    setNewSpec(a.specItems?.length ? a.specNotes ?? '' : a.spec);
    setNewItems(a.specItems ? a.specItems.map((i) => ({ ...i })) : []);
    setNewAddressCode(a.specAddressCode ?? '');
    setItemQuery('');
    setNewCurrency(a.createOptions?.currency ?? 'IDR');
    const dl = a.createOptions?.deadline;
    if (dl) {
      const d = new Date(dl);
      const pad = (n: number) => String(n).padStart(2, '0');
      setNewDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
      setNewTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
    } else {
      setNewDate('');
      setNewTime('');
    }
    setNewCloseMethod(a.createOptions?.closeMethod ?? 'hard');
    setExtWindow(a.createOptions?.extensionWindow ?? 120);
    setExtSeconds(a.createOptions?.extensionSeconds ?? 120);
    setExtLimit(a.createOptions?.extensionLimit ?? 3);
    setEditReason('');
    setCreateMode(false);
    setEditMode(true);
    setInDetailMobile(true);
  };

  const openBidForm = () => {
    if (sendingBid.current || !remainingBids) return;
    setBidError('');
    setBidItemPrices({});
    setBidDocFile(null);
    const lowest = selectedAuction?.bids.length ? Math.min(...selectedAuction.bids.map(bid => bid.exclNumeric)) : 0;
    if (lowest && lowest > 0) {
      const step = Math.min(500000, Math.max(1000, Math.round(lowest * 0.02)));
      setBidAmountRaw(String(Math.max(1000, lowest - step)));
    } else {
      setBidAmountRaw('25000000');
    }
    setTaxMode("ppn");
    setBidMode(true);
    setInDetailMobile(true);
  };

  const changeAuctionState = async (newState: AuctionStatus) => {
    if (!selectedAuction || simulationRole !== 'procurement') return;
    if (onChangeAuctionStatus) {
      try {
        await onChangeAuctionStatus(
          selectedAuction,
          newState,
          `Status diubah menjadi ${newState}`,
          newState === 'Ditutup' || newState === 'Dibatalkan'
            ? `${newState === 'Ditutup' ? 'Selesai' : 'Dibatalkan'} · Oleh Procurement`
            : selectedAuction.deadline,
          newState === 'Ditutup' || newState === 'Dibatalkan'
            ? 0
            : clock.remaining(selectedAuction, Date.now())
        );
      } catch (err) {
        showToast((err as Error).message);
        return;
      }
    } else {
      onUpdateAuctions((prev) =>
        prev.map((a) =>
          a.id === selectedAuction.id
            ? {
                ...a,
                status: newState,
                history: [
                  {
                    time: 'Baru saja',
                    text: `Status diubah menjadi ${newState}`,
                    actor: userName,
                  },
                  ...a.history,
                ],
              }
            : a
        )
      );
    }
    showToast(`Status Submit Penawaran kini ${newState}`);
  };

  const itemCandidates = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return [];
    const added = new Set(newItems.map((i) => i.code));
    return masterItems
      .filter(
        (m) =>
          m.status === 'Active' &&
          !added.has(m.itemCode) &&
          (m.itemCode.toLowerCase().includes(q) || m.itemName.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [itemQuery, masterItems, newItems]);

  const selectedNewAddress = masterAddresses.find((a) => a.addressCode === newAddressCode);

  const vendorCandidates = useMemo(() => {
    const q = vendorQuery.trim().toLowerCase();
    if (!q) return invitableVendors;
    return invitableVendors.filter((v) => v.name.toLowerCase().includes(q));
  }, [invitableVendors, vendorQuery]);

  const allVendorsSelected = invitableVendors.length > 0 && newVendorIds.length === invitableVendors.length;

  const toggleVendor = (id: string) => {
    setNewVendorIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  };

  const toggleAllVendors = () => {
    setNewVendorIds(allVendorsSelected ? [] : invitableVendors.map((v) => v.id));
  };

  const addNewItem = (item: MasterItem) => {
    setNewItems((prev) => [...prev, { code: item.itemCode, name: item.itemName, uom: item.uom, qty: 1, spec: item.specification }]);
    setItemQuery('');
  };

  const setItemQty = (code: string, qty: number) => {
    setNewItems((prev) => prev.map((i) => (i.code === code ? { ...i, qty } : i)));
  };

  const handleCreateAuction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (simulationRole !== 'procurement' || creating) return;
    const isEdit = editMode && !!selectedAuction;
    const legacyEdit = isEdit && !selectedAuction!.specItems?.length;
    if (!newTitle.trim()) {
      showToast('Isi judul pengadaan.');
      return;
    }
    if (legacyEdit) {
      if (!newSpec.trim()) {
        showToast('Isi spesifikasi pengadaan.');
        return;
      }
    } else {
      if (!newItems.length) {
        showToast('Pilih minimal satu barang yang diadakan.');
        return;
      }
      if (newItems.some((i) => !Number.isFinite(i.qty) || i.qty < 1)) {
        showToast('Jumlah setiap barang minimal 1.');
        return;
      }
    }
    const address = masterAddresses.find((a) => a.addressCode === newAddressCode);
    if (!legacyEdit && !address) {
      showToast('Pilih alamat pengiriman.');
      return;
    }
    if (!newDate || !newTime) {
      showToast('Isi tanggal dan jam batas penawaran.');
      return;
    }
    const deadlineMs = new Date(`${newDate}T${newTime}:00`).getTime();
    const originalDeadline = isEdit ? selectedAuction!.createOptions?.deadline : undefined;
    if (!Number.isFinite(deadlineMs) || (deadlineMs <= Date.now() && deadlineMs !== originalDeadline)) {
      showToast('Batas penawaran harus di masa depan.');
      return;
    }
    if (!isEdit && !newVendorIds.length) {
      showToast('Pilih minimal satu vendor yang diundang.');
      return;
    }
    if (newCloseMethod === 'auto' && (![extWindow, extSeconds, extLimit].every((n) => Number.isSafeInteger(n) && n > 0) || extWindow > 86400 || extSeconds > 86400 || extLimit > 100)) {
      showToast('Pengaturan perpanjangan waktu tidak valid.');
      return;
    }
    let fullSpec: string;
    let qtyLabel: string;
    let addressLabel: string;
    if (legacyEdit) {
      fullSpec = newSpec.trim();
      qtyLabel = selectedAuction!.qty;
      addressLabel = selectedAuction!.address;
    } else {
      const itemLines = newItems
        .map((i, n) => `${String.fromCharCode(65 + n)}. ${i.qty} ${i.uom} @ ${i.name} (${i.code})`)
        .join('\n');
      const notes = newSpec.trim();
      const displaySpec = `${notes ? `Catatan tambahan: ${notes}\n\n` : ''}Barang yang diadakan:\n${itemLines}`;
      const dataFooter = `\n%%RA-DATA%%${JSON.stringify({
        items: newItems,
        addr: { code: address!.addressCode, name: address!.addressName, detail: address!.deliveryLocationDetail },
        notes,
      })}`;
      fullSpec = displaySpec + dataFooter;
      const totalQty = newItems.reduce((sum, i) => sum + i.qty, 0);
      qtyLabel =
        newItems.length === 1 ? `${newItems[0].qty} ${newItems[0].uom}` : `${newItems.length} barang · ${totalQty} unit`;
      addressLabel = `${address!.addressName} — ${address!.deliveryLocationDetail}`;
    }
    // For structured edits the server discounts unchanged descriptions from an oversized RFQ.
    if (fullSpec.length > 4000 && (!isEdit || legacyEdit)) {
      showToast('Spesifikasi melebihi batas 4000 karakter. Kurangi barang atau catatan.');
      return;
    }
    const deadlineLabel = `Batas: ${new Date(deadlineMs).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} WIB`;
    const ruleLabel =
      newCloseMethod === 'auto'
        ? `Perpanjangan otomatis ${extSeconds} detik bila penawaran masuk ${extWindow} detik terakhir (maks. ${extLimit}x)`
        : 'Sesi Submit Penawaran ditutup saat batas waktu tercapai';

    if (isEdit) {
      const updated: ReverseAuction = {
        ...selectedAuction!,
        title: newTitle.trim(),
        spec: fullSpec,
        qty: qtyLabel,
        address: addressLabel,
        deadline: deadlineLabel,
        secondsLeft: Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)),
        rule: ruleLabel,
        createOptions: {
          currency: newCurrency,
          deadline: deadlineMs,
          closeMethod: newCloseMethod,
          extensionWindow: extWindow,
          extensionSeconds: extSeconds,
          extensionLimit: extLimit,
          vendorIds: selectedAuction!.createOptions?.vendorIds ?? [],
        },
      };
      if (onEditAuction) {
        try {
          await onEditAuction(updated, editReason.trim() || 'Perubahan data pengadaan');
        } catch (err) {
          showToast((err as Error).message);
          return;
        }
      } else {
        onUpdateAuctions((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      }
      setEditMode(false);
      resetAuctionForm();
      showToast('Perubahan pengadaan berhasil disimpan!');
      return;
    }

    const id = String(Date.now()).slice(-12);
    const invitedNames = invitableVendors
      .filter((v) => newVendorIds.includes(v.id))
      .map((v) => ({ name: v.name, status: 'Menunggu konfirmasi' as const }));
    const created: ReverseAuction = {
      id,
      rfq: 'RFQ v1',
      title: newTitle.trim(),
      status: newStatus,
      secondsLeft: Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)),
      deadline: deadlineLabel,
      rule: ruleLabel,
      spec: fullSpec,
      qty: qtyLabel,
      address: addressLabel,
      bids: [],
      history: [
        {
          time: 'Baru saja',
          text: 'Sesi Submit Penawaran dibuat',
          actor: userName,
        },
      ],
      vendors: invitedNames,
      discussions: [],
      bidCount: 0,
      vendorCount: invitedNames.length,
      historyCount: 1,
      discussionCount: 0,
      createOptions: {
        currency: newCurrency,
        deadline: deadlineMs,
        closeMethod: newCloseMethod,
        extensionWindow: extWindow,
        extensionSeconds: extSeconds,
        extensionLimit: extLimit,
        vendorIds: newVendorIds,
      },
    };

    let reference = id;
    if (onCreateAuction) {
      setCreating(true);
      try {
        reference = await onCreateAuction(created);
      } catch (err) {
        showToast((err as Error).message);
        return;
      } finally {
        setCreating(false);
      }
    } else {
      onUpdateAuctions((prev) => [created, ...prev]);
    }
    setSelectedId(reference);
    setCurrentFilter(newStatus);
    setAuctionSearch('');
    setCurrentTab('ringkasan');
    setCreateMode(false);
    resetAuctionForm();
    showToast('Sesi Submit Penawaran berhasil dibuat.');
  };

  const handleSubmitBid = async (confirmed = false) => {
    if (sendingBid.current || !remainingBids) return;
    if (!selectedAuction || !biddingOpen || clock.remaining(selectedAuction, Date.now()) <= 0 || simulationRole !== 'vendor') return;
    setBidError('');
    const numeric = bidTotalExcl;
    if (!pricesValid) {
      showToast('Periksa nominal penawaran. Masukkan bilangan bulat, misalnya 1.250.000.');
      return;
    }
    if (!numeric || numeric < 1000) {
      showToast('Total penawaran minimal ' + formatMoney(1000) + '.');
      return;
    }
    if (!bidDocFile) {
      showToast('Unggah dokumen penawaran (PDF) terlebih dahulu.');
      return;
    }
    if (bidDocFile.size > 5 * 1024 * 1024) {
      showToast('Ukuran PDF maksimal 5 MB.');
      return;
    }
    if (needsConfirmation && !confirmed) {
      firstBidDialog.current?.showModal();
      return;
    }
    firstBidDialog.current?.close();
    const fileName = bidDocFile.name;
    if (onSubmitAuctionBid) {
      sendingBid.current = true;
      setBidPending(true);
      try {
        await onSubmitAuctionBid(selectedAuction, numeric, fileName, bidDocFile, bidHasItems ? bidItems : undefined, taxMode);
      } catch (err) {
        setBidError((err as Error).message);
        return;
      } finally {
        sendingBid.current = false;
        setBidPending(false);
      }
    } else {
      const { tax: ppnVal, total: inclVal } = bidTotals(numeric, taxMode);
      const vendorLabel = `${userRoleLabel} - ${userName}`;
      const nowStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const timeLabel = `27 Nov 2026 ${nowStr} WIB`;

      onUpdateAuctions((prev) =>
        prev.map((a) => {
          if (a.id !== selectedAuction.id) return a;
          const existingIdx = a.bids.findIndex((b) => b.vendor === vendorLabel);
          const updatedBids = [...a.bids];
          if (existingIdx >= 0) {
            updatedBids[existingIdx] = {
              ...updatedBids[existingIdx],
              excl: formatMoney(numeric),
              exclNumeric: numeric,
              taxMode,
              ppn: formatMoney(ppnVal),
              incl: formatMoney(inclVal),
              count: updatedBids[existingIdx].count + 1,
              time: timeLabel,
              file: fileName,
              ...(bidHasItems ? { items: bidItems } : {}),
            };
          } else {
            updatedBids.push({
              rank: updatedBids.length + 1,
              vendor: vendorLabel,
              excl: formatMoney(numeric),
              exclNumeric: numeric,
              taxMode,
              ppn: formatMoney(ppnVal),
              incl: formatMoney(inclVal),
              count: 1,
              time: timeLabel,
              file: fileName,
              ...(bidHasItems ? { items: bidItems } : {}),
            });
          }
          updatedBids.sort((x, y) => bidTotals(x.exclNumeric, x.taxMode).total - bidTotals(y.exclNumeric, y.taxMode).total);
          const ranked = updatedBids.map((b, i) => ({ ...b, rank: i + 1 }));

          const hasVendor = a.vendors.some((v) => v.name === vendorLabel);
          const updatedVendors = hasVendor
            ? a.vendors.map((v) =>
                v.name === vendorLabel ? { ...v, status: 'Sudah Bid' as const } : v
              )
            : [{ name: vendorLabel, status: 'Sudah Bid' as const }, ...a.vendors];

          return {
            ...a,
            bids: ranked,
            vendors: updatedVendors,
            history: [
              {
                time: timeLabel,
                text: `Penawaran ${formatMoney(numeric)} · ${
                  fileName
                }`,
                actor: vendorLabel,
                highlight: true,
              },
              ...a.history,
            ],
          };
        })
      );
    }

    setBidMode(false);
    setBidDocFile(null);
    setBidItemPrices({});
    showToast(isNegotiation ? 'Harga nego berhasil dikirim.' : 'Penawaran berhasil dikirim ke peringkat lelang!');
  };

  const handleDownloadSummaryText = () => {
    if (!selectedAuction) return;
    const lines = [
      `RINGKASAN SUBMIT PENAWARAN (${selectedAuction.id})`,
      `Judul: ${selectedAuction.title}`,
      `Status: ${selectedAuction.status} · ${selectedAuction.rfq}`,
      `Batas: ${selectedAuction.deadline}`,
      `Spesifikasi: ${selectedAuction.spec} (${selectedAuction.qty})`,
      `Alamat: ${selectedAuction.address}`,
      '',
      'PERINGKAT PENAWARAN:',
      ...(selectedAuction.bids.length === 0
        ? ['- Belum ada penawaran']
        : selectedAuction.bids.map(
            (b) =>
              `#${b.rank} | ${b.vendor} | Excl: ${b.excl} | PPN 11%: ${b.ppn} | Incl: ${b.incl} | File: ${b.file}`
          )),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ringkasan-auction-${selectedAuction.id}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('File ringkasan berhasil diunduh.');
  };

  const handleDownloadBidReceipt = (bid: AuctionBid) => {
    if (!selectedAuction) return;
    const content = [
      `DOKUMEN PENAWARAN VENDOR`,
      `Nama File: ${bid.file}`,
      `ID Lelang: ${selectedAuction.id} (${selectedAuction.title})`,
      `Vendor: ${bid.vendor}`,
      `Peringkat Saat Ini: #${bid.rank} (${bidBreakdown(bid.count, bid.negotiationCount)})`,
      `Waktu Kirim: ${bid.time}`,
      `Harga Excl. PPN: ${bid.excl}`,
      `PPN 11%: ${bid.ppn}`,
      `Total Incl. PPN: ${bid.incl}`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = bid.file.replace(/\.pdf$/i, '') + '-ringkasan.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Rincian dokumen ${bid.file} diunduh.`);
  };

  const latestAttachments = useMemo(() => {
    const seen = new Set<string>();
    const out: { actor: string; documentUrl: string; filename: string }[] = [];
    for (const h of selectedAuction?.history ?? []) {
      if (h.documentUrl && h.filename && !seen.has(h.actor)) {
        seen.add(h.actor);
        out.push({ actor: h.actor, documentUrl: h.documentUrl, filename: h.filename });
      }
    }
    return out;
  }, [selectedAuction]);

  const downloadAttachment = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const { href, download } = event.currentTarget;
    try {
      await downloadBidPdf(href, download);
    } catch (error) {
      showToast((error as Error).message);
    }
  };

  const handleSendAllAttachments = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedAuction || latestAttachments.length === 0) return;
    try {
      for (const item of latestAttachments) await downloadBidPdf(item.documentUrl, item.filename);
    } catch (error) {
      showToast((error as Error).message);
      return;
    }
    const fileCount = latestAttachments.length;
    if (onLogAttachmentsSent) {
      await onLogAttachmentsSent(selectedAuction, 'procurement@sicepat.com', fileCount);
    } else {
      onUpdateAuctions((prev) =>
        prev.map((a) =>
          a.id === selectedAuction.id
            ? {
                ...a,
                history: [
                  {
                    time: 'Baru saja',
                    text: `Mengunduh ${fileCount} PDF penawaran terbaru per vendor`,
                    actor: userName,
                  },
                  ...a.history,
                ],
              }
            : a
        )
      );
    }
    setSendAttachmentsOpen(false);
    showToast(`${fileCount} PDF penawaran terbaru (per vendor) diunduh.`);
  };

  const invitedVendorTotal = selectedAuction
    ? selectedAuctionDetails
      ? selectedAuction.vendors.length
      : (selectedAuction.vendorCount ?? selectedAuction.vendors.length)
    : 0;
  const confirmedCount = selectedAuction
    ? selectedAuction.vendors.filter((v) => v.status !== 'Menunggu konfirmasi').length
    : 0;
  const totalBidCount = selectedAuction
    ? selectedAuctionDetails
      ? selectedAuction.bids.reduce((sum, b) => sum + b.count, 0)
      : (selectedAuction.bidCount ?? 0)
    : 0;
  const isClosed =
    selectedAuction?.status === 'Ditutup' || selectedAuction?.status === 'Dibatalkan';
  const vendorFinalResult = simulationRole === 'vendor' && selectedAuction?.status === 'Ditutup';

  const activeVendorAlias = selectedAuction && activeVendorObj
    ? getVendorAliasForAuction(selectedAuction.id, activeVendorObj.id)
    : 'v0A1';

  const adjustDiscussionTextareaHeight = () => {
    const el = discussionTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const handleSendDiscussion = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedAuction) return;
    const text = discussionDraft.trim();
    if (!text) return;

    const nowClock = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const timeStr = `${nowClock.replace(':', '.')} WIB`;

    const newMsg: AuctionDiscussionMessage =
      simulationRole === 'vendor'
        ? {
            id: `disc-${selectedAuction.id}-${Date.now()}`,
            senderRole: 'vendor',
            alias: activeVendorAlias,
            vendorId: activeVendorObj?.id,
            vendorCompany: activeVendorObj?.company ?? userRoleLabel,
            vendorName: activeVendorObj?.name ?? userName,
            text,
            time: timeStr,
          }
        : {
            id: `disc-${selectedAuction.id}-${Date.now()}`,
            senderRole: 'procurement',
            alias: 'PR',
            procurementPic: userName,
            text,
            time: timeStr,
          };

    setDiscussionDraft('');
    requestAnimationFrame(() => {
      if (discussionTextareaRef.current) {
        discussionTextareaRef.current.style.height = 'auto';
      }
    });

    if (onSendAuctionDiscussion) {
      try {
        await onSendAuctionDiscussion(selectedAuction, newMsg);
      } catch (err) {
        showToast((err as Error).message);
        return;
      }
    } else {
      onUpdateAuctions((prev) =>
        prev.map((a) =>
          a.id === selectedAuction.id
            ? {
                ...a,
                discussions: [...a.discussions, newMsg],
              }
            : a
        )
      );
    }
  };

  const handleDiscussionKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendDiscussion();
    }
  };

  return (
    <div className="h-dvh bg-slate-100 text-slate-800 flex flex-col min-[993px]:flex-row overflow-hidden">
      <AppSidebar
        activePage="reverse-auction"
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

      <div className="@container flex-1 flex overflow-hidden min-w-0 min-h-0">
        {/* MASTER PANEL: DAFTAR SUBMIT PENAWARAN */}
        <section
          className={`${
            showDetail ? 'hidden @min-[48rem]:flex' : 'flex'
          } w-full @min-[48rem]:w-80 @min-[62rem]:w-96 bg-white border-r border-slate-200 flex-col shrink-0 min-h-0 overflow-hidden no-print`}
        >
          <div className="p-3 border-b border-slate-200 space-y-2.5 shrink-0">
            {simulationRole === 'procurement' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="flex-1 bg-[#d01f3c] hover:bg-[#bb1a35] text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-sm transition border-0 cursor-pointer whitespace-nowrap"
                >
                  + Buat Sesi Submit Penawaran
                </button>
                {isDriveAdmin && <button
                  type="button"
                  onClick={openDriveSettings}
                  title="Pengaturan Google Drive"
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition shrink-0 cursor-pointer"
                >
                  <i className="bi bi-cloud-check-fill text-emerald-600" />
                  <span className="font-medium">Drive</span>
                </button>}
              </div>
            )}

            <input
              type="search"
              value={auctionSearch}
              onChange={(e) => setAuctionSearch(e.target.value)}
              placeholder="Cari kode RFQ atau judul pengadaan..."
              aria-label="Cari Submit Penawaran"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#d01f3c]"
            />

            <div className={`flex text-[10.5px] sm:text-[11px] font-semibold text-center ${simulationRole === 'vendor' ? 'flex-wrap gap-1.5' : 'gap-1'}`}>
              {(
                (simulationRole === 'vendor'
                  ? ['Semua', 'Live', 'Di Ikuti']
                  : ['Semua', 'Live', 'Draf', 'Ditutup']) as AuctionFilter[]
              ).map((key) => {
                const active = currentFilter === key;
                const buttonClass = `flex-1 min-w-fit py-1 rounded border-0 cursor-pointer transition whitespace-nowrap ${simulationRole === 'vendor' ? 'px-2' : 'px-1'} ${
                  active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`;
                if (key === 'Ditutup') {
                  return <ClosedFilter key={key} className={buttonClass} active={active}
                    counts={filterCounts.Ditutup} selected={closedGroups}
                    onSelect={setClosedGroups} onActivate={() => setCurrentFilter('Ditutup')} />;
                }
                return (
                  <button key={key} type="button" className={buttonClass} onClick={() => setCurrentFilter(key)}>
                    {key} {filterCounts[key]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0">
            {filteredAuctions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Tidak ada lelang ditemukan.
              </div>
            ) : (
              filteredAuctions.map((a) => {
                const isSelected = a.id === selectedAuction?.id;
                return (
                  <button
                    key={a.id}
                    ref={(el) => {
                      auctionButtonRefs.current[a.id] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectAuction(a.id)}
                    className={`w-full text-left px-3 py-2 cursor-pointer transition border-t-0 border-r-0 border-l-4 border-b border-b-slate-300 space-y-0.5 block ${
                      isSelected
                        ? 'bg-red-50/70 border-l-[#d01f3c]'
                        : 'bg-white hover:bg-slate-50 border-l-transparent'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-400">{a.id}</span>
                      <span className="flex-1 text-[10.5px] leading-tight text-slate-500">{a.deadline}</span>
                      <StatusBadge status={a.status} extended={simulationRole === 'procurement' && wasExtended(a)} />
                    </span>
                    <span className="block text-xs font-bold text-slate-900 leading-snug">
                      {a.title}
                    </span>
                    <span className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                      <span title="Total penawaran masuk dan jumlah vendor yang diundang ke RFQ ini">
                        {a.listTotals?.bids ?? a.bidCount ?? a.bids.length} Penawaran · {a.listTotals?.invitedVendors ?? a.vendorCount ?? a.vendors.length} Vendor
                      </span>
                      {a.status === 'Live' && (
                        <Countdown clock={clock} auction={a} className="tabular-nums font-mono font-bold text-[#d01f3c]" />
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* DETAIL PANEL: WORKSPACE AUCTION TERPILIH */}
        <main
          className={`${
            showDetail ? 'flex' : 'hidden @min-[48rem]:flex'
          } flex-1 flex-col overflow-hidden bg-slate-50 min-w-0 min-h-0`}
        >
          {createMode || formIsEdit ? (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
              <header className="px-4 pt-4 pb-2 md:px-6 md:pt-6 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => { setCreateMode(false); setEditMode(false); setInDetailMobile(false); }}
                  aria-label="Kembali ke daftar"
                  className="@min-[48rem]:hidden text-slate-500 bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-arrow-left" />
                </button>
                <h2 className="m-0 text-lg font-bold text-slate-900 flex-1">
                  {formIsEdit ? `Edit Pengadaan · ${selectedAuction!.rfq}` : 'Buat Sesi Submit Penawaran'}
                </h2>
                <button
                  type="button"
                  onClick={() => { setCreateMode(false); setEditMode(false); }}
                  aria-label="Tutup form"
                  className="text-slate-400 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-x-lg" />
                </button>
              </header>
              <form onSubmit={handleCreateAuction} className="flex-1 overflow-y-auto min-h-0 px-4 pb-6 md:px-6">
                <div className="w-full max-w-2xl pt-3 space-y-4 text-sm">
                  <div>
                    <label htmlFor="create-auction-title" className="block font-semibold mb-1">
                      Judul Pengadaan <span className="text-[#d01f3c]">*</span>
                    </label>
                    <input
                      id="create-auction-title"
                      required
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Contoh: Pengadaan Monitor Dell 27 Inch IT"
                      className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                    />
                  </div>
                  {!formLegacyEdit && (
                  <div>
                    <label htmlFor="create-auction-item-search" className="block font-semibold mb-1">
                      Barang yang Dibeli <span className="text-[#d01f3c]">*</span>
                    </label>
                    <div className="relative">
                      <i className="bi bi-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        id="create-auction-item-search"
                        type="text"
                        value={itemQuery}
                        onChange={(e) => setItemQuery(e.target.value)}
                        placeholder="Cari kode / nama barang, lalu klik untuk menambah..."
                        autoComplete="off"
                        className="w-full bg-white border border-slate-300 rounded-md pl-8 pr-3 py-2"
                      />
                      {itemQuery.trim() && (
                        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg">
                          {itemCandidates.length === 0 ? (
                            <p className="px-3 py-2 text-slate-400 m-0">Tidak ada barang yang cocok.</p>
                          ) : (
                            itemCandidates.map((item) => (
                              <button
                                key={item.itemCode}
                                type="button"
                                onClick={() => addNewItem(item)}
                                className="w-full text-left px-3 py-2 hover:bg-slate-50 border-0 bg-transparent cursor-pointer flex justify-between items-center gap-2"
                              >
                                <span className="min-w-0">
                                  <span className="font-semibold text-slate-800">{item.itemName}</span>{' '}
                                  <span className="text-slate-400">({item.itemCode})</span>
                                </span>
                                <span className="text-slate-400 shrink-0">{item.uom} · {item.materialGroup}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                    {masterItems.length === 0 && (
                      <p className="text-slate-400 mt-1 mb-0">Data master barang belum termuat. Buka menu Barang untuk memastikan datanya ada.</p>
                    )}
                    {newItems.length > 0 && (
                      <ul className="mt-2 space-y-1.5 list-none p-0 m-0">
                        {newItems.map((item) => (
                          <li key={item.code} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                            <div className="min-w-0 flex-1">
                              <p className="m-0 font-semibold text-slate-800 truncate">{item.name}</p>
                              <p className="m-0 text-slate-400">{item.code} · satuan {item.uom}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Kurangi jumlah ${item.name}`}
                                onClick={() => setItemQty(item.code, Math.max(1, item.qty - 1))}
                                className="w-6 h-6 rounded border border-slate-300 bg-white cursor-pointer text-slate-600 leading-none"
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min={1}
                                value={item.qty}
                                aria-label={`Jumlah ${item.name}`}
                                onChange={(e) => setItemQty(item.code, Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                                className="w-14 text-center bg-white border border-slate-200 rounded px-1 py-0.5"
                              />
                              <button
                                type="button"
                                aria-label={`Tambah jumlah ${item.name}`}
                                onClick={() => setItemQty(item.code, item.qty + 1)}
                                className="w-6 h-6 rounded border border-slate-300 bg-white cursor-pointer text-slate-600 leading-none"
                              >
                                +
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.name}`}
                              onClick={() => setNewItems((prev) => prev.filter((i) => i.code !== item.code))}
                              className="text-slate-400 hover:text-[#d01f3c] bg-transparent border-0 cursor-pointer shrink-0"
                            >
                              <i className="bi bi-trash" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  )}
                  {!formLegacyEdit && (
                  <div>
                    <label htmlFor="create-auction-address" className="block font-semibold mb-1">
                      Alamat Pengiriman <span className="text-[#d01f3c]">*</span>
                    </label>
                    <select
                      id="create-auction-address"
                      value={newAddressCode}
                      onChange={(e) => setNewAddressCode(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                    >
                      <option value="">Pilih alamat pengiriman...</option>
                      {masterAddresses
                        .filter((a) => a.status === 'Active')
                        .map((a) => (
                          <option key={a.addressCode} value={a.addressCode}>
                            {a.addressCode} — {a.addressName} ({a.city})
                          </option>
                        ))}
                    </select>
                    {selectedNewAddress && (
                      <p className="mt-1 mb-0 text-slate-500 leading-relaxed">
                        <i className="bi bi-geo-alt mr-1" />
                        {selectedNewAddress.deliveryLocationDetail}
                      </p>
                    )}
                  </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="create-auction-currency" className="block font-semibold mb-1">
                        Mata Uang
                      </label>
                      <select
                        id="create-auction-currency"
                        value={newCurrency}
                        onChange={(e) => setNewCurrency(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                      >
                        <option value="IDR">IDR — Rupiah</option>
                        <option value="USD">USD — Dolar AS</option>
                        <option value="SGD">SGD — Dolar Singapura</option>
                        <option value="EUR">EUR — Euro</option>
                        <option value="CNY">CNY — Yuan</option>
                        <option value="JPY">JPY — Yen</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="create-auction-status" className="block font-semibold mb-1">
                        {formIsEdit ? 'Status Saat Ini' : 'Status Awal'}
                      </label>
                      {formIsEdit ? (
                        <>
                          <div className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-slate-600">
                            {selectedAuction!.status}
                          </div>
                          <p className="mt-1 mb-0 text-slate-400">Status diubah lewat tombol Jeda / Tutup Lelang.</p>
                        </>
                      ) : (
                        <select
                          id="create-auction-status"
                          value={newStatus}
                          onChange={(e) => setNewStatus(e.target.value as 'Live' | 'Draf')}
                          className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                        >
                          <option value="Live">Live</option>
                          <option value="Draf">Draf</option>
                        </select>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="create-auction-date" className="block font-semibold mb-1">
                        Tanggal Batas Penawaran <span className="text-[#d01f3c]">*</span>
                      </label>
                      <input
                        id="create-auction-date"
                        required
                        type="date"
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="create-auction-time" className="block font-semibold mb-1">
                        Jam Batas Penawaran <span className="text-[#d01f3c]">*</span>
                      </label>
                      <input
                        id="create-auction-time"
                        required
                        type="time"
                        value={newTime}
                        onChange={(e) => setNewTime(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="create-auction-close-method" className="block font-semibold mb-1">
                      Metode Penutupan
                    </label>
                    <select
                      id="create-auction-close-method"
                      value={newCloseMethod}
                      onChange={(e) => setNewCloseMethod(e.target.value as 'hard' | 'auto')}
                      className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                    >
                      <option value="hard">Tutup saat batas waktu</option>
                      <option value="auto">Perpanjangan otomatis bila ada penawaran terakhir</option>
                    </select>
                    {newCloseMethod === 'auto' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                        <div>
                          <label htmlFor="create-ext-window" className="block text-slate-500 mb-1">
                            Detik terakhir
                          </label>
                          <input
                            id="create-ext-window"
                            type="number"
                            min={1}
                            max={86400}
                            value={extWindow}
                            onChange={(e) => setExtWindow(Math.floor(Number(e.target.value) || 0))}
                            className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                          />
                        </div>
                        <div>
                          <label htmlFor="create-ext-seconds" className="block text-slate-500 mb-1">
                            Perpanjangan (detik)
                          </label>
                          <input
                            id="create-ext-seconds"
                            type="number"
                            min={1}
                            max={86400}
                            value={extSeconds}
                            onChange={(e) => setExtSeconds(Math.floor(Number(e.target.value) || 0))}
                            className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                          />
                        </div>
                        <div>
                          <label htmlFor="create-ext-limit" className="block text-slate-500 mb-1">
                            Maks. perpanjangan
                          </label>
                          <input
                            id="create-ext-limit"
                            type="number"
                            min={1}
                            max={100}
                            value={extLimit}
                            onChange={(e) => setExtLimit(Math.floor(Number(e.target.value) || 0))}
                            className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  {!formIsEdit && (
                  <div className="space-y-2">
                    <p className="m-0 font-semibold">
                      Vendor yang Diundang <span className="text-[#d01f3c]">*</span>
                    </p>
                    <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
                      <input
                        type="search"
                        value={vendorQuery}
                        onChange={(e) => setVendorQuery(e.target.value)}
                        placeholder="Cari nama atau username vendor"
                        aria-label="Cari vendor"
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                      />
                      <label className="flex items-center gap-1.5 shrink-0 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={allVendorsSelected}
                          onChange={toggleAllVendors}
                          className="accent-[#d01f3c]"
                        />
                        Pilih semua vendor
                      </label>
                    </div>
                    <p className="m-0 text-slate-400">
                      {newVendorIds.length} dari {invitableVendors.length} vendor dipilih
                    </p>
                    <div className="max-h-52 overflow-y-auto border border-slate-100 rounded-lg divide-y divide-slate-100">
                      {vendorCandidates.length === 0 ? (
                        <p className="px-3 py-2 text-slate-400 m-0">
                          {invitableVendors.length === 0 ? 'Data vendor belum termuat.' : 'Tidak ada vendor yang cocok.'}
                        </p>
                      ) : (
                        vendorCandidates.map((v) => (
                          <label key={v.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={newVendorIds.includes(v.id)}
                              onChange={() => toggleVendor(v.id)}
                              className="accent-[#d01f3c] shrink-0"
                            />
                            <span className="truncate">{v.name}</span>
                          </label>
                        ))
                      )}
                    </div>
                  </div>
                  )}
                  {formIsEdit && (
                    <p className="m-0 text-slate-400">
                      <i className="bi bi-info-circle mr-1" />
                      Kelola undangan melalui tab Vendor Diundang. Menyimpan perubahan akan menaikkan versi RFQ dan meminta vendor konfirmasi ulang.
                    </p>
                  )}
                  <div>
                    <label htmlFor="create-auction-spec" className="block font-semibold mb-1">
                      {formLegacyEdit ? (
                        <>Spesifikasi Pengadaan <span className="text-[#d01f3c]">*</span></>
                      ) : (
                        <>Catatan / Spesifikasi Tambahan <span className="text-slate-400 font-normal">(opsional)</span></>
                      )}
                    </label>
                    <textarea
                      id="create-auction-spec"
                      required={formLegacyEdit}
                      rows={formLegacyEdit ? 6 : 2}
                      value={newSpec}
                      onChange={(e) => setNewSpec(e.target.value)}
                      placeholder={formLegacyEdit ? 'Spesifikasi pengadaan lengkap...' : 'Catatan tambahan untuk vendor (opsional)...'}
                      className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                    />
                  </div>
                  {formIsEdit && (
                    <div>
                      <label htmlFor="edit-auction-reason" className="block font-semibold mb-1">
                        Alasan Perubahan <span className="text-slate-400 font-normal">(opsional, tercatat di riwayat)</span>
                      </label>
                      <input
                        id="edit-auction-reason"
                        type="text"
                        value={editReason}
                        onChange={(e) => setEditReason(e.target.value)}
                        placeholder="Contoh: Revisi jumlah barang sesuai kebutuhan user..."
                        className="w-full bg-white border border-slate-300 rounded-md px-3 py-2"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => { setCreateMode(false); setEditMode(false); }}
                      className="px-4 py-2 text-sm rounded-lg border border-slate-300 bg-white cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={creating}
                      className="px-4 py-2 text-sm font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer"
                    >
                      {creating ? 'Menyimpan…' : formIsEdit ? 'Simpan Perubahan' : 'Simpan Lelang'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          ) : bidMode && biddingOpen && selectedAuction ? (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <header className="px-4 py-3 bg-white border-b border-slate-200 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setBidMode(false)}
                  disabled={bidPending}
                  aria-label="Kembali ke detail"
                  className="@min-[48rem]:hidden text-slate-500 bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-arrow-left" />
                </button>
                <h2 className="m-0 text-base font-bold text-slate-900 flex-1">{isNegotiation ? 'Ajukan Nego' : 'Ajukan Penawaran'}</h2>
                <button
                  type="button"
                  onClick={() => setBidMode(false)}
                  disabled={bidPending}
                  aria-label="Tutup form penawaran"
                  className="text-slate-400 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-base"
                >
                  <i className="bi bi-x-lg" />
                </button>
              </header>
              <form onSubmit={event => { event.preventDefault(); void handleSubmitBid(); }}
                aria-busy={bidPending} className="flex-1 overflow-y-auto min-h-0">
                <fieldset disabled={bidPending} className="min-w-0 max-w-2xl mx-auto p-4 sm:p-6 space-y-4 text-xs">
                  <p className="m-0 text-slate-600">
                    Vendor: <strong className="text-slate-900">{userRoleLabel}</strong> · Lelang:{' '}
                    <strong className="text-slate-900">{selectedAuction.title}</strong>
                  </p>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700" role="status">
                    <strong>{remainingBids && !isNegotiation ? `Penawaran ke-${submitted + 1} dari ${regularBidLimit}` : quotaLabel}</strong>
                    <span className="block mt-1">{!remainingBids ? 'Periksa riwayat RFQ sebelum melanjutkan.'
                      : isNegotiation ? 'Anda diundang untuk nego melalui Perpanjangan Terbatas. Harga harus lebih rendah dari penawaran terakhir Anda.'
                      : 'Harga berikutnya harus lebih rendah. Nego hanya tersedia satu kali melalui undangan Perpanjangan Terbatas.'}</span>
                  </div>
                  {bidHasItems ? (
                    <div className="space-y-2">
                      <p className="m-0 font-semibold">
                        Harga Satuan per Barang <span className="text-slate-400 font-normal">(Excl. PPN)</span>
                      </p>
                      {pricedItems.map((it, idx) => {
                        const subtotal = it.unitPrice === null ? null : it.unitPrice * it.qty;
                        return (
                          <div key={it.code} className="border border-slate-200 rounded-lg p-3 space-y-2">
                            <div className="flex items-start gap-2">
                              <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-bold inline-flex items-center justify-center shrink-0">
                                {String.fromCharCode(65 + idx)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="m-0 font-semibold text-slate-800">{it.name}</p>
                                <p className="m-0 text-slate-400">{it.code} · {it.qty} {it.uom}</p>
                                {it.spec && <p className="mt-1 mb-0 whitespace-pre-line break-words text-slate-600">{it.spec}</p>}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="flex-1">
                                <label htmlFor={`bid-price-${it.code}`} className="block text-slate-500 mb-1">
                                  Harga satuan ({auctionCurrency})
                                </label>
                                <input
                                  id={`bid-price-${it.code}`}
                                  type="text"
                                  inputMode="numeric"
                                  required
                                  value={bidItemPrices[it.code] ?? ''}
                                  onChange={(e) => setBidItemPrices((prev) => ({ ...prev, [it.code]: e.target.value }))}
                                  placeholder="Contoh 1.250.000"
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                                />
                              </div>
                              <div className="text-right shrink-0 pt-4">
                                <span className="block text-slate-400">Subtotal</span>
                                <span className="font-mono font-semibold text-slate-800">{subtotal !== null && Number.isSafeInteger(subtotal) ? formatMoney(subtotal) : '—'}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="bid-amount-input" className="block font-semibold mb-1">
                        Harga Penawaran Excl. PPN ({auctionCurrency})
                      </label>
                      <input
                        id="bid-amount-input"
                        required
                        type="text"
                        inputMode="numeric"
                        placeholder="Contoh 1.250.000"
                        value={bidAmountRaw}
                        onChange={(e) => setBidAmountRaw(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                  )}
                  <label className="flex flex-col gap-1">Pajak penawaran
                    <select value={taxMode} onChange={e => setTaxMode(e.target.value === "non_ppn" ? "non_ppn" : "ppn")} className="rounded border p-2">
                      <option value="ppn">PPN 11%</option><option value="non_ppn">Non PPN</option>
                    </select>
                  </label>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>Total Excl. PPN</span>
                      <span className="font-mono">{pricesValid ? formatMoney(bidTotalExcl) : '—'}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{taxMode === "ppn" ? "PPN 11%" : "Non PPN"}</span>
                      <span className="font-mono">{pricesValid ? formatMoney(previewPpn) : '—'}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-700 border-t border-slate-200 pt-1">
                      <span>Total Incl. PPN</span>
                      <span className="font-mono">{pricesValid ? formatMoney(previewIncl) : '—'}</span>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="bid-doc-input" className="block font-semibold mb-1">
                      Dokumen Penawaran (PDF) <span className="text-[#d01f3c]">*</span>
                    </label>
                    <input
                      id="bid-doc-input"
                      type="file"
                      accept="application/pdf,.pdf"
                      required
                      onChange={(e) => setBidDocFile(e.target.files?.[0] ?? null)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 file:mr-3 file:px-3 file:py-1 file:rounded-md file:border-0 file:bg-[#d01f3c] file:text-white file:text-xs file:font-semibold file:cursor-pointer"
                    />
                    <p className="mt-1 mb-0 text-slate-400">
                      {bidDocFile ? `Terpilih: ${bidDocFile.name} (${(bidDocFile.size / 1024 / 1024).toFixed(2)} MB)` : 'Maksimal 5 MB. Pastikan dokumen memuat ketentuan penawaran.'}
                    </p>
                  </div>
                  {bidError && <p role="alert" className="text-red-700 font-semibold">{bidError}</p>}
                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setBidMode(false)}
                      className="px-4 py-2 text-xs rounded-lg border border-slate-300 bg-white cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={bidPending || !biddingOpen || !remainingBids}
                      className="px-4 py-2 text-xs font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer disabled:opacity-50"
                    >
                      {bidPending ? 'Mengirim…' : !remainingBids ? 'Batas tercapai' : !biddingOpen ? 'Waktu penawaran habis' : isNegotiation ? 'Kirim Nego' : 'Kirim Penawaran'}
                    </button>
                  </div>
                </fieldset>
              </form>
              {needsConfirmation && remainingBids > 0 && <dialog ref={firstBidDialog} aria-labelledby="first-bid-title" aria-describedby="first-bid-terms"
                className="m-auto w-[min(92vw,28rem)] max-h-[90dvh] overflow-auto rounded-xl bg-white p-4 text-slate-900 text-sm shadow-xl backdrop:bg-slate-900/40 [overflow-wrap:anywhere]">
                <h3 id="first-bid-title" className="m-0 font-bold">{isNegotiation ? 'Kirim harga nego?' : 'Kirim penawaran pertama?'}</h3>
                <p className="mt-2 font-semibold">{selectedAuction.id} · {selectedAuction.title}</p>
                <dl className="my-3 grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <dt>Vendor</dt><dd className="text-right">{userRoleLabel}</dd>
                  <dt>Harga sebelum PPN</dt><dd className="text-right">{formatMoney(bidTotalExcl)}</dd>
                  <dt>{taxMode === 'ppn' ? 'PPN 11%' : 'Non PPN'}</dt><dd className="text-right">{formatMoney(previewPpn)}</dd>
                  <dt className="font-bold">Total</dt><dd className="text-right font-bold">{formatMoney(previewIncl)}</dd>
                  <dt>Dokumen PDF</dt><dd className="text-right">{bidDocFile?.name}</dd>
                </dl>
                <p id="first-bid-terms" className="leading-relaxed">{isNegotiation
                  ? <>Ini <strong>satu-satunya kesempatan nego</strong> untuk RFQ ini. Harga harus lebih rendah dari penawaran terakhir Anda. Setelah terkirim, harga tidak dapat diajukan lagi.</>
                  : <>Setiap vendor dapat mengirim maksimal <strong>2 penawaran per RFQ</strong>. Harga berikutnya harus lebih rendah. Setelah 1 atau 2 penawaran, Anda bisa <strong>nego 1 kali</strong> jika diundang melalui Perpanjangan Terbatas.</>}</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button type="button" className="min-h-10 rounded-lg border px-4" onClick={() => firstBidDialog.current?.close()}>Batal</button>
                  <button type="button" className="min-h-10 rounded-lg bg-[#d01f3c] text-white px-4 font-semibold"
                    disabled={!biddingOpen || bidPending} onClick={() => void handleSubmitBid(true)}>{isNegotiation ? 'Ya, kirim nego' : 'Ya, kirim penawaran'}</button>
                </div>
              </dialog>}
            </div>
          ) : selectedAuction ? (
            <>
              {/* Header Auction Terpilih */}
              <div className="bg-white border-b border-slate-200 px-4 sm:px-6 pt-4 sm:pt-5 pb-0 shrink-0">
                <div className="flex flex-wrap items-start justify-between gap-3.5 pb-4">
                  <div className="space-y-1.5 min-w-0 flex-[1_1_15rem] [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() => setInDetailMobile(false)}
                        className="@min-[48rem]:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium border-0 cursor-pointer no-print"
                      >
                        <i className="bi bi-arrow-left" aria-hidden="true" /> Daftar
                      </button>
                      <StatusBadge status={selectedAuction.status} extended={simulationRole === 'procurement' && wasExtended(selectedAuction)} />
                      <span className="font-mono">
                        {selectedAuction.id} · {selectedAuction.rfq}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedAuction.deadline}</span>
                      {selectedAuction.extension && (
                        <span className="font-semibold text-emerald-700">
                          Perpanjangan terbatas · Nego{selectedAuction.extension.vendorIds && ` · ${selectedAuction.extension.vendorIds.length} vendor`}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base sm:text-xl font-bold text-slate-900 leading-snug m-0 break-words">
                      {selectedAuction.title}
                    </h2>
                  </div>

                  {/* Timer & Kontrol */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 w-full lg:w-auto lg:grow max-w-full min-w-0 pt-2.5 lg:pt-0 border-t border-slate-100 lg:border-t-0">
                    <div className="text-left lg:text-right lg:pr-3 lg:border-r lg:border-slate-200">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Sisa Waktu
                      </span>
                      <Countdown clock={clock} auction={selectedAuction} className="tabular-nums font-mono text-base sm:text-lg font-bold text-[#d01f3c]" />
                    </div>

                    {!isClosed && (
                      <div className="flex flex-wrap items-center gap-1.5 no-print">
                        {simulationRole === 'vendor' ? (
                          selectedAuction.status === 'Live' ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-slate-600" role="status">
                                {quotaLabel}
                              </span>
                              <button
                                type="button"
                                onClick={openBidForm}
                                disabled={!biddingOpen || !remainingBids || bidPending}
                                className="px-3.5 py-2 text-xs font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                {isNegotiation ? '+ Ajukan Nego' : '+ Ajukan Penawaran'}
                              </button>
                            </div>
                          ) : (
                            <span className="px-2.5 py-1.5 text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-lg">
                              {selectedAuction.status === 'Paused'
                                ? 'Lelang sedang dijeda'
                                : 'Status Draf'}
                            </span>
                          )
                        ) : selectedAuction.extension ? (
                          onExtendAuction && <button type="button" onClick={() => changeAuctionState('Ditutup')}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                            Tutup perpanjangan
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={openEditForm}
                              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                            >
                              <i className="bi bi-pencil mr-1" />Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                changeAuctionState(
                                  selectedAuction.status === 'Paused' ? 'Live' : 'Paused'
                                )
                              }
                              className="px-3 py-1.5 text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-800 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                            >
                              {selectedAuction.status === 'Paused' ? 'Lanjutkan' : 'Jeda'}
                            </button>
                            <button
                              type="button"
                              onClick={() => changeAuctionState('Ditutup')}
                              className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 border-0 cursor-pointer whitespace-nowrap"
                            >
                              Tutup Lelang
                            </button>
                            <button
                              type="button"
                              onClick={() => changeAuctionState('Dibatalkan')}
                              className="px-3 py-1.5 text-xs font-semibold text-[#d01f3c] bg-transparent hover:bg-red-50 rounded-lg border-0 cursor-pointer whitespace-nowrap"
                            >
                              Batalkan
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {onExtendAuction && selectedAuction.status === 'Ditutup' && (
                      <>
                        <button type="button" disabled={!selectedAuctionDetails} onClick={() => setExtending(true)}
                          className="no-print rounded-lg bg-[#d01f3c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#bb1a35] disabled:opacity-50">
                          <i className="bi bi-clock-history mr-1" aria-hidden="true" />Perpanjang RFQ untuk Nego
                        </button>
                        {extending && selectedAuctionDetails && (
                          <AuctionExtension key={selectedAuction.id} auction={selectedAuction} onClose={() => setExtending(false)}
                            extend={async (ids, deadline) => {
                              await onExtendAuction(selectedAuction, ids, deadline);
                              setExtending(false);
                              setCurrentFilter('Live');
                              showToast(`RFQ diperpanjang untuk ${ids.length} vendor.`);
                            }} />
                        )}
                      </>
                    )}
                    {onDeleteAuction && (
                      <div className="no-print">
                        <button type="button" className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          onClick={() => {setDeleteError(''); deleteDialog.current?.showModal();}}>
                          <i className="bi bi-trash mr-1" aria-hidden="true" />Hapus Penawaran
                        </button>
                        <dialog ref={deleteDialog} key={selectedAuction.id} aria-labelledby="delete-title"
                          className="m-auto w-full max-w-md rounded-xl bg-white p-6 text-sm text-slate-900 shadow-xl backdrop:bg-black/40"
                          onCancel={event => {if (deleting) event.preventDefault();}}>
                          <h3 id="delete-title" className="text-base font-bold">Hapus sesi penawaran ini?</h3>
                          <p className="my-3 break-words font-semibold">{selectedAuction.id} · {selectedAuction.title}</p>
                          <p>Sesi ini akan hilang dari portal untuk semua pengguna. Vendor tidak bisa lagi mengajukan penawaran. Riwayat tetap tersimpan dan file PDF tetap ada di Google Drive.</p>
                          {deleteError && <p role="alert" className="mt-2 text-red-700">{deleteError}</p>}
                          <div className="mt-5 flex justify-end gap-2">
                            <button type="button" disabled={deleting} className="rounded border px-4 py-2"
                              onClick={() => deleteDialog.current?.close()}>Batal</button>
                            <button type="button" disabled={deleting} className="rounded bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
                              onClick={async () => {
                                setDeleting(true);
                                setDeleteError('');
                                try {
                                  await onDeleteAuction(selectedAuction);
                                  deleteDialog.current?.close();
                                  setSelectedId('');
                                  setInDetailMobile(false);
                                  showToast('Sesi penawaran dihapus dari portal.');
                                } catch (error) {
                                  setDeleteError((error as Error).message);
                                } finally {
                                  setDeleting(false);
                                }
                              }}>{deleting ? 'Menghapus…' : 'Ya, hapus sesi'}</button>
                          </div>
                        </dialog>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sub-Tabs */}
                <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-6 text-[11.5px] sm:text-xs font-semibold overflow-x-auto no-scrollbar no-print">
                  <button
                    type="button"
                    onClick={() => setCurrentTab('ringkasan')}
                    className={`pb-2.5 sm:pb-3 border-x-0 border-t-0 border-b-2 bg-transparent whitespace-nowrap cursor-pointer shrink-0 ${
                      currentTab === 'ringkasan'
                        ? 'border-[#d01f3c] text-[#d01f3c]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Ringkasan<span className="hidden sm:inline"> &amp; Peringkat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTab !== 'detail') onOpenBidDetail?.();
                      setCurrentTab('detail');
                    }}
                    className={`pb-2.5 sm:pb-3 border-x-0 border-t-0 border-b-2 bg-transparent whitespace-nowrap cursor-pointer shrink-0 ${
                      currentTab === 'detail'
                        ? 'border-[#d01f3c] text-[#d01f3c]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Detail ({selectedAuction.bids.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('diskusi')}
                    className={`pb-2.5 sm:pb-3 border-x-0 border-t-0 border-b-2 bg-transparent whitespace-nowrap cursor-pointer shrink-0 ${
                      currentTab === 'diskusi'
                        ? 'border-[#d01f3c] text-[#d01f3c]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Diskusi ({selectedAuctionDetails ? selectedAuction.discussions.length : (selectedAuction.discussionCount ?? selectedAuction.discussions.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('riwayat')}
                    className={`pb-2.5 sm:pb-3 border-x-0 border-t-0 border-b-2 bg-transparent whitespace-nowrap cursor-pointer shrink-0 ${
                      currentTab === 'riwayat'
                        ? 'border-[#d01f3c] text-[#d01f3c]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Riwayat ({selectedAuctionDetails ? selectedAuction.history.length : (selectedAuction.historyCount ?? selectedAuction.history.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('vendor')}
                    className={`pb-2.5 sm:pb-3 border-x-0 border-t-0 border-b-2 bg-transparent whitespace-nowrap cursor-pointer shrink-0 ${
                      currentTab === 'vendor'
                        ? 'border-[#d01f3c] text-[#d01f3c]'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Vendor<span className="hidden sm:inline"> Diundang</span> ({selectedAuctionDetails ? selectedAuction.vendors.length : (selectedAuction.vendorCount ?? selectedAuction.vendors.length)})
                  </button>
                </div>
              </div>

              {/* Body Scrollable / Full-Bleed Chat when Diskusi */}
              <div
                className={
                  currentTab === 'diskusi'
                    ? 'flex-1 flex flex-col min-h-0 overflow-hidden'
                    : 'flex-1 overflow-y-auto p-3.5 sm:p-6 min-h-0'
                }
              >
                {currentTab === 'ringkasan' && (
                  <div className="@container space-y-4 sm:space-y-5 max-w-5xl">
                    {/* KPI Mini */}
                    <div className="grid grid-cols-1 @min-[32rem]:grid-cols-3 divide-y @min-[32rem]:divide-y-0 @min-[32rem]:divide-x divide-slate-200 [overflow-wrap:anywhere]">
                      <div className="py-3.5 @min-[32rem]:py-0 @min-[32rem]:pr-4">
                        <span className="text-[11px] text-slate-500">
                          {vendorFinalResult ? 'Penawaran saya (Incl. PPN)' : 'Penawaran Terendah (Incl. PPN)'}
                        </span>
                        <div className="tabular-nums text-base sm:text-lg font-bold text-emerald-600 mt-0.5">
                          {vendorFinalResult && !selectedAuctionDetails ? 'Memuat…' :
                            lowestIncl === null ? 'Belum ada bid' : formatMoney(lowestIncl)}
                        </div>
                      </div>
                      <div className="py-3.5 @min-[32rem]:py-0 @min-[32rem]:px-4">
                        <span className="text-[11px] text-slate-500">{vendorFinalResult ? 'Peringkat akhir saya' : 'Partisipasi Vendor'}</span>
                        <div className="tabular-nums text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                          {vendorFinalResult
                            ? (selectedAuctionDetails ? selectedAuction.bids[0]?.rank ?? '—' : 'Memuat…')
                            : selectedAuctionDetails
                            ? `${confirmedCount} / ${invitedVendorTotal} Konfirmasi`
                            : `${invitedVendorTotal} Vendor Diundang`}
                        </div>
                      </div>
                      <div className="py-3.5 @min-[32rem]:py-0 @min-[32rem]:pl-4">
                        <span className="text-[11px] text-slate-500">{vendorFinalResult ? 'Jumlah bid saya' : 'Total Bid Masuk'}</span>
                        <div className="tabular-nums text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                          {bidBreakdown(totalBidCount, selectedAuction.bids.reduce((sum, b) => sum + (b.negotiationCount ?? 0), 0))}
                        </div>
                      </div>
                    </div>

                    {/* Tabel / Kartu Peringkat Penawaran */}
                    <div className="border-t border-slate-200 pt-4 sm:pt-5 overflow-hidden">
                      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col flex-wrap sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <h3 className="text-sm font-bold text-slate-900 m-0">
                          Peringkat Penawaran
                        </h3>
                        <div className="rfq-summary-actions no-print">
                          {simulationRole !== 'vendor' && (
                            <button
                              type="button"
                              onClick={() => setPrintModalOpen(true)}
                              className="rfq-summary-button"
                            >
                              <i className="bi bi-printer" aria-hidden="true" /> Cetak Ringkasan
                            </button>
                          )}
                          {simulationRole === 'procurement' && (
                            <button
                              type="button"
                              disabled={draftBusy || (!!onDownloadDraft && !selectedAuctionDetails)}
                              onClick={async () => {
                                if (!onDownloadDraft) { setSendAttachmentsOpen(true); return; }
                                setDraftBusy(true);
                                try { await onDownloadDraft(selectedAuction); }
                                catch (error) { showToast(error instanceof Error ? error.message : 'Gagal membuat draft email.'); }
                                finally { setDraftBusy(false); }
                              }}
                              className="rfq-summary-button"
                            >
                              <i className="bi bi-file-earmark-arrow-down" aria-hidden="true" />
                              {draftBusy ? 'Menyiapkan draf…' : 'Unduh Semua PDF'}
                            </button>
                          )}
                        </div>
                      </div>

                      {simulationRole === 'procurement' && onCorrectBid && selectedAuction.bids.map(b =>
                        b.canCorrect && b.bidId && (
                          <div className="no-print flex items-center justify-between flex-wrap gap-2 p-4 text-sm" key={b.bidId}>
                            <strong>{b.vendor} · {b.incl}</strong>
                            <AuctionConfirmation label="Keluarkan dari peringkat" title="Keluarkan satu penawaran ini?" confirm="Ya, keluarkan"
                              onConfirm={async () => {
                                await onCorrectBid(selectedAuction, b.bidId!);
                                showToast('Penawaran dikeluarkan. Riwayat dan PDF tetap tersedia.');
                              }}>
                              <p className="mt-3">{selectedAuction.title} · {selectedAuction.id}</p>
                              <p className="my-3 font-semibold">{b.vendor} · {b.incl}</p>
                              <p>Peringkat dan perhitungan RFQ akan diperbarui. Riwayat dan PDF tetap tersimpan.</p>
                            </AuctionConfirmation>
                          </div>
                        )
                      )}

                      {/* Versi Mobile: Kartu Key-Value Bertema Terang */}
                      <div className="@min-[38rem]:hidden p-3 space-y-3 bg-slate-50/50">
                        {selectedAuction.bids.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            Belum ada penawaran yang masuk.
                          </div>
                        ) : (
                          selectedAuction.bids.map((b) => (
                            <div
                              key={`mobile-${b.vendor}-${b.rank}`}
                              className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                                b.rank === 1
                                  ? 'bg-white border-[#d01f3c]/40 shadow-xs'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  Peringkat
                                </span>
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-6 rounded-full font-bold tabular-nums ${
                                    b.rank === 1
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {b.rank}
                                </span>
                              </div>

                              <div className="flex items-start justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500 shrink-0 pt-0.5">
                                  Vendor
                                </span>
                                <span className="font-bold text-slate-900 text-right break-words">
                                  {b.vendor}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  Excl. PPN
                                </span>
                                <span className="font-mono tabular-nums text-slate-800">
                                  {b.excl}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  {bidTaxLabel(b)}
                                </span>
                                <span className="font-mono tabular-nums text-slate-600">
                                  {b.ppn}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  Incl. PPN
                                </span>
                                <span className="font-mono tabular-nums font-bold text-emerald-700">
                                  {b.incl}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  Bid
                                </span>
                                <span className="tabular-nums font-semibold text-slate-800">
                                  {bidBreakdown(b.count, b.negotiationCount)}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <span className="text-[11px] uppercase tracking-wide font-medium text-slate-500">
                                  Waktu
                                </span>
                                <span className="tabular-nums text-slate-700 text-right">
                                  {b.time}
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      {/* Versi Desktop: Tabel Lengkap */}
                      <div className="hidden @min-[38rem]:block overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                            <tr>
                              <th className="px-4 py-3">Rank</th>
                              <th className="px-4 py-3">Vendor</th>
                              <th className="px-4 py-3 text-right whitespace-nowrap">Excl. PPN</th>
                              <th className="px-4 py-3 text-right whitespace-nowrap">Pajak</th>
                              <th className="px-4 py-3 text-right whitespace-nowrap">Incl. PPN</th>
                              <th className="px-4 py-3 text-center">Bid</th>
                              <th className="px-4 py-3 whitespace-nowrap">Waktu</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 tabular-nums">
                            {selectedAuction.bids.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="px-5 py-6 text-center text-slate-400">
                                  Belum ada penawaran yang masuk.
                                </td>
                              </tr>
                            ) : (
                              selectedAuction.bids.map((b) => (
                                <tr
                                  key={`${b.vendor}-${b.rank}`}
                                  className={b.rank === 1 ? 'bg-emerald-50/40' : ''}
                                >
                                  <td className="px-4 py-4">
                                    <span
                                      className={`w-6 h-6 rounded-full font-bold inline-flex items-center justify-center ${
                                        b.rank === 1
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-slate-200 text-slate-700'
                                      }`}
                                    >
                                      {b.rank}
                                    </span>
                                  </td>
                                  <td className="px-4 py-4 font-semibold text-slate-900">
                                    {b.vendor}
                                  </td>
                                  <td className="px-4 py-4 text-right font-mono whitespace-nowrap">
                                    {b.excl}
                                  </td>
                                  <td className="px-4 py-4 text-right font-mono text-slate-500 whitespace-nowrap">
                                    {bidTaxLabel(b)} · {b.ppn}
                                  </td>
                                  <td className="px-4 py-4 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                                    {b.incl}
                                  </td>
                                  <td className="px-4 py-4 text-center">{bidBreakdown(b.count, b.negotiationCount)}</td>
                                  <td className="px-4 py-4 text-slate-500 whitespace-nowrap">
                                    {b.time}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Ketentuan Dokumen Penawaran */}
                    <div className="border-t border-slate-200 pt-4 sm:pt-5 text-xs">
                      <span className="font-bold uppercase text-slate-400 tracking-wider block mb-1">
                        Ketentuan Dokumen Penawaran
                      </span>
                      <p className="text-slate-600 m-0 mb-3">
                        Pastikan seluruh informasi berikut tercantum dalam dokumen penawaran Anda.
                      </p>
                      <div className="grid grid-cols-1 @min-[32rem]:grid-cols-2 gap-5 sm:gap-6 @min-[32rem]:divide-x divide-slate-200">
                        <div>
                          <p className="font-semibold text-slate-800 m-0 mb-1.5">Spesifikasi wajib</p>
                          <ol className="list-decimal pl-4 m-0 space-y-1 text-slate-600">
                            <li>Deskripsi barang</li>
                            <li>Merk atau model</li>
                            <li>Ukuran atau dimensi</li>
                            <li>Kualitas atau standar teknis, termasuk informasi sertifikat barang</li>
                            <li>Jumlah atau kuantitas</li>
                            <li>Persyaratan teknis, jika ada</li>
                            <li>SLA pengiriman barang sejak PO</li>
                            <li>Garansi atau warranty</li>
                          </ol>
                        </div>
                        <div className="@min-[32rem]:pl-6">
                          <p className="font-semibold text-slate-800 m-0 mb-1.5">Informasi tambahan</p>
                          <ol className="list-decimal pl-4 m-0 space-y-1 text-slate-600">
                            <li>Kop surat berisi nama perusahaan, alamat, email, nomor kontak, tanda tangan, atau stempel</li>
                            <li>Masa berlaku penawaran</li>
                            <li>Alamat tujuan pengiriman barang</li>
                            <li>Estimasi waktu pengiriman barang</li>
                            <li>Term of Payment 30 hari kerja, tidak termasuk Sabtu, Minggu, dan hari libur nasional. Pembayaran dilakukan pada hari Rabu setelah dokumen penagihan diterima lengkap oleh SiCepat.</li>
                            <li>Harga sudah termasuk PPN</li>
                            <li>
                              Harga sudah termasuk PPh jasa, referensi{' '}
                              <a href="https://peraturan.bpk.go.id/Read/106580/141~PMK.03~2015Per.pdf" target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">PMK 141 Tahun 2015</a>
                            </li>
                            <li>Harga sudah termasuk ongkos kirim atau Franco</li>
                          </ol>
                        </div>
                      </div>
                    </div>

                    {/* Detail Spesifikasi */}
                    <div className="border-t border-slate-200 pt-4 sm:pt-5 text-xs space-y-3">
                      <span className="font-bold uppercase text-slate-400 tracking-wider block">
                        Spesifikasi Pengadaan
                      </span>
                      {selectedAuction.specNotes && (
                        <div>
                          <p className="text-slate-700 m-0">Catatan tambahan :</p>
                          <p className="font-bold text-slate-900 m-0 mt-0.5 whitespace-pre-line">
                            {selectedAuction.specNotes}
                          </p>
                        </div>
                      )}
                      {selectedAuction.specItems?.length ? (
                        <div>
                          <p className="text-slate-700 m-0">Barang yang diadakan :</p>
                          <ul className="list-none p-0 m-0 mt-0.5 space-y-2">
                            {selectedAuction.specItems.map((it, idx) => (
                                <li key={it.code}>
                                  <p className="font-bold text-slate-900 m-0">
                                    {String.fromCharCode(65 + idx)}. {it.qty} {it.uom} @ {it.name} ({it.code})
                                  </p>
                                  {it.spec && (
                                    <p className="text-slate-600 m-0 mt-0.5 whitespace-pre-line break-words leading-relaxed">
                                      {it.spec}
                                    </p>
                                  )}
                                </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-slate-800 leading-relaxed m-0 whitespace-pre-line">
                          {selectedAuction.spec}
                        </p>
                      )}
                      <div>
                        <p className="text-slate-700 m-0">Jumlah :</p>
                        <p className="font-bold text-slate-900 m-0 mt-0.5">{selectedAuction.qty}</p>
                      </div>
                      <p className="text-[11px] text-slate-400 pt-1 m-0">
                        {selectedAuction.rule}
                      </p>
                    </div>

                    {/* Alamat Pengiriman (di bawah spesifikasi) */}
                    <div className="border-t border-slate-200 pt-4 sm:pt-5 text-xs space-y-2">
                      <span className="font-bold uppercase text-slate-400 tracking-wider block">
                        Alamat Pengiriman
                      </span>
                      <p className="text-slate-700 leading-relaxed m-0">
                        {selectedAuction.address}
                      </p>
                    </div>
                  </div>
                )}

                {currentTab === 'detail' && (
                  <div className="space-y-4 sm:space-y-5 max-w-5xl">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 m-0">Detail Penawaran per Barang</h3>
                      <p className="text-xs text-slate-500 mt-1 mb-0">
                        {simulationRole === 'vendor'
                          ? 'Rincian penawaran Anda untuk pengadaan ini.'
                          : 'Rincian penawaran seluruh vendor, diurutkan dari total terendah setelah pajak.'}
                      </p>
                    </div>
                    {selectedAuction.bids.length === 0 ? (
                      <p className="text-sm text-slate-400 border-t border-slate-200 pt-5 m-0">
                        Belum ada penawaran yang masuk.
                      </p>
                    ) : (
                      selectedAuction.bids.map((b) => (
                        <div key={`${b.vendor}-${b.rank}`} className="border-t border-slate-200 pt-4">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-6 h-6 rounded-full text-xs font-bold inline-flex items-center justify-center shrink-0 ${
                                  b.rank === 1 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {b.rank}
                              </span>
                              <span className="font-bold text-slate-900 text-sm truncate">{b.vendor}</span>
                            </div>

                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 mt-2.5 text-xs">
                            <div className="py-2 sm:py-0 sm:pr-4">
                              <span className="text-[11px] text-slate-500 block">Subtotal (Excl. PPN)</span>
                              <span className="font-mono tabular-nums font-bold text-slate-900">{b.excl}</span>
                            </div>
                            <div className="py-2 sm:py-0 sm:px-4">
                              <span className="text-[11px] text-slate-500 block">{bidTaxLabel(b)}</span>
                              <span className="font-mono tabular-nums font-bold text-slate-700">{b.ppn}</span>
                            </div>
                            <div className="py-2 sm:py-0 sm:pl-4">
                              <span className="text-[11px] text-slate-500 block">Incl. PPN</span>
                              <span className="font-mono tabular-nums font-bold text-emerald-700">{b.incl}</span>
                            </div>
                          </div>
                          {(b.items?.length || selectedAuction.specItems?.length) ? (
                            <div className="mt-3 border-t border-slate-200">
                              {!b.items?.length && <p className="my-2 text-xs text-slate-500">Daftar barang mengikuti RFQ saat ini. Harga satuan belum tercatat pada penawaran ini.</p>}
                              {(b.items?.length ? b.items : (selectedAuction.specItems ?? []).map(item => ({...item, unitPrice: null}))).map((item,index) => {
                                const specs = selectedAuctionDetails?.bidItemSpecifications;
                                const specification = specs
                                  ? specs.get(item.code)?.trim() || 'Spesifikasi belum tersedia di master Barang.'
                                  : item.spec;
                                return (
                                  <div key={index} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7rem_10rem] gap-2 border-b border-slate-100 py-3 text-xs">
                                    <div className="min-w-0 break-words"><p className="m-0 font-semibold">{index+1}. {item.name}{item.code && ` (${item.code})`}</p>
                                      {specification && <p className="mt-1 mb-0 whitespace-pre-line text-slate-600">{specification}</p>}
                                    </div>
                                    <div><span className="block text-slate-500">Qty</span>{item.qty} {item.uom}</div>
                                    <div><span className="block text-slate-500">Harga satuan</span>{item.unitPrice == null ? 'Belum tercatat' : formatMoney(item.unitPrice)}
                                      {item.unitPrice != null && <small className="block text-slate-500">Jumlah {formatMoney(item.qty * item.unitPrice)}</small>}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="mt-3 text-xs text-slate-500">Rincian barang belum tercatat.</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {currentTab === 'vendor' && (
                  <AuctionInvitations key={selectedAuction.id + ':' + (selectedAuction.extension?.deadline ?? '')} invited={selectedAuction.vendors}
                    extendedVendorIds={selectedAuction.extension?.vendorIds}
                    ready={!!selectedAuctionDetails} staff={simulationRole==='procurement' && !!onChangeInvitation && (!selectedAuction.extension || !!onExtendAuction)}
                    change={(id,invite)=>onChangeInvitation!(selectedAuction,id,invite)} />
                )}

                {currentTab === 'riwayat' && (
                  <div className="w-full min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 mb-5 mt-0">
                      Aktivitas Submit Penawaran
                    </h3>
                    <div className="space-y-4 border-l-2 border-slate-200 pl-4 text-xs">
                      {selectedAuction.history.map((h, i) => (
                        <div key={`${h.time}-${i}`}>
                          <span className="text-slate-400">
                            {h.time} · oleh {h.actor}
                          </span>
                          <p
                            className={`mt-0.5 mb-0 ${
                              h.highlight ? 'font-semibold text-emerald-700' : 'text-slate-700'
                            }`}
                          >
                            {h.text}
                          </p>
                          {h.filename && h.documentUrl && (
                            <a
                              href={h.documentUrl}
                              download={h.filename}
                              onClick={downloadAttachment}
                              className="mt-1 inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-900 hover:underline font-medium break-all"
                            >
                              <i className="bi bi-file-earmark-pdf shrink-0" />
                              <span>{h.filename}</span>
                              <i className="bi bi-download text-[0.7rem] shrink-0" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {currentTab === 'diskusi' && (
                  <div className="flex-1 flex flex-col min-h-0 bg-[#f8f9fa]">
                    <div className="flex-1 overflow-y-auto px-[4%] py-4 min-h-0">
                      {selectedAuction.discussions.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center text-[#6c757d] px-4 py-10">
                          <p className="text-[0.9rem] m-0">
                            Belum ada pesan diskusi pada lelang ini.{!isClosed && ' Ketik pesan di bawah untuk memulai.'}
                          </p>
                        </div>
                      ) : (
                        selectedAuction.discussions.map((msg) => {
                          const isProcurementMsg = msg.senderRole === 'procurement';
                          const isMe =
                            simulationRole === 'vendor'
                              ? !isProcurementMsg && msg.vendorId === activeVendorId
                              : isProcurementMsg;

                          const senderLabel = isProcurementMsg
                            ? simulationRole === 'procurement' && msg.procurementPic
                              ? `PROCUREMENT · ${msg.procurementPic}`
                              : 'PROCUREMENT'
                            : simulationRole === 'procurement'
                            ? msg.vendorCompany || msg.vendorName
                              ? `${msg.alias} · ${msg.vendorCompany ?? msg.vendorName}`
                              : msg.alias
                            : isMe
                            ? `Anda (${msg.alias})`
                            : msg.alias;

                          return (
                            <div
                              key={msg.id}
                              className={`flex mb-2.5 ${isMe ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`min-w-[160px] max-w-[88%] sm:max-w-[70%] px-[0.75rem] pt-[0.45rem] pb-[0.45rem] rounded-[7.5px] text-[0.9rem] leading-[1.4] whitespace-pre-wrap break-words ${
                                  isMe
                                    ? 'bg-[#d01f3c] text-white rounded-tr-none'
                                    : 'bg-white border border-[#dee2e6] text-[#212529] rounded-tl-none'
                                }`}
                              >
                                <div>{msg.text}</div>
                                {!isProcurementMsg && simulationRole === 'procurement' && msg.source && onRemoveVendorPost && (
                                  <div className="no-print mt-2 flex justify-end">
                                    <AuctionConfirmation key={selectedAuction.id + ':' + msg.source + ':' + msg.id}
                                      label="Hapus postingan" title="Hapus postingan vendor?" confirm="Ya, hapus"
                                      onConfirm={async () => {
                                        await onRemoveVendorPost(selectedAuction, msg);
                                        showToast('Postingan vendor dihapus dari Diskusi.');
                                      }}>
                                      <p className="mt-2 font-semibold">RFQ {selectedAuction.id} · {senderLabel}</p>
                                      <blockquote className="my-3 max-h-28 overflow-auto border-l-2 pl-3 whitespace-pre-wrap">{msg.text}</blockquote>
                                      <p>Postingan ini akan hilang dari Diskusi untuk semua pengguna. Balasan Procurement tetap terlihat. Tindakan ini tercatat di Riwayat.</p>
                                    </AuctionConfirmation>
                                  </div>
                                )}

                                <div
                                  className={`flex items-center justify-between gap-4 mt-[0.3rem] pt-[0.2rem] border-t text-[0.68rem] ${
                                    isMe
                                      ? 'border-white/20 text-white/85'
                                      : 'border-[#eef0f2] text-[#6c757d]'
                                  }`}
                                >
                                  <span
                                    className={`font-semibold truncate ${
                                      !isMe && isProcurementMsg
                                        ? 'text-[#d01f3c]'
                                        : !isMe && simulationRole === 'procurement'
                                        ? 'text-amber-700'
                                        : ''
                                    }`}
                                  >
                                    {senderLabel}
                                  </span>
                                  <span className="shrink-0 flex items-center tabular-nums">
                                    {msg.time}
                                    {isMe && (
                                      <i className="bi bi-check2-all text-[#53bdeb] text-[0.85rem] ml-[0.2rem]" />
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                      <div ref={discussionEndRef} />
                    </div>

                    {isClosed ? (
                      <div className="px-4 py-3 bg-white border-t border-[#dee2e6] text-xs text-slate-500 text-center shrink-0">
                        Sesi diskusi telah ditutup karena lelang berakhir.
                      </div>
                    ) : simulationRole === 'vendor' && selectedAuction.status === 'Draf' ? (
                      <div className="px-4 py-3 bg-white border-t border-[#dee2e6] text-xs text-amber-700 text-center shrink-0">
                        Lelang masih berstatus Draf. Sesi diskusi terbuka setelah lelang
                        dipublikasikan.
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSendDiscussion}
                        className="px-3 sm:px-4 py-2 bg-white border-t border-[#dee2e6] flex items-end gap-2 shrink-0 no-print"
                      >
                        <textarea
                          ref={discussionTextareaRef}
                          rows={1}
                          value={discussionDraft}
                          onChange={(e) => {
                            setDiscussionDraft(e.target.value);
                            adjustDiscussionTextareaHeight();
                          }}
                          onKeyDown={handleDiscussionKeyDown}
                          placeholder={
                            simulationRole === 'vendor'
                              ? `Ketik pesan diskusi sebagai ${activeVendorAlias}...`
                              : `Tulis klarifikasi resmi sebagai PROCUREMENT (${userName})...`
                          }
                          aria-label="Ketik pesan diskusi"
                          className="flex-1 min-w-0 bg-white border border-[#dee2e6] outline-none rounded-[8px] px-[0.9rem] py-[0.55rem] text-[#212529] text-[0.9rem] leading-[1.4] resize-none overflow-y-auto max-h-[calc(6*1.4em+1.1rem)] placeholder:text-[#6c757d]"
                        />
                        <button
                          type="submit"
                          disabled={!discussionDraft.trim()}
                          title="Kirim pesan"
                          aria-label="Kirim pesan diskusi"
                          className="bg-transparent border-0 text-[#d01f3c] disabled:text-slate-300 disabled:cursor-not-allowed text-[1.15rem] p-[0.45rem] cursor-pointer rounded-full hover:bg-[#e9ecef] shrink-0"
                        >
                          <i className="bi bi-send-fill" />
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 bg-[#f8f9fa] flex flex-col items-center justify-center p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-[#e9ecef] text-[#6c757d] flex items-center justify-center mb-4">
                <i className="bi bi-lightning-charge text-2xl" />
              </div>
              <p className="text-[1.125rem] font-semibold text-[#212529] m-0 mb-1">
                {simulationRole === 'vendor' ? 'Submit Penawaran SiCepat' : 'Kelola Submit Penawaran'}
              </p>
              <p className="text-[0.9rem] text-[#6c757d] m-0 max-w-sm">
                {simulationRole === 'vendor'
                  ? 'Pilih lelang di sebelah kiri untuk melihat detail dan mengajukan penawaran.'
                  : 'Pilih lelang di sebelah kiri untuk melihat detail, atau buat lelang baru untuk memulai pengadaan.'}
              </p>
              {simulationRole === 'procurement' && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="mt-4 bg-[#d01f3c] hover:bg-[#bb1a35] text-white text-xs font-semibold px-4 py-2 rounded-lg border-0 cursor-pointer"
                >
                  + Buat Sesi Submit Penawaran
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {/* MODAL PENGATURAN GOOGLE DRIVE */}
      {isDriveAdmin && driveModalOpen && (
        <div
          onClick={() => setDriveModalOpen(false)}
          className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 no-print"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="drive-settings-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center">
              <h3 id="drive-settings-title" className="font-bold text-slate-900 m-0 text-base">
                Google Drive untuk Dokumen Penawaran
              </h3>
              <button
                type="button"
                aria-label="Tutup modal Drive"
                onClick={() => setDriveModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-base"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
            <div
              role="status"
              className={`flex items-center gap-2 text-xs p-2.5 rounded-lg ${
                driveReady ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'
              }`}
            >
              <i className={`bi ${driveReady ? 'bi-check-circle-fill' : 'bi-arrow-repeat'}`} aria-hidden="true" />
              <span>{driveNote}</span>
            </div>
            {Number(driveStatus?.pendingDocuments) > 0 && (
              <p className="m-0 text-xs text-slate-700">
                {driveStatus?.pendingDocuments} PDF sudah tersimpan di portal dan menunggu disalin ke Google Drive.
              </p>
            )}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-500 block">
                Redirect URI Google OAuth
              </span>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] text-sky-600 break-all font-mono">
                {driveStatus?.callbackUrl || new URL('/api/auctions/drive/callback', window.location.origin).href}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => window.location.assign('/api/auctions/drive/connect')}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {driveStatus?.authorized ? 'Hubungkan ulang' : 'Hubungkan Google Drive'}
              </button>
              <button
                type="button"
                disabled={driveBusy}
                onClick={testDriveUpload}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg border-0 cursor-pointer"
              >
                Uji unggah PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU DOKUMEN PDF PENAWARAN */}
      {previewBid && selectedAuction && (
        <div
          onClick={() => setPreviewBid(null)}
          className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 no-print"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <i className="bi bi-file-earmark-pdf-fill text-[#d01f3c] text-lg shrink-0" />
                <h3 className="font-bold text-slate-900 m-0 text-sm sm:text-base truncate">
                  {previewBid.file}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup pratinjau dokumen"
                onClick={() => setPreviewBid(null)}
                className="text-slate-400 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-base shrink-0"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Vendor</span>
                <span className="font-semibold text-slate-900 text-right">{previewBid.vendor}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pengadaan</span>
                <span className="text-slate-800 text-right">{selectedAuction.title}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Waktu Unggah</span>
                <span className="text-slate-800">{previewBid.time}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Harga Excl. PPN</span>
                  <span className="font-mono">{previewBid.excl}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{bidTaxLabel(previewBid)}</span>
                  <span className="font-mono">{previewBid.ppn}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-700 text-sm pt-1">
                  <span>Total Incl. PPN</span>
                  <span className="font-mono">{previewBid.incl}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewBid(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 bg-white cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => handleDownloadBidReceipt(previewBid)}
                className="px-4 py-2 text-xs font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer flex items-center gap-1.5"
              >
                <i className="bi bi-download" />
                Unduh Rincian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK RINGKASAN */}
      {printModalOpen && selectedAuction && (
        <dialog
          id="rfq-summary"
          ref={printDialog}
          aria-labelledby="rfq-summary-title"
          onCancel={(event) => { event.preventDefault(); setPrintModalOpen(false); }}
        >
          <header>
            <div>
              <p>Ringkasan Submit Penawaran</p>
              <h3 id="rfq-summary-title" title={selectedAuction.title}>
                <span>{selectedAuction.title}</span> <small>({selectedAuction.id})</small>
              </h3>
            </div>
            <button
              type="button"
              aria-label="Tutup ringkasan cetak"
              onClick={() => setPrintModalOpen(false)}
              className="rfq-summary-close no-print"
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>
          <iframe
            ref={printFrame} src={summaryPdfUrl} srcDoc={summaryPdfUrl ? undefined : summaryHtml}
            title="Pratinjau ringkasan cetak"
          />
          <footer className="no-print">
            <button type="button" onClick={() => setPrintModalOpen(false)} className="rfq-summary-button">
              Tutup
            </button>
            <button type="button" onClick={handleDownloadSummaryText} className="rfq-summary-button" aria-label="Unduh Ringkasan (.txt)">
              <i className="bi bi-download" aria-hidden="true" />
              <span>Unduh <span className="rfq-long">Ringkasan </span>(.txt)</span>
            </button>
            <button type="button" onClick={handlePrintNow} className="rfq-summary-button" aria-label="Cetak Sekarang">
              <i className="bi bi-printer" aria-hidden="true" />
              <span>Cetak<span className="rfq-long"> Sekarang</span></span>
            </button>
          </footer>
        </dialog>
      )}

      {/* MODAL SEND ALL ATTACHMENTS */}
      {sendAttachmentsOpen && selectedAuction && (
        <div
          onClick={() => setSendAttachmentsOpen(false)}
          className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 no-print"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSendAllAttachments}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 m-0 text-base">
                Unduh Semua Lampiran Penawaran
              </h3>
              <button
                type="button"
                aria-label="Tutup modal lampiran"
                onClick={() => setSendAttachmentsOpen(false)}
                className="text-slate-400 hover:text-slate-700 bg-transparent border-0 cursor-pointer text-base"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <p className="m-0 text-slate-500">
                PDF <strong>terbaru dari tiap vendor</strong> yang mengajukan penawaran. Klik nama
                file untuk mengunduh satu per satu, atau unduh semua sekaligus.
              </p>
              <div>
                <span className="block font-semibold mb-1">
                  Daftar PDF Terbaru ({latestAttachments.length} vendor)
                </span>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1.5 max-h-48 overflow-y-auto">
                  {latestAttachments.length === 0 ? (
                    <span className="text-slate-400">Belum ada dokumen penawaran.</span>
                  ) : (
                    latestAttachments.map((item) => (
                      <div key={item.documentUrl} className="flex items-center justify-between gap-2 text-slate-700">
                        <a
                          href={item.documentUrl}
                          download={item.filename}
                          onClick={downloadAttachment}
                          className="flex items-center gap-2 min-w-0 text-sky-600 hover:text-sky-800 hover:underline"
                        >
                          <i className="bi bi-file-earmark-pdf text-[#d01f3c] shrink-0" />
                          <span className="truncate">{item.filename}</span>
                        </a>
                        <span className="text-slate-400 shrink-0 ml-2 truncate max-w-[8rem]">{item.actor}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSendAttachmentsOpen(false)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 bg-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={latestAttachments.length === 0}
                className="px-4 py-2 text-xs font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer disabled:opacity-50"
              >
                Unduh Semua PDF
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TOAST NOTIFIKASI */}
      {toastMsg && (
        <div role="status" className="fixed bottom-5 right-5 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg z-50 no-print">
          {toastMsg}
        </div>
      )}

    </div>
  );
}
