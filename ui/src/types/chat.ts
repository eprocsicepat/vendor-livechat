export type PageRoute =
  | 'home'
  | 'login'
  | 'dashboard'
  | 'vendor'
  | 'barang'
  | 'alamat'
  | 'reverse-auction'
  | 'saving'
  | 'live-chat'
  | 'workspace-full'
  | 'live-chat-full'
  | 'workspace'
  | 'purchase-order'
  | 'project'
  | 'projects'
  | 'register'
  | 'timeline'
  | 'profile'
  | 'notifications'
  | 'announcement'
  | 'users'
  | 'categories';

export type VendorEntity = 'SiCepat Ekspres' | 'SiCepat Logistik';

export type VendorAdminStatus =
  | 'Waiting for approval'
  | 'Revision'
  | 'Rejected'
  | 'Approve by procurement';

export type VendorLifecycleStatus = 'On Process' | 'Active' | 'Tidak Aktif';

export type AuctionStatus = 'Live' | 'Paused' | 'Draf' | 'Ditutup' | 'Dibatalkan';

export interface AuctionBidItem {
  code: string;
  name: string;
  uom: string;
  qty: number;
  unitPrice: number;
  spec?: string;
}

export interface AuctionBid {
  taxMode?: "ppn" | "non_ppn";
  rank: number;
  vendor: string;
  excl: string;
  exclNumeric: number;
  ppn: string;
  incl: string;
  count: number;
  negotiationCount?: number;
  time: string;
  file: string;
  bidId?: string;
  canCorrect?: boolean;
  items?: AuctionBidItem[];
}

export interface AuctionHistoryItem {
  time: string;
  text: string;
  actor: string;
  highlight?: boolean;
  documentUrl?: string;
  filename?: string;
}

export type InvitedVendorStatus =
  | 'Sudah Bid'
  | 'RFQ Dikonfirmasi'
  | 'Menunggu konfirmasi';

export interface AuctionVendorItem {
  id?: string;
  active?: boolean;
  canNegotiate?: boolean;
  name: string;
  status: InvitedVendorStatus;
  confirmedAt?: string;
}

export interface AuctionDiscussionMessage {
  id: string;
  source?: 'question' | 'event';
  senderRole: MessageSenderRole;
  alias: string;
  vendorId?: string;
  vendorCompany?: string;
  vendorName?: string;
  procurementPic?: string;
  text: string;
  time: string;
}

export interface AuctionDetailsPayload {
  bids: AuctionBid[];
  bidItemSpecifications?: ReadonlyMap<string, string | null>;
  history: AuctionHistoryItem[];
  vendors: AuctionVendorItem[];
  discussions: AuctionDiscussionMessage[];
  bidDocIdsByVendor: Record<string, string>;
  vendorDocIdsByName: Record<string, string>;
}

export interface ReverseAuction {
  id: string;
  rfq: string;
  title: string;
  status: AuctionStatus;
  extension?: { deadline: number; eventId: string; vendorIds?: string[] } | null;
  everExtended?: boolean;
  secondsLeft: number;
  deadline: string;
  rule: string;
  spec: string;
  qty: string;
  address: string;
  bids: AuctionBid[];
  history: AuctionHistoryItem[];
  vendors: AuctionVendorItem[];
  discussions: AuctionDiscussionMessage[];
  bidCount?: number;
  myBidSubmissions?: number;
  myNegotiationUsed?: boolean;
  listTotals?: { bids: number; invitedVendors: number };
  myParticipation?: boolean;
  vendorCount?: number;
  historyCount?: number;
  discussionCount?: number;
  createOptions?: {
    currency: string;
    deadline: number;
    closeMethod: 'hard' | 'auto';
    extensionWindow: number;
    extensionSeconds: number;
    extensionLimit: number;
    vendorIds: string[];
  };
  specItems?: { code: string; name: string; qty: number; uom: string; spec?: string }[];
  specNotes?: string;
  specAddressCode?: string;
}

export type SimulationRole = 'vendor' | 'procurement';

export type ProcurementSection =
  | 'Tim Procurement'
  | 'Section Fleet'
  | 'Section Vendor Ops'
  | 'Section Asset & Consumable'
  | 'Lead';

