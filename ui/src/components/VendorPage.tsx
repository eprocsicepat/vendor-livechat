import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CITY_PROVINCE_POOL,
  VENDOR_ADMIN_STATUS_OPTIONS,
  VENDOR_CATEGORIES,
  VENDOR_LIFECYCLE_STATUS_OPTIONS,
  type VendorDirectoryEntry,
  type VendorLogEntry,
} from '../data/vendorDirectory';
import type {
  PageRoute,
  ProcurementMember,
  SimulationRole,
  VendorAdminStatus,
  VendorContact,
  VendorEntity,
  VendorLifecycleStatus,
} from '../types/chat';
import AppSidebar from './AppSidebar';

interface VendorPageProps {
  userName: string;
  userAvatarUrl?: string;
  userRoleLabel: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  directoryEntries: VendorDirectoryEntry[];
  saving: boolean;
  loadVendorLogs: (id: string, signal: AbortSignal) => Promise<VendorLogEntry[]>;
  onUpdateDirectoryEntry: (id: string, patch: Partial<VendorDirectoryEntry>, logAction?: string) => Promise<boolean>;
  onAddDirectoryEntry: (entry: VendorDirectoryEntry) => Promise<boolean>;
  onOpenLiveChatWithVendor: (vendorId: string) => void;
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

interface FilterState {
  company: string;
  vendorStatus: string;
  category: string;
  pic: string;
  adminStatus: string;
  city: string;
  entity: string;
}

const EMPTY_FILTERS: FilterState = {
  company: '',
  vendorStatus: '',
  category: '',
  pic: '',
  adminStatus: '',
  city: '',
  entity: '',
};

function adminStatusStyle(status: VendorAdminStatus): string {
  switch (status) {
    case 'Approve by procurement':
      return 'border-emerald-400/80 text-emerald-700 bg-emerald-50/40';
    case 'Revision':
      return 'border-amber-400/80 text-amber-700 bg-amber-50/40';
    case 'Rejected':
      return 'border-[#d01f3c]/70 text-[#d01f3c] bg-red-50/40';
    case 'Waiting for approval':
    default:
      return 'border-[#e06d7d] text-[#c81e3a] bg-red-50/30';
  }
}

function vendorStatusStyle(status: VendorLifecycleStatus): string {
  switch (status) {
    case 'Active':
      return 'border-emerald-400/80 text-emerald-700 bg-emerald-50/40';
    case 'Tidak Aktif':
      return 'border-[#e06d7d] text-[#c81e3a] bg-red-50/30';
    case 'On Process':
    default:
      return 'border-[#e06d7d] text-[#c81e3a] bg-red-50/30';
  }
}

export default function VendorPage({
  userName,
  userAvatarUrl,
  userRoleLabel,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  directoryEntries,
  saving,
  loadVendorLogs,
  onUpdateDirectoryEntry,
  onAddDirectoryEntry,
  onOpenLiveChatWithVendor,
  onNavigate,
  onSignOut,
}: VendorPageProps) {
  const [draftFilters, setDraftFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [detailEntry, setDetailEntry] = useState<VendorDirectoryEntry | null>(null);
  const [logEntry, setLogEntry] = useState<VendorDirectoryEntry | null>(null);
  const [logResult, setLogResult] = useState<{ id: string; rows: VendorLogEntry[]; error?: string } | null>(null);
  useEffect(() => {
    if (!logEntry) return;
    const controller = new AbortController();
    setLogResult(null);
    loadVendorLogs(logEntry.id, controller.signal).then(rows => {
      if (!controller.signal.aborted) setLogResult({ id: logEntry.id, rows });
    }).catch(() => {
      if (!controller.signal.aborted) setLogResult({ id: logEntry.id, rows: [], error: 'Riwayat gagal dimuat.' });
    });
    return () => controller.abort();
  }, [logEntry, loadVendorLogs]);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Detail modal local editable state
  const [editAdminStatus, setEditAdminStatus] =
    useState<VendorAdminStatus>('Waiting for approval');
  const [editVendorStatus, setEditVendorStatus] =
    useState<VendorLifecycleStatus>('On Process');

  // Add vendor modal state
  const [newCompany, setNewCompany] = useState('');
  const [newPic, setNewPic] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+62 812-');
  const [newCity, setNewCity] = useState(CITY_PROVINCE_POOL[0].city);
  const [newCategory, setNewCategory] = useState(VENDOR_CATEGORIES[0]);
  const [newEntities, setNewEntities] = useState<VendorEntity[]>(['SiCepat Ekspres']);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2500);
  };

