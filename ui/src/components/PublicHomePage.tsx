import logo from '../assets/images/partner-mark.webp';
import {memo, useEffect, useMemo, useState} from 'react';
import {formatAuctionCountdown} from '../auctionTime';
import HubungiProcurementWidget from './HubungiProcurementWidget';

type PublicTopic = {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: string;
  created_at: number;
  project_name: string;
  project_category: string;
  message_count: number;
};

type PublicAuction = {
  id: string;
  reference: string;
  title: string;
  deadline: number;
  status: string;
};

const badgeStyle = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fdf2f4] border border-[#f5c2c9] text-[#a91d32] text-xs font-semibold whitespace-nowrap tabular-nums';
const cardBadgeStyle = 'inline-flex min-w-0 items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#e06d7d] text-[#a91d32] text-[11px] font-semibold';
const formatDeadline = (ms: number) => new Date(ms).toLocaleString('id-ID', {timeZone:'Asia/Jakarta'}) + ' WIB';

function AuctionCard({auction, signedIn, now}: {auction: PublicAuction; signedIn: boolean; now: number}) {
  const deadlineLabel = useMemo(() => formatDeadline(auction.deadline), [auction.deadline]);
  return (
    <article className="min-w-0 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 transition-colors">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className={cardBadgeStyle}><span className="truncate">{auction.reference}</span></span>
          <span role="timer" aria-label="Sisa waktu penawaran" title="Sisa waktu penawaran" className={cardBadgeStyle + ' shrink-0 font-mono tabular-nums'}>
            {formatAuctionCountdown(Math.ceil((auction.deadline - now) / 1000))}
          </span>
        </div>
        <h2 className="text-base font-bold text-slate-900 m-0 mb-3 leading-snug wrap-anywhere">{auction.title}</h2>
        <div className="flex items-start gap-2 text-xs text-slate-600 pt-3 mb-4 border-t border-slate-100">
          <i className="bi bi-calendar3 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-500">Batas waktu</span>
            <span className="font-semibold text-slate-800 wrap-anywhere">{deadlineLabel}</span>
          </div>
        </div>
      </div>
      <a href={signedIn ? '/?selected=' + encodeURIComponent(auction.id) + '#/reverse-auction' : '#/login'}
        aria-label={'View Details · ' + auction.title}
        className="block text-center w-full py-2 px-4 rounded-full bg-white hover:bg-[#fdf2f4] border border-[#d01f3c]/60 text-[#a91d32] text-xs font-semibold transition-colors">
        View Details
      </a>
    </article>
  );
}

const TopicCard = memo(function TopicCard({topic, signedIn}: {topic: PublicTopic; signedIn: boolean}) {
  const open = topic.status === 'open';
  return (
    <article className="min-w-0 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 transition-colors">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className={cardBadgeStyle}><span className="truncate">{topic.project_category || 'Topik'}</span></span>
          <span className={cardBadgeStyle + ' shrink-0'}>
            <i className={'bi text-[10px] ' + (open ? 'bi-folder2-open' : 'bi-folder-x')} aria-hidden="true" /> {open ? 'Terbuka' : 'Ditutup'}
          </span>
        </div>
        <h2 className="text-base font-bold text-slate-900 m-0 mb-3 leading-snug wrap-anywhere">{topic.title}</h2>
        <div className="flex items-start gap-2 text-xs text-slate-600 pb-3.5 border-b border-slate-100">
          <i className="bi bi-chat-left-text text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            {topic.description && <p className="m-0 font-medium text-slate-700 leading-snug line-clamp-2 wrap-anywhere">{topic.description}</p>}
            <p className="m-0 mt-0.5 text-[11px] text-slate-500 tabular-nums">{topic.message_count} pesan</p>
          </div>
        </div>
        <div className="flex items-start gap-2 text-xs text-slate-600 pt-3 mb-4">
          <i className="bi bi-folder2 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-500">Project</span>
            <span className="font-semibold text-slate-800 wrap-anywhere">{topic.project_name}</span>
          </div>
        </div>
      </div>
      <a href={signedIn ? '#/workspace/' + encodeURIComponent(topic.id) : '#/login/topic/' + encodeURIComponent(topic.project_id) + '/' + encodeURIComponent(topic.id)}
        aria-label={'View Details · ' + topic.title}
        className="block text-center w-full py-2 px-4 rounded-full bg-white hover:bg-[#fdf2f4] border border-[#d01f3c]/60 text-[#a91d32] text-xs font-semibold transition-colors">
        View Details
      </a>
    </article>
  );
});

export default function PublicHomePage({signedIn,pending=false}: {signedIn: boolean;pending?:boolean}) {
  const [topics, setTopics] = useState<PublicTopic[] | null>(null);
  const [auctions, setAuctions] = useState<PublicAuction[] | null>(null);
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  const [auctionFailed, setAuctionFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if(pending)return;
    const controller = new AbortController();
    async function loadTopics() {
      try {
        const response = await fetch('/api/public/topics', {signal:controller.signal, cache:'no-store', credentials:'same-origin'});
        if (!response.ok) throw new Error('Daftar topik gagal dimuat');
        const data: {topics: PublicTopic[]} = await response.json();
        if (!controller.signal.aborted) setTopics(data.topics);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    let timer: number | undefined;
    let clockOffset = 0;
    let nextDeadline: number | undefined;
    function tick() {
      if (nextDeadline === undefined || document.hidden) return;
      const current = Date.now() + clockOffset;
      setNow(current);
      if (current >= nextDeadline) {
        nextDeadline = undefined;
        window.clearInterval(timer);
        setAuctions(rows => rows?.filter(row => row.deadline > current) ?? null);
        void loadAuctions();
      }
    }
    async function loadAuctions() {
      try {
        const response = await fetch('/api/public/auctions', {signal:controller.signal, cache:'no-store', credentials:'same-origin'});
        if (!response.ok) throw new Error('Daftar pengadaan gagal dimuat');
        const data: {auctions: PublicAuction[]; serverTime?: number} = await response.json();
        if (controller.signal.aborted) return;
        const received = Date.now();
        const serverTime = data.serverTime ?? received;
        clockOffset = serverTime - received;
        setNow(serverTime);
        setAuctions(data.auctions);
        nextDeadline = data.auctions[0]?.deadline;
        if (nextDeadline !== undefined) timer = window.setInterval(tick, 1000);
      } catch {
        if (!controller.signal.aborted) setAuctionFailed(true);
      }
    }
    setFailed(false);
    setAuctionFailed(false);
    void loadTopics();
    void loadAuctions();
    document.addEventListener('visibilitychange', tick);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [attempt,signedIn,pending]);

  return (
    <div className="min-h-dvh bg-white text-slate-900 flex flex-col">
      <header className="h-[50px] sm:h-[64px] bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between gap-3 sm:gap-8 shrink-0">
        <a href="/" aria-label="SiCepat Ekspres E-Procurement" className="inline-flex items-center shrink-0">
          <img src={logo} width="420" height="131"
            alt="SiCepat Ekspres — Ketika Semua Jadi Mudah" className="h-6 sm:h-10 w-auto max-w-[140px] sm:max-w-[210px] object-contain" />
        </a>
        {pending?<span role="status" className="text-sm text-slate-600">Memuat portal…</span>:<a href={signedIn ? '#/dashboard' : '#/login'} className="px-3.5 py-1.5 sm:px-5 sm:py-2 bg-[#a91d32] hover:bg-[#8f182a] text-white text-xs sm:text-sm font-semibold rounded-full transition-colors whitespace-nowrap shrink-0">
          {signedIn ? 'Buka Dasbor' : 'Masuk / Daftar'}
        </a>}
      </header>
      <main className="flex-1 flex flex-col">
        <section className="bg-white border-b border-slate-200 flex items-center justify-center px-4 py-4 sm:px-8 sm:py-5">
          <div className="max-w-4xl w-full text-center flex flex-col items-center">
            <h1 className="text-2xl sm:text-[2rem] font-extrabold tracking-tight text-slate-900 leading-[1.15] m-0 [text-wrap:balance]">
              Selamat Datang di E-Procurement SiCepat
            </h1>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-2.5 mb-2">
              <span className={badgeStyle}><i aria-hidden="true" className="bi bi-stars text-[11px]" />{auctions?.length ?? '—'} Pengadaan Aktif</span>
              <span className={badgeStyle}><i aria-hidden="true" className="bi bi-buildings text-[11px]" />+200 Vendor Aktif</span>
              <span className={badgeStyle}><i aria-hidden="true" className="bi bi-graph-up-arrow text-[11px]" />+150 Pengadaan /Bulan</span>
              <span className={badgeStyle}><i aria-hidden="true" className="bi bi-file-earmark-check text-[11px]" />+1.800 PO Release Tahun 2026</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 m-0 leading-snug max-w-2xl">
              Jelajahi peluang pengadaan saat ini dan berpartisipasilah dalam proses pengadaan kami
            </p>
          </div>
        </section>
        <section aria-label="Pengadaan aktif" className="bg-[#f8f9fb] px-3 sm:px-8 py-4 sm:py-5 border-b border-slate-200">
          <div className="w-full max-w-[1600px] mx-auto">
            <h2 className="text-sm font-bold text-slate-900 m-0 mb-3">Pengadaan Aktif</h2>
            {auctionFailed ? (
              <div role="alert" className="p-4 text-center text-slate-600">
                Daftar pengadaan gagal dimuat. <button type="button" className="text-[#a91d32] underline cursor-pointer" onClick={() => setAttempt(n => n + 1)}>Coba lagi</button>
              </div>
            ) : auctions === null ? <p role="status" className="p-4 text-center text-slate-600">Memuat pengadaan…</p>
              : auctions.length === 0 ? <p className="p-4 text-center text-slate-600">{signedIn ? 'Belum ada pengadaan yang dapat Anda akses.' : 'Masuk untuk melihat undangan Pengadaan Anda.'}</p>
              : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                  {auctions.map(auction => <AuctionCard key={auction.id} auction={auction} signedIn={signedIn} now={now} />)}
                </div>}
          </div>
        </section>
        <section aria-label="Topik diskusi" className="flex-1 bg-[#f8f9fb] px-3 sm:px-8 py-4 sm:py-5 pb-28 sm:pb-32">
          <div className="w-full max-w-[1600px] mx-auto">
            <h2 className="text-sm font-bold text-slate-900 m-0 mb-3">Topik</h2>
            {failed ? (
              <div role="alert" className="p-4 text-center text-slate-600">
                Daftar topik gagal dimuat. <button type="button" className="text-[#a91d32] underline cursor-pointer" onClick={() => setAttempt(n => n + 1)}>Coba lagi</button>
              </div>
            ) : topics === null ? <p role="status" className="p-4 text-center text-slate-600">Memuat topik…</p>
              : topics.length === 0 ? <p className="p-4 text-center text-slate-600">Belum ada topik yang terbuka.</p>
              : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                  {topics.map(topic => <TopicCard key={topic.id} topic={topic} signedIn={signedIn} />)}
                </div>}
          </div>
        </section>
      </main>
      {!pending&&<HubungiProcurementWidget mode={signedIn ? 'portal' : 'public'} onOpenLiveChat={() => { window.location.hash = '/live-chat'; }} />}
    </div>
  );
}
