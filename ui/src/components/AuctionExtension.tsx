import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ReverseAuction } from '../types/chat';

type Props = {
  auction: ReverseAuction;
  extend: (ids: string[], deadline: number) => Promise<void>;
  onClose: () => void;
};

export default function AuctionExtension({ auction, extend, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [until, setUntil] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const invited = auction.vendors.flatMap(v => v.id && v.active !== false && v.canNegotiate ? [{ id: v.id, name: v.name }] : []);
  const chosen = invited.filter(v => selected.includes(v.id));
  const query = search.trim().toLowerCase();
  const visible = review ? chosen : invited.filter(v => v.name.toLowerCase().includes(query));
  const stale = chosen.length !== selected.length;
  const deadline = Date.parse(until + '+07:00');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !chosen.length || stale) return;
    if (!Number.isFinite(deadline) || deadline <= Date.now()) {
      setError('Pilih batas waktu yang akan datang dalam WIB.');
      setReview(false);
      return;
    }
    setError('');
    if (!review) {
      setReview(true);
      return;
    }
    setBusy(true);
    try {
      await extend(selected, deadline);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      setReview(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="extend-title" onCancel={e => busy ? e.preventDefault() : onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] rounded-xl bg-white p-0 text-sm text-slate-900 shadow-xl backdrop:bg-black/40">
      <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
        <div>
          <h3 id="extend-title" className="text-base font-bold">{review ? 'Konfirmasi perpanjangan' : 'Perpanjang RFQ'}</h3>
          <p className="mt-1 break-words text-slate-600">{auction.id} · {auction.title}</p>
        </div>
        {review ? (
          <p>Hanya {chosen.length} vendor berikut yang dapat mengirim harga nego satu kali hingga{' '}
            <strong>{new Date(deadline).toLocaleString('id-ID', {
              timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
            })} WIB</strong>.
          </p>
        ) : (
          <>
            <p>Perpanjangan Terbatas memberi kesempatan nego satu kali per RFQ kepada vendor terpilih yang sudah mengirim 1 atau 2 penawaran. Membuka ulang sesi tidak menambah jatah.</p>
            <label className="block font-semibold">
              Batas waktu baru (WIB)
              <input type="datetime-local" required value={until} onChange={e => { setUntil(e.target.value); setError(''); }}
                className="mt-1 block w-full min-w-0 rounded border border-slate-300 bg-white px-3 py-2 font-normal" />
            </label>
            <label className="block font-semibold">
              Undang vendor untuk nego <span className="font-normal text-slate-600">({chosen.length} dipilih)</span>
              <input type="search" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Cari nama vendor atau PIC" className="mt-1 block w-full rounded border border-slate-300 px-3 py-2 font-normal" />
            </label>
          </>
        )}
        <ul key={review ? 'review' : 'pick'} className="max-h-[32dvh] list-none divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 p-0">
          {visible.map(v => (
            <li key={v.id} className="break-words">
              {review ? <div className="px-3 py-2">{v.name}</div> : (
                <label className="flex cursor-pointer items-center gap-3 px-3 py-3 hover:bg-slate-50">
                  <input type="checkbox" checked={selected.includes(v.id)} className="shrink-0 accent-[#d01f3c]"
                    onChange={e => setSelected(e.target.checked ? [...selected, v.id] : selected.filter(id => id !== v.id))} />
                  <span className="min-w-0">{v.name}</span>
                </label>
              )}
            </li>
          ))}
          {!visible.length && <li className="p-3 text-slate-600">{invited.length ? 'Vendor tidak ditemukan.' : 'Tidak ada vendor aktif yang memenuhi syarat nego.'}</li>}
        </ul>
        {stale && <p role="alert">Undangan berubah. <button type="button" className="underline" onClick={() => {
          setSelected(chosen.map(v => v.id));
          setReview(false);
        }}>Periksa kembali pilihan</button></p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => review ? setReview(false) : onClose()}
            className="rounded border border-slate-300 px-4 py-2">{review ? 'Kembali' : 'Batal'}</button>
          <button type="submit" disabled={busy || stale || !chosen.length || !until}
            className="rounded bg-[#d01f3c] px-4 py-2 font-semibold text-white disabled:opacity-50">
            {busy ? 'Memproses…' : review ? 'Perpanjang sekarang' : 'Lanjutkan'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
