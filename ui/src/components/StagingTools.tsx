import {useState, type FormEvent} from 'react';
import DashboardPet from './DashboardPet';

export default function StagingTools({setup,needsSetup}:{setup:boolean;needsSetup:boolean}) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy || !needsSetup)return;
    const form=e.currentTarget;
    const data=new FormData(form);
    if(data.get('password')!==data.get('confirm')){setError('Kedua password harus sama.');return;}
    data.delete('confirm');
    setBusy(true);
    setError('');
    try{
      const result=await fetch('/api/setup',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(Object.fromEntries(data)),cache:'no-store'});
      if(!result.ok){setError((await result.json()).error || 'Setup gagal.');return;}
      form.reset();
      location.replace('/#/dashboard');
      location.reload();
    }catch{setError('Koneksi terputus. Periksa kembali status akun sebelum mencoba lagi.');}
    finally{setBusy(false);}
  }
  const field='mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
  return <main className="min-h-dvh bg-slate-100 p-5 sm:p-12 text-slate-900">
    <div className="mx-auto max-w-2xl">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <a className="font-semibold text-[#ac1836]" href="#/">← Portal staging</a>
        <span className="rounded-md bg-amber-100 px-3 py-1 text-xs font-bold tracking-wider text-amber-900">STAGING · SICEPAT</span>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-9 shadow-sm">
      {setup ? <>
        <h1 className="text-2xl font-bold">Admin pertama staging</h1>
        {needsSetup ? <form className="mt-4 grid gap-4" onSubmit={submit} autoComplete="off">
          <p>Gunakan kunci setup yang Anda simpan di Cloudflare untuk Worker staging ini. Buat akun uji khusus, terpisah dari akun kerja.</p>
          <label>Kunci setup staging<input type="password" required name="secret" autoComplete="off" className={field}/></label>
          <label>Nama admin uji<input required name="name" minLength={3} maxLength={100} className={field}/></label>
          <label>Username<input required name="username" minLength={3} maxLength={30} autoCapitalize="none" className={field}/></label>
          <label>Password baru (minimal 12 karakter)<input required name="password" type="password" minLength={12} autoComplete="new-password" className={field}/></label>
          <label>Ulangi password<input required name="confirm" type="password" minLength={12} autoComplete="new-password" className={field}/></label>
          {error&&<p role="alert" className="text-red-800">{error}</p>}
          <button disabled={busy} className="rounded-lg bg-[#ac1836] py-3 font-semibold text-white">{busy?'Memproses…':'Buat admin staging'}</button>
        </form> : <p className="mt-4">Setup sudah selesai. <a className="underline" href="#/login">Masuk ke portal</a></p>}
      </> : <>
        <p className="text-sm font-semibold tracking-widest text-[#ac1836]">V13.1.9 · MODE TAMU</p>
        <h1 className="mt-2 text-3xl font-bold">Kenalan dengan Si Gesit</h1>
        <p className="my-4 leading-relaxed text-slate-600">Ketuk Si Gesit untuk melihat reaksinya. Tahan sebentar lalu lepas untuk memilih topik, atau geser untuk memindahkannya.</p>
        <div className="flex flex-wrap items-center gap-4">
          <DashboardPet guest busy={false}/>
          <a className="font-semibold text-[#ac1836]" href="#/dashboard">Buka dashboard →</a>
        </div>
        <p className="mt-6 border-t border-slate-200 pt-4 text-sm text-slate-500">Halaman ini hanya untuk mencoba maskot. Dialog Vendor dan Procurement mengikuti akun yang masuk di dashboard staging.</p>
      </>}
      </section>
    </div>
  </main>;
}
