import {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, Check, FileText, Pointer, LayoutGrid, MessageCircle} from 'lucide-react';
import {attachSpider} from './edgeMotion';
import logo from './spm-red.png';
import sky from './menu-sky.svg';
import './menu-guide.css';

const GuideContext = createContext<() => void>(() => {});
export const useMenuGuide = () => useContext(GuideContext);
const confirmedHere = new Set<string>();

function confirmed(key: string) {
  if (confirmedHere.has(key)) return true;
  try { return localStorage.getItem(key) === 'yes'; }
  catch { return false; }
}

// App keys the provider by authenticated account. Navigation never resets its state.
export function MenuGuide({accountId, children}: {accountId: string; children: ReactNode}) {
  const key = 'portal:menu-guide:v1:' + accountId;
  const [open, setOpen] = useState(() => !confirmed(key));
  const [highlight, setHighlight] = useState(false);

  useEffect(() => {
    if (!highlight) return;
    const rail = document.querySelector('.pv-rail');
    rail?.classList.add('show-guide-hint');
    const timer = window.setTimeout(() => setHighlight(false), 5100);
    return () => {
      window.clearTimeout(timer);
      rail?.classList.remove('show-guide-hint');
    };
  }, [highlight]);

  function confirm() {
    confirmedHere.add(key);
    try { localStorage.setItem(key, 'yes'); }
    catch { /* Retain the confirmation in this document when storage is blocked. */ }
    setOpen(false);
    setHighlight(true);
  }
  return <GuideContext.Provider value={() => { setHighlight(false); setOpen(true); }}>
    {children}
    {open && <GuideDialog onConfirm={confirm}/>}
  </GuideContext.Provider>;
}

const examples = [
  {name:'Dashboard', icon:LayoutGrid, text:'Di Dashboard, Anda bisa melihat ringkasan aktivitas pengadaan.'},
  {name:'Submit Penawaran', icon:FileText, text:'Di Submit Penawaran, Anda bisa melihat RFQ dan mengirim penawaran.'},
  {name:'Live Chat', icon:MessageCircle, text:'Di Live Chat, Anda bisa mengobrol dengan tim Procurement.'},
];

function GuideDialog({onConfirm}: {onConfirm: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const bug = useRef<HTMLSpanElement>(null);
  const mascot = useRef<SVGSVGElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  // A replay can start after the user has dragged the menu away from its initial edge.
  const [moved] = useState(() => !!document.querySelector('.pv-rail[data-floating],.pv-rail[data-side=right]'));
  const [practice, setPractice] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const example = choice === null ? null : examples[choice];
  const intro = moved ? 'Cara membuka menu' : 'Menu ada di tepi kiri';
  const changed = useRef(false);

  useLayoutEffect(() => {
    const node = dialog.current!;
    const legs = attachSpider(bug.current!, false, 8);
    node.showModal();
    title.current?.focus({preventScroll:true});
    return () => { node.close(); legs.remove(); };
  }, []);

  // Load the existing rig only while the preview is on screen. Its pose and
  // timeline are independent of the user's floating companion.
  useEffect(() => {
    const svg = mascot.current!;
    let cancelled = false;
    let engine: {destroy():void} | undefined;
    import('../sicepat-pet.js').then(({PetEngine}) => {
      if (cancelled) return;
      const wave = PetEngine.create(svg);
      engine = wave;
      wave.sample('wave', 2.2);
      wave.resume();
    }).catch(() => { /* Offline asset failure must not block the controls. */ });
    return () => { cancelled = true; engine?.destroy(); };
  }, []);

  function toggle() {
    changed.current = true;
    setChoice(null);
    setPractice(!practice);
  }
  useLayoutEffect(() => {
    if (!changed.current) return;
    (practice ? first : target).current?.focus({preventScroll:true});
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [practice]);

  return <dialog id="spm-menu-guide" className={practice ? 'no-print guide-practice' : 'no-print'}
    ref={dialog} aria-labelledby="guide-heading" aria-describedby="guide-explain"
    onCancel={event => { event.preventDefault(); if (practice) toggle(); }}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (practice) toggle();
      }
      event.stopPropagation();
    }}>
    <div className="guide-scene">
      <img src={sky} alt="" className="guide-scenery" draggable={false}/>
      <div className="guide-character" aria-hidden="true">
        <svg ref={mascot} xmlns="http://www.w3.org/2000/svg" viewBox="0 -175 1220 1525"/>
      </div>
      <button ref={target} id="guide-target" type="button" inert={practice}
        aria-label="Ketuk laba-laba untuk membuka contoh menu" aria-controls="guide-sample"
        aria-expanded={practice} onClick={toggle}>
        <span className="guide-thread"/>
        <span className="guide-rings"><span className="guide-bug" ref={bug}>
          <span className="guide-belly"><img alt="" src={logo} draggable={false}/></span>
        </span></span>
        <svg className="guide-arrow" viewBox="0 0 90 70" aria-hidden="true" fill="none"
          stroke="currentColor" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M76 5Q72 42 10 43" strokeDasharray="5 7"/><path d="M21 32 6 43l15 9"/>
        </svg>
        <span className="guide-label"><Pointer className="guide-ico" aria-hidden="true"/>Ketuk di sini</span>
      </button>
      <div id="guide-sample" inert={!practice} role="group" aria-label="Contoh menu">
        <button type="button" aria-label="Tutup contoh menu" onClick={toggle}>
          <img alt="" src={logo} draggable={false}/>
        </button>
        {examples.map(({name,icon:Icon},index) =>
          <button type="button" key={name} ref={index === 0 ? first : undefined}
            aria-pressed={(choice ?? 0) === index} onClick={() => setChoice(index)}>
            <Icon className="guide-ico" aria-hidden="true"/>{name}
          </button>)}
      </div>
    </div>
    <div className="guide-copy">
      <div aria-live="polite" aria-atomic="true">
        <h2 id="guide-heading" tabIndex={-1} ref={title}>
          {example?.name ?? (practice ? 'Menu sudah terbuka!' : intro)}
        </h2>
        <p id="guide-explain">
          {example ? example.text + ' Ini hanya contoh.' : practice
            ? <>Coba pilih salah satu <strong>tab menu</strong>. Untuk menutup daftar, ketuk lagi logo SiCepat.</>
            : moved ? <>Ketuk <strong>logo SiCepat</strong> untuk membuka menu. Saat tidak digunakan, ikon kembali berbentuk laba-laba di tepi layar.</>
            : <>Ketuk <strong>ikon laba-laba berlogo SiCepat</strong> untuk membuka menu. Ikon ini bisa bergerak naik turun.</>}
        </p>
      </div>
      <div className="guide-actions">
        <button type="button" id="guide-trial" aria-controls="guide-sample" aria-expanded={practice} onClick={toggle}>
          {practice ? <><ArrowLeft className="guide-ico" aria-hidden="true"/>Kembali</>
            : <><Pointer className="guide-ico" aria-hidden="true"/>Coba dulu</>}
        </button>
        <button type="button" id="guide-confirm" onClick={onConfirm}>
          <Check className="guide-ico" aria-hidden="true"/>Saya paham
        </button>
      </div>
    </div>
  </dialog>;
}