  const cityOptions = useMemo(() => {
    const set = new Set<string>();
    directoryEntries.forEach((v) => set.add(v.city));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [directoryEntries]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(VENDOR_CATEGORIES);
    directoryEntries.forEach((v) => v.categories.forEach((c) => set.add(c)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [directoryEntries]);

  const filteredEntries = useMemo(() => {
    const qCompany = appliedFilters.company.trim().toLowerCase();
    const qPic = appliedFilters.pic.trim().toLowerCase();

    return directoryEntries.filter((item) => {
      if (qCompany && !item.companyName.toLowerCase().includes(qCompany)) return false;
      if (qPic && !item.picName.toLowerCase().includes(qPic)) return false;
      if (appliedFilters.vendorStatus && item.vendorStatus !== appliedFilters.vendorStatus)
        return false;
      if (appliedFilters.adminStatus && item.adminStatus !== appliedFilters.adminStatus)
        return false;
      if (appliedFilters.city && item.city !== appliedFilters.city) return false;
      if (
        appliedFilters.entity &&
        !item.entities.includes(appliedFilters.entity as VendorEntity)
      )
        return false;
      if (
        appliedFilters.category &&
        !item.categories.includes(appliedFilters.category)
      )
        return false;
      return true;
    });
  }, [directoryEntries, appliedFilters]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedEntries = useMemo(() => {
    const start = (safePage - 1) * rowsPerPage;
    return filteredEntries.slice(start, start + rowsPerPage);
  }, [filteredEntries, safePage, rowsPerPage]);

  const handleApplyFilter = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilters(draftFilters);
    setCurrentPage(1);
  };

  const handleResetFilter = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setCurrentPage(1);
  };

  const openDetailModal = (entry: VendorDirectoryEntry) => {
    setDetailEntry(entry);
    setEditAdminStatus(entry.adminStatus);
    setEditVendorStatus(entry.vendorStatus);
  };

  const handleSaveDetail = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailEntry) return;
    if (!await onUpdateDirectoryEntry(
      detailEntry.id,
      {
        adminStatus: editAdminStatus,
        vendorStatus: editVendorStatus,
      },
      `Status diperbarui: ${editAdminStatus} · ${editVendorStatus}`
    )) return;
    showToast(`Data ${detailEntry.companyName} diperbarui.`);
    setDetailEntry(null);
  };

  const handleToggleActive = async (entry: VendorDirectoryEntry) => {
    const isCurrentlyInactive = entry.vendorStatus === 'Tidak Aktif';
    const nextStatus: VendorLifecycleStatus = isCurrentlyInactive ? 'Active' : 'Tidak Aktif';
    if (!await onUpdateDirectoryEntry(
      entry.id,
      { vendorStatus: nextStatus },
      isCurrentlyInactive ? 'Vendor diaktifkan kembali' : 'Vendor dinonaktifkan'
    )) return;
    showToast(
      `${entry.companyName} ${isCurrentlyInactive ? 'diaktifkan' : 'dinonaktifkan'}.`
    );
  };

