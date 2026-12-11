import { useEffect, useState } from 'react';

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
type SavingResult = { groups: SavingGroup[]; hasMore: boolean };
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
          <strong className="tabular-nums">{money(group.totalSaving)}</strong>
          <span className="ml-2 tabular-nums text-slate-600">({percentage(group.percentSaving)})</span>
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
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState>({ path: '' });

  const searchText = search.trim();
  useEffect(() => {
    if (searchText === query) return;
    const timer = window.setTimeout(() => {
      setQuery(searchText);
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText, query]);

  const params = new URLSearchParams({ grouped: '1', limit: String(pageSize), offset: String(offset) });
  if (query) params.set('q', query);
  if (rankOne) params.set('rank1', '1');
  const path = '/api/auctions/saving?' + params;
  useEffect(() => {
    const controller = new AbortController();
    setLoad({ path });
    async function fetchPage() {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) {
          throw new Error(response.status === 403 ? 'Anda tidak memiliki akses ke laporan Saving.' : 'Data Saving gagal dimuat.');
        }
        const result: SavingResult = await response.json();
        if (!controller.signal.aborted) setLoad({ path, result });
      } catch (error) {
        if (!controller.signal.aborted) setLoad({ path, error: error instanceof Error ? error.message : 'Data Saving gagal dimuat.' });
      }
    }
    void fetchPage();
    return () => controller.abort();
  }, [path, attempt]);

  const { result, error } = load.path === path && searchText === query ? load : {};

  return (
    <section className="min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="saving-title">
      <header>
        <h1 id="saving-title" className="m-0 text-2xl font-bold text-[#212529]">Saving</h1>
        <p className="mb-0 mt-1 text-sm text-[#495057]">
          Harga awal dan akhir berasal dari bid pertama dan terakhir vendor untuk barang pada RFQ yang sama.
          Nilai dalam rupiah sebelum PPN. Total saving adalah selisih harga satuan dikali jumlah barang.
        </p>
      </header>
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-[#dee2e6] bg-white p-4">
        <label className="grid w-full gap-1 text-sm font-semibold sm:w-[28rem]">
          Cari
          <input type="search" value={search} placeholder="Pembuat, nomor RFQ, pengadaan, barang, atau vendor" maxLength={100}
            onChange={event => setSearch(event.target.value)}
            className="min-w-0 rounded-md border border-[#ced4da] bg-white px-3 py-2 font-normal" />
        </label>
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
            setOffset(0);
          }}>Reset filter</button>
        </div>
      </div>
      {error ? (
        <div role="alert" className="flex items-center gap-3 text-sm text-[#842029]">
          {error}
          <button className={secondaryButton} onClick={() => setAttempt(attempt + 1)}>Coba lagi</button>
        </div>
      ) : !result ? (
        <p role="status">Memuat data Saving…</p>
      ) : (
        <section aria-label="Daftar saving per RFQ" className="space-y-3">
          {result.groups.map(group => <SavingCard key={group.reference} group={group} />)}
          {result.groups.length === 0 && <p role="status" className="py-4 text-sm">Tidak ada data Saving untuk filter ini.</p>}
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
