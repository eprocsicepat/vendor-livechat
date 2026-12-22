import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type {
  ContactColor,
  DirectThread,
  PageRoute,
  ProcurementMember,
  SimulationRole,
  ThreadMessage,
  VendorContact,
} from '../types/chat';
import AppSidebar from './AppSidebar';

interface LiveChatPageProps {
  account: { name: string; role: 'vendor' | 'procurement' | 'admin' };
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  procurementDeskMuted: boolean;
  procurementDeskFav: boolean;
  threads: Record<string, DirectThread>;
  onSendMessage: (vendorId: string, text: string) => Promise<boolean>;
  onMarkAllRead: (readerRole: SimulationRole) => void;
  onNavigate: (page: PageRoute) => void;
  onActiveThreadVendorChange?: (vendorId: string | null) => void;
  onSignOut?: () => void;
  initialTargetId?: string | null;
  directoryVendors?: VendorContact[];
  onStartChat?: (vendorId: string) => void;
}

type FilterMode = 'all' | 'unread' | 'fav';

interface ContactListItem {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string;
  isDeskChannel?: boolean;
  colorClass: ContactColor;
  online: boolean;
  muted: boolean;
  fav: boolean;
  subtitle: string;
  infoCompany: string;
  infoRole: string;
  email: string;
  phone: string;
  time: string;
  unread: number;
  preview: string;
  lastFromMe: boolean;
  updatedAt: number;
}

const PROCUREMENT_DESK_ID = 'procurement-desk';
const QUICK_EMOJIS = ['👍', '🙏', '✅', '📄', '📦', '😊', '🤝', '🕒'];

const OVERSCAN_ROWS = 8;

// Alamat email PIC Procurement — selaras dengan halaman Our Team (klik nama = buka email).
const PIC_MAILTO: Record<string, string> = {
  'Kiki Permana': 'mailto:kikipermana@sicepat.com?cc=sishi.surya@sicepat.com,melisa@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com',
  'Sishi Surya Watakushi': 'mailto:sishi.surya@sicepat.com?cc=kikipermana@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com',
  'Melisa': 'mailto:melisa@sicepat.com?cc=kikipermana@sicepat.com,VendorManagement@sicepat.com,Procurement@sicepat.com',
  'Dwi Surya Ningrum': 'mailto:dwisurya@sicepat.com?cc=Khaerani.fitriah@sicepat.com,svo@sicepat.com,Procurement@sicepat.com',
  'Khaerani Fitriah Hafid': 'mailto:Khaerani.fitriah@sicepat.com?cc=dwisurya@sicepat.com,svo@sicepat.com,Procurement@sicepat.com',
  'Anddhieka Sulissetiawan': 'mailto:anddhieka@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com',
  'Reo Genta Kamandanu': 'mailto:reo.genta@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com',
  'Mega Intan Mulyani Putri': 'mailto:mega.intan@sicepat.com?cc=teguh.firmansyah@sicepat.com,cna@sicepat.com,Procurement@sicepat.com',
  'Suhartini': 'mailto:suhartini@sicepat.com?cc=Procurement@sicepat.com',
  'Teguh Firmansyah': 'mailto:teguh.firmansyah@sicepat.com?cc=suhartini@sicepat.com,Procurement@sicepat.com',
};
function picMailto(m: ProcurementMember): string {
  const known = PIC_MAILTO[m.name];
  if (known) return known;
  if (m.email) return `mailto:${m.email}`;
  const local = m.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `mailto:${local}@sicepat.com?cc=Procurement@sicepat.com`;
}

