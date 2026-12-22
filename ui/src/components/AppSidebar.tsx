import {
  ArrowLeft, Bell, ChevronRight, CircleHelp, CircleUserRound, Compass, KeyRound, Keyboard,
  LockKeyhole, LogOut, MessageCircle, Search, Snowflake, type LucideIcon,
} from 'lucide-react';
import {getAuctionBadge} from '../auctionBadge';
import {availableLinks} from '../portalLinks';
import {useMenuGuide} from './navigation/MenuGuide';
import {navigation} from './navigation/rail';
import './navigation/settings.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  PageRoute,
  ProcurementMember,
  SimulationRole,
  VendorContact,
} from '../types/chat';

export interface AppSidebarProps {
  portalRole?:string;
  activePage: PageRoute;
  userName: string;
  userAvatarUrl?: string;
  userRoleLabel: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

type SettingDetailId = 'profile' | 'account' | 'privacy' | 'shortcuts' | 'help';

interface SettingsMenuItem {
  id: SettingDetailId | 'chat' | 'notif' | 'menu-guide' | 'snow';
  icon: LucideIcon;
  title: string;
  subtitle: string;
  action: () => void;
}

function VendorProfile() {
  type Profile = {name:string; username:string; phone:string|null; email:string|null; supplier_code:string|null; status:string; created_at:number; last_login:number|null; has_pin:number|null};
  const [profile,setProfile] = useState<Profile|null>(null);
  const [failed,setFailed] = useState(false);
  const [editing,setEditing] = useState(false);
  const [changePin,setChangePin] = useState(false);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/vendor/profile', {signal:controller.signal}).then(response => {
      if (!response.ok) throw Error();
      return response.json();
    }).then(setProfile).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  if (!profile) return <p role="status">{failed ? 'Profil gagal dimuat. Buka kembali Profil untuk mencoba lagi.' : 'Memuat profil…'}</p>;
  const date = new Intl.DateTimeFormat('id-ID', {day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'});
  const fields = [
    ['Nama pengguna',profile.name], ['Username','@'+profile.username],
    ['Nomor telepon',profile.phone || 'Belum diisi'], ['Kode supplier SAP',profile.supplier_code || 'Belum diisi'],
    ['Role','Vendor'], ['Status akun',profile.status === 'active' ? 'Aktif' : profile.status],
    ['Terdaftar',date.format(profile.created_at)+' WIB'], ['Login terakhir',profile.last_login ? date.format(profile.last_login)+' WIB' : 'Belum pernah'],
    ['PIN pemulihan',profile.has_pin ? 'Sudah diatur' : 'Belum diatur'],
  ];
  const fieldStyle = "settings-field";
  if (editing) return <form className="space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    if (changePin && data.get('pin') !== data.get('confirm')) {setMessage('Konfirmasi PIN berbeda.'); return;}
    setSaving(true); setMessage('');
    try {
      const response = await fetch('/api/vendor/profile',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        phone:data.get('phone'),password:data.get('password'),...(changePin ? {pin:data.get('pin'),email:data.get('email')} : {})
      })});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Profil gagal disimpan.');
      setProfile({...profile,phone:result.phone,...(changePin ? {has_pin:1,email:String(data.get('email')).trim().toLowerCase()} : {})});
      setEditing(false); setMessage('Profil berhasil disimpan.');
    } catch (err) {setMessage(err instanceof Error ? err.message : 'Profil gagal disimpan.');}
    finally {setSaving(false);}
  }}>
    <label className="block">Nomor telepon<input className={fieldStyle} name="phone" type="tel" autoComplete="tel" defaultValue={profile.phone || ''} required/></label>
    <label className="block"><input type="checkbox" checked={changePin} onChange={e=>setChangePin(e.target.checked)}/> {profile.has_pin ? 'Ganti PIN pemulihan' : 'Atur PIN pemulihan'}</label>
    {changePin && <>
      <label className="block">Email pemulihan<input className={fieldStyle} name="email" type="email" defaultValue={profile.email || ''} required/></label>
      <label className="block">PIN baru (6 digit)<input className={fieldStyle} name="pin" type="password" autoComplete="new-password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required/></label>
      <label className="block">Konfirmasi PIN baru<input className={fieldStyle} name="confirm" type="password" autoComplete="new-password" inputMode="numeric" maxLength={6} required/></label>
    </>}
    <label className="block">Password akun saat ini<input className={fieldStyle} name="password" autoComplete="current-password" type="password" required/></label>
    <button className="settings-action" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
    <button className="ml-3" type="button" disabled={saving} onClick={()=>{setEditing(false);setMessage('');}}>Batal</button>
    <p role="status">{message}</p>
  </form>;
  return <><dl className="border-t settings-rule pt-3 space-y-2">
    {fields.map(([label,value]) => <div key={label}><dt className="text-xs settings-muted">{label}</dt><dd className="m-0 break-words">{value}</dd></div>)}
  </dl><button className="settings-action" onClick={()=>{setEditing(true);setChangePin(false);setMessage('');}}>Edit profil</button><p role="status">{message}</p></>;
}

