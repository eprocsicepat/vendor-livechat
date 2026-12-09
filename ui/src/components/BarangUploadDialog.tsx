import { useEffect, useMemo, useRef, useState } from 'react';
import type { MasterItem } from '../types/chat';
import {
  BARANG_CSV_TEMPLATE,
  MAX_BARANG_CSV_BYTES,
  MAX_BARANG_IMPORT_ROWS,
  parseBarangCsv,
} from '../utils/barangCsv';

interface Props {
  items: MasterItem[];
  onImport: (items: MasterItem[]) => Promise<void>;
  onImported: (count: number) => void;
  onClose: () => void;
}

const templateUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(BARANG_CSV_TEMPLATE)}`;

export default function BarangUploadDialog({ items, onImport, onImported, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const preview = useMemo(() => csv === null ? null : parseBarangCsv(csv, items), [csv, items]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function selectFile(file?: File) {
    setCsv(null);
    setError('');
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      setError('Pilih file berformat CSV (.csv).');
      return;
    }
    if (file.size > MAX_BARANG_CSV_BYTES) {
      setError('Ukuran file melebihi 1 MB.');
      return;
    }
    setReading(true);
    try {
      const bytes = await file.arrayBuffer();
      setCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      setError('File gagal dibaca. Simpan sebagai CSV UTF-8, lalu pilih kembali.');
    } finally {
      setReading(false);
    }
  }

  async function importItems() {
    if (saving || !preview?.items.length || preview.errors.length) return;
    setSaving(true);
    setError('');
    try {
      await onImport(preview.items);
      onImported(preview.items.length);
      dialog.current?.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impor gagal. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="barang-upload-title"
      onCancel={(event) => { if (saving) event.preventDefault(); }}
      onClose={onClose}
      className="m-auto w-[calc(100%_-_2rem)] max-w-lg max-h-[90dvh] overflow-auto bg-white text-slate-700 rounded-xl border border-slate-200 p-0 shadow-xl backdrop:bg-black/50"
    >
      <header className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
        <h2 id="barang-upload-title" className="m-0 text-base font-bold text-slate-900">Bulk Upload Barang</h2>
        <button type="button" aria-label="Tutup dialog" disabled={saving} onClick={() => dialog.current?.close()}
          className="w-8 h-8 rounded-lg bg-transparent hover:bg-slate-100 text-slate-500 cursor-pointer">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </header>
      <div className="p-5 space-y-4 text-sm">
        <div>
          <p className="m-0 mb-2">Isi satu baris untuk setiap barang baru. Kolom <strong>Item Code</strong> dan <strong>Item Name</strong> wajib diisi.</p>
          <a href={templateUrl} download="template-bulk-upload-barang.csv"
            className="inline-flex items-center gap-1.5 font-semibold text-[#a91d32] hover:underline">
            <i className="bi bi-download" aria-hidden="true" /> Unduh template CSV
          </a>
        </div>
        <div>
          <label htmlFor="barang-upload-file" className="block mb-1 font-semibold">File CSV</label>
          <input id="barang-upload-file" type="file" accept=".csv,text/csv" aria-describedby="barang-upload-limit"
            disabled={reading || saving} onChange={(event) => void selectFile(event.target.files?.[0])}
            className="block w-full rounded-md border border-slate-200 p-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:font-semibold file:text-slate-700"/>
          <p id="barang-upload-limit" className="mt-1 mb-0 text-xs text-slate-500">CSV UTF-8, maksimal {MAX_BARANG_IMPORT_ROWS} barang dan 1 MB per file.</p>
        </div>
        {reading && <p role="status">Membaca file…</p>}
        {preview && preview.errors.length > 0 && (
          <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">
            <p className="m-0 font-semibold">Perbaiki file, lalu pilih kembali.</p>
            <ul className="mt-1 mb-0 max-h-40 overflow-auto list-disc pl-4">
              {preview.errors.map((message, index) => <li key={index}>{message}</li>)}
            </ul>
          </div>
        )}
        {preview && preview.items.length > 0 && (
          <div>
            <p role="status" className="mb-1 mt-0 font-semibold">{preview.items.length} barang siap diimpor</p>
            <div className="max-h-40 overflow-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr><th className="px-3 py-2">Item Code</th><th className="px-3 py-2">Item Name</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.items.map((item) => (
                    <tr key={item.itemCode}>
                      <td className="px-3 py-1.5 break-all font-mono">{item.itemCode}</td>
                      <td className="px-3 py-1.5 break-words">{item.itemName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {error && <p role="alert" className="m-0 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
      </div>
      <footer className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 text-xs font-semibold">
        <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
          className="rounded-md border border-slate-200 bg-white px-4 py-2 cursor-pointer hover:bg-slate-50">Batal</button>
        <button type="button" disabled={saving || reading || !preview?.items.length}
          onClick={importItems}
          className="rounded-md bg-[#a91d32] px-4 py-2 text-white cursor-pointer hover:bg-[#8f182a] disabled:opacity-50 disabled:cursor-not-allowed">
          {saving ? 'Mengimpor…' : 'Impor Barang'}
        </button>
      </footer>
    </dialog>
  );
}
