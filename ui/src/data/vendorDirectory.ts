import type {
  VendorAdminStatus,
  VendorContact,
  VendorEntity,
  VendorLifecycleStatus,
} from '../types/chat';

export interface VendorDirectoryEntry {
  id: string;
  linkedVendorId?: string;
  vendorCode: string;
  companyName: string;
  entities: VendorEntity[];
  picName: string;
  city: string;
  province: string;
  email: string;
  phone: string;
  adminStatus: VendorAdminStatus;
  vendorStatus: VendorLifecycleStatus;
  categories: string[];
  contactName: string;
}

export interface VendorLogEntry {
  time: string;
  actor: string;
  action: string;
}

export const VENDOR_CATEGORIES: string[] = [
  'Y - Others',
  'Transportasi & Ekspedisi Pihak Ketiga',
  'Sewa Gudang & Properti',
  'Alat Elektronik & IT Hardware',
  'Bahan Bakar & Pelumas',
  'Alat Tulis Kantor',
  'Konstruksi & Renovasi',
  'Seragam & Safety Equipment',
  'Peralatan Gudang',
  'Peralatan Kantor & Furniture',
  'Z - Non Transaksi E-Proc',
  'Kemasan & Material Packaging',
];

export const VENDOR_ADMIN_STATUS_OPTIONS: VendorAdminStatus[] = [
  'Waiting for approval',
  'Revision',
  'Rejected',
  'Approve by procurement',
];

export const VENDOR_LIFECYCLE_STATUS_OPTIONS: VendorLifecycleStatus[] = [
  'On Process',
  'Active',
  'Tidak Aktif',
];

export const CITY_PROVINCE_POOL: { city: string; province: string }[] = [
  { city: 'Administrasi Jakarta Selatan', province: 'DKI JAKARTA' },
  { city: 'Administrasi Jakarta Timur', province: 'DKI JAKARTA' },
  { city: 'Administrasi Jakarta Utara', province: 'DKI JAKARTA' },
  { city: 'Administrasi Jakarta Barat', province: 'DKI JAKARTA' },
  { city: 'Bekasi', province: 'JAWA BARAT' },
  { city: 'Bandung', province: 'JAWA BARAT' },
  { city: 'Tangerang', province: 'BANTEN' },
  { city: 'Kediri', province: 'JAWA TIMUR' },
  { city: 'Surabaya', province: 'JAWA TIMUR' },
  { city: 'Semarang', province: 'JAWA TENGAH' },
  { city: 'Banyumas', province: 'JAWA TENGAH' },
  { city: 'Gunungkidul', province: 'DIY YOGYAKARTA' },
  { city: 'Medan', province: 'SUMATERA UTARA' },
  { city: 'Makassar', province: 'SULAWESI SELATAN' },
  { city: 'Denpasar', province: 'BALI' },
];

