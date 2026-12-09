import { useEffect, useRef, useState, type ComponentProps } from 'react';
import DashboardPage from './DashboardPage';
import BarangPage from './BarangPage';
import AlamatPage from './AlamatPage';
import VendorPage from './VendorPage';
import type { MasterAddress, MasterItem } from '../types/chat';
import type { VendorDirectoryEntry, VendorLogEntry } from '../data/vendorDirectory';

type RecordValue = MasterItem | MasterAddress | VendorDirectoryEntry;
type Change = { actor: string; action: string; changed_at: number };

async function loadVendorLogs(id: string, signal: AbortSignal): Promise<VendorLogEntry[]> {
  const response = await fetch('/api/catalog/vendor?historyFor=' + encodeURIComponent(id), { signal });
  if (!response.ok) throw new Error('Riwayat vendor gagal dimuat.');
  const { logs } = await response.json() as { logs: Change[] };
  return logs.map(row => ({ actor: row.actor, action: row.action, time: new Date(row.changed_at).toLocaleString('id-ID') }));
}

export default function Catalog({ kind, common }: {
  kind: 'vendor' | 'barang' | 'alamat'; common: ComponentProps<typeof DashboardPage>
}) {
  const [records, setRecords] = useState<RecordValue[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const ready = useRef(false);
  const path = '/api/catalog/' + kind;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(path + '?history=0', { signal: controller.signal });
        if (!response.ok) throw new Error('Daftar gagal dimuat.');
        const data = await response.json();
        if (!controller.signal.aborted) {
          setRecords(data.records);
          ready.current = true;
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(String(e));
      }
    }
    void load();
    return () => controller.abort();
  }, [path]);

  async function save(record: RecordValue, create: boolean, action?: string) {
    if (pending.current) return false;
    if (!ready.current) { setError('Tunggu sampai daftar berhasil dimuat.'); return false; }
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ record, create, action }) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Perubahan gagal disimpan.');
      }
      setRecords(previous => create ? [...previous, record] : previous.map(row => row.id === record.id ? record : row));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Perubahan gagal disimpan.');
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  async function importItems(items: MasterItem[]) {
    if (!ready.current) throw new Error('Tunggu sampai daftar barang berhasil dimuat.');
    if (pending.current) throw new Error('Tunggu sampai penyimpanan sebelumnya selesai.');
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/catalog/barang/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: items }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true) {
        throw new Error(data?.error || 'Impor gagal dikonfirmasi. Muat ulang daftar sebelum mencoba kembali.');
      }
      setRecords(previous => [...previous, ...items.map(item => ({...item, itemName:item.itemName.toUpperCase()}))]);
    } catch (e) {
      if (e instanceof TypeError) throw new Error('Koneksi terputus. Muat ulang daftar untuk memeriksa hasil impor.');
      throw e;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  async function toggle(id: string) {
    const row = records.find(r => r.id === id);
    if (!row || !('status' in row)) return false;
    return save({ ...row, status: row.status === 'Active' ? 'Inactive' : 'Active' }, false);
  }
  async function updateVendor(id: string, patch: Partial<VendorDirectoryEntry>, action?: string) {
    const row = records.find(r => r.id === id);
    if (!row || !('companyName' in row)) return false;
    return save({ ...row, ...patch }, false, action);
  }
  return <>
    {error && <p role="alert" className="fixed top-3 right-3 z-[100] bg-white p-3 text-red-800 shadow">{error}</p>}
    {kind === 'barang' ? <BarangPage {...common} saving={saving} items={records as MasterItem[]} onSaveItem={save} onImportItems={importItems} onToggleItemStatus={toggle}/> :
     kind === 'alamat' ? <AlamatPage {...common} saving={saving} addresses={records as MasterAddress[]} onSaveAddress={save} onToggleAddressStatus={toggle}/> :
     <VendorPage {...common} saving={saving} directoryEntries={records as VendorDirectoryEntry[]} loadVendorLogs={loadVendorLogs}
       onAddDirectoryEntry={row => save(row, true, 'Tambah vendor')} onUpdateDirectoryEntry={updateVendor}
       onOpenLiveChatWithVendor={id => { location.hash = '/live-chat?vendor=' + encodeURIComponent(id); }}/>}
  </>;
}
