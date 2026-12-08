export type Meta={version:string;next_cursor?:string|null};
const messages:Record<string,string>={
  SNAPSHOT_UNPUBLISHED:'Data SAP menunggu konfirmasi cakupan ekspor.',
  SUPPLIER_UNASSIGNED:'Kode supplier SAP akun ini belum diisi oleh Superadmin.',
  INVALID_DATE_RANGE:'Periksa rentang tanggal.', STALE_CURSOR:'Data telah diperbarui. Buka kembali rincian PO.',
  SESSION_REQUIRED:'Sesi telah berakhir. Silakan masuk kembali.'
};
export async function reoRequest<T>(path:string,options:RequestInit={}):Promise<{data:T;meta:Meta}>{
  const response=await fetch('/api/procurement/'+path,{...options,cache:'no-store',credentials:'same-origin'});
  const payload=await response.json();
  if(!response.ok)throw Error(messages[payload.error]||'Data PO gagal dimuat.');
  return payload;
}
export const qty=(milli:number|null|undefined)=>milli==null?'—':(milli/1000).toLocaleString('id-ID',{maximumFractionDigits:3});
export const button='rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50';
