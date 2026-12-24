import {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, Check, FileUp, Pointer, LayoutDashboard, Menu, MessageCircle, PanelLeft, X} from 'lucide-react';
import sky from './menu-sky.svg';
import './menu-guide.css';

const GuideContext = createContext<() => void>(() => {});
export const useMenuGuide = () => useContext(GuideContext);

export function MenuGuide({open, setOpen, children}: {
  open: boolean; setOpen: (open: boolean) => void; children: ReactNode;
}) {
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
    setOpen(false);
    setHighlight(true);
  }
  return <GuideContext.Provider value={() => { setHighlight(false); setOpen(true); }}>
    {children}
    {open && <GuideDialog onConfirm={confirm}/>}
  </GuideContext.Provider>;
}

const examples = [
  {name:'Dashboard', icon:LayoutDashboard, text:'Di Dashboard, Anda bisa melihat ringkasan aktivitas pengadaan.'},
  {name:'Submit Penawaran', icon:FileUp, text:'Setiap vendor bisa submit maksimal 2 kali per RFQ. Setelah 1 atau 2 penawaran, vendor yang diundang lewat Perpanjangan Terbatas bisa nego 1 kali dengan harga lebih rendah.'},
  {name:'Live Chat', icon:MessageCircle, text:'Di Live Chat, Anda bisa mengobrol dengan tim Procurement.'},
];

function GuideDialog({onConfirm}: {onConfirm: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const mascot = useRef<SVGSVGElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const [practice, setPractice] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const example = choice === null ? null : examples[choice];
  const desktop = matchMedia('(min-width: 768px)').matches;
  const intro = desktop ? 'Menu ada di sebelah kiri' : 'Buka menu di kiri bawah';
  const changed = useRef(false);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    title.current?.focus({preventScroll:true});
    return () => { node.close(); };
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
        aria-label="Buka contoh menu" aria-controls="guide-sample"
        aria-expanded={practice} onClick={toggle}>
        <span className="guide-launch"><PanelLeft size={18} aria-hidden="true"/></span>
        <span className="guide-label">Coba buka menu</span>
      </button>
      <div id="guide-sample" inert={!practice} role="group" aria-label="Contoh menu">
        <button type="button" aria-label="Tutup contoh menu" onClick={toggle}>
          <Menu size={16} aria-hidden="true"/>Menu utama<X size={15} aria-hidden="true"/>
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
            ? <>Pilih menu untuk melihat fungsinya. Tekan <strong>×</strong> untuk menutup contoh.</>
            : desktop ? <>Tekan tombol <strong>panel</strong> di samping logo SiCepat untuk menciutkan sidebar. Tekan <strong>logo putih SiCepat</strong> untuk memperluasnya kembali.</>
            : <>Ketuk <strong>tombol merah di kiri bawah</strong> untuk membuka sidebar. Pilih menu atau ketuk <strong>×</strong> untuk menutupnya.</>}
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
