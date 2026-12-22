export type Meta={version:string;next_cursor?:string|null;canCheckRevision?:boolean};
const messages:Record<string,string>={
  SNAPSHOT_UNPUBLISHED:'Data SAP menunggu konfirmasi cakupan ekspor.',
  SUPPLIER_UNASSIGNED:'Kode supplier SAP akun ini belum diisi oleh Superadmin.',
  INVALID_DATE_RANGE:'Periksa rentang tanggal.', STALE_CURSOR:'Data telah diperbarui. Buka kembali rincian PO.',
  SESSION_REQUIRED:'Sesi telah berakhir. Silakan masuk kembali.',
  SESSION_CHANGED:'Akun aktif sudah berubah. Muat ulang halaman untuk melanjutkan.',
  FORBIDDEN:'Akses ke data PO tidak tersedia untuk akun ini.'
};
export class DashboardError extends Error {
  constructor(readonly status:number,readonly code:string) {
    super(messages[code]||'Data PO gagal dimuat.');
  }
}
export async function reoRequest<T>(path:string,viewer:string,signal:AbortSignal,sla?:'summary'|'rows'):Promise<{data:T;meta:Meta}>{
  const response=await fetch('/api/procurement/'+path,{
    signal,headers:{'X-PO-Viewer':viewer,...(sla?{'X-Portal-SLA':sla}:{})},cache:'no-store',credentials:'same-origin'
  });
  const payload=await response.json().catch(()=>null);
  if(!response.ok || !payload?.meta)throw new DashboardError(response.status,payload?.error||'INVALID_RESPONSE');
  return payload;
}
export const qty=(milli:number|null|undefined)=>milli==null?'—':(milli/1000).toLocaleString('id-ID',{maximumFractionDigits:3});
export const button='rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50';