  const handleCreateVendor = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim() || !newPic.trim() || !newEmail.trim()) return;
    const loc =
      CITY_PROVINCE_POOL.find((c) => c.city === newCity) ?? CITY_PROVINCE_POOL[0];
    const nextNum = directoryEntries.length + 1;
    const created: VendorDirectoryEntry = {
      id: `dir-custom-${Date.now()}`,
      vendorCode: `VND-${String(nextNum).padStart(4, '0')}`,
      companyName: newCompany.trim().toUpperCase(),
      entities: newEntities.length > 0 ? newEntities : ['SiCepat Ekspres'],
      picName: newPic.trim(),
      city: loc.city,
      province: loc.province,
      email: newEmail.trim(),
      phone: newPhone.trim() || '+62 812-0000-0000',
      adminStatus: 'Waiting for approval',
      vendorStatus: 'On Process',
      categories: [newCategory],
      contactName: newPic.trim(),
    };
    if (!await onAddDirectoryEntry(created)) return;
    setAddModalOpen(false);
    setNewCompany('');
    setNewPic('');
    setNewEmail('');
    setNewPhone('+62 812-');
    setCurrentPage(1);
    showToast(`${created.companyName} ditambahkan ke daftar vendor.`);
  };

  const toggleNewEntity = (ent: VendorEntity) => {
    setNewEntities((prev) =>
      prev.includes(ent) ? prev.filter((item) => item !== ent) : [...prev, ent]
    );
  };

  const startIdx = filteredEntries.length === 0 ? 0 : (safePage - 1) * rowsPerPage + 1;
  const endIdx = Math.min(safePage * rowsPerPage, filteredEntries.length);

  return (
    <div className="min-h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row">
      <AppSidebar
        activePage="vendor"
        userName={userName}
        userAvatarUrl={userAvatarUrl}
        userRoleLabel={userRoleLabel}
        simulationRole={simulationRole}
        activeVendorId={activeVendorId}
        activeProcurementId={activeProcurementId}
        vendors={vendors}
        procurementMembers={procurementMembers}
        onNavigate={onNavigate}
        onSignOut={onSignOut}
      />

      <main className="flex-1 min-w-0 bg-[#f8f9fa] flex flex-col">
        {/* Top Breadcrumb Bar */}
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 h-[52px] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
            <span className="text-slate-400">E-Procurement</span>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-[#d01f3c] truncate">Vendor-list</span>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-4 flex-1">
          {/* Filter Card */}
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 mb-3.5">
              <h2 className="text-sm font-bold text-slate-900 m-0">Filter</h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="px-3.5 py-1.5 bg-[#a91d32] hover:bg-[#8f182a] text-white text-xs font-semibold rounded-md border-0 cursor-pointer transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <i className="bi bi-plus-lg" />
                <span>Tambah Vendor</span>
              </button>
            </div>

            <form onSubmit={handleApplyFilter} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label
                    htmlFor="fltCompany"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nama Perusahaan
                  </label>
                  <input
                    id="fltCompany"
                    type="text"
                    value={draftFilters.company}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, company: e.target.value }))
                    }
                    placeholder="Cari nama perusahaan..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fltVendorStatus"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Status Vendor
                  </label>
                  <select
                    id="fltVendorStatus"
                    value={draftFilters.vendorStatus}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, vendorStatus: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih status vendor</option>
                    {VENDOR_LIFECYCLE_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltCategory"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Kategori Vendor
                  </label>
                  <select
                    id="fltCategory"
                    value={draftFilters.category}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih kategori vendor</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltPic"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    PIC
                  </label>
                  <input
                    id="fltPic"
                    type="text"
                    value={draftFilters.pic}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, pic: e.target.value }))
                    }
                    placeholder="Cari nama PIC..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fltAdminStatus"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Status Administrasi
                  </label>
                  <select
                    id="fltAdminStatus"
                    value={draftFilters.adminStatus}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, adminStatus: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih status administrasi</option>
                    {VENDOR_ADMIN_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltCity"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Kota/Kabupaten
                  </label>
                  <select
                    id="fltCity"
                    value={draftFilters.city}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, city: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih kota/kabupaten</option>
                    {cityOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltEntity"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Entity
                  </label>
                  <select
                    id="fltEntity"
                    value={draftFilters.entity}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, entity: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih entity</option>
                    <option value="SiCepat Ekspres">SiCepat Ekspres</option>
                    <option value="SiCepat Logistik">SiCepat Logistik</option>
                  </select>
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2 px-4 bg-[#a91d32] hover:bg-[#8f182a] text-white text-xs font-semibold rounded-md border-0 cursor-pointer transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <i className="bi bi-search" />
                    <span>Tampilkan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetFilter}
                    className="flex-1 py-2 px-4 bg-white hover:bg-red-50 text-[#a91d32] border border-[#d01f3c]/40 text-xs font-semibold rounded-md cursor-pointer transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <i className="bi bi-funnel" />
                    <span>Reset Filter</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Table Card */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-2.5 px-3 whitespace-nowrap">ID Vendor</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Nama Perusahaan</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Entity</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">PIC</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Kota/Kabupaten</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Provinsi</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Email</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status Administrasi</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status Vendor</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Kategori Vendor</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 px-4 text-center text-slate-400">
                        <p className="m-0 mb-2 font-medium text-slate-600">
                          Tidak ada data vendor yang cocok dengan filter.
                        </p>
                        <button
                          type="button"
                          onClick={handleResetFilter}
                          className="px-3 py-1.5 text-xs font-semibold text-[#a91d32] bg-red-50 hover:bg-red-100 rounded-md border-0 cursor-pointer"
                        >
                          Reset Filter
                        </button>
                      </td>
                    </tr>
                  ) : (
                    paginatedEntries.map((row) => {
                      const isInactive = row.vendorStatus === 'Tidak Aktif';
                      return (
                        <tr
                          key={row.id}
                          className="hover:bg-slate-50/80 transition-colors align-middle"
                        >
                          <td className="py-3 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {row.vendorCode}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-900 min-w-[140px]">
                            {row.companyName}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-col items-start gap-1">
                              {row.entities.map((ent) => (
                                <span
                                  key={ent}
                                  className={`px-1.5 py-0.5 text-[10.5px] font-medium rounded border whitespace-nowrap ${
                                    ent === 'SiCepat Ekspres'
                                      ? 'border-[#d01f3c]/60 text-[#d01f3c] bg-white'
                                      : 'border-[#0d6efd]/60 text-[#0d6efd] bg-white'
                                  }`}
                                >
                                  {ent}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700 min-w-[110px]">
                            {row.picName}
                          </td>
                          <td className="py-3 px-3 text-slate-700 min-w-[115px]">
                            {row.city}
                          </td>
                          <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                            {row.province}
                          </td>
                          <td className="py-3 px-3 text-[#2a7f91] break-all max-w-[175px]">
                            {row.email}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[10.5px] font-medium rounded border ${adminStatusStyle(
                                row.adminStatus
                              )}`}
                            >
                              {row.adminStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[10.5px] font-medium rounded border ${vendorStatusStyle(
                                row.vendorStatus
                              )}`}
                            >
                              {row.vendorStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3 min-w-[165px] max-w-[235px]">
                            <div className="flex flex-wrap gap-1">
                              {row.categories.map((cat) => (
                                <span
                                  key={cat}
                                  className="px-1.5 py-0.5 text-[10.5px] leading-tight font-medium rounded border border-[#e06d7d] text-[#a91d32] bg-white"
                                >
                                  {cat}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDetailModal(row)}
                                title="Lihat Detail & Verifikasi"
                                aria-label={`Lihat detail ${row.companyName}`}
                                className="w-7 h-7 rounded bg-transparent hover:bg-red-50 text-[#d01f3c] border-0 cursor-pointer flex items-center justify-center"
                              >
                                <i className="bi bi-eye text-sm" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setLogEntry(row)}
                                title="Log Vendor & Live Chat"
                                aria-label={`Log aktivitas ${row.companyName}`}
                                className="w-7 h-7 rounded bg-transparent hover:bg-red-50 text-[#d01f3c] border-0 cursor-pointer flex items-center justify-center"
                              >
                                <i className="bi bi-chat-square-text text-sm" />
                              </button>
                              <button
                                type="button"
                                disabled={saving} onClick={() => handleToggleActive(row)}
                                className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer transition-colors whitespace-nowrap ${
                                  isInactive
                                    ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                                    : 'bg-[#d01f3c] hover:bg-[#bb1a35] text-white border border-[#d01f3c]'
                                }`}
                              >
                                {isInactive ? 'Activate' : 'Inactive'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {paginatedEntries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Tidak ada data vendor ditemukan.
                </div>
              ) : (
                paginatedEntries.map((row) => {
                  const isInactive = row.vendorStatus === 'Tidak Aktif';
                  return (
                    <div key={`m-${row.id}`} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-400">
                            {row.vendorCode}
                          </span>
                          <h3 className="m-0 text-sm font-bold text-slate-900 break-words">
                            {row.companyName}
                          </h3>
                          <p className="m-0 text-slate-500 mt-0.5">
                            PIC: {row.picName} · {row.city}, {row.province}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[10.5px] font-medium rounded border shrink-0 ${vendorStatusStyle(
                            row.vendorStatus
                          )}`}
                        >
                          {row.vendorStatus}
                        </span>
                      </div>

                      <div className="text-[#2a7f91] break-all">{row.email}</div>

                      <div className="flex flex-wrap gap-1.5">
                        {row.entities.map((ent) => (
                          <span
                            key={ent}
                            className={`px-1.5 py-0.5 text-[10.5px] rounded border ${
                              ent === 'SiCepat Ekspres'
                                ? 'border-[#d01f3c]/60 text-[#d01f3c]'
                                : 'border-[#0d6efd]/60 text-[#0d6efd]'
                            }`}
                          >
                            {ent}
                          </span>
                        ))}
                        <span
                          className={`px-2 py-0.5 text-[10.5px] rounded border ${adminStatusStyle(
                            row.adminStatus
                          )}`}
                        >
                          {row.adminStatus}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openDetailModal(row)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border-0 cursor-pointer"
                        >
                          Detail
                        </button>
                        <button
                          type="button"
                          onClick={() => setLogEntry(row)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border-0 cursor-pointer"
                        >
                          Log / Chat
                        </button>
                        <button
                          type="button"
                          disabled={saving} onClick={() => handleToggleActive(row)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                            isInactive
                              ? 'bg-white border border-slate-300 text-slate-700'
                              : 'bg-[#d01f3c] text-white border border-[#d01f3c]'
                          }`}
                        >
                          {isInactive ? 'Activate' : 'Inactive'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 bg-white">
              <div className="flex items-center gap-2.5">
                <span>Rows per page</span>
                <select
                  aria-label="Rows per page"
                  value={rowsPerPage}
                  onChange={(e) => {
                    setRowsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 bg-white border border-slate-200 rounded text-xs outline-none focus:border-[#d01f3c]"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
                <span className="text-slate-400 tabular-nums">
                  ({startIdx}–{endIdx} dari {filteredEntries.length.toLocaleString('id-ID')})
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-semibold text-slate-800 tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded bg-transparent hover:bg-slate-100 text-slate-700 disabled:text-slate-300 disabled:hover:bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <i className="bi bi-chevron-left text-[10px]" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded bg-transparent hover:bg-slate-100 text-slate-700 disabled:text-slate-300 disabled:hover:bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1"
                  >
                    <span>Next</span>
                    <i className="bi bi-chevron-right text-[10px]" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Modal Detail & Verifikasi Vendor */}
      {detailEntry && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setDetailEntry(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-slate-400 m-0">
                  {detailEntry.vendorCode}
                </p>
                <h3 className="text-base font-bold text-slate-900 m-0 truncate">
                  {detailEntry.companyName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup modal detail"
                onClick={() => setDetailEntry(null)}
                className="w-8 h-8 rounded-lg bg-transparent hover:bg-slate-100 text-slate-500 border-0 cursor-pointer"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <form onSubmit={handleSaveDetail} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-400 block">PIC</span>
                  <span className="font-semibold text-slate-800">{detailEntry.picName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Email</span>
                  <span className="font-semibold text-[#2a7f91] break-all">
                    {detailEntry.email}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Telepon</span>
                  <span className="font-semibold text-slate-800">{detailEntry.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Wilayah</span>
                  <span className="font-semibold text-slate-800">
                    {detailEntry.city}, {detailEntry.province}
                  </span>
                </div>
              </div>

              <div>
                <span className="block font-semibold text-slate-700 mb-1">
                  Kategori Vendor
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {detailEntry.categories.map((cat) => (
                    <span
                      key={cat}
                      className="px-2 py-0.5 rounded border border-[#e06d7d] text-[#a91d32] text-[11px]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="editAdminSt"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Status Administrasi
                  </label>
                  <select
                    id="editAdminSt"
                    value={editAdminStatus}
                    onChange={(e) =>
                      setEditAdminStatus(e.target.value as VendorAdminStatus)
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    {VENDOR_ADMIN_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="editVendorSt"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Status Vendor
                  </label>
                  <select
                    id="editVendorSt"
                    value={editVendorStatus}
                    onChange={(e) =>
                      setEditVendorStatus(e.target.value as VendorLifecycleStatus)
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    {VENDOR_LIFECYCLE_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDetailEntry(null)}
                  className="px-4 py-2 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer hover:bg-slate-50"
                >
                  Tutup
                </button>
                <button
                  type="submit" disabled={saving}
                  className="px-4 py-2 rounded-md bg-[#a91d32] hover:bg-[#8f182a] text-white font-semibold border-0 cursor-pointer"
                >
                  Simpan Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Log Vendor & Live Chat */}
      {logEntry && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setLogEntry(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wide text-[#d01f3c] font-bold m-0">
                  Log Aktivitas Vendor
                </p>
                <h3 className="text-sm font-bold text-slate-900 m-0 truncate">
                  {logEntry.companyName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup modal log"
                onClick={() => setLogEntry(null)}
                className="w-8 h-8 rounded-lg bg-transparent hover:bg-slate-100 text-slate-500 border-0 cursor-pointer"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {logResult?.id !== logEntry.id ? <p role="status">Memuat riwayat…</p> :
                 logResult.error ? <p role="alert">{logResult.error}</p> :
                 !logResult.rows.length ? <p>Belum ada riwayat untuk vendor ini.</p> :
                 logResult.rows.map((log, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{log.actor}</span>
                      <span>{log.time}</span>
                    </div>
                    <p className="m-0 font-medium text-slate-800">{log.action}</p>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setLogEntry(null)}
                  className="px-3.5 py-2 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer hover:bg-slate-50"
                >
                  Tutup
                </button>
                {logEntry.linkedVendorId && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = logEntry.linkedVendorId!;
                      setLogEntry(null);
                      onOpenLiveChatWithVendor(targetId);
                    }}
                    className="px-3.5 py-2 rounded-md bg-[#d01f3c] hover:bg-[#bb1a35] text-white font-semibold border-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <i className="bi bi-chat-text" />
                    <span>Buka Live Chat</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Vendor */}
      {addModalOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 m-0">Tambah Vendor Baru</h3>
              <button
                type="button"
                aria-label="Tutup modal tambah vendor"
                onClick={() => setAddModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-transparent hover:bg-slate-100 text-slate-500 border-0 cursor-pointer"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <form onSubmit={handleCreateVendor} className="p-5 space-y-3.5 text-xs">
              <div>
                <label
                  htmlFor="addVCompany"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Nama Perusahaan *
                </label>
                <input
                  id="addVCompany"
                  type="text"
                  required
                  value={newCompany}
                  onChange={(e) => setNewCompany(e.target.value)}
                  placeholder="Contoh: PT MITRA LOGISTIK NUSANTARA"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="addVPic"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Nama PIC *
                  </label>
                  <input
                    id="addVPic"
                    type="text"
                    required
                    value={newPic}
                    onChange={(e) => setNewPic(e.target.value)}
                    placeholder="Nama penanggung jawab"
                    className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="addVEmail"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Email *
                  </label>
                  <input
                    id="addVEmail"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="email@perusahaan.co.id"
                    className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="addVCity"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Kota/Kabupaten
                  </label>
                  <select
                    id="addVCity"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    {CITY_PROVINCE_POOL.map((loc) => (
                      <option key={loc.city} value={loc.city}>
                        {loc.city} ({loc.province})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="addVPhone"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Telepon
                  </label>
                  <input
                    id="addVPhone"
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="addVCat"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Kategori Vendor
                </label>
                <select
                  id="addVCat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                >
                  {VENDOR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block font-semibold text-slate-700 mb-1.5">Entity</span>
                <div className="flex flex-wrap gap-3">
                  {(['SiCepat Ekspres', 'SiCepat Logistik'] as const).map((ent) => (
                    <label key={ent} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newEntities.includes(ent)}
                        onChange={() => toggleNewEntity(ent)}
                        className="accent-[#d01f3c]"
                      />
                      <span>{ent}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit" disabled={saving}
                  className="px-4 py-2 rounded-md bg-[#a91d32] hover:bg-[#8f182a] text-white font-semibold border-0 cursor-pointer"
                >
                  Simpan Vendor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