export const SHOWCASE_DIRECTORY_VENDORS: VendorDirectoryEntry[] = [
  {
    id: 'dir-1',
    vendorCode: '-',
    companyName: 'SOFTWAREONE INDONESIA',
    entities: ['SiCepat Ekspres', 'SiCepat Logistik'],
    picName: 'Yeandly Putri',
    city: 'Administrasi Jakarta Selatan',
    province: 'DKI JAKARTA',
    email: 'Sales.id1@softwareone.com',
    phone: '+62 21-5082-1900',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Y - Others'],
    contactName: 'Yeandly Putri',
  },
  {
    id: 'dir-2',
    vendorCode: '-',
    companyName: 'PT NEXA MUDA LOGISPEED',
    entities: ['SiCepat Ekspres', 'SiCepat Logistik'],
    picName: 'Ridzky',
    city: 'Administrasi Jakarta Timur',
    province: 'DKI JAKARTA',
    email: 'nmlnexa@gmail.com',
    phone: '+62 812-8840-1120',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Transportasi & Ekspedisi Pihak Ketiga'],
    contactName: 'Ridzky',
  },
  {
    id: 'dir-3',
    vendorCode: '-',
    companyName: 'DENNI SANTOSO',
    entities: ['SiCepat Ekspres'],
    picName: 'Boris Romario Napitupulu',
    city: 'Kediri',
    province: 'JAWA TIMUR',
    email: 'DenniSantosoSicepat@gmail.com',
    phone: '+62 813-5521-8890',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Sewa Gudang & Properti'],
    contactName: 'Denni Santoso',
  },
  {
    id: 'dir-4',
    vendorCode: '-',
    companyName: 'PT ABIKA MULTI PERSADA',
    entities: ['SiCepat Ekspres'],
    picName: 'Muhammad Naufal Fadhilah',
    city: 'Bekasi',
    province: 'JAWA BARAT',
    email: 'abika.adm@gmail.com',
    phone: '+62 815-1190-4422',
    adminStatus: 'Revision',
    vendorStatus: 'On Process',
    categories: [
      'Alat Elektronik & IT Hardware',
      'Bahan Bakar & Pelumas',
      'Alat Tulis Kantor',
      'Konstruksi & Renovasi',
      'Seragam & Safety Equipment',
      'Peralatan Gudang',
      'Peralatan Kantor & Furniture',
    ],
    contactName: 'Muhammad Naufal Fadhilah',
  },
  {
    id: 'dir-5',
    vendorCode: '-',
    companyName: 'NUR SUCI GASRY, SH',
    entities: ['SiCepat Ekspres'],
    picName: 'Boris Romario Napitupulu',
    city: 'Makassar',
    province: 'SULAWESI SELATAN',
    email: 'NurSuciGasry@gmail.com',
    phone: '+62 811-4420-9011',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Sewa Gudang & Properti'],
    contactName: 'Nur Suci Gasry, SH',
  },
  {
    id: 'dir-6',
    vendorCode: '-',
    companyName: 'ELYAS LUKAS',
    entities: ['SiCepat Ekspres'],
    picName: 'Rudi Susanto',
    city: 'Gunungkidul',
    province: 'DIY YOGYAKARTA',
    email: 'ElyasLukas000@gmail.com',
    phone: '+62 818-2910-5501',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Sewa Gudang & Properti'],
    contactName: 'Elyas Lukas',
  },
  {
    id: 'dir-7',
    vendorCode: '-',
    companyName: 'EVI PRATIWI',
    entities: ['SiCepat Ekspres'],
    picName: 'Ririn Rahayu',
    city: 'Banyumas',
    province: 'JAWA TENGAH',
    email: 'evipratiwibvdhv826738@gmail.com',
    phone: '+62 852-9011-7340',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Sewa Gudang & Properti'],
    contactName: 'Evi Pratiwi',
  },
  {
    id: 'dir-8',
    vendorCode: '-',
    companyName: 'BUTIK EMAS LM ANTAM - SETIABUDI ONE',
    entities: ['SiCepat Ekspres'],
    picName: 'Alfi Safil Ahsan',
    city: 'Administrasi Jakarta Selatan',
    province: 'DKI JAKARTA',
    email: 'AntamLMSetiabudi@gmail.com',
    phone: '+62 21-5290-8810',
    adminStatus: 'Rejected',
    vendorStatus: 'Tidak Aktif',
    categories: ['Z - Non Transaksi E-Proc'],
    contactName: 'Alfi Safil Ahsan',
  },
  {
    id: 'dir-9',
    vendorCode: '-',
    companyName: 'SARIFUDIN',
    entities: ['SiCepat Ekspres'],
    picName: 'Denaneer Inez',
    city: 'Bandung',
    province: 'JAWA BARAT',
    email: 'arifsanchez8@gmail.com',
    phone: '+62 817-6620-3109',
    adminStatus: 'Approve by procurement',
    vendorStatus: 'On Process',
    categories: ['Z - Non Transaksi E-Proc'],
    contactName: 'Sarifudin',
  },
  {
    id: 'dir-10',
    vendorCode: '-',
    companyName: 'PT BAHBIR JAYA TRANSINDO',
    entities: ['SiCepat Ekspres', 'SiCepat Logistik'],
    picName: 'Dwi Listianti',
    city: 'Bekasi',
    province: 'JAWA BARAT',
    email: 'admin@bahbirtrans.co.id',
    phone: '+62 813-8820-4500',
    adminStatus: 'Waiting for approval',
    vendorStatus: 'On Process',
    categories: ['Transportasi & Ekspedisi Pihak Ketiga'],
    contactName: 'Dwi Listianti',
  },
];

export function enrichVendorToDirectoryEntry(
  vendor: VendorContact,
  index: number
): VendorDirectoryEntry {
  const numPart = Number(vendor.id.replace(/[^0-9]/g, '')) || index + 1;
  const loc = CITY_PROVINCE_POOL[(numPart * 3) % CITY_PROVINCE_POOL.length];
  const entities: VendorEntity[] =
    vendor.entities ??
    (numPart % 3 === 0
      ? ['SiCepat Ekspres', 'SiCepat Logistik']
      : numPart % 7 === 0
      ? ['SiCepat Logistik']
      : ['SiCepat Ekspres']);

  const adminStatuses: VendorAdminStatus[] = [
    'Approve by procurement',
    'Waiting for approval',
    'Approve by procurement',
    'Revision',
    'Approve by procurement',
    'Waiting for approval',
    'Rejected',
  ];
  const adminStatus = vendor.adminStatus ?? adminStatuses[numPart % adminStatuses.length];

  const vendorStatus: VendorLifecycleStatus =
    vendor.vendorStatus ??
    (adminStatus === 'Rejected'
      ? 'Tidak Aktif'
      : adminStatus === 'Approve by procurement'
      ? 'Active'
      : 'On Process');

  const primaryCat = VENDOR_CATEGORIES[(numPart * 5) % VENDOR_CATEGORIES.length];
  const secondaryCat = VENDOR_CATEGORIES[(numPart * 5 + 3) % VENDOR_CATEGORIES.length];
  const categories =
    vendor.categories ??
    (numPart % 6 === 0 && primaryCat !== secondaryCat
      ? [primaryCat, secondaryCat]
      : [primaryCat]);

  return {
    id: vendor.id,
    linkedVendorId: vendor.id,
    vendorCode: vendor.vendorCode ?? `VND-${String(numPart).padStart(4, '0')}`,
    companyName: vendor.company.toUpperCase(),
    entities,
    picName: vendor.picName ?? vendor.name,
    city: vendor.city ?? loc.city,
    province: vendor.province ?? loc.province,
    email: vendor.email,
    phone: vendor.phone,
    adminStatus,
    vendorStatus,
    categories,
    contactName: vendor.name,
  };
}
