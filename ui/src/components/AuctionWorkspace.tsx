import { useEffect, useRef, useState } from 'react';

type Status = 'draft'|'live'|'paused'|'closed'|'cancelled';
type Auction = { id: string; reference: string; title: string; deadline: number; status: Status; bid_count: number; vendor_count: number; my_acknowledged_at?: number | null };
type Destination = { selected: string } | { create: string } | { settings: string };
const badges: Record<Status, [number,string,string]> = {
  live:[0,'LIVE','bg-emerald-100 text-emerald-700'],
  paused:[1,'JEDA','bg-amber-100 text-amber-700'],
  draft:[2,'DRAF','bg-slate-200 text-slate-700'],
  closed:[3,'Ditutup','bg-slate-100 text-slate-600'],
  cancelled:[4,'DIBATALKAN','bg-rose-100 text-rose-700'],
};
const filters = {
  'Semua': (_row:Auction)=>true,
  'Live': (row:Auction)=>row.status==='live'||row.status==='paused',
  'Draf': (row:Auction)=>row.status==='draft',
  'Ditutup': (row:Auction)=>row.status==='closed'||row.status==='cancelled',
  'Di Ikuti': (row:Auction)=>Boolean(row.my_acknowledged_at)||row.bid_count>0,
};
type Filter=keyof typeof filters;
const deadlineFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