export type MessageSenderRole = 'vendor' | 'procurement';

export interface ThreadMessage {
  sender: MessageSenderRole;
  senderName: string;
  senderRoleLabel?: string;
  text: string;
  time: string;
}

export type ContactColor =
  | 'bg-[#f8d7da] text-[#b02a37]'
  | 'bg-[#d1e7dd] text-[#146c43]'
  | 'bg-[#cff4fc] text-[#087990]'
  | 'bg-[#fff3cd] text-[#997404]';

export interface ProcurementMember {
  id: string;
  initials: string;
  avatarUrl: string;
  avatarSeedIndex?: number;
  avatarIsFemale?: boolean;
  name: string;
  title: string;
  section: ProcurementSection;
  isLead?: boolean;
  email: string;
  phone: string;
  colorClass: ContactColor;
  online: boolean;
  muted: boolean;
  fav: boolean;
}

export interface VendorContact {
  id: string;
  initials: string;
  avatarUrl: string;
  avatarSeedIndex?: number;
  avatarIsFemale?: boolean;
  name: string;
  company: string;
  email: string;
  phone: string;
  colorClass: ContactColor;
  online: boolean;
  muted: boolean;
  fav: boolean;
  baseTime: string;
  baseUnread: number;
  basePreview: string;
  assignedProcurementId: string;
  defaultMessages: ThreadMessage[];
  vendorCode?: string;
  entities?: VendorEntity[];
  picName?: string;
  city?: string;
  province?: string;
  adminStatus?: VendorAdminStatus;
  vendorStatus?: VendorLifecycleStatus;
  categories?: string[];
}

export interface DirectThread {
  messages: ThreadMessage[];
  lastTime: string;
  unreadForVendor: number;
  unreadForProcurement: number;
  updatedAt: number;
  lastPreview?: string;
  lastSender?: MessageSenderRole | 'none';
  lastSenderName?: string;
  messageCount?: number;
}

export type MasterRecordStatus = 'Active' | 'Inactive';

export interface MasterItem {
  id: string;
  itemCode: string;
  itemName: string;
  specification: string;
  status: MasterRecordStatus;
  uom: string;
  materialGroup: string;
  price: number;
}

export interface MasterAddress {
  id: string;
  addressCode: string;
  addressName: string;
  deliveryLocationDetail: string;
  province: string;
  city: string;
  status: MasterRecordStatus;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Issued'
  | 'Confirmed'
  | 'In Delivery'
  | 'Partial Delivery'
  | 'Completed'
  | 'Cancelled';

export interface PurchaseOrderDeliveryBatch {
  id: string;
  batchNo: number;
  qty: number;
  deliveryDate: string;
  deliveryDateIso: string;
  note?: string;
}

export type PurchaseOrderDisputeStatus = 'Menunggu Review' | 'Disetujui' | 'Ditolak';

export interface PurchaseOrderDeliveryDispute {
  id: string;
  poId: string;
  targetBatchId?: string;
  targetBatchLabel: string;
  currentRecordedDateIso: string;
  proposedDate: string;
  proposedDateIso: string;
  reason: string;
  proofFileName: string;
  proofFileSizeLabel: string;
  proofPdfDataUrl: string;
  submittedBy: string;
  submittedAt: string;
  status: PurchaseOrderDisputeStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface PurchaseOrderItem {
  id: string;
  poNo: string;
  prRef: string;
  entity: VendorEntity;
  vendorId?: string;
  vendorName: string;
  picProcurement: string;
  poDate: string;
  poDateIso: string;
  expectedDelivery: string;
  expectedDeliveryIso?: string;
  actualDelivery?: string;
  actualDeliveryIso?: string;
  deliveryBatches?: PurchaseOrderDeliveryBatch[];
  deliveryDisputes?: PurchaseOrderDeliveryDispute[];
  itemCode: string;
  itemName: string;
  qtyNum: number;
  uom: string;
  unitPrice: number;
  paymentTerm: string;
  deliveryAddress: string;
  notes: string;
  status: PurchaseOrderStatus;
}

