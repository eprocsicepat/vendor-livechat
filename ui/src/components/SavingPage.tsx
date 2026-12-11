import { useEffect, useState } from 'react';

type SavingRow = {
  creator: string | null;
  reference: string;
  title: string;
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

type SavingResult = { rows: SavingRow[]; hasMore: boolean };
type LoadState = { path: string; result?: SavingResult; error?: string };

const headers = [
  'No.', 'Created by', 'Nomor RFQ', 'Nama pengadaan', 'No. item barang', 'Nama barang', 'Qty Order',
  'Harga awal', 'Harga akhir', 'Saving per unit', 'Saving (%)', 'Total saving', 'Nama vendor',
];
const pageSize = 50;
const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 10 });
const money = (value: number | null) => value == null ? '—' : currency.format(value);
const secondaryButton = 'rounded-md border border-[#ced4da] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#f8f9fa] disabled:opacity-50';
const cell = 'px-3 py-2.5 align-top';
const numericCell = cell + ' text-right whitespace-nowrap tabular-nums';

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

  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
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
        <div className="overflow-hidden rounded-lg border border-[#dee2e6] bg-white">
          <div className="overflow-x-auto" role="region" aria-label="Tabel Saving" tabIndex={0}>
            <table className="w-full min-w-[78rem] border-collapse text-left text-sm text-[#212529]">
              <thead className="border-b border-[#dee2e6] bg-[#f8f9fa]">
                <tr>{headers.map((label, index) => (
                  <th key={label} scope="col" className={index >= 6 && index <= 11 ? numericCell : cell}>{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {result.rows.map((row, index) => (
                  <tr key={offset + index} className="border-b border-[#e9ecef] last:border-0">
                    <td className={cell}>{offset + index + 1}</td>
                    <td className={cell}>{row.creator || '—'}</td>
                    <td className={cell + ' whitespace-nowrap'}>{row.reference}</td>
                    <td className={cell}>{row.title}</td>
                    <td className={cell}>{row.itemCode || '—'}</td>
                    <td className={cell}>{row.itemName || '—'}</td>
                    <td className={numericCell}>{row.quantity == null ? '—' : quantityFormat.format(row.quantity)}</td>
                    <td className={numericCell}>{money(row.initialPrice)}</td>
                    <td className={numericCell}>{money(row.finalPrice)}</td>
                    <td className={numericCell}>{money(row.unitSaving)}</td>
                    <td className={numericCell}>{row.percentSaving == null ? '—' : percent.format(row.percentSaving) + '%'}</td>
                    <td className={numericCell + ' font-semibold'}>{money(row.totalSaving)}</td>
                    <td className={cell}>{row.vendor}</td>
                  </tr>
                ))}
                {result.rows.length === 0 && (
                  <tr><td colSpan={headers.length} className="p-6 text-center text-[#6c757d]">Tidak ada data Saving untuk filter ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {(offset > 0 || result.hasMore) && (
            <nav className="flex flex-wrap items-center justify-end gap-3 border-t border-[#dee2e6] p-3 text-sm" aria-label="Halaman Saving">
              <span>Halaman {Math.floor(offset / pageSize) + 1}</span>
              <button className={secondaryButton} disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Sebelumnya</button>
              <button className={secondaryButton} disabled={!result.hasMore} onClick={() => setOffset(offset + pageSize)}>Berikutnya</button>
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