function deadlineText(row:Auction) {
  if(row.status==='closed')return 'Selesai · Submit Penawaran ditutup';
  if(row.status==='cancelled')return 'Dibatalkan · Oleh Procurement';
  return 'Batas: '+deadlineFormat.format(row.deadline)+' WIB';
}
function timeLeft(deadline:number,now:number) {
  const remaining=Math.max(0, Math.ceil((deadline-now)/1000));
  return [Math.floor(remaining/3600), Math.floor(remaining/60)%60, remaining%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export default function AuctionWorkspace({ staff, admin = false }: { staff: boolean; admin?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [rows, setRows] = useState<Auction[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('Semua');
  const clockOffset=useRef(0);
  const [now,setNow]=useState(Date.now);
  const [room, setRoom] = useState<Destination | null>(() => {
    const query = new URLSearchParams(location.search);
    const selected = query.get('selected');
    if (query.has('create') && staff) return { create: '1' };
    if (query.get('settings') === 'drive' && admin) return { settings: 'drive' };
    return selected ? { selected } : null;
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const hasLive=rows.some(row=>row.status==='live');

  useEffect(()=>{
    if(!hasLive)return;
    const tick=()=>{if(!document.hidden)setNow(Date.now()+clockOffset.current);};
    tick();
    const timer=window.setInterval(tick,1000);
    return ()=>window.clearInterval(timer);
  },[hasLive]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== 'auction-list') return;
      if(!Array.isArray(event.data.auctions))return;
      if(Number.isFinite(event.data.serverTime))clockOffset.current=event.data.serverTime-Date.now();
      setRows(event.data.auctions);
      setLoading(false);
      setError('');
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  useEffect(() => {
    if (room) return;
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch('/api/auctions', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Daftar Submit Penawaran gagal dimuat.');
        const data = await response.json();
        if (controller.signal.aborted) return;
        clockOffset.current=data.serverTime-Date.now();
        setNow(data.serverTime);
        setRows(data.auctions);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Gagal memuat daftar.');
      } finally {
        pending = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    const timer = setInterval(load, 15000);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [room]);

  const query = search.trim().toLowerCase();
  const options:Filter[]=staff?['Semua','Live','Draf','Ditutup']:['Semua','Live','Ditutup','Di Ikuti'];
  const visible = rows.filter(a => filters[filter](a) && (a.reference + ' ' + a.title+' '+deadlineText(a)).toLowerCase().includes(query));
  visible.sort((a,b)=>badges[a.status][0]-badges[b.status][0] || (a.status==='live'?a.deadline-b.deadline:0));
  const roomUrl = room && '/views/room?' + new URLSearchParams({ workspace: '1', ...room }).toString();
  const create=()=>setRoom({create:'1'});
  const createClass='bg-[#d01f3c] hover:bg-[#bb1a35] text-white text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer';
  return <div className="flex h-full min-h-0 overflow-hidden bg-slate-100 text-slate-800">
    <section aria-label="Daftar Submit Penawaran" className={(room ? 'hidden md:flex' : 'flex') + ' w-full md:w-72 lg:w-80 xl:w-96 shrink-0 flex-col min-h-0 overflow-hidden border-r border-slate-200 bg-white'}>
      <div className="space-y-2.5 shrink-0 border-b border-slate-200 p-3">
        {staff && <div className="flex gap-2">
          <button type="button" className={createClass+' flex-1'} onClick={create}>+ Buat Sesi Submit Penawaran</button>
          {admin && <button type="button" title="Pengaturan Google Drive" aria-label="Pengaturan Google Drive" className="flex items-center gap-1.5 text-xs px-2.5 py-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer" onClick={() => setRoom({ settings: 'drive' })}><i aria-hidden="true" className="bi bi-cloud-check-fill"/>Drive</button>}
        </div>}
        <input type="search" aria-label="Cari Submit Penawaran" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#d01f3c]" placeholder="Cari kode RFQ atau judul pengadaan..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="flex flex-wrap gap-1.5 text-[10.5px] sm:text-[11px] font-semibold text-center">
          {options.map(key =>
            <button type="button" key={key} aria-pressed={key === filter} className={'flex-1 min-w-fit py-1 px-2 rounded cursor-pointer whitespace-nowrap ' + (key === filter ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')} onClick={() => setFilter(key)}>{key} {rows.filter(filters[key]).length}</button>)}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100">
        {visible.map(a => <button type="button" key={a.id} className={'block w-full p-4 text-left space-y-1.5 border-l-4 cursor-pointer '+(room && 'selected' in room && room.selected===a.id?'bg-red-50/70 border-[#d01f3c]':'bg-white hover:bg-slate-50 border-transparent')} onClick={() => setRoom({ selected: a.id })}>
          <span className="flex items-center justify-between gap-2"><span className="text-[11px] font-mono text-slate-400">{a.reference}</span>
            <span className={'px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap '+badges[a.status][2]}>{badges[a.status][1]}</span></span>
          <strong className="block text-xs font-bold text-slate-900 leading-snug">{a.title}</strong>
          <span className="block text-[10.5px] text-slate-400 truncate">{deadlineText(a)}</span>
          <span className="flex justify-between items-center pt-0.5 text-[11px] text-slate-500">
            <span title={staff?'Seluruh penawaran dan vendor yang diundang':'Penawaran dan undangan akun Anda'}>{a.bid_count} Penawaran · {a.vendor_count} Vendor</span>
            {a.status==='live'&&<span className="tabular-nums font-mono font-bold text-[#d01f3c]">{timeLeft(a.deadline,now)}</span>}
          </span>
        </button>)}
        {!error && !visible.length && <p className="p-6 text-center text-xs text-slate-400">{loading ? 'Memuat daftar…' : 'Tidak ada Submit Penawaran ditemukan.'}</p>}
      </div>
    </section>
    <section aria-label="Ruang Submit Penawaran" className={(room ? 'flex' : 'hidden md:flex') + ' min-w-0 min-h-0 flex-1 flex-col overflow-hidden bg-[#f8f9fa]'}>
      {roomUrl ? <>
        <button type="button" className="md:hidden mx-4 my-2 self-start text-sm font-semibold text-[#a51934]" onClick={() => setRoom(null)}>← Daftar Submit Penawaran</button>
        <iframe key={roomUrl} ref={frame} className="w-full min-h-0 flex-1 border-0" title="Ruang Submit Penawaran" src={roomUrl} />
      </> : <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-full bg-[#e9ecef] text-[#6c757d] flex items-center justify-center mb-4"><i aria-hidden="true" className="bi bi-lightning-charge text-2xl"/></div>
        <h1 className="text-[1.125rem] font-semibold text-[#212529] m-0 mb-1">{staff?'Kelola Submit Penawaran':'Submit Penawaran SiCepat'}</h1>
        <p className="text-[0.9rem] text-[#6c757d] m-0 max-w-sm">{staff?'Pilih lelang di sebelah kiri untuk melihat detail, atau buat lelang baru untuk memulai pengadaan.':'Pilih lelang di sebelah kiri untuk melihat detail dan mengajukan penawaran.'}</p>
        {staff&&<button type="button" onClick={create} className={createClass+' mt-4'}>+ Buat Sesi Submit Penawaran</button>}
      </div>}
    </section>
  </div>;
}