export default function AppSidebar({
  portalRole,
  activePage,
  userName,
  userAvatarUrl,
  userRoleLabel,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  onNavigate,
  onSignOut,
}: AppSidebarProps) {
  const showGuide = useMenuGuide();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsQuery, setSettingsQuery] = useState('');
  const [activeSettingTab, setActiveSettingTab] = useState<SettingDetailId | null>(null);
  const [unread, setUnread] = useState({ topic: 0, chat: 0, auction: getAuctionBadge() });
  useEffect(() => {
    const sync = () => setUnread({ auction: getAuctionBadge(), topic: window.portalUnread?.topic || 0, chat: window.portalUnread?.chat || 0 });
    sync();
    window.addEventListener('portal-unread', sync);
    return () => window.removeEventListener('portal-unread', sync);
  }, []);

  // Interactive settings preferences
  const [snow,setSnow]=useState(()=>{
    try{return localStorage.getItem('portal:sidebar:snow')!=='off'}catch{return true}
  });
  const [readReceipts, setReadReceipts] = useState(true);
  const [onlineVisible, setOnlineVisible] = useState(true);

  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'NP';

  const role = portalRole || (userRoleLabel === 'Super Admin' ? 'admin' : simulationRole);
  const owner = useRef({});
  const dialog = useRef<HTMLDialogElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);

  function goBack() {
    if (activeSettingTab) setActiveSettingTab(null);
    else setSettingsOpen(false);
  }

  useLayoutEffect(() => {
    const permissions: PageRoute[] = ['dashboard', 'reverse-auction', ...availableLinks(role).map(([key]) => key)];
    if (simulationRole === 'procurement') permissions.push('barang', 'alamat');
    navigation().sync(owner.current, {
      role, activePage, userName, userAvatarUrl, initials, unread, snow, onNavigate,
      profileOpen: settingsOpen,
      onProfile: () => { setActiveSettingTab(null); setSettingsQuery(''); setSettingsOpen(true); },
    }, permissions);
  });
  useLayoutEffect(() => {
    const token = owner.current;
    return () => navigation().detach(token);
  }, []);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !settingsOpen) return;
    node.showModal();
    return () => node.close();
  }, [settingsOpen]);
  useLayoutEffect(() => {
    // The previously focused list item unmounts when a detail view opens.
    if (settingsOpen) backButton.current?.focus({preventScroll:true});
  }, [settingsOpen, activeSettingTab]);

  const settingsItems: SettingsMenuItem[] = [
    {
      id: 'menu-guide',
      icon: Compass,
      title: 'Panduan menu',
      subtitle: 'Cara membuka dan menciutkan sidebar',
      action: () => {
        setSettingsOpen(false);
        setSettingsQuery('');
        showGuide();
      },
    },
    {
      id: 'snow',
      icon: Snowflake,
      title: 'Efek salju',
      subtitle: snow ? 'Aktif di area merah sidebar' : 'Nonaktif',
      action: () => {
        setSnow(!snow);
        try{localStorage.setItem('portal:sidebar:snow',snow?'off':'on')}catch{/* Optional preference. */}
      },
    },
    {
      id: 'profile',
      icon: CircleUserRound,
      title: 'Profil',
      subtitle: 'Nama, foto profil, nama pengguna',
      action: () => setActiveSettingTab('profile'),
    },
    {
      id: 'account',
      icon: KeyRound,
      title: 'Akun',
      subtitle: 'Notifikasi keamanan, info akun',
      action: () => setActiveSettingTab('account'),
    },
    {
      id: 'privacy',
      icon: LockKeyhole,
      title: 'Privasi',
      subtitle: 'Status Online, tanda dibaca',
      action: () => setActiveSettingTab('privacy'),
    },
    {
      id: 'chat',
      icon: MessageCircle,
      title: 'Live Chat',
      subtitle: 'Buka ruang obrolan Procurement',
      action: () => {
        setSettingsOpen(false);
        setActiveSettingTab(null);
        onNavigate('live-chat');
      },
    },
    {
      id: 'notif',
      icon: Bell,
      title: 'Notifikasi',
      subtitle: 'Suara, notifikasi perangkat, dan tema',
      action: () => {
        setSettingsOpen(false);
        onNavigate('notifications');
      },
    },
    {
      id: 'shortcuts',
      icon: Keyboard,
      title: 'Pintasan keyboard',
      subtitle: 'Tindakan cepat',
      action: () => setActiveSettingTab('shortcuts'),
    },
    {
      id: 'help',
      icon: CircleHelp,
      title: 'Bantuan dan masukan',
      subtitle: 'Pusat Bantuan, hubungi kami, Kebijakan Privasi',
      action: () => setActiveSettingTab('help'),
    },
  ];

  const search = settingsQuery.trim().toLowerCase();
  const filteredSettings = settingsItems.filter(item =>
    item.title.toLowerCase().includes(search) || item.subtitle.toLowerCase().includes(search)
  );

  const activeSettingMeta = settingsItems.find((item) => item.id === activeSettingTab);

  return (
    <dialog ref={dialog} id="portal-settings" className="portal-settings no-print"
      aria-label="Profil dan pengaturan"
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        goBack();
      }}
      onCancel={e => {
        if (!e.cancelable) { setSettingsOpen(false); return; }
        e.preventDefault();
        goBack();
      }}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) {
          setSettingsOpen(false);
        }
      }}>
      <canvas className="pv-snow" aria-hidden="true" hidden/>
      <div className="settings-head">
        <button type="button" ref={backButton} aria-label="Kembali" onClick={goBack}>
          <ArrowLeft size={18} aria-hidden="true"/>
        </button>
        {activeSettingMeta ? <strong>{activeSettingMeta.title}</strong> : <>
          <span className="settings-avatar" aria-hidden="true">
            {userAvatarUrl ? <img src={userAvatarUrl} referrerPolicy="no-referrer" alt=""/> : initials}
          </span>
          <div className="settings-identity">
            <strong title={userName}>{userName}</strong>
            <span>{role==='admin'?'Super Admin':role==='vendor'?'Vendor':'Procurement'}</span>
          </div>
        </>}
      </div>

      {activeSettingTab ? (
        <div className="settings-detail" key={activeSettingTab}>
          {activeSettingTab === 'profile' && (
            <div className="space-y-3">
              <div className="settings-avatar mx-auto">
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={userName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  initials
                )}
              </div>
              {simulationRole === 'vendor' ? <VendorProfile/> : <div className="border-t settings-rule pt-3 space-y-2">
                <div>
                  <span className="block text-[0.72rem] settings-muted">Nama Aktif</span>
                  <span className="settings-value font-semibold">{userName}</span>
                </div>
                <div>
                  <span className="block text-[0.72rem] settings-muted">Peran akun</span>
                  <span className="settings-value">
                    {simulationRole === 'procurement' ? 'Tim Procurement' : 'Mitra Vendor'}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.72rem] settings-muted">Jabatan / Perusahaan</span>
                  <span className="settings-value">{userRoleLabel}</span>
                </div>
              </div>}
            </div>
          )}

          {activeSettingTab === 'account' && (
            <div className="space-y-3">
              <p className="m-0 settings-muted leading-relaxed">
                Akun portal terhubung dengan sesi e-Procurement SiCepat Ekspres.
              </p>
              <div className="p-3 rounded-lg bg-white/5 border settings-rule space-y-1.5">
                <span className="block text-xs settings-muted">Status Autentikasi</span>
                <span className="block settings-value font-semibold">Aktif · Sesi Portal Terverifikasi</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveSettingTab(null);
                  setSettingsOpen(false);
                  onNavigate('login');
                }}
                className="settings-action w-full"
              >
                Ganti Akun / Role
              </button>
            </div>
          )}

          {activeSettingTab === 'privacy' && (
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <span>Tampilkan status Online</span>
                <input
                  type="checkbox"
                  checked={onlineVisible}
                  onChange={(e) => setOnlineVisible(e.target.checked)}
                  className="accent-[#d01f3c] w-4 h-4 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                <span>Laporan dibaca (centang biru)</span>
                <input
                  type="checkbox"
                  checked={readReceipts}
                  onChange={(e) => setReadReceipts(e.target.checked)}
                  className="accent-[#d01f3c] w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          )}

          {activeSettingTab === 'shortcuts' && (
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between items-center py-1 border-b settings-rule">
                <span>Kirim pesan</span>
                <kbd className="px-2 py-0.5 rounded font-mono">Enter</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b settings-rule">
                <span>Baris baru pesan</span>
                <kbd className="px-2 py-0.5 rounded font-mono">Shift+Enter</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b settings-rule">
                <span>Tutup panel / modal</span>
                <kbd className="px-2 py-0.5 rounded font-mono">Esc</kbd>
              </div>
            </div>
          )}

          {activeSettingTab === 'help' && (
            <div className="space-y-3 text-xs leading-relaxed">
              <p className="m-0 settings-value font-semibold">Pusat Bantuan e-Procurement</p>
              <p className="m-0 settings-muted">
                Hubungi tim Vendor Ops atau Procurement Support untuk kendala akun, RFQ, dan Submit Penawaran.
              </p>
              <div className="p-3 rounded-lg bg-white/5 border settings-rule space-y-1">
                <span className="block settings-muted">Email Dukungan</span>
                <a href="mailto:procurement@sicepat.com" className="block settings-value hover:underline">procurement@sicepat.com</a>
                <span className="block settings-muted pt-1">Telepon Kantor</span>
                <span className="block settings-value">021 3020 5050</span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <label className="settings-search">
            <Search size={16} aria-hidden="true"/>
            <input type="search" value={settingsQuery} onChange={e=>setSettingsQuery(e.target.value)}
              placeholder="Cari pengaturan" aria-label="Cari pengaturan"/>
          </label>
          <ul className="settings-list">
            {filteredSettings.map(item=>(
              <li key={item.id}>
                <button type="button" className="settings-tile" title={item.subtitle} onClick={item.action}
                  role={item.id==='snow'?'switch':undefined} aria-checked={item.id==='snow'?snow:undefined}>
                  <item.icon size={16} aria-hidden="true"/>
                  <span>{item.title}<small className="sr-only"> {item.subtitle}</small></span>
                  {item.id==='snow'
                    ? <span className="settings-switch" aria-hidden="true"/>
                    : <ChevronRight size={14} aria-hidden="true"/>}
                </button>
              </li>
            ))}
            {!filteredSettings.length && <li className="settings-empty" role="status">Pengaturan tidak ditemukan.</li>}
            <li>
              <button type="button" className="settings-tile settings-logout" onClick={()=>{
                setSettingsOpen(false);
                if (onSignOut) onSignOut();
                else onNavigate('login');
              }}>
                <LogOut size={16} aria-hidden="true"/>
                <strong>Keluar</strong>
              </button>
            </li>
          </ul>
        </>
      )}
    </dialog>
  );
}
