import {getAuctionBadge} from '../auctionBadge';
import {availableLinks,portalLinks} from '../portalLinks';
import { useEffect, useRef, useState } from 'react';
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

type SettingDetailId = 'profile' | 'account' | 'privacy' | 'notif' | 'shortcuts' | 'help';

interface SettingsMenuItem {
  id: SettingDetailId | 'chat';
  icon: string;
  title: string;
  subtitle: string;
  action: () => void;
}

const PAGE_LABELS: Partial<Record<PageRoute, string>> = {
  dashboard: 'Dashboard',
  vendor: 'Vendor',
  barang: 'Barang',
  alamat: 'Alamat',
  'reverse-auction': 'Submit Penawaran',
  'live-chat': 'Live Chat',
  workspace: 'Topik',
};

function UnreadBadge({ count, active, collapsed }: { count: number; active: boolean; collapsed: boolean }) {
  if (count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);
  if (collapsed) {
    return (
      <span
        className="absolute top-1 right-1 min-w-[1rem] h-4 px-1 rounded-full bg-[#d01f3c] text-white text-[0.6rem] font-bold flex items-center justify-center tabular-nums"
        aria-label={`${count} belum dibaca`}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      className={`ml-auto min-w-[1.25rem] h-5 px-1.5 rounded-full text-[0.7rem] font-bold flex items-center justify-center tabular-nums ${
        active ? 'bg-white text-[#d01f3c]' : 'bg-[#d01f3c] text-white'
      }`}
      aria-label={`${count} belum dibaca`}
    >
      {label}
    </span>
  );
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
  const fieldStyle = "block w-full mt-1 rounded bg-white text-black px-2 py-2";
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
    <button className="rounded bg-[#b02a37] text-white px-3 py-2" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
    <button className="ml-3" type="button" disabled={saving} onClick={()=>{setEditing(false);setMessage('');}}>Batal</button>
    <p role="status">{message}</p>
  </form>;
  return <><dl className="border-t border-white/10 pt-3 space-y-2">
    {fields.map(([label,value]) => <div key={label}><dt className="text-xs text-[#c2c7d0]">{label}</dt><dd className="m-0 text-white break-words">{value}</dd></div>)}
  </dl><button className="rounded bg-[#b02a37] text-white px-3 py-2" onClick={()=>{setEditing(true);setChangePin(false);setMessage('');}}>Edit profil</button><p role="status">{message}</p></>;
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
  const [sidebarMini, setSidebarMini] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobileRail, setIsMobileRail] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 992 : false
  );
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
  const [readReceipts, setReadReceipts] = useState(true);
  const [onlineVisible, setOnlineVisible] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [desktopNotif, setDesktopNotif] = useState(true);

  useEffect(() => {
    const syncRail = () => {
      const narrow = window.innerWidth <= 992;
      setIsMobileRail(narrow);
      if (!narrow) {
        setMobileOpen(false);
      }
    };
    window.addEventListener('resize', syncRail);
    syncRail();
    return () => window.removeEventListener('resize', syncRail);
  }, []);

  // Auto-minimize the desktop sidebar after 5s without interaction.
  const autoMinTimer = useRef<number | null>(null);
  const clearAutoMin = () => {
    if (autoMinTimer.current !== null) {
      window.clearTimeout(autoMinTimer.current);
      autoMinTimer.current = null;
    }
  };
  const scheduleAutoMin = () => {
    clearAutoMin();
    if (isMobileRail || sidebarMini || settingsOpen || mobileOpen) return;
    autoMinTimer.current = window.setTimeout(() => setSidebarMini(true), 5000);
  };
  useEffect(() => {
    scheduleAutoMin();
    return clearAutoMin;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarMini, isMobileRail, settingsOpen, mobileOpen]);

  useEffect(() => {
    if (!settingsOpen && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeSettingTab) {
          setActiveSettingTab(null);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (mobileOpen) {
          setMobileOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, mobileOpen, activeSettingTab]);

  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'NP';

  const collapsed = isMobileRail ? false : sidebarMini;
  const menuLinks = [
    ['dashboard', 'Dashboard', 'speedometer2'],
    ['reverse-auction', 'Submit Penawaran', 'lightning-charge-fill'],
    ...availableLinks(portalRole || (userRoleLabel === 'Super Admin' ? 'admin' : simulationRole)),
  ] as const;
  const menuButtonClass = (key: string) => [
    'relative w-full flex items-center gap-2 rounded-md py-2 text-left',
    collapsed ? 'justify-center px-0' : 'px-3',
    activePage === key ? 'bg-[#d01f3c] text-white' : 'text-[#c2c7d0] hover:bg-white/10',
  ].join(' ');
  const isVendor = portalRole === 'vendor' || (!portalRole && simulationRole === 'vendor');


  const handleToggleSidebar = () => {
    if (isMobileRail) {
      setMobileOpen((prev) => !prev);
      if (mobileOpen) {
        setSettingsOpen(false);
        setActiveSettingTab(null);
      }
    } else {
      setSidebarMini((prev) => !prev);
    }
  };

  const settingsItems: SettingsMenuItem[] = [
    {
      id: 'profile',
      icon: 'bi-person-circle',
      title: 'Profil',
      subtitle: 'Nama, foto profil, nama pengguna',
      action: () => setActiveSettingTab('profile'),
    },
    {
      id: 'account',
      icon: 'bi-key',
      title: 'Akun',
      subtitle: 'Notifikasi keamanan, info akun',
      action: () => setActiveSettingTab('account'),
    },
    {
      id: 'privacy',
      icon: 'bi-lock',
      title: 'Privasi',
      subtitle: 'Status Online, tanda dibaca',
      action: () => setActiveSettingTab('privacy'),
    },
    {
      id: 'chat',
      icon: 'bi-chat-left-text',
      title: 'Live Chat',
      subtitle: 'Buka ruang obrolan Procurement',
      action: () => {
        setSettingsOpen(false);
        setActiveSettingTab(null);
        setMobileOpen(false);
        onNavigate('live-chat');
      },
    },
    {
      id: 'notif',
      icon: 'bi-bell',
      title: 'Notifikasi',
      subtitle: 'Pesan, lelang, suara',
      action: () => setActiveSettingTab('notif'),
    },
    {
      id: 'shortcuts',
      icon: 'bi-keyboard',
      title: 'Pintasan keyboard',
      subtitle: 'Tindakan cepat',
      action: () => setActiveSettingTab('shortcuts'),
    },
    {
      id: 'help',
      icon: 'bi-question-circle',
      title: 'Bantuan dan masukan',
      subtitle: 'Pusat Bantuan, hubungi kami, Kebijakan Privasi',
      action: () => setActiveSettingTab('help'),
    },
  ];

  const filteredSettings = settingsItems.filter(
    (item) =>
      (!isVendor || item.id !== 'notif') &&
      (item.title.toLowerCase().includes(settingsQuery.toLowerCase()) ||
        item.subtitle.toLowerCase().includes(settingsQuery.toLowerCase()))
  );

  const activeSettingMeta = settingsItems.find((item) => item.id === activeSettingTab);

  return (
    <>
      {/* Mobile / Tablet Top Header Bar (<= 992px) */}
      {isMobileRail && (
        <header className="h-[52px] shrink-0 w-full bg-[#343a40] text-white border-b border-white/10 px-3 flex items-center justify-between gap-3 z-20 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setActiveSettingTab(null);
                setMobileOpen(true);
              }}
              aria-label="Buka menu navigasi"
              className="w-10 h-10 -ml-1 flex items-center justify-center rounded-lg bg-transparent border-0 text-[#c2c7d0] hover:text-white hover:bg-white/10 text-[1.3rem] cursor-pointer shrink-0"
            >
              <i className="bi bi-list" />
            </button>
            <img
              src="/assets/aistudio/sicepat-logo_7999c04c.png"
              alt="SiCepat Ekspres"
              className="h-7 w-auto object-contain shrink-0"
            />
            <span className="text-white/30 text-sm shrink-0" aria-hidden="true">
              /
            </span>
            <span className="text-[0.875rem] font-semibold text-white truncate">
              {PAGE_LABELS[activePage] || portalLinks.find(([key])=>key===activePage)?.[1] || 'Portal'}
            </span>
          </div>

          <button
            type="button"
            title="Profil & Pengaturan"
            aria-label="Buka profil dan pengaturan"
            onClick={() => {
              setMobileOpen(true);
              setActiveSettingTab(null);
              setSettingsOpen(true);
            }}
            className="flex items-center gap-2 bg-transparent border-0 p-1 rounded-full hover:bg-white/10 cursor-pointer shrink-0"
          >
            <span className="w-8 h-8 rounded-full bg-[#f8d7da] text-[#b02a37] flex items-center justify-center font-semibold text-xs overflow-hidden">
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
            </span>
          </button>
        </header>
      )}

      {isMobileRail && mobileOpen && (
        <div
          onClick={() => {
            setSettingsOpen(false);
            setActiveSettingTab(null);
            setMobileOpen(false);
          }}
          className="fixed inset-0 bg-black/45 z-30 no-print"
          aria-hidden="true"
        />
      )}

      <aside data-settings-open={settingsOpen}
        onPointerMove={scheduleAutoMin}
        onPointerDown={scheduleAutoMin}
        onKeyDown={scheduleAutoMin}
        onFocusCapture={scheduleAutoMin}
        className={`fixed top-0 bottom-0 left-0 bg-[#343a40] text-[#c2c7d0] flex flex-col z-40 transition-all duration-200 ease-in-out no-print ${
          isMobileRail
            ? `w-[260px] ${
                mobileOpen
                  ? 'translate-x-0 shadow-[0_0_24px_rgba(0,0,0,0.4)]'
                  : '-translate-x-full pointer-events-none'
              }`
            : collapsed
            ? 'w-[60px]'
            : 'w-[250px]'
        }`}
      >
        <div className="h-[57px] flex-none flex items-center gap-2 px-3 border-b border-white/10 text-white text-[1.1rem] font-light">
          {!collapsed && (
            <img
              src="/assets/aistudio/sicepat-logo_7999c04c.png"
              alt="SiCepat Ekspres"
              className="w-[160px] max-h-[45px] object-contain"
            />
          )}
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label={isMobileRail ? 'Tutup menu' : collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className={`bg-transparent border-0 text-[#c2c7d0] hover:text-white text-[1.25rem] px-2 py-1 cursor-pointer ${
              collapsed ? 'mx-auto' : 'ml-auto'
            }`}
          >
            <i className={`bi ${isMobileRail ? 'bi-x-lg text-[1rem]' : 'bi-list'}`} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
          {!collapsed && (
            <p className="px-4 pt-3 pb-1 m-0 text-[0.75rem] tracking-[1px] uppercase text-[#8b929a]">
              Menu
            </p>
          )}

          <nav aria-label="Fitur portal" className="mx-2 mt-1 mb-4">
            {menuLinks.map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                aria-current={activePage === key ? 'page' : undefined}
                aria-label={label}
                title={label}
                onClick={() => {
                  setMobileOpen(false);
                  onNavigate(key as PageRoute);
                }}
                className={menuButtonClass(key)}
              >
                <i className={'bi bi-' + icon} />
                {!collapsed && label}
                {(key === 'workspace' || key === 'live-chat' || key === 'reverse-auction') && (
                  <UnreadBadge count={key === 'workspace' ? unread.topic : key === 'live-chat' ? unread.chat : unread.auction} active={activePage === key} collapsed={collapsed} />
                )}
              </button>
            ))}
          </nav>

          {simulationRole === 'procurement' && (
            <nav aria-label="Data Procurement" className="mx-2 mb-4">
              {([['barang','Barang','box-seam'],['alamat','Alamat','geo-alt']] as const).map(([key,label,icon])=>(
                <button key={key} aria-label={label} title={label} onClick={()=>{setMobileOpen(false);onNavigate(key as PageRoute)}} aria-current={activePage===key?'page':undefined}
                  className={menuButtonClass(key)}>
                  <i className={'bi bi-'+icon}/>{!collapsed&&label}
                </button>
              ))}
            </nav>
          )}

        </div>

        <button
          type="button"
          title="Buka pengaturan"
          onClick={() => {
            setActiveSettingTab(null);
            setSettingsOpen(true);
          }}
          className={`flex items-center gap-2.5 border-0 border-t border-white/10 bg-transparent cursor-pointer text-[#c2c7d0] hover:bg-white/[0.08] text-[0.9rem] text-left w-full shrink-0 ${
            collapsed ? 'justify-center py-3 px-0 mt-auto' : 'px-4 py-3'
          }`}
        >
          <span className="w-8 h-8 rounded-full shrink-0 bg-[#f8d7da] text-[#b02a37] flex items-center justify-center font-semibold text-[0.8rem] overflow-hidden">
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
          </span>
          {!collapsed && (
            <span className="block min-w-0 flex-1">
              <span className="block truncate text-white text-[0.875rem] font-semibold">
                {userName}
              </span>
              <span className="block truncate text-[0.72rem] text-[#8b929a]">
                {simulationRole === 'procurement' ? 'Procurement' : 'Vendor'} · {userRoleLabel}
              </span>
            </span>
          )}
        </button>

        <div
          className={`absolute top-0 bottom-0 left-0 bg-[#343a40] text-[#c2c7d0] flex flex-col overflow-y-auto z-50 transition-transform duration-200 ease-in-out ${
            isMobileRail ? 'w-[260px]' : 'w-[250px]'
          } ${
            settingsOpen
              ? 'translate-x-0 shadow-[4px_0_24px_rgba(0,0,0,0.35)]'
              : '-translate-x-full pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-3 p-4 text-[1.05rem] font-bold text-white border-b border-white/10 shrink-0">
            <button
              type="button"
              aria-label="Kembali"
              onClick={() => {
                if (activeSettingTab) {
                  setActiveSettingTab(null);
                } else {
                  setSettingsOpen(false);
                }
              }}
              className="bg-transparent border-0 text-[#c2c7d0] hover:text-white hover:bg-white/10 text-[1.1rem] p-1.5 rounded-full cursor-pointer"
            >
              <i className="bi bi-arrow-left" />
            </button>
            <span className="truncate">
              {activeSettingMeta ? activeSettingMeta.title : userName}
            </span>
          </div>

          {activeSettingTab ? (
            <div className="p-4 space-y-4 text-[0.85rem] flex-1">
              {activeSettingTab === 'profile' && (
                <div className="space-y-3">
                  <div className="w-16 h-16 rounded-full mx-auto bg-[#f8d7da] text-[#b02a37] flex items-center justify-center text-xl font-semibold overflow-hidden">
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
                  {simulationRole === 'vendor' ? <VendorProfile/> : <div className="border-t border-white/10 pt-3 space-y-2">
                    <div>
                      <span className="block text-[0.72rem] text-[#8b929a]">Nama Aktif</span>
                      <span className="text-white font-semibold">{userName}</span>
                    </div>
                    <div>
                      <span className="block text-[0.72rem] text-[#8b929a]">Peran akun</span>
                      <span className="text-white">
                        {simulationRole === 'procurement' ? 'Tim Procurement' : 'Mitra Vendor'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[0.72rem] text-[#8b929a]">Jabatan / Perusahaan</span>
                      <span className="text-white">{userRoleLabel}</span>
                    </div>
                  </div>}
                </div>
              )}

              {activeSettingTab === 'account' && (
                <div className="space-y-3">
                  <p className="m-0 text-[#c2c7d0] leading-relaxed">
                    Akun portal terhubung dengan sesi e-Procurement SiCepat Ekspres.
                  </p>
                  <div className="p-3 rounded-lg bg-white/5 border border-white/10 space-y-1.5">
                    <span className="block text-xs text-[#8b929a]">Status Autentikasi</span>
                    <span className="block text-white font-semibold">Aktif · Sesi Portal Terverifikasi</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSettingTab(null);
                      setSettingsOpen(false);
                      setMobileOpen(false);
                      onNavigate('login');
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-[#d01f3c] hover:bg-[#bb1a35] text-white border-0 cursor-pointer text-xs font-semibold"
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

              {activeSettingTab === 'notif' && (
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                    <span>Suara pesan masuk</span>
                    <input
                      type="checkbox"
                      checked={soundEnabled}
                      onChange={(e) => setSoundEnabled(e.target.checked)}
                      className="accent-[#d01f3c] w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
                    <span>Notifikasi lelang &amp; RFQ</span>
                    <input
                      type="checkbox"
                      checked={desktopNotif}
                      onChange={(e) => setDesktopNotif(e.target.checked)}
                      className="accent-[#d01f3c] w-4 h-4 cursor-pointer"
                    />
                  </label>
                </div>
              )}

              {activeSettingTab === 'shortcuts' && (
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between items-center py-1 border-b border-white/10">
                    <span>Kirim pesan</span>
                    <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">Enter</kbd>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-white/10">
                    <span>Baris baru pesan</span>
                    <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">Shift+Enter</kbd>
                  </div>
                  <div className="flex justify-between items-center py-1 border-b border-white/10">
                    <span>Tutup panel / modal</span>
                    <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">Esc</kbd>
                  </div>
                </div>
              )}

              {activeSettingTab === 'help' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <p className="m-0 text-white font-semibold">Pusat Bantuan e-Procurement</p>
                  <p className="m-0 text-[#c2c7d0]">
                    Hubungi tim Vendor Ops atau Procurement Support untuk kendala akun, RFQ, dan Submit Penawaran.
                  </p>
                  <div className="p-3 rounded-lg bg-white/5 border border-white/10 space-y-1">
                    <span className="block text-[#8b929a]">Email Dukungan</span>
                    <a href="mailto:procurement@sicepat.com" className="block text-white hover:underline">procurement@sicepat.com</a>
                    <span className="block text-[#8b929a] pt-1">Telepon Kantor</span>
                    <span className="block text-white">021 3020 5050</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="px-4 pt-3 pb-2">
                <div className="flex items-center border border-white/20 rounded-full px-3.5">
                  <i className="bi bi-search text-[#8b929a] text-[0.9rem]" />
                  <input
                    type="search"
                    value={settingsQuery}
                    onChange={(e) => setSettingsQuery(e.target.value)}
                    placeholder="Cari"
                    aria-label="Cari pengaturan"
                    className="flex-1 min-w-0 border-0 outline-none bg-transparent py-[0.45rem] px-2.5 text-[0.9rem] text-white placeholder:text-[#8b929a]"
                  />
                </div>
              </div>

              <div className="w-[80px] h-[80px] rounded-full my-5 mx-auto bg-[#f8d7da] text-[#b02a37] flex items-center justify-center text-[2rem] font-semibold shrink-0 overflow-hidden">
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

              <ul className="list-none m-0 pb-4 p-0">
                {filteredSettings.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={item.action}
                      className="w-full flex items-center gap-4 px-6 py-[0.6rem] bg-transparent border-0 text-left text-inherit hover:bg-white/[0.08] cursor-pointer"
                    >
                      <i className={`bi ${item.icon} text-[1.1rem] text-[#8b929a]`} />
                      <span className="block min-w-0">
                        <span className="block text-[0.95rem]">{item.title}</span>
                        <span className="block text-[0.8rem] text-[#8b929a]">{item.subtitle}</span>
                      </span>
                    </button>
                  </li>
                ))}
                <li>
                  <div className="border-t border-white/10 my-2 mx-6" />
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      setActiveSettingTab(null);
                      setMobileOpen(false);
                      if (onSignOut) {
                        onSignOut();
                      } else {
                        onNavigate('login');
                      }
                    }}
                    className="w-full flex items-center gap-4 px-6 py-[0.6rem] bg-transparent border-0 text-left text-[#ea868f] hover:bg-white/[0.08] cursor-pointer"
                  >
                    <i className="bi bi-box-arrow-right text-[1.1rem] text-[#ea868f]" />
                    <span className="block text-[0.95rem]">Keluar</span>
                  </button>
                </li>
              </ul>
            </>
          )}
        </div>
      </aside>

      {/* Desktop-only left spacer matching sidebar width */}
      {!isMobileRail && (
        <div
          className={`shrink-0 transition-all duration-200 no-print ${
            sidebarMini ? 'w-[60px]' : 'w-[250px]'
          }`}
        />
      )}
    </>
  );
}