export default function LiveChatPage({
  account,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  procurementDeskMuted,
  procurementDeskFav,
  threads,
  onSendMessage,
  onMarkAllRead,
  onNavigate,
  onActiveThreadVendorChange,
  onSignOut,
  initialTargetId,
  directoryVendors,
  onStartChat,
}: LiveChatPageProps) {
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(
    initialTargetId ?? null
  );
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string,string>>({});
  const pendingSends = useRef(new Set<string>());
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [infoOpen, setInfoOpen] = useState(false);
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatQuery, setNewChatQuery] = useState('');
  const [inChatMobile, setInChatMobile] = useState(Boolean(initialTargetId));
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [scrollTop, setScrollTop] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(520);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const conversationRef = useRef<HTMLElement>(null);
  const followEnd = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const contactSearchRef = useRef<HTMLInputElement | null>(null);
  const messageSearchInputRef = useRef<HTMLInputElement | null>(null);
  const contactsListRef = useRef<HTMLDivElement | null>(null);
  const contactMenuRef = useRef<HTMLDivElement | null>(null);
  const newChatRef = useRef<HTMLDivElement | null>(null);
  const emojiPickerRef = useRef<HTMLDivElement | null>(null);

  const activeVendor = useMemo(
    () => vendors.find((v) => v.id === activeVendorId) ?? vendors[0],
    [vendors, activeVendorId]
  );

  const activeProcurement = useMemo(
    () => procurementMembers.find((m) => m.id === activeProcurementId),
    [procurementMembers, activeProcurementId]
  );

  const currentUserName = account.name;
  const currentUserAvatar =
    simulationRole === 'vendor' ? activeVendor?.avatarUrl : activeProcurement?.avatarUrl;
  const currentUserRoleLabel =
    account.role === 'admin' ? 'Super Admin' : account.role === 'vendor' ? activeVendor?.company || 'Vendor' : 'Procurement';

  useEffect(() => {
    if (messageSearchOpen) {
      messageSearchInputRef.current?.focus();
    }
  }, [messageSearchOpen]);

  useEffect(() => {
    if (!contactMenuOpen && !showEmojiPicker && !infoOpen && !messageSearchOpen && !newChatOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (contactMenuOpen && contactMenuRef.current && !contactMenuRef.current.contains(target)) {
        setContactMenuOpen(false);
      }
      if (showEmojiPicker && emojiPickerRef.current && !emojiPickerRef.current.contains(target)) {
        setShowEmojiPicker(false);
      }
      if (
        newChatOpen && newChatRef.current && !newChatRef.current.contains(target) &&
        !(target as Element).closest?.('[data-newchat-toggle]')
      ) {
        setNewChatOpen(false);
      }
    };

    const handleKeyDownWindow = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContactMenuOpen(false);
        setShowEmojiPicker(false);
        setInfoOpen(false);
        setNewChatOpen(false);
        if (messageSearchOpen) {
          setMessageSearchOpen(false);
          setMessageSearchQuery('');
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDownWindow);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDownWindow);
    };
  }, [contactMenuOpen, showEmojiPicker, infoOpen, messageSearchOpen, newChatOpen]);

  const newChatItems = useMemo(() => {
    if (!newChatOpen) return [];
    const q = newChatQuery.trim().toLowerCase();
    return (directoryVendors ?? [])
      .filter((v) => !q || v.name.toLowerCase().includes(q) || v.company.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [directoryVendors, newChatQuery, newChatOpen]);

  const listItems: ContactListItem[] = useMemo(() => {
    if (simulationRole === 'vendor') {
      if (!activeVendor) return [];
      const thread = threads[activeVendor.id];
      const hasLoadedMsgs = Boolean(thread && thread.messages.length > 0);
      const msgs = hasLoadedMsgs
        ? thread!.messages
        : thread?.messageCount === 0
        ? []
        : activeVendor.defaultMessages;
      const lastMsg = msgs[msgs.length - 1];
      const previewText =
        thread && thread.lastPreview !== undefined
          ? thread.lastPreview === ''
            ? 'Belum ada pesan'
            : thread.lastSender === 'procurement' && thread.lastSenderName
            ? `${thread.lastSenderName}: ${thread.lastPreview}`
            : thread.lastPreview
          : lastMsg
          ? lastMsg.sender === 'procurement'
            ? `${lastMsg.senderName}: ${lastMsg.text}`
            : lastMsg.text
          : 'Hubungi Tim Procurement SiCepat Ekspres';

      return [
        {
          id: PROCUREMENT_DESK_ID,
          name: 'Procurement SiCepat',
          initials: 'PS',
          isDeskChannel: true,
          colorClass: 'bg-[#f8d7da] text-[#b02a37]',
          online: procurementMembers.some(m=>m.online),
          muted: procurementDeskMuted,
          fav: procurementDeskFav,
          subtitle: procurementMembers.length ? `Layanan Procurement · ${procurementMembers.filter(m=>m.online).length} Online` : 'Layanan Procurement',
          infoCompany: 'PT SiCepat Ekspres Indonesia',
          infoRole: 'Customer Service & Pengadaan',
          email: 'procurement@sicepat.com',
          phone: '021 3020 5050',
          time: thread?.lastTime ?? activeVendor.baseTime,
          unread: thread?.unreadForVendor ?? 0,
          preview: previewText,
          lastFromMe: (thread?.lastSender ?? lastMsg?.sender) === 'vendor',
          updatedAt: thread?.updatedAt ?? 0,
        },
      ];
    }

    const items: ContactListItem[] = vendors.map((v, idx) => {
      const thread = threads[v.id];
      const hasLoadedMsgs = Boolean(thread && thread.messages.length > 0);
      const msgs = hasLoadedMsgs
        ? thread!.messages
        : thread?.messageCount === 0
        ? []
        : v.defaultMessages;
      const lastMsg = msgs[msgs.length - 1];
      const unread = thread ? thread.unreadForProcurement : v.baseUnread;
      const previewText =
        thread && thread.lastPreview !== undefined
          ? thread.lastPreview === ''
            ? 'Belum ada pesan'
            : thread.lastSender === 'procurement' && thread.lastSenderName
            ? `${thread.lastSenderName}: ${thread.lastPreview}`
            : thread.lastPreview
          : lastMsg
          ? lastMsg.sender === 'procurement'
            ? `${lastMsg.senderName}: ${lastMsg.text}`
            : lastMsg.text
          : v.basePreview;

      return {
        id: v.id,
        name: v.name,
        initials: v.initials,
        avatarUrl: v.avatarUrl,
        colorClass: v.colorClass,
        online: v.online,
        muted: v.muted,
        fav: v.fav,
        subtitle: v.company,
        infoCompany: v.company,
        infoRole: 'Vendor',
        email: v.email,
        phone: v.phone,
        time: thread?.lastTime ?? v.baseTime,
        unread,
        preview: previewText,
        lastFromMe: (thread?.lastSender ?? lastMsg?.sender) === 'procurement',
        updatedAt: thread ? thread.updatedAt : -idx,
      };
    });

    items.sort((a, b) => b.updatedAt - a.updatedAt);
    return items;
  }, [
    simulationRole,
    threads,
    activeVendor,
    procurementMembers,
    procurementDeskMuted,
    procurementDeskFav,
    vendors,
  ]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listItems.filter((item) => {
      const matchesFilter =
        filterMode === 'unread'
          ? item.unread > 0
          : filterMode === 'fav'
          ? item.fav
          : true;
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.time.toLowerCase().includes(q)
      );
    });
  }, [listItems, searchQuery, filterMode]);

  const activeTarget = useMemo(
    () => (selectedTargetId ? listItems.find((item) => item.id === selectedTargetId) ?? null : null),
    [listItems, selectedTargetId]
  );

  const activeThreadVendorId =
    simulationRole === 'vendor' ? activeVendor?.id ?? null : activeTarget?.id ?? null;
  const messageText=(activeThreadVendorId && drafts[activeThreadVendorId]) || '';
  const setMessageText=(text:string)=>{
    if(activeThreadVendorId)setDrafts(prev=>({...prev,[activeThreadVendorId]:text}));
  };

  useEffect(() => {
    // Perubahan lebar sidebar juga bisa menyembunyikan percakapan tanpa resize jendela.
    const conversation = conversationRef.current;
    if (!conversation) return;
    const sync = () => onActiveThreadVendorChange?.(
      !document.hidden && conversation.clientWidth && selectedTargetId ? activeThreadVendorId : null
    );
    const observer = new ResizeObserver(sync);
    observer.observe(conversation);
    sync();
    document.addEventListener('visibilitychange',sync);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('visibilitychange',sync);
    };
  }, [selectedTargetId, activeThreadVendorId, inChatMobile, onActiveThreadVendorChange]);

  const activeMessages: ThreadMessage[] = useMemo(() => {
    if (!activeTarget || !activeThreadVendorId) return [];
    const thread = threads[activeThreadVendorId];
    if (thread && (thread.messages.length > 0 || thread.messageCount === 0)) {
      return thread.messages;
    }
    const vendor = vendors.find((v) => v.id === activeThreadVendorId);
    return vendor?.defaultMessages ?? [];
  }, [activeTarget, activeThreadVendorId, threads, vendors]);

  useEffect(() => {
    followEnd.current = true;
  }, [selectedTargetId]);
  useEffect(() => {
    if (followEnd.current) messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [selectedTargetId, activeMessages.length]);

  useEffect(() => {
    const el = contactsListRef.current;
    if (!el) return;
    const updateHeight = () => {
      setListViewportHeight(el.clientHeight || 520);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (contactsListRef.current) {
      contactsListRef.current.scrollTop = 0;
    }
    setScrollTop(0);
  }, [searchQuery, filterMode, simulationRole, activeProcurementId, activeVendorId]);

  const contactRowHeight = simulationRole === 'vendor' ? 72 : 56;
  const totalHeight = filteredItems.length * contactRowHeight;
  const startIndex = Math.max(0, Math.floor(scrollTop / contactRowHeight) - OVERSCAN_ROWS);
  const endIndex = Math.min(
    filteredItems.length,
    Math.ceil((scrollTop + listViewportHeight) / contactRowHeight) + OVERSCAN_ROWS
  );
  const visibleItems = filteredItems.slice(startIndex, endIndex);
  const topSpacerHeight = startIndex * contactRowHeight;
  const bottomSpacerHeight = Math.max(0, (filteredItems.length - endIndex) * contactRowHeight);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const handleSelectContact = (targetId: string) => {
    setSelectedTargetId(targetId);
    setMessageSearchOpen(false);
    setMessageSearchQuery('');
    setInfoOpen(false);
    setShowEmojiPicker(false);

    setInChatMobile(true);
  };

  useEffect(() => {
    setSelectedTargetId(initialTargetId ?? null);
    setInChatMobile(Boolean(initialTargetId));
    setInfoOpen(false);
    setContactMenuOpen(false);
    setShowEmojiPicker(false);
    setMessageSearchOpen(false);
    setMessageSearchQuery('');
  }, [initialTargetId]);

  const handleSend = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = messageText.trim();
    const recipient=activeThreadVendorId;
    if (!trimmed || !recipient || pendingSends.current.has(recipient)) return;
    pendingSends.current.add(recipient);
    followEnd.current = true;
    setSending(new Set(pendingSends.current));
    setShowEmojiPicker(false);
    try{
      if(await onSendMessage(recipient,trimmed)){
        setDrafts(prev=>prev[recipient]===messageText?{...prev,[recipient]:''}:prev);
      }
    }finally{
      pendingSends.current.delete(recipient);
      setSending(new Set(pendingSends.current));
    }
  };
  useEffect(()=>{adjustTextareaHeight();},[activeThreadVendorId,messageText]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const visibleMessages = useMemo(() => {
    const q = messageSearchQuery.toLowerCase();
    return !q ? activeMessages : activeMessages.filter(m =>
      m.text.toLowerCase().includes(q) || m.senderName.toLowerCase().includes(q));
  }, [activeMessages, messageSearchQuery]);

  return (
    <div className="h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row overflow-hidden">
      <AppSidebar
        activePage="live-chat"
        portalRole={account.role}
        userName={currentUserName}
        userAvatarUrl={currentUserAvatar}
        userRoleLabel={currentUserRoleLabel}
        simulationRole={simulationRole}
        activeVendorId={activeVendorId}
        activeProcurementId={activeProcurementId}
        vendors={vendors}
        procurementMembers={procurementMembers}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />

      <div className="flex-1 flex flex-col min-h-0 min-w-0">
        <div className="@container flex-1 flex flex-col p-0 min-h-0">
          <div className="grid grid-cols-1 @min-[48rem]:grid-cols-[340px_1fr] @min-[62rem]:grid-cols-[380px_1fr] flex-1 min-h-0 m-0 overflow-hidden relative bg-white text-[#212529]">
            {/* Contacts Column */}
            <aside
              className={`${
                inChatMobile ? 'hidden @min-[48rem]:flex' : 'flex'
              } relative bg-[#f8f9fa] border-r border-[#dee2e6] flex-col min-h-0 overflow-hidden`}
            >
              {newChatOpen && simulationRole !== 'vendor' && (
                <div ref={newChatRef} className="absolute inset-0 z-40 bg-white flex flex-col min-h-0">
                  <div className="flex items-center justify-between px-4 py-[0.6rem] shrink-0 border-b border-[#dee2e6]">
                    <span className="text-[1.05rem] font-bold truncate">Mulai chat baru</span>
                    <button
                      type="button"
                      title="Tutup pilihan vendor"
                      aria-label="Tutup pilihan vendor"
                      onClick={() => setNewChatOpen(false)}
                      className="bg-transparent border-0 text-[#6c757d] text-[1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef]"
                    >
                      <i className="bi bi-x-lg" />
                    </button>
                  </div>
                  <div className="px-4 py-2 shrink-0">
                    <input
                      type="text"
                      value={newChatQuery}
                      onChange={(e) => setNewChatQuery(e.target.value)}
                      placeholder="Cari nama vendor / perusahaan..."
                      aria-label="Cari vendor untuk chat baru"
                      className="w-full border border-[#dee2e6] rounded-lg px-3 py-2 text-[0.85rem] bg-[#f8f9fa] focus:outline-none focus:border-[#d01f3c]"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    {newChatItems.length === 0 && (
                      <p className="px-4 py-3 text-[0.85rem] text-[#6c757d]">Tidak ada vendor yang cocok.</p>
                    )}
                    {newChatItems.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setNewChatOpen(false);
                          onStartChat?.(v.id);
                          handleSelectContact(v.id);
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left bg-transparent border-0 border-b border-[#f1f3f5] hover:bg-[#f8f9fa] cursor-pointer"
                      >
                        <span className={`w-10 h-10 rounded-full flex items-center justify-center text-[0.8rem] font-bold shrink-0 ${v.colorClass}`}>
                          {v.initials}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.9rem] font-semibold truncate text-[#212529]">{v.name}</span>
                          <span className="block text-[0.78rem] text-[#6c757d] truncate">{v.company}</span>
                        </span>
                        {vendors.some((c) => c.id === v.id) && (
                          <i className="bi bi-chat-square-text text-[#6c757d] shrink-0" title="Sudah ada obrolan" />
                        )}
                      </button>
                    ))}
                  </div>
                  <p className="px-4 py-2 text-[0.75rem] text-[#6c757d] border-t border-[#dee2e6] shrink-0">
                    Pilih vendor untuk membuka obrolan — pesan pertama Anda memulai percakapan.
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-[0.6rem] shrink-0">
                <span className="text-[1.2rem] font-bold truncate">Procurement Chat</span>
                {simulationRole !== 'vendor' && (
                <div className="flex items-center gap-1 relative shrink-0" ref={contactMenuRef}>
                  <button
                    type="button"
                    data-newchat-toggle
                    title="Mulai chat baru dengan vendor"
                    aria-label="Mulai chat baru dengan vendor"
                    aria-expanded={newChatOpen}
                    onClick={() => {
                      setContactMenuOpen(false);
                      setNewChatQuery('');
                      setNewChatOpen((prev) => !prev);
                    }}
                    className="bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef]"
                  >
                    <i className="bi bi-plus-square" />
                  </button>
                  <button
                    type="button"
                    title="Menu daftar obrolan"
                    aria-label="Menu daftar obrolan"
                    aria-expanded={contactMenuOpen}
                    onClick={() => setContactMenuOpen((prev) => !prev)}
                    className="bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef]"
                  >
                    <i className="bi bi-three-dots-vertical" />
                  </button>

                  {contactMenuOpen && (
                    <div className="absolute right-0 top-10 w-56 bg-white border border-[#dee2e6] rounded-lg shadow-lg py-1 z-30 text-[0.85rem]">
                      <button
                        type="button"
                        onClick={() => {
                          onMarkAllRead(simulationRole);
                          setContactMenuOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 bg-transparent border-0 hover:bg-[#f8f9fa] text-[#212529] cursor-pointer flex items-center gap-2.5"
                      >
                        <i className="bi bi-check2-all text-[#087990]" />
                        <span>Tandai semua dibaca</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMode('all');
                          setSearchQuery('');
                          setContactMenuOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 bg-transparent border-0 hover:bg-[#f8f9fa] text-[#212529] cursor-pointer flex items-center gap-2.5"
                      >
                        <i className="bi bi-funnel text-[#6c757d]" />
                        <span>Reset filter kontak</span>
                      </button>
                      <a href="#/live-chat-full" onClick={()=>setContactMenuOpen(false)} className="flex items-center gap-2.5 px-3.5 py-2 hover:bg-[#f8f9fa]">
                        <i className="bi bi-chat-square-text text-[#6c757d]"/>
                        <span>Antrean dan kinerja agen</span>
                      </a>
                      <div className="border-t border-[#dee2e6] my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onNavigate('reverse-auction');
                        }}
                        className="w-full text-left px-3.5 py-2 bg-transparent border-0 hover:bg-[#f8f9fa] text-[#212529] cursor-pointer flex items-center gap-2.5"
                      >
                        <i className="bi bi-lightning-charge-fill text-[#d01f3c]" />
                        <span>Buka Submit Penawaran</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onNavigate('dashboard');
                        }}
                        className="w-full text-left px-3.5 py-2 bg-transparent border-0 hover:bg-[#f8f9fa] text-[#212529] cursor-pointer flex items-center gap-2.5"
                      >
                        <i className="bi bi-speedometer2 text-[#6c757d]" />
                        <span>Kembali ke Dashboard</span>
                      </button>
                    </div>
                  )}
                </div>
                )}
              </div>

              <div className="px-3 pt-0.5 pb-1 shrink-0">
                <div className="flex items-center bg-white border border-[#dee2e6] rounded-[8px] px-3">
                  <span className="flex items-center text-[#6c757d] text-[0.9rem]">
                    <i className="bi bi-search" />
                  </span>
                  <input
                    ref={contactSearchRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      simulationRole === 'vendor'
                        ? 'Cari layanan Procurement...'
                        : 'Cari vendor, perusahaan, atau bulan'
                    }
                    aria-label="Cari kontak"
                    className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[#212529] text-[0.9rem] py-2 px-3 placeholder:text-[#6c757d]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 px-3 pt-[0.4rem] pb-[0.6rem] shrink-0">
                {(
                  [
                    ['all', 'Semua'],
                    ['unread', 'Belum dibaca'],
                    ['fav', 'Favorit'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`border-0 cursor-pointer text-[0.8rem] px-[0.8rem] py-1 rounded-full transition-colors whitespace-nowrap shrink-0 ${
                      filterMode === mode
                        ? 'bg-[#f8d7da] text-[#d01f3c] font-semibold'
                        : 'bg-[#e9ecef] text-[#6c757d] hover:bg-[#dee2e6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between px-4 pt-[0.3rem] pb-1 shrink-0">
                <p className="m-0 text-[0.8rem] text-[#6c757d]">
                  {simulationRole === 'vendor'
                    ? 'Layanan Procurement'
                    : `Daftar Vendor (${filteredItems.length.toLocaleString('id-ID')})`}
                </p>
              </div>

              <div
                ref={contactsListRef}
                onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                className="flex-1 overflow-y-auto min-h-0"
              >
                {filteredItems.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-[0.875rem] text-[#6c757d] m-0 mb-2">
                      Tidak ada kontak yang cocok.
                    </p>
                    {(filterMode !== 'all' || searchQuery.trim() !== '') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMode('all');
                          setSearchQuery('');
                        }}
                        className="px-3 py-1 text-[0.8rem] font-semibold text-[#d01f3c] bg-[#f8d7da]/60 hover:bg-[#f8d7da] border-0 rounded-full cursor-pointer"
                      >
                        Tampilkan semua
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ height: `${totalHeight}px` }} className="relative">
                    {topSpacerHeight > 0 && <div style={{ height: `${topSpacerHeight}px` }} />}
                    {visibleItems.map((item) => {
                      const isActive = item.id === activeTarget?.id;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectContact(item.id)}
                          style={{ height: contactRowHeight }}
                          className={`w-full flex items-center gap-3 px-4 border-0 text-left cursor-pointer text-inherit transition-colors ${
                            isActive
                              ? 'bg-[#e9ecef]'
                              : 'bg-transparent hover:bg-white'
                          }`}
                        >
                          <span
                            className={`relative shrink-0 ${item.isDeskChannel ? 'size-[49px]' : 'size-10'} rounded-full flex items-center justify-center font-semibold text-[0.9rem] ${
                              item.isDeskChannel ? 'bg-[#d01f3c] text-white' : item.colorClass
                            }`}
                          >
                            {item.isDeskChannel ? (
                              <i className="bi bi-headset text-[1.25rem]" />
                            ) : item.avatarUrl ? (
                              <img
                                src={item.avatarUrl}
                                alt={item.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover rounded-full"
                              />
                            ) : (
                              item.initials
                            )}
                            {item.online && (
                              <span className="absolute bottom-[2px] right-[2px] w-[10px] h-[10px] bg-[#198754] border-2 border-[#f8f9fa] rounded-full" />
                            )}
                          </span>

                          <span className="flex-1 min-w-0 h-full flex flex-col justify-center border-b border-[#dee2e6]">
                            <span className="flex justify-between items-baseline gap-2">
                              <span className="text-[0.96rem] text-[#212529] truncate font-semibold">
                                {item.name}
                              </span>
                              <span
                                className={`text-[0.75rem] shrink-0 ${
                                  item.unread ? 'text-[#d01f3c] font-semibold' : 'text-[#6c757d]'
                                }`}
                              >
                                {item.time}
                              </span>
                            </span>
                            {item.isDeskChannel && (
                              <span className="block text-[0.75rem] text-[#6c757d] truncate">{item.subtitle}</span>
                            )}
                            <span className="flex justify-between items-baseline gap-2">
                              <span
                                className={`text-[0.82rem] flex items-center gap-[0.3rem] min-w-0 ${
                                  item.unread ? 'text-[#212529] font-medium' : 'text-[#6c757d]'
                                }`}
                              >
                                {item.lastFromMe && (
                                  <i className="bi bi-check2 text-[0.9rem] shrink-0 text-[#687883]" role="img" aria-label="Terkirim" title="Terkirim" />
                                )}
                                <span className="truncate">{item.preview}</span>
                              </span>
                              {item.unread > 0 && (
                                <span className="bg-[#d01f3c] text-white text-[0.7rem] font-bold rounded-full px-[0.45rem] py-[0.05rem] shrink-0">
                                  {item.unread}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    {bottomSpacerHeight > 0 && (
                      <div style={{ height: `${bottomSpacerHeight}px` }} />
                    )}
                  </div>
                )}
              </div>
            </aside>

            {/* Conversation Column */}
            <section
              ref={conversationRef}
              className={`${
                inChatMobile ? 'flex' : 'hidden @min-[48rem]:flex'
              } flex-col min-h-0 overflow-hidden`}
            >
              {!activeTarget ? (
                <div className="flex-1 bg-[#f8f9fa] flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-[#e9ecef] text-[#6c757d] flex items-center justify-center mb-4">
                    <i
                      className={`bi ${
                        simulationRole === 'vendor' ? 'bi-headset' : 'bi-chat-text'
                      } text-2xl`}
                    />
                  </div>
                  <p className="text-[1.125rem] font-semibold text-[#212529] m-0 mb-1">
                    {simulationRole === 'vendor'
                      ? 'Layanan Procurement SiCepat'
                      : 'Inbox Vendor Procurement'}
                  </p>
                  <p className="text-[0.9rem] text-[#6c757d] m-0 max-w-sm">
                    {simulationRole === 'vendor'
                      ? 'Klik Procurement SiCepat di sebelah kiri untuk membuka percakapan terpadu dengan Tim Procurement.'
                      : 'Pilih 1 Vendor di sebelah kiri untuk melihat riwayat dan membalas pesan atas nama PIC Anda.'}
                  </p>
                </div>
              ) : (
                <>
                  <header className="px-4 py-[0.6rem] bg-white border-b border-[#dee2e6] flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      title="Kembali ke daftar kontak"
                      aria-label="Kembali ke daftar kontak"
                      onClick={() => setInChatMobile(false)}
                      className="@min-[48rem]:hidden inline-flex bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef] shrink-0"
                    >
                      <i className="bi bi-arrow-left" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setInfoOpen((prev) => !prev)}
                      aria-label="Buka info kontak"
                      className={`relative shrink-0 w-[40px] h-[40px] rounded-full border-0 p-0 flex items-center justify-center font-semibold text-[0.9rem] cursor-pointer ${
                        activeTarget.isDeskChannel
                          ? 'bg-[#d01f3c] text-white'
                          : activeTarget.colorClass
                      }`}
                    >
                      {activeTarget.isDeskChannel ? (
                        <i className="bi bi-headset text-[1.1rem]" />
                      ) : activeTarget.avatarUrl ? (
                        <img
                          src={activeTarget.avatarUrl}
                          alt={activeTarget.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover rounded-full"
                        />
                      ) : (
                        activeTarget.initials
                      )}
                      {activeTarget.online && (
                        <span className="absolute bottom-[1px] right-[1px] w-[10px] h-[10px] bg-[#198754] border-2 border-[#f8f9fa] rounded-full" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setInfoOpen((prev) => !prev)}
                      className="flex-1 min-w-0 cursor-pointer bg-transparent border-0 p-0 text-left"
                    >
                      <span className="block font-semibold text-[#212529] truncate">
                        {activeTarget.name}
                      </span>
                      <span className="text-[#6c757d] text-[0.8rem] flex items-center gap-1.5 min-w-0">
                        <i
                          className={`bi bi-circle-fill text-[0.5rem] shrink-0 ${
                            activeTarget.online ? 'text-[#198754]' : 'text-[#6c757d]'
                          }`}
                        />
                        <span className="truncate">
                          {activeTarget.subtitle}
                          {activeTarget.online
                            ? (activeTarget.isDeskChannel ? '' : ' · Online')
                            : ` · Terakhir aktif ${activeTarget.time}`}
                        </span>
                      </span>
                    </button>

                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        title="Cari pesan"
                        aria-label="Cari pesan"
                        onClick={() => {
                          setMessageSearchOpen((prev) => !prev);
                          setMessageSearchQuery('');
                        }}
                        className="bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef]"
                      >
                        <i className="bi bi-search" />
                      </button>
                      <button
                        type="button"
                        title="Info kontak"
                        aria-label="Info kontak"
                        onClick={() => setInfoOpen((prev) => !prev)}
                        className="bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef]"
                      >
                        <i className="bi bi-three-dots-vertical" />
                      </button>
                    </div>
                  </header>

                  {messageSearchOpen && (
                    <div className="px-4 py-2 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center gap-2 shrink-0">
                      <i className="bi bi-search text-[#6c757d] text-[0.9rem]" />
                      <input
                        ref={messageSearchInputRef}
                        type="search"
                        value={messageSearchQuery}
                        onChange={(e) => setMessageSearchQuery(e.target.value)}
                        placeholder="Cari pesan atau nama PIC..."
                        aria-label="Cari dalam obrolan"
                        className="flex-1 min-w-0 bg-white border border-[#dee2e6] rounded px-3 py-1 text-[0.875rem] outline-none focus:border-[#d01f3c]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setMessageSearchOpen(false);
                          setMessageSearchQuery('');
                        }}
                        className="bg-transparent border-0 text-[#6c757d] hover:text-[#212529] cursor-pointer px-1"
                        aria-label="Tutup pencarian pesan"
                      >
                        <i className="bi bi-x-lg" />
                      </button>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto px-[4%] py-4 bg-[#f8f9fa] min-h-0"
                    onScroll={({currentTarget: box}) => {
                      followEnd.current = box.scrollHeight - box.clientHeight - box.scrollTop < 48;
                    }}>
                    {visibleMessages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-[#6c757d] px-4">
                        <p className="text-[0.9rem] m-0">
                          {messageSearchQuery.trim()
                            ? `Tidak ada pesan yang cocok dengan "${messageSearchQuery}".`
                            : `Belum ada pesan dengan ${activeTarget.name}. Ketik pesan di bawah untuk memulai.`}
                        </p>
                      </div>
                    ) : (
                      <MessageList messages={visibleMessages} target={activeTarget.id} role={simulationRole}/>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  <form
                    onSubmit={handleSend}
                    className="relative px-3 sm:px-4 py-2 bg-white border-t border-[#dee2e6] flex items-end gap-2 shrink-0"
                  >
                    {showEmojiPicker && (
                      <div
                        ref={emojiPickerRef}
                        className="absolute bottom-14 left-4 bg-white border border-[#dee2e6] rounded-lg shadow-md p-2 flex flex-wrap max-w-[calc(100%-2rem)] gap-1 z-10"
                      >
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setMessageText(messageText + emoji);
                              textareaRef.current?.focus();
                            }}
                            className="bg-transparent border-0 text-lg cursor-pointer p-1 rounded hover:bg-[#e9ecef]"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      title="Pilih emoji"
                      aria-label="Pilih emoji"
                      onClick={() => setShowEmojiPicker((prev) => !prev)}
                      className="bg-transparent border-0 text-[#6c757d] text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef] shrink-0"
                    >
                      <i className="bi bi-emoji-smile" />
                    </button>

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={messageText}
                      onChange={(e) => {
                        setMessageText(e.target.value);
                        adjustTextareaHeight();
                      }}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        simulationRole === 'vendor'
                          ? 'Ketik pesan ke Tim Procurement SiCepat'
                          : `Balas ke ${activeTarget.name} sebagai ${currentUserName}`
                      }
                      aria-label="Ketik pesan"
                      className="flex-1 min-w-0 bg-white border border-[#dee2e6] outline-none rounded-[8px] px-[0.9rem] py-[0.6rem] text-[#212529] text-[0.95rem] leading-[1.4] resize-none overflow-y-auto max-h-[calc(8*1.4em+1.2rem)] placeholder:text-[#6c757d]"
                    />

                    <button
                      type="submit"
                      disabled={!messageText.trim() || Boolean(activeThreadVendorId && sending.has(activeThreadVendorId))}
                      title="Kirim pesan"
                      aria-label="Kirim pesan"
                      className="bg-transparent border-0 text-[#d01f3c] disabled:text-[#adb5bd] disabled:cursor-not-allowed text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-[#e9ecef] shrink-0"
                    >
                      <i className="bi bi-send-fill" />
                    </button>
                  </form>
                </>
              )}
            </section>

            {/* Contact Info Slide-Over Backdrop & Panel */}
            {activeTarget && infoOpen && (
              <div
                onClick={() => setInfoOpen(false)}
                className="absolute inset-0 bg-black/25 z-10"
                aria-hidden="true"
              />
            )}
            {activeTarget && (
              <div
                className={`absolute top-0 bottom-0 right-0 w-[400px] max-w-full bg-[#343a40] text-[#c2c7d0] border-l border-white/10 transition-transform duration-200 ease-in-out flex flex-col z-20 ${
                  infoOpen ? 'translate-x-0 shadow-[-4px_0_20px_rgba(0,0,0,0.25)]' : 'translate-x-full pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 font-semibold text-white shrink-0">
                  <button
                    type="button"
                    aria-label="Tutup info kontak"
                    onClick={() => setInfoOpen(false)}
                    className="bg-transparent border-0 text-[#c2c7d0] hover:text-white text-[1.1rem] p-[0.4rem] cursor-pointer rounded-full hover:bg-white/10"
                  >
                    <i className="bi bi-x-lg" />
                  </button>
                  <span>Info kontak</span>
                </div>

                <div className="flex-1 overflow-y-auto">
                  <div
                    className={`w-[120px] h-[120px] rounded-full mt-6 mb-3 mx-auto flex items-center justify-center text-[2.5rem] font-semibold overflow-hidden ${
                      activeTarget.isDeskChannel
                        ? 'bg-[#d01f3c] text-white'
                        : activeTarget.colorClass
                    }`}
                  >
                    {activeTarget.isDeskChannel ? (
                      <i className="bi bi-headset text-[3rem]" />
                    ) : activeTarget.avatarUrl ? (
                      <img
                        src={activeTarget.avatarUrl}
                        alt={activeTarget.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      activeTarget.initials
                    )}
                  </div>
                  <p className="text-center m-0 px-4 text-[1.25rem] font-semibold text-white">
                    {activeTarget.name}
                  </p>
                  <p className="text-center mt-[0.1rem] mb-0 px-4 text-[#8b929a] text-[0.9rem]">
                    {activeTarget.infoRole}
                  </p>

                  <div className="flex flex-col items-center gap-1 my-4 text-[0.8rem] text-[#8b929a]">
                    <button
                      type="button"
                      title="Cari dalam obrolan"
                      aria-label="Cari dalam obrolan"
                      onClick={() => {
                        setInfoOpen(false);
                        setMessageSearchOpen(true);
                      }}
                      className="bg-white/10 border-0 text-[#c2c7d0] hover:text-white rounded-full w-[40px] h-[40px] flex items-center justify-center cursor-pointer"
                    >
                      <i className="bi bi-search" />
                    </button>
                    <span>Cari</span>
                  </div>

                  <div className="border-t border-b border-white/10 py-2 mb-2">
                    <p className="flex flex-col px-6 py-[0.4rem] m-0">
                      <span className="text-[0.8rem] text-[#8b929a]">Perusahaan</span>
                      <span className="text-[0.95rem] text-white break-words">{activeTarget.infoCompany}</span>
                    </p>
                      <p className="flex flex-col px-6 py-[0.4rem] m-0">
                        <span className="text-[0.8rem] text-[#8b929a]">Surel</span>
                        {activeTarget.email ? (
                          <a
                            href={`mailto:${activeTarget.email}`}
                            className="text-[0.95rem] text-white break-all hover:underline"
                          >
                            {activeTarget.email}
                          </a>
                        ) : (
                          <span className="text-[0.95rem] text-white break-all">—</span>
                        )}
                      </p>
                    <p className="flex flex-col px-6 py-[0.4rem] m-0">
                      <span className="text-[0.8rem] text-[#8b929a]">Telepon</span>
                      <span className="text-[0.95rem] text-white">{activeTarget.phone}</span>
                    </p>
                  </div>

                  {activeTarget.isDeskChannel && (
                    <div className="border-b border-white/10 px-6 py-3">
                      <p className="m-0 mb-2 text-[0.8rem] text-[#8b929a]">
                        PIC Tim Procurement ({procurementMembers.length} orang)
                      </p>
                      <div className="space-y-1.5">
                        {procurementMembers.map((m) => (
                          <div key={m.id} className="flex items-center justify-between text-[0.8rem]">
                            <a href={picMailto(m)} title={`Kirim email kepada ${m.name}`} className="text-white truncate hover:underline cursor-pointer">{m.name}</a>
                            <span className="inline-flex items-center gap-1.5 shrink-0 ml-2 text-slate-200">
                              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${m.online ? 'bg-emerald-400 motion-safe:animate-pulse' : 'bg-red-500'}`} />
                              {m.online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Keep full history available for browser search, assistive technology and scrolling.
const offscreenMessage = {contentVisibility:'auto', containIntrinsicBlockSize:'auto 74px'} as const;
const MessageList = memo(function MessageList({
  messages: visibleMessages, target, role,
}: {messages:ThreadMessage[]; target:string; role:SimulationRole}) {
  return (
    visibleMessages.map((msg, idx) => {
      const isMe = msg.sender === role;
      const picLabel =
        msg.sender === 'procurement'
          ? `PIC: ${msg.senderName}${
              msg.senderRoleLabel ? ` (${msg.senderRoleLabel})` : ''
            }`
          : `${msg.senderName}${
              msg.senderRoleLabel ? ` · ${msg.senderRoleLabel}` : ''
            }`;

      return (
        <div
          key={`${target}-${idx}`}
          style={visibleMessages.length > 100 ? offscreenMessage : undefined}
          className={`flex mb-2.5 ${isMe ? 'justify-end' : 'justify-start'}`}
        >
          <div
            className={`min-w-[140px] max-w-[88%] sm:max-w-[70%] px-[0.7rem] pt-[0.45rem] pb-[0.45rem] rounded-[7.5px] text-[0.9rem] leading-[1.4] whitespace-pre-wrap break-words ${
              isMe
                ? 'bg-[#d01f3c] text-white rounded-tr-none'
                : 'bg-white border border-[#dee2e6] rounded-tl-none'
            }`}
          >
            <div>{msg.text}</div>

            <div
              className={`flex items-center justify-between gap-4 mt-[0.3rem] pt-[0.2rem] border-t text-[0.68rem] ${
                isMe
                  ? 'border-white/20 text-white/85'
                  : 'border-[#eef0f2] text-[#6c757d]'
              }`}
            >
              <span className="font-semibold truncate">{picLabel}</span>
              <span className="shrink-0 flex items-center tabular-nums">
                {msg.time}
                {isMe && (
                  <i className="bi bi-check2 text-[#536675] text-[0.85rem] ml-[0.2rem]" role="img" aria-label="Terkirim" title="Terkirim" />
                )}
              </span>
            </div>
          </div>
        </div>
      );
    })
  );
});
