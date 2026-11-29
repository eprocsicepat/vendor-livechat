import { useMemo, useState, type FormEvent } from 'react';
import { MATERIAL_GROUP_OPTIONS, UOM_OPTIONS } from '../data/masterCatalog';
import type {
  MasterItem,
  MasterRecordStatus,
  PageRoute,
  ProcurementMember,
  SimulationRole,
  VendorContact,
} from '../types/chat';
import AppSidebar from './AppSidebar';

interface BarangPageProps {
  userName: string;
  userAvatarUrl?: string;
  userRoleLabel: string;
  simulationRole: SimulationRole;
  activeVendorId: string;
  activeProcurementId: string;
  vendors: VendorContact[];
  procurementMembers: ProcurementMember[];
  items: MasterItem[];
  onSaveItem: (item: MasterItem, isNew: boolean) => void;
  onToggleItemStatus: (id: string) => void;
  onNavigate: (page: PageRoute) => void;
  onSignOut?: () => void;
}

interface FilterState {
  itemCode: string;
  itemName: string;
  materialGroup: string;
  uom: string;
  status: string;
}

const EMPTY_FILTERS: FilterState = {
  itemCode: '',
  itemName: '',
  materialGroup: '',
  uom: '',
  status: '',
};

export default function BarangPage({
  userName,
  userAvatarUrl,
  userRoleLabel,
  simulationRole,
  activeVendorId,
  activeProcurementId,
  vendors,
  procurementMembers,
  items,
  onSaveItem,
  onToggleItemStatus,
  onNavigate,
  onSignOut,
}: BarangPageProps) {
  const [draftFilters, setDraftFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [nameSortDir, setNameSortDir] = useState<'none' | 'asc' | 'desc'>('none');
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSpec, setFormSpec] = useState('');
  const [formGroup, setFormGroup] = useState('Asset');
  const [formUom, setFormUom] = useState('PC');
  const [formPrice, setFormPrice] = useState('0');
  const [formStatus, setFormStatus] = useState<MasterRecordStatus>('Active');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2500);
  };

  const filteredItems = useMemo(() => {
    const qCode = appliedFilters.itemCode.trim().toLowerCase();
    const qName = appliedFilters.itemName.trim().toLowerCase();

    const list = items.filter((item) => {
      if (qCode && !item.itemCode.toLowerCase().includes(qCode)) return false;
      if (qName && !item.itemName.toLowerCase().includes(qName)) return false;
      if (
        appliedFilters.materialGroup &&
        item.materialGroup !== appliedFilters.materialGroup
      )
        return false;
      if (appliedFilters.uom && item.uom !== appliedFilters.uom) return false;
      if (appliedFilters.status && item.status !== appliedFilters.status) return false;
      return true;
    });

    if (nameSortDir === 'asc') {
      return [...list].sort((a, b) => a.itemName.localeCompare(b.itemName));
    }
    if (nameSortDir === 'desc') {
      return [...list].sort((a, b) => b.itemName.localeCompare(a.itemName));
    }
    return list;
  }, [items, appliedFilters, nameSortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / rowsPerPage));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * rowsPerPage;
    return filteredItems.slice(start, start + rowsPerPage);
  }, [filteredItems, safePage, rowsPerPage]);

  const handleApplyFilter = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilters(draftFilters);
    setCurrentPage(1);
  };

  const handleResetFilter = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setNameSortDir('none');
    setCurrentPage(1);
  };

  const handleDownloadCsv = () => {
    const header = [
      'No',
      'Item Code',
      'Item Name',
      'Item Specification',
      'Status',
      'UoM',
      'Material Group',
      'Price',
    ];
    const rows = filteredItems.map((it, idx) => [
      String(idx + 1),
      it.itemCode,
      `"${it.itemName.replace(/"/g, '""')}"`,
      `"${it.specification.replace(/"/g, '""')}"`,
      it.status,
      it.uom,
      it.materialGroup,
      String(it.price),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'master-barang-sicepat.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`${filteredItems.length} data barang diunduh (CSV).`);
  };

  const openCreateModal = () => {
    const nextNum = 158 + items.length;
    setEditingId(null);
    setFormCode(`B${String(nextNum).padStart(8, '0')}`);
    setFormName('');
    setFormSpec('');
    setFormGroup('Asset');
    setFormUom('PC');
    setFormPrice('0');
    setFormStatus('Active');
    setModalOpen(true);
  };

  const openEditModal = (item: MasterItem) => {
    setEditingId(item.id);
    setFormCode(item.itemCode);
    setFormName(item.itemName);
    setFormSpec(item.specification);
    setFormGroup(item.materialGroup);
    setFormUom(item.uom);
    setFormPrice(String(item.price));
    setFormStatus(item.status);
    setModalOpen(true);
  };

  const handleSubmitModal = (e: FormEvent) => {
    e.preventDefault();
    if (!formCode.trim() || !formName.trim()) return;
    const isNew = editingId === null;
    const payload: MasterItem = {
      id: editingId ?? `itm-${Date.now()}`,
      itemCode: formCode.trim().toUpperCase(),
      itemName: formName.trim(),
      specification: formSpec.trim() || formName.trim(),
      status: formStatus,
      uom: formUom,
      materialGroup: formGroup,
      price: Math.max(0, Number(formPrice) || 0),
    };
    onSaveItem(payload, isNew);
    setModalOpen(false);
    showToast(
      isNew ? `${payload.itemName} ditambahkan.` : `${payload.itemName} diperbarui.`
    );
  };

  const toggleSortName = () => {
    setNameSortDir((prev) =>
      prev === 'none' ? 'asc' : prev === 'asc' ? 'desc' : 'none'
    );
  };

  return (
    <div className="min-h-dvh bg-[#f8f9fa] flex flex-col min-[993px]:flex-row">
      <AppSidebar
        activePage="barang"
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
            <span className="font-semibold text-[#d01f3c] truncate">Master-item</span>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-4 flex-1">
          {/* Filter Card */}
          <section className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
              <h2 className="text-sm font-bold text-slate-900 m-0">Filter</h2>
              <button
                type="button"
                onClick={openCreateModal}
                className="px-3.5 py-2 bg-[#a91d32] hover:bg-[#8f182a] text-white text-xs font-semibold rounded-md border-0 cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <i className="bi bi-plus-lg" />
                <span>Tambah Barang</span>
              </button>
            </div>

            <form onSubmit={handleApplyFilter} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label
                    htmlFor="fltItemCode"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Item Code
                  </label>
                  <input
                    id="fltItemCode"
                    type="text"
                    value={draftFilters.itemCode}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, itemCode: e.target.value }))
                    }
                    placeholder="Cari item code..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fltItemName"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Item Name
                  </label>
                  <input
                    id="fltItemName"
                    type="text"
                    value={draftFilters.itemName}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, itemName: e.target.value }))
                    }
                    placeholder="Cari item name..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fltMatGroup"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Material Group
                  </label>
                  <select
                    id="fltMatGroup"
                    value={draftFilters.materialGroup}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        materialGroup: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih material group</option>
                    {MATERIAL_GROUP_OPTIONS.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltUom"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    UoM
                  </label>
                  <select
                    id="fltUom"
                    value={draftFilters.uom}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, uom: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih UoM</option>
                    {UOM_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fltItemStatus"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="fltItemStatus"
                    value={draftFilters.status}
                    onChange={(e) =>
                      setDraftFilters((prev) => ({ ...prev, status: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#d01f3c] focus:ring-1 focus:ring-[#d01f3c]"
                  >
                    <option value="">Pilih status</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="submit"
                  className="py-2 px-4 bg-[#a91d32] hover:bg-[#8f182a] text-white text-xs font-semibold rounded-md border-0 cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <i className="bi bi-search" />
                  <span>Tampilkan</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetFilter}
                  className="py-2 px-4 bg-white hover:bg-red-50 text-[#a91d32] border border-[#d01f3c]/40 text-xs font-semibold rounded-md cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <i className="bi bi-funnel" />
                  <span>Reset Filter</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="py-2 px-4 bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-semibold rounded-md border-0 cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <i className="bi bi-download" />
                  <span>Download</span>
                </button>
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
                    <th className="py-2.5 px-3 w-12 text-center whitespace-nowrap">No.</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Item Code</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={toggleSortName}
                        className="inline-flex items-center gap-1.5 bg-transparent border-0 p-0 text-xs font-semibold text-[#d01f3c] cursor-pointer"
                      >
                        <span>Item Name</span>
                        <i className="bi bi-arrow-down-up text-[11px]" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Item Specification</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">UoM</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Material Group</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Price</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 px-4 text-center text-slate-400">
                        <p className="m-0 mb-2 font-medium text-slate-600">
                          Tidak ada barang yang cocok dengan filter.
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
                    paginatedItems.map((row, idx) => {
                      const rowNum = (safePage - 1) * rowsPerPage + idx + 1;
                      const isInactive = row.status === 'Inactive';
                      return (
                        <tr
                          key={row.id}
                          className="hover:bg-slate-50/80 transition-colors align-middle"
                        >
                          <td className="py-2.5 px-3 text-center tabular-nums text-slate-500">
                            {rowNum}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.itemCode}
                          </td>
                          <td className="py-2.5 px-3 min-w-[175px]">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="bg-transparent border-0 p-0 text-left text-xs font-medium text-[#0284c7] hover:underline cursor-pointer"
                            >
                              {row.itemName}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 min-w-[240px] max-w-[340px]">
                            <div className="px-2.5 py-1.5 rounded bg-slate-100/80 text-slate-700 leading-relaxed text-[11.5px] break-words">
                              {row.specification}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded ${
                                row.status === 'Active'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-rose-100 text-[#d01f3c]'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {row.uom}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            {row.materialGroup}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                            {row.price === 0 ? '0' : row.price.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(row)}
                                title="Edit Barang"
                                aria-label={`Edit ${row.itemName}`}
                                className="w-7 h-7 rounded bg-transparent hover:bg-red-50 text-[#d01f3c] border-0 cursor-pointer flex items-center justify-center"
                              >
                                <i className="bi bi-pencil-square text-sm" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onToggleItemStatus(row.id);
                                  showToast(
                                    `${row.itemName} ${
                                      isInactive ? 'diaktifkan' : 'dinonaktifkan'
                                    }.`
                                  );
                                }}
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
              {paginatedItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Tidak ada barang ditemukan.
                </div>
              ) : (
                paginatedItems.map((row) => {
                  const isInactive = row.status === 'Inactive';
                  return (
                    <div key={`m-${row.id}`} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-slate-400">
                            {row.itemCode}
                          </span>
                          <h3 className="m-0 text-sm font-bold text-[#0284c7] break-words">
                            {row.itemName}
                          </h3>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium rounded shrink-0 ${
                            row.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-[#d01f3c]'
                          }`}
                        >
                          {row.status}
                        </span>
                      </div>

                      <p className="m-0 p-2 rounded bg-slate-100 text-slate-700 leading-relaxed">
                        {row.specification}
                      </p>

                      <div className="flex items-center justify-between text-slate-600">
                        <span>
                          {row.materialGroup} · {row.uom}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          Rp {row.price.toLocaleString('id-ID')}
                        </span>
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          className="px-3 py-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium border-0 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleItemStatus(row.id)}
                          className={`px-3 py-1.5 rounded font-semibold cursor-pointer ${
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
                </select>
                <span className="text-slate-400 tabular-nums">
                  ({filteredItems.length} item)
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

      {/* Modal Tambah / Edit Barang */}
      {modalOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 m-0">
                {editingId ? 'Edit Data Barang' : 'Tambah Barang Baru'}
              </h3>
              <button
                type="button"
                aria-label="Tutup modal barang"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-transparent hover:bg-slate-100 text-slate-500 border-0 cursor-pointer"
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="itmCode"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Item Code *
                  </label>
                  <input
                    id="itmCode"
                    type="text"
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md font-mono outline-none focus:border-[#d01f3c]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="itmStatus"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="itmStatus"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as MasterRecordStatus)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="itmName"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Item Name *
                </label>
                <input
                  id="itmName"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: BARCODE SCANNER PDA ANDROID"
                  className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                />
              </div>

              <div>
                <label
                  htmlFor="itmSpec"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Item Specification
                </label>
                <textarea
                  id="itmSpec"
                  rows={3}
                  value={formSpec}
                  onChange={(e) => setFormSpec(e.target.value)}
                  placeholder="Deskripsi teknis atau ukuran barang..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-md outline-none focus:border-[#d01f3c]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="itmGroup"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Material Group
                  </label>
                  <select
                    id="itmGroup"
                    value={formGroup}
                    onChange={(e) => setFormGroup(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    {MATERIAL_GROUP_OPTIONS.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="itmUom"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    UoM
                  </label>
                  <select
                    id="itmUom"
                    value={formUom}
                    onChange={(e) => setFormUom(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white outline-none focus:border-[#d01f3c]"
                  >
                    {UOM_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="itmPrice"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Price (Rp)
                  </label>
                  <input
                    id="itmPrice"
                    type="number"
                    min={0}
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-md tabular-nums outline-none focus:border-[#d01f3c]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-[#a91d32] hover:bg-[#8f182a] text-white font-semibold border-0 cursor-pointer"
                >
                  Simpan Barang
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

