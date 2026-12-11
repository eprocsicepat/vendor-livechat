import { useEffect, useRef, useState } from 'react';

type SavingRow = {
  itemCode: string | null;
  itemName: string | null;
  quantity: number | null;
  initialPrice: number | null;
  finalPrice: number | null;
  unitSaving: number | null;
  percentSaving: number | null;
  totalSaving: number | null;
  vendor: string;
};

type SavingGroup = {
  creator: string | null;
  reference: string;
  title: string;
  winnerVendor: string | null;
  totalSaving: number | null;
  percentSaving: number | null;
  rows: SavingRow[];
};
type Creator = { id: string; name: string };
type SummaryRow = { creatorId: string; creator: string; totalRfq: number; missingRfq: number; totalSaving: number | null };
type SavingResult = { groups: SavingGroup[]; hasMore: boolean; creatorOptions: Creator[]; summary: SummaryRow[] };
type LoadState = { path: string; result?: SavingResult; error?: string };

const headers = [
  'No.', 'No. item barang', 'Nama barang', 'Qty Order',
  'Harga awal', 'Harga akhir', 'Saving per unit', 'Saving (%)', 'Total saving', 'Nama vendor',
];
const pageSize = 10;
const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 10 });
const money = (value: number | null) => value == null ? '—' : currency.format(value);
const percentage = (value: number | null) => value == null ? '—' : percent.format(value) + '%';
const secondaryButton = 'rounded-md border border-[#ced4da] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#f8f9fa] disabled:opacity-50';
const itemCell = 'flex items-baseline justify-between gap-3 py-1 @min-[64rem]:table-cell @min-[64rem]:p-2';
const filterInput = 'min-w-0 rounded-md border border-[#ced4da] bg-white px-3 py-2 font-normal';
const excelType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function SavingSummary({ rows }: { rows: SummaryRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
      <table aria-label="Ringkasan saving per pembuat RFQ" className="w-full border-collapse text-left text-sm">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <th scope="col" className="w-12 p-2">No.</th>
            <th scope="col" className="p-2">Created By</th>
            <th scope="col" className="p-2 text-right">Total RFQ</th>
            <th scope="col" className="p-2 text-right" aria-sort="descending">Total Saving</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.creatorId} className="border-t border-slate-200">
              <td className="p-2">{index + 1}</td>
              <td className="p-2">{row.creator || '—'}</td>
              <td className="p-2 text-right tabular-nums">{row.totalRfq}</td>
              <td className="p-2 text-right tabular-nums">
                <strong>{row.totalSaving == null ? 'Belum dapat dihitung' : money(row.totalSaving)}</strong>
                {row.missingRfq > 0 && row.totalSaving != null && (
                  <span className="block text-xs text-slate-600">
                    Subtotal ({row.totalRfq - row.missingRfq} dari {row.totalRfq} RFQ)
                  </span>
                )}
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-slate-600">Tidak ada RFQ yang sesuai dengan filter.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function SavingCard({ group }: { group: SavingGroup }) {
  return (
    <article className="min-w-0 rounded-md border border-slate-200 bg-white p-3 sm:p-4">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-600">RFQ {group.reference}</div>
          <h2 className="my-1 text-lg font-bold leading-tight">{group.title}</h2>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            <span>Created by <strong className="text-slate-900">{group.creator || '—'}</strong></span>
            <span>Vendor rank 1 <strong className="text-slate-900">{group.winnerVendor || '—'}</strong></span>
          </div>
        </div>
        <div className="text-sm sm:text-right">
          <div className="text-xs font-semibold text-slate-600">Total saving rank 1</div>
          <strong className="tabular-nums">{group.totalSaving == null ? 'Belum dapat dihitung' : money(group.totalSaving)}</strong>
          {group.percentSaving != null && (
            <span className="ml-2 tabular-nums text-slate-600">({percentage(group.percentSaving)})</span>
          )}
        </div>
      </header>
      <div className="@container">
        <table aria-label={'Rincian saving RFQ ' + group.reference}
          className="block w-full border-collapse text-left text-sm @min-[64rem]:table">
          <thead className="hidden @min-[64rem]:table-header-group">
            <tr className="bg-slate-50 text-slate-600">
              {headers.map((label, index) => (
                <th key={label} scope="col" className={'p-2 align-bottom ' + (index >= 3 && index <= 8 ? 'text-right' : '')}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="block @min-[64rem]:table-row-group">
            {group.rows.map((row, index) => {
              const values = [
                index + 1, row.itemCode || '—', row.itemName || '—',
                row.quantity == null ? '—' : quantityFormat.format(row.quantity), money(row.initialPrice),
                money(row.finalPrice), money(row.unitSaving), percentage(row.percentSaving), money(row.totalSaving), row.vendor,
              ];
              return (
                <tr key={index} className="block border-t border-slate-200 py-2 align-top @min-[64rem]:table-row">
                  {values.map((value, i) => (
                    <td key={headers[i]} className={itemCell + (i >= 3 && i <= 8 ? ' text-right tabular-nums' : '')}>
                      <span className="shrink-0 text-slate-600 @min-[64rem]:hidden">{headers[i]}</span>
                      <span className={i >= 3 && i <= 8 ? 'whitespace-nowrap' : '[overflow-wrap:anywhere]'}>{value}</span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </article>
  );
}

export default function SavingPage() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [rankOne, setRankOne] = useState(false);
  const [creatorIds, setCreatorIds] = useState<string[]>([]);
  const [creators, setCreators] = useState<Creator[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState>({ path: '' });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportRequest = useRef<AbortController | null>(null);
  useEffect(() => () => exportRequest.current?.abort(), []);

  const searchText = search.trim();
  useEffect(() => {
    if (searchText === query) return;
    const timer = window.setTimeout(() => {
      setQuery(searchText);
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText, query]);

  const filters = new URLSearchParams();
  if (rankOne) filters.set('rank1', '1');
  for (const id of creatorIds) filters.append('creatorId', id);
  if (from) filters.set('from', from);
  if (to) filters.set('to', to);
  const params = new URLSearchParams(filters);
  params.set('grouped', '1');
  params.set('limit', String(pageSize));
  params.set('offset', String(offset));
  if (query) params.set('q', query);
  const invalidPeriod = Boolean(from && to && from > to);
  const path = '/api/auctions/saving?' + params;
  useEffect(() => {
    if (invalidPeriod) return;
    const controller = new AbortController();
    setLoad({ path });
    async function fetchPage() {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) {
          throw new Error(response.status === 403 ? 'Anda tidak memiliki akses ke laporan Saving.' : 'Data Saving gagal dimuat.');
        }
        const result: SavingResult = await response.json();
        if (!controller.signal.aborted) {
          setCreators(result.creatorOptions);
          setLoad({ path, result });
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoad({ path, error: error instanceof Error ? error.message : 'Data Saving gagal dimuat.' });
      }
    }
    void fetchPage();
    return () => controller.abort();
  }, [path, attempt, invalidPeriod]);

  const { result, error } = load.path === path && searchText === query ? load : {};

  async function exportExcel() {
    if (exportRequest.current || invalidPeriod) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportError('');
    try {
      const exportParams = new URLSearchParams(filters);
      if (searchText) exportParams.set('q', searchText);
      const response = await fetch('/api/auctions/saving/export?' + exportParams, {
        signal: controller.signal, cache: 'no-store',
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (!controller.signal.aborted) setExportError(body?.error || 'File Excel gagal diunduh. Coba lagi.');
        return;
      }
      if (response.headers.get('Content-Type')?.split(';')[0] !== excelType) {
        throw new Error('Unexpected file type');
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const filename = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+\.xlsx)"?/i)?.[1];
      link.download = filename || 'Saving.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      if (!controller.signal.aborted) setExportError('File Excel gagal diunduh. Coba lagi.');
    } finally {
      exportRequest.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  return (
    <section className="min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="saving-title">
      <h1 id="saving-title" className="sr-only">Saving</h1>
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-[#dee2e6] bg-white p-4">
        <label className="grid w-full gap-1 text-sm font-semibold sm:min-w-64 sm:flex-1">
          Cari
          <input type="search" value={search} placeholder="Pembuat, nomor RFQ, pengadaan, barang, atau vendor" maxLength={100}
            onChange={event => setSearch(event.target.value)}
            className={filterInput} />
        </label>
        <fieldset className="m-0 min-w-0 border-0 p-0 text-sm">
          <legend className="mb-1 font-semibold">Created By</legend>
          <details className="relative" onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}>
            <summary className={filterInput + ' min-w-40 cursor-pointer'} aria-label={'Created By: ' + (creatorIds.length ? creatorIds.length + ' dipilih' : 'Semua pembuat')}>
              {creatorIds.length === 0 ? 'Semua pembuat' : creatorIds.length + ' dipilih'}
            </summary>
            <div className="absolute left-0 z-10 mt-1 max-h-60 w-max max-w-[min(19rem,80vw)] overflow-y-auto rounded-md border border-slate-200 bg-white p-2 shadow-md">
              {creators.map(creator => (
                <label key={creator.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                  <input type="checkbox" checked={creatorIds.includes(creator.id)} className="accent-[#d01f3c]"
                    onChange={event => {
                      const checked = event.target.checked;
                      setCreatorIds(ids => checked ? [...ids, creator.id] : ids.filter(id => id !== creator.id));
                      setQuery(searchText);
                      setOffset(0);
                    }} />
                  {creator.name || '—'}
                </label>
              ))}
              {!creators.length && <span className="px-2 text-slate-600">{load.result ? 'Tidak ada pembuat RFQ.' : 'Daftar pembuat belum tersedia.'}</span>}
            </div>
          </details>
        </fieldset>
        <fieldset className="m-0 flex min-w-0 flex-wrap gap-x-3 gap-y-1 border-0 p-0 text-sm">
          <legend className="font-semibold">Periode pembuatan RFQ (WIB)</legend>
          <label className="grid gap-1">Dari
            <input type="date" value={from} max={to || undefined} aria-invalid={invalidPeriod} className={filterInput}
              onChange={event => { setFrom(event.target.value); setQuery(searchText); setOffset(0); }} />
          </label>
          <label className="grid gap-1">Sampai
            <input type="date" value={to} min={from || undefined} aria-invalid={invalidPeriod} className={filterInput}
              onChange={event => { setTo(event.target.value); setQuery(searchText); setOffset(0); }} />
          </label>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={rankOne} className="accent-[#d01f3c]" onChange={event => {
              setRankOne(event.target.checked);
              setQuery(searchText);
              setOffset(0);
            }} />
            Hanya rank 1
          </label>
          <button type="button" className={secondaryButton} onClick={() => {
            setSearch('');
            setQuery('');
            setRankOne(false);
            setCreatorIds([]);
            setFrom('');
            setTo('');
            setOffset(0);
          }}>Reset filter</button>
          <button type="button" className={secondaryButton} disabled={exporting || invalidPeriod || result?.summary.length === 0}
            aria-busy={exporting} onClick={exportExcel}>
            {exporting ? 'Menyiapkan Excel…' : 'Export Excel'}
          </button>
        </div>
      </div>
      {exportError && <p role="alert" className="text-sm text-[#842029]">{exportError}</p>}
      {invalidPeriod ? <p role="alert" className="text-sm text-[#842029]">Tanggal akhir harus sama dengan atau setelah tanggal awal.</p> : error ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-[#842029]">
          {error}
          <button className={secondaryButton} onClick={() => setAttempt(attempt + 1)}>Coba lagi</button>
        </div>
      ) : !result ? (
        <p role="status">Memuat data Saving…</p>
      ) : (
        <section aria-label="Daftar saving per RFQ" className="space-y-3">
          <SavingSummary rows={result.summary} />
          {result.groups.map(group => <SavingCard key={group.reference} group={group} />)}
          {(offset > 0 || result.hasMore) && (
            <nav className="flex flex-wrap items-center justify-end gap-3 border-t border-[#dee2e6] p-3 text-sm" aria-label="Halaman Saving">
              <span>Halaman {Math.floor(offset / pageSize) + 1}</span>
              <button className={secondaryButton} disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Sebelumnya</button>
              <button className={secondaryButton} disabled={!result.hasMore} onClick={() => setOffset(offset + pageSize)}>Berikutnya</button>
            </nav>
          )}
        </section>
      )}
    </section>
  );
}
