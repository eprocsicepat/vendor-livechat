import type {
  AuctionBid,
  AuctionDiscussionMessage,
  AuctionHistoryItem,
  AuctionStatus,
  AuctionVendorItem,
  ReverseAuction,
} from '../types/chat';
import { INITIAL_VENDORS } from './contacts';
import { PROCUREMENT_TEAM } from './procurementTeam';

const ALIAS_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const ALIAS_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ALIAS_DIGITS = '23456789';

export function getVendorAliasForAuction(auctionId: string, vendorKey: string): string {
  const seed = `${auctionId}::${vendorKey}`;
  let h1 = 2166136261;
  let h2 = 1315423911;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = ((h2 << 5) + ch + (h2 >>> 2)) >>> 0;
  }
  const c1 = (h1 & 1) === 0 ? ALIAS_LOWER[h1 % ALIAS_LOWER.length] : ALIAS_UPPER[h1 % ALIAS_UPPER.length];
  const c2 = ALIAS_DIGITS[(h1 >>> 5) % ALIAS_DIGITS.length];
  const c3 = ALIAS_UPPER[(h2 >>> 3) % ALIAS_UPPER.length];
  const c4 = ((h2 >>> 9) & 1) === 0 ? ALIAS_DIGITS[(h2 >>> 11) % ALIAS_DIGITS.length] : ALIAS_LOWER[(h2 >>> 11) % ALIAS_LOWER.length];
  return `${c1}${c2}${c3}${c4}`;
}

function formatClockWIB(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

function formatRupiah(amount: number): string {
  return 'Rp ' + amount.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

const MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function formatDateTimeWIB(date: Date): string {
  const d = date.getDate();
  const m = MONTHS_ID[date.getMonth()];
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${m} ${y}, ${hh}.${mm} WIB`;
}

function formatBidTimeWIB(date: Date): string {
  const d = date.getDate();
  const m = MONTHS_ID[date.getMonth()];
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${m} ${y} ${hh}.${mm} WIB`;
}

function formatAuctionId(date: Date, seq: number): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const suffix = String(seq).padStart(2, '0');
  return `${y}${mo}${d}${hh}${mm}${suffix}`;
}

const FEATURED_AUCTIONS: ReverseAuction[] = [
  {
    id: '202611261730',
    rfq: 'RFQ v1',
    title: 'Pengadaan Laptop Departement Procurement',
    status: 'Live',
    secondsLeft: 20207,
    deadline: 'Batas: 27 Nov 2026, 18.59 WIB',
    rule: 'Sesi Submit Penawaran ditutup saat batas waktu tercapai · Batas penawaran · 27 Nov 2026, 18.59 WIB',
    spec: 'Lenovo E14 G7 Ultra 7 - 255H 21SX00 - 7Y00 RAM 32 GB DDR5 5600 + 1 slot 1 TB SSD M2 PCIe Win 11 Pro',
    qty: '1 Unit',
    address:
      'Kantor PT SiCepat Ekspres Indonesia, Menara 2 BTN, Lantai 12, Jl. H. R. Rasuna Said No.1 Kel. Guntur, Kec. Setiabudi, Kota Jakarta Selatan, Daerah Khusus Ibukota Jakarta 12980',
    bids: [
      {
        rank: 1,
        vendor: 'PT Tigaputra Gemilang Jaya - Oetama',
        excl: 'Rp 34.234.234',
        exclNumeric: 34234234,
        ppn: 'Rp 3.765.765,74',
        incl: 'Rp 37.999.999,74',
        count: 1,
        time: '27 Nov 2026 06.18 WIB',
        file: 'SiCepat 261126 Lenovo E14 G8.pdf',
      },
    ],
    history: [
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · PT.Samitra Karya Nusantara - Haris Krisdianto',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · PT United Teknologi Integrasi - Misar',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · PT Sun Karya Indonesia - Cahyani',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · PT Jayaindo Abadi Makmur - Andri',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · PT Trimitra Sukses Indonesia - David',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 12.36 WIB',
        text: 'Vendor diundang · Cv trimda agri - fajar',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '27 Nov 2026, 06.18 WIB',
        text: 'Penawaran Rp 34.234.234 · SiCepat 261126 Lenovo E14 G8.pdf',
        actor: 'PT Tigaputra Gemilang Jaya - Oetama',
        highlight: true,
      },
      {
        time: '27 Nov 2026, 06.18 WIB',
        text: 'RFQ dikonfirmasi',
        actor: 'PT Tigaputra Gemilang Jaya - Oetama',
      },
      {
        time: '26 Nov 2026, 20.13 WIB',
        text: 'RFQ dikonfirmasi',
        actor: 'PT Wyntra Loka Data - Muhamad Reza Raihan',
      },
      {
        time: '26 Nov 2026, 17.30 WIB',
        text: 'Draf → Live',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '26 Nov 2026, 17.30 WIB',
        text: 'Sesi Submit Penawaran dibuat',
        actor: 'Teguh Firmansyah',
      },
    ],
    vendors: [
      { name: 'PT Tigaputra Gemilang Jaya - Oetama', status: 'Sudah Bid' },
      { name: 'PT Wyntra Loka Data - Muhamad Reza Raihan', status: 'RFQ Dikonfirmasi' },
      { name: 'Anugerah Jaya Abadi Printing - Yudhi Agustiya Putra', status: 'Menunggu konfirmasi' },
      { name: 'CV Bintoro Jaya Label - Nur Said', status: 'Menunggu konfirmasi' },
      { name: 'CV Elektronik Grosir Online - Indah Tan', status: 'Menunggu konfirmasi' },
      { name: 'CV Mitra kreasi Akrilik - Budi widiyatmoko', status: 'Menunggu konfirmasi' },
      { name: 'CV TRIMUDA JAYA AGRINDO - ALFIN', status: 'Menunggu konfirmasi' },
      { name: 'CV. Bangun Cakrawala Perkasa - Fahmi', status: 'Menunggu konfirmasi' },
      { name: 'CV. Rajawali Glass - Taska', status: 'Menunggu konfirmasi' },
      { name: 'Cv trimda agri - fajar', status: 'Menunggu konfirmasi' },
      { name: 'NTT Indonesia Technology - Grivia Liey', status: 'Menunggu konfirmasi' },
      { name: 'PT Trimitra Sukses Indonesia - David', status: 'Menunggu konfirmasi' },
      { name: 'PT Adhyatama Teknologi Solusi - Ravi Sarai', status: 'Menunggu konfirmasi' },
      { name: 'PT Agata Vision Indonesia - Rara', status: 'Menunggu konfirmasi' },
      { name: 'PT Alta Barani Indonesia - Jo', status: 'Menunggu konfirmasi' },
      { name: 'PT Angkut Teknologi Indonesia - Hadi Putra', status: 'Menunggu konfirmasi' },
      { name: 'PT Anugerah Langkah Sejahtera - Dian', status: 'Menunggu konfirmasi' },
      { name: 'PT Artha Hutama Persada - Naufal', status: 'Menunggu konfirmasi' },
      { name: 'PT Artha Kreasi Utama - Bonniawan Ilyas', status: 'Menunggu konfirmasi' },
      { name: 'PT Asiatek Solusi Indonesia - Andro', status: 'Menunggu konfirmasi' },
      { name: 'PT Asteria Express Logistic - Afrisal', status: 'Menunggu konfirmasi' },
      { name: 'PT Bumi Jasa Utama - Kalla Logistik', status: 'Menunggu konfirmasi' },
      { name: 'PT CAHAYA SEMARANG TRANSPORT - BOWO', status: 'Menunggu konfirmasi' },
    ],
    discussions: [
      {
        id: 'disc-202611261730-1',
        senderRole: 'vendor',
        alias: 'y8F2',
        vendorId: 'v1',
        vendorCompany: 'PT Sumber Makmur',
        vendorName: 'Budi Santoso',
        text: 'Apakah konfigurasi RAM 32 GB diperbolehkan menggunakan 2x16 GB dual-channel atau wajib single stick + 1 slot kosong?',
        time: '10:21 WIB',
      },
      {
        id: 'disc-202611261730-2',
        senderRole: 'procurement',
        alias: 'PR',
        procurementPic: 'Teguh Firmansyah',
        text: 'Klarifikasi resmi: Konfigurasi 2x16 GB DDR5-5600 dual-channel diperbolehkan selama original bawaan pabrik & garansi resmi Lenovo Indonesia.',
        time: '10:24 WIB',
      },
      {
        id: 'disc-202611261730-3',
        senderRole: 'vendor',
        alias: 'H34b',
        vendorId: 'v4',
        vendorCompany: 'CV Mitra Solusi',
        vendorName: 'Dian Pratama',
        text: 'Untuk SSD 1 TB M.2 PCIe apakah wajib Gen4 atau Gen3 masih diterima sesuai dokumen RFQ?',
        time: '10:29 WIB',
      },
    ],
  },
  {
    id: '202611250843',
    rfq: 'RFQ v1',
    title: 'Pengadaan Laptop Operasional Divisi IT',
    status: 'Ditutup',
    secondsLeft: 0,
    deadline: 'Selesai · 25 Nov 2026, 17.00 WIB',
    rule: 'Submit Penawaran telah ditutup oleh Procurement',
    spec: 'Lenovo ThinkPad E14 Gen 6 Core Ultra 7 / 32 GB RAM / 1 TB SSD',
    qty: '2 Unit',
    address:
      'Kantor PT SiCepat Ekspres Indonesia, Menara 2 BTN, Lantai 12, Jakarta Selatan 12980',
    bids: [
      {
        rank: 1,
        vendor: 'PT United Teknologi Integrasi - Misar',
        excl: 'Rp 66.000.000',
        exclNumeric: 66000000,
        ppn: 'Rp 7.260.000',
        incl: 'Rp 73.260.000',
        count: 3,
        time: '25 Nov 2026 16.45 WIB',
        file: 'Penawaran_UTI.pdf',
      },
      {
        rank: 2,
        vendor: 'PT Wyntra Loka Data - Muhamad Reza Raihan',
        excl: 'Rp 67.500.000',
        exclNumeric: 67500000,
        ppn: 'Rp 7.425.000',
        incl: 'Rp 74.925.000',
        count: 2,
        time: '25 Nov 2026 16.20 WIB',
        file: 'Penawaran_WLD.pdf',
      },
    ],
    history: [
      {
        time: '25 Nov 2026, 17.00 WIB',
        text: 'Submit Penawaran ditutup',
        actor: 'Teguh Firmansyah',
      },
      {
        time: '25 Nov 2026, 16.45 WIB',
        text: 'Penawaran Rp 66.000.000 · Penawaran_UTI.pdf',
        actor: 'PT United Teknologi Integrasi',
        highlight: true,
      },
    ],
    vendors: [
      { name: 'PT United Teknologi Integrasi - Misar', status: 'Sudah Bid' },
      { name: 'PT Wyntra Loka Data - Muhamad Reza Raihan', status: 'Sudah Bid' },
    ],
    discussions: [
      {
        id: 'disc-202611250843-1',
        senderRole: 'vendor',
        alias: 'm4K7',
        vendorId: 'v2',
        vendorCompany: 'PT United Teknologi Integrasi',
        vendorName: 'Misar',
        text: 'Apakah unit sudah harus teraktivasi Windows 11 Pro sebelum serah terima di Menara 2 BTN?',
        time: '14:10 WIB',
      },
      {
        id: 'disc-202611250843-2',
        senderRole: 'procurement',
        alias: 'PR',
        procurementPic: 'Teguh Firmansyah',
        text: 'Klarifikasi resmi: Benar, unit wajib teraktivasi lisensi OEM resmi dan siap pakai saat QC tim IT.',
        time: '14:15 WIB',
      },
    ],
  },
  {
    id: '1',
    rfq: 'RFQ v1',
    title: 'Fortinet FortiGate-90G + UTP License + RMA Support',
    status: 'Ditutup',
    secondsLeft: 0,
    deadline: 'Selesai · 20 Nov 2026, 15.00 WIB',
    rule: 'Submit Penawaran telah ditutup',
    spec: 'Fortinet FortiGate-90G Hardware + 1 Year Unified Threat Protection (UTP) + RMA Support',
    qty: '1 Paket',
    address:
      'Kantor PT SiCepat Ekspres Indonesia, Menara 2 BTN, Lantai 12, Jakarta Selatan 12980',
    bids: [
      {
        rank: 1,
        vendor: 'NTT Indonesia Technology - Grivia Liey',
        excl: 'Rp 42.500.000',
        exclNumeric: 42500000,
        ppn: 'Rp 4.675.000',
        incl: 'Rp 47.175.000',
        count: 2,
        time: '20 Nov 2026 14.50 WIB',
        file: 'NTT_FortiGate90G.pdf',
      },
    ],
    history: [
      {
        time: '20 Nov 2026, 15.00 WIB',
        text: 'Submit Penawaran ditutup',
        actor: 'Teguh Firmansyah',
      },
    ],
    vendors: [
      { name: 'NTT Indonesia Technology - Grivia Liey', status: 'Sudah Bid' },
    ],
    discussions: [
      {
        id: 'disc-1-1',
        senderRole: 'vendor',
        alias: 'r9T3',
        vendorId: 'v7',
        vendorCompany: 'NTT Indonesia Technology',
        vendorName: 'Grivia Liey',
        text: 'Apakah paket RMA Support mencakup layanan penggantian perangkat 8x5 Next Business Day?',
        time: '13:05 WIB',
      },
      {
        id: 'disc-1-2',
        senderRole: 'procurement',
        alias: 'PR',
        procurementPic: 'Teguh Firmansyah',
        text: 'Klarifikasi resmi: Minimal Next Business Day (NBD) aktif selama 12 bulan bersama lisensi UTP.',
        time: '13:12 WIB',
      },
    ],
  },
];

interface CategoryTemplate {
  category: string;
  specPrefix: string;
  unit: string;
  minQty: number;
  maxQty: number;
  basePrice: number;
  picSection: 'Section Fleet' | 'Section Vendor Ops' | 'Section Asset & Consumable' | 'Lead';
  fileSlug: string;
}

const CATEGORIES: CategoryTemplate[] = [
  {
    category: 'Pengadaan Barcode Scanner PDA Android',
    specPrefix: 'Zebra TC22 / Honeywell EDA52 Enterprise PDA Android 13, 2D Imager, IP65 + Cradle Charger',
    unit: 'Unit',
    minQty: 15,
    maxQty: 120,
    basePrice: 4800000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'PDA_Scanner',
  },
  {
    category: 'Pengadaan Label Resi Thermal 100x150mm',
    specPrefix: 'Kertas Stiker Thermal Top Coated Anti Air 100x150mm isi 500 pcs/roll core 1 inch',
    unit: 'Roll',
    minQty: 1000,
    maxQty: 15000,
    basePrice: 28500,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Label_Thermal',
  },
  {
    category: 'Sewa & Pengadaan Armada Blind Van Operasional',
    specPrefix: 'Daihatsu Gran Max / Suzuki APV Blind Van Tahun 2025-2026 lengkap GPS Tracker & Box Logistik',
    unit: 'Unit',
    minQty: 3,
    maxQty: 25,
    basePrice: 14500000,
    picSection: 'Section Fleet',
    fileSlug: 'Armada_BlindVan',
  },
  {
    category: 'Pengadaan Truk Box CDD Long Chasis',
    specPrefix: 'Mitsubishi Canter FE 74 Long / Hino Dutro 136 HDL Box Aluminium Karoseri Standar SiCepat',
    unit: 'Unit',
    minQty: 2,
    maxQty: 10,
    basePrice: 54000000,
    picSection: 'Section Fleet',
    fileSlug: 'Truk_CDD_Long',
  },
  {
    category: 'Pengadaan Karton Packaging & Box Sortir',
    specPrefix: 'Corrugated Box Double Wall K150/M125x3 Kraft Coklat Cetak Logo SiCepat 2 Warna',
    unit: 'Pcs',
    minQty: 2500,
    maxQty: 20000,
    basePrice: 8200,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Karton_Box',
  },
  {
    category: 'Pengadaan Lakban Printing Logo Merah 48mm',
    specPrefix: 'OPP Tape Bening/Putih 48mm x 90 Yard Ketebalan 50 Micron Cetak Logo SiCepat Ekspres',
    unit: 'Roll',
    minQty: 2000,
    maxQty: 25000,
    basePrice: 9500,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Lakban_Logo',
  },
  {
    category: 'Pengadaan Seragam Kurir & Polo Operasional',
    specPrefix: 'Kain Lacoste Cotton Pique 24s Merah-Abu Bordir Komputer Logo SiCepat Dada & Punggung',
    unit: 'Set',
    minQty: 200,
    maxQty: 3000,
    basePrice: 135000,
    picSection: 'Section Vendor Ops',
    fileSlug: 'Seragam_Kurir',
  },
  {
    category: 'Pengadaan Polybag Pengiriman Anti-Robek',
    specPrefix: 'Plastik Polymailer LDPE 60 Micron Perekat Permanen Hotmelt Ukuran 30x40cm & 40x55cm',
    unit: 'Pack',
    minQty: 500,
    maxQty: 8000,
    basePrice: 44000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Polybag_LDPE',
  },
  {
    category: 'Pengadaan Pallet Plastik Heavy Duty Gudang',
    specPrefix: 'Pallet Plastik HDPE Ukuran 1200x1000x150mm Beban Statis 4 Ton Warna Biru/Hitam',
    unit: 'Unit',
    minQty: 40,
    maxQty: 400,
    basePrice: 420000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Pallet_HDPE',
  },
  {
    category: 'Pengadaan Timbangan Digital Paket 150kg',
    specPrefix: 'Timbangan Duduk Digital Platform Stainless 40x50cm Akurasi 20g Port RS232 Integrasi PC',
    unit: 'Unit',
    minQty: 10,
    maxQty: 80,
    basePrice: 1950000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Timbangan_Digital',
  },
  {
    category: 'Pengadaan Sistem CCTV IP Camera Hub Sortir',
    specPrefix: 'Paket NVR 32 Channel 8TB HDD + Kamera IP 4MP PoE Night Vision & Instalasi Kabel UTP Cat6',
    unit: 'Paket',
    minQty: 1,
    maxQty: 6,
    basePrice: 28500000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'CCTV_Hub',
  },
  {
    category: 'Jasa Perawatan & Servis Berkala Armada Linehaul',
    specPrefix: 'Kontrak Maintenance Periodik 10.000 KM Oli Mesin, Kampas Rem, Ban & Kelistrikan Truk',
    unit: 'Paket',
    minQty: 1,
    maxQty: 12,
    basePrice: 18500000,
    picSection: 'Section Fleet',
    fileSlug: 'Servis_Armada',
  },
  {
    category: 'Pengadaan Printer Thermal Desktop Resi',
    specPrefix: 'Printer Thermal Direct 203 DPI Kecepatan 152mm/s USB + LAN Auto Cutter Garansi Resmi 2 Tahun',
    unit: 'Unit',
    minQty: 10,
    maxQty: 100,
    basePrice: 2250000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Printer_Thermal',
  },
  {
    category: 'Pengadaan Peralatan Safety & Rompi Reflektor',
    specPrefix: 'Rompi Jaring Scotlight 3M + Sepatu Safety Toe Cap Baja + Helm Proyek Standar SNI',
    unit: 'Set',
    minQty: 100,
    maxQty: 1200,
    basePrice: 265000,
    picSection: 'Section Vendor Ops',
    fileSlug: 'Safety_Kit',
  },
  {
    category: 'Pengadaan Forklift Elektrik & Hand Pallet Gudang',
    specPrefix: 'Electric Reach Truck / Hand Pallet 2.5 Ton Baterai Lithium Fast Charging + Garansi Sparepart',
    unit: 'Unit',
    minQty: 1,
    maxQty: 8,
    basePrice: 36000000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Forklift_Gudang',
  },
  {
    category: 'Pengadaan Unit AC Cassette & Split Gerai',
    specPrefix: 'AC Inverter 2 PK - 5 PK R32 Hemat Energi termasuk Pemasangan Pipa Tembaga & Braket',
    unit: 'Unit',
    minQty: 4,
    maxQty: 30,
    basePrice: 9400000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'AC_Gerai',
  },
  {
    category: 'Pengadaan Rak Besi Heavy Duty Racking Sortir',
    specPrefix: 'Selective Pallet Racking 4 Level Tinggi 4.5m Kapasitas 2000kg/beam Cat Powder Coating',
    unit: 'Set',
    minQty: 5,
    maxQty: 50,
    basePrice: 6800000,
    picSection: 'Section Asset & Consumable',
    fileSlug: 'Racking_Gudang',
  },
  {
    category: 'Pengadaan Perangkat Jaringan Switch & Access Point',
    specPrefix: 'Managed Switch 24-Port Gigabit PoE+ & Wi-Fi 6 Enterprise Access Point + Lisensi Controller',
    unit: 'Paket',
    minQty: 2,
    maxQty: 20,
    basePrice: 12500000,
    picSection: 'Lead',
    fileSlug: 'Network_Infra',
  },
  {
    category: 'Jasa Pengiriman & Trucking Rute Antar Pulau',
    specPrefix: 'Kontrak Sewa Trucking Wingbox / Fuso Rute Reguler Harian SLA Ketepatan Waktu 98%',
    unit: 'Trip',
    minQty: 10,
    maxQty: 90,
    basePrice: 8500000,
    picSection: 'Section Fleet',
    fileSlug: 'Trucking_Linehaul',
  },
  {
    category: 'Pengadaan Genset Silent Backup Hub Sortir',
    specPrefix: 'Generator Set Diesel Silent 30 kVA - 60 kVA lengkap Panel ATS Otomatis & Tangki Harian',
    unit: 'Unit',
    minQty: 1,
    maxQty: 4,
    basePrice: 78000000,
    picSection: 'Lead',
    fileSlug: 'Genset_Hub',
  },
];

const HUB_LOCATIONS = [
  {
    label: 'Kantor Pusat Menara 2 BTN',
    address:
      'Kantor PT SiCepat Ekspres Indonesia, Menara 2 BTN, Lantai 12, Jl. H. R. Rasuna Said No.1, Jakarta Selatan 12980',
  },
  {
    label: 'Hub Sortir Sunter Jakarta Utara',
    address:
      'Warehouse SiCepat Sunter Hub, Jl. Danau Sunter Selatan Blok O-4 No. 18, Jakarta Utara 14350',
  },
  {
    label: 'Hub Sortir Bekasi Timur',
    address:
      'SiCepat Mega Hub Bekasi, Kawasan Pergudangan Bizpark Blok B-12, Bekasi Timur 17113',
  },
  {
    label: 'Hub Sortir Cikupa Tangerang',
    address:
      'SiCepat Hub Cikupa, Jl. Raya Serang KM 14.5 Blok C-09, Kab. Tangerang, Banten 15710',
  },
  {
    label: 'Hub Sortir Gedebage Bandung',
    address:
      'SiCepat Hub Bandung Timur, Jl. Soekarno Hatta No. 682, Gedebage, Bandung 40295',
  },
  {
    label: 'Hub Sortir Rungkut Surabaya',
    address:
      'SiCepat Hub SIER Rungkut, Jl. Rungkut Industri III No. 45, Kota Surabaya 60293',
  },
  {
    label: 'Hub Sortir Terboyo Semarang',
    address:
      'SiCepat Hub Semarang, Kawasan Industri Terboyo Megah Blok M-08, Semarang 50112',
  },
  {
    label: 'Hub Sortir Amplas Medan',
    address:
      'SiCepat Hub Medan Amplas, Jl. Sisingamangaraja KM 8.5 No. 214, Medan 20148',
  },
  {
    label: 'Hub Sortir KIMA Makassar',
    address:
      'SiCepat Hub Makassar, Jl. Kapasa Raya Kawasan KIMA Kav. 16, Makassar 90241',
  },
  {
    label: 'Hub Sortir Sleman Yogyakarta',
    address:
      'SiCepat Hub Yogyakarta, Jl. Ring Road Utara No. 88, Maguwoharjo, Sleman 55282',
  },
  {
    label: 'Hub Sortir Denpasar Bali',
    address:
      'SiCepat Hub Denpasar, Jl. Bypass Ngurah Rai No. 310, Sanur, Denpasar 80227',
  },
  {
    label: 'Hub Sortir Balikpapan Kaltim',
    address:
      'SiCepat Hub Balikpapan, Jl. Mulawarman Pergudangan Kariangau Blok A-05, Balikpapan 76116',
  },
  {
    label: 'Hub Sortir Palembang',
    address:
      'SiCepat Hub Palembang, Jl. Soekarno Hatta Pergudangan Sukarame Blok D-03, Palembang 30152',
  },
  {
    label: 'Hub Sortir Pekanbaru',
    address:
      'SiCepat Hub Pekanbaru, Jl. Air Hitam Pergudangan Avian Blok E-11, Pekanbaru 28292',
  },
];

const BATCH_TAGS = [
  'Batch Q4',
  'Gelombang I',
  'Ekspansi Gerai',
  'Program Efisiensi',
  'Periode Nov',
  'Periode Okt',
  'Paket Tahunan',
  'Prioritas SLA',
  'Upgrade Sistem',
  'Kontrak Induk',
];

function generateRemainingAuctions(count: number): ReverseAuction[] {
  const result: ReverseAuction[] = [];
  // Anchor timeline at 27 Nov 2026 11:30 WIB and step backwards uniquely per auction
  const anchorMs = new Date(2026, 10, 27, 11, 30, 0).getTime();

  for (let i = 0; i < count; i++) {
    const seq = i + 4; // 4..200
    const tpl = CATEGORIES[i % CATEGORIES.length];
    const hub = HUB_LOCATIONS[(i * 3 + Math.floor(i / 5)) % HUB_LOCATIONS.length];
    const batch = BATCH_TAGS[(i * 7 + Math.floor(i / 11)) % BATCH_TAGS.length];

    // Pick PIC from matching section if available
    const sectionPics = PROCUREMENT_TEAM.filter((p) => p.section === tpl.picSection);
    const pic =
      sectionPics.length > 0
        ? sectionPics[i % sectionPics.length]
        : PROCUREMENT_TEAM[i % PROCUREMENT_TEAM.length];

    // Status distribution across 197 generated items:
    // ~27 Live, ~6 Paused, ~16 Draf, ~138 Ditutup, ~10 Dibatalkan
    let status: AuctionStatus;
    if (i < 27) {
      status = i % 9 === 5 ? 'Paused' : 'Live';
    } else if (i < 43) {
      status = 'Draf';
    } else if (i < 53) {
      status = 'Dibatalkan';
    } else {
      status = 'Ditutup';
    }

    // Unique chronological timeline stepping backwards
    // Live/Paused/Draf sit in 20–27 Nov 2026; closed/cancelled span back through 1 Sep – 25 Nov 2026
    const stepHours = i < 43 ? 3 + i * 4 : 40 + (i - 43) * 12 + (i % 7);
    const stepMins = (i * 19 + 11) % 60;
    const createdDate = new Date(anchorMs - stepHours * 3600_000 - stepMins * 60_000);
    const liveDate = new Date(createdDate.getTime() + (25 + (i % 40)) * 60_000);
    const deadlineDate =
      status === 'Live' || status === 'Paused'
        ? new Date(anchorMs + (2 + (i % 48)) * 3600_000 + (i % 55) * 60_000)
        : new Date(liveDate.getTime() + (6 + (i % 36)) * 3600_000);

    const secondsLeft =
      status === 'Live' || status === 'Paused'
        ? Math.max(1800, Math.round((deadlineDate.getTime() - anchorMs) / 1000))
        : 0;

    const id = formatAuctionId(createdDate, seq % 100);
    const rfqVersion = i % 11 === 0 ? 'RFQ v2' : 'RFQ v1';
    const title = `${tpl.category} — ${hub.label} (${batch} #${String(seq).padStart(3, '0')})`;

    const qtyNum =
      tpl.minQty + ((i * 37) % Math.max(1, tpl.maxQty - tpl.minQty + 1));
    const qty = `${qtyNum.toLocaleString('id-ID')} ${tpl.unit}`;
    const totalEstimate = qtyNum * tpl.basePrice;

    // Select 4..10 unique vendors for this auction from INITIAL_VENDORS
    const vendorCount = 4 + (i % 7);
    const vendors: AuctionVendorItem[] = [];
    const startVendorIdx = (i * 17) % INITIAL_VENDORS.length;

    const bids: AuctionBid[] = [];
    const bidCountTarget =
      status === 'Draf'
        ? 0
        : status === 'Dibatalkan'
        ? i % 2
        : 1 + (i % Math.min(4, vendorCount));

    const timedHistory: { ts: number; item: AuctionHistoryItem }[] = [];
    const selectedVendorObjs: (typeof INITIAL_VENDORS)[number][] = [];

    // Populate vendors & bids
    for (let vIdx = 0; vIdx < vendorCount; vIdx++) {
      const vObj = INITIAL_VENDORS[(startVendorIdx + vIdx * 13) % INITIAL_VENDORS.length];
      selectedVendorObjs.push(vObj);
      const fullVendorName = `${vObj.company} - ${vObj.name}`;

      let vStatus: AuctionVendorItem['status'] = 'Menunggu konfirmasi';
      if (vIdx < bidCountTarget) {
        vStatus = 'Sudah Bid';
      } else if (vIdx < bidCountTarget + 2) {
        vStatus = 'RFQ Dikonfirmasi';
      }

      vendors.push({
        name: fullVendorName,
        status: vStatus,
      });

      if (vIdx < bidCountTarget) {
        // Calculate distinct competitive price per bidder
        const discountFactor = 0.88 + ((vIdx * 3 + (i % 5)) * 0.018);
        const exclNum = Math.max(
          500000,
          Math.round((totalEstimate * discountFactor) / 1000) * 1000
        );
        const ppnNum = Math.round(exclNum * 0.11 * 100) / 100;
        const inclNum = Math.round((exclNum + ppnNum) * 100) / 100;
        const bidTime = new Date(
          liveDate.getTime() + (45 + vIdx * 38 + (i % 25)) * 60_000
        );
        const safeCompanyCode = vObj.company.replace(/[^A-Za-z0-9]/g, '').slice(0, 10);
        const fileName = `Penawaran_${tpl.fileSlug}_${safeCompanyCode}_${id.slice(-4)}.pdf`;

        bids.push({
          rank: vIdx + 1,
          vendor: fullVendorName,
          excl: formatRupiah(exclNum),
          exclNumeric: exclNum,
          ppn: formatRupiah(ppnNum),
          incl: formatRupiah(inclNum),
          count: 1 + ((i + vIdx) % 3),
          time: formatBidTimeWIB(bidTime),
          file: fileName,
        });

        timedHistory.push({
          ts: bidTime.getTime(),
          item: {
            time: formatDateTimeWIB(bidTime),
            text: `Penawaran ${formatRupiah(exclNum)} · ${fileName}`,
            actor: fullVendorName,
            highlight: true,
          },
        });
      }

      if (vStatus !== 'Menunggu konfirmasi') {
        const confirmTime = new Date(
          liveDate.getTime() + (12 + vIdx * 11) * 60_000
        );
        timedHistory.push({
          ts: confirmTime.getTime(),
          item: {
            time: formatDateTimeWIB(confirmTime),
            text: 'RFQ dikonfirmasi',
            actor: fullVendorName,
          },
        });
      }
    }

    // Sort bids ascending by exclNumeric and assign rank
    bids.sort((a, b) => a.exclNumeric - b.exclNumeric);
    bids.forEach((b, idx) => {
      b.rank = idx + 1;
    });

    // Add lifecycle events to history
    if (status === 'Ditutup') {
      timedHistory.push({
        ts: deadlineDate.getTime(),
        item: {
          time: formatDateTimeWIB(deadlineDate),
          text:
            bids.length > 0
              ? `Submit Penawaran ditutup · Pemenang sementara: ${bids[0].vendor}`
              : 'Submit Penawaran ditutup oleh Procurement',
          actor: pic.name,
        },
      });
    } else if (status === 'Dibatalkan') {
      timedHistory.push({
        ts: deadlineDate.getTime(),
        item: {
          time: formatDateTimeWIB(deadlineDate),
          text: 'Submit Penawaran dibatalkan karena revisi kebutuhan spesifikasi',
          actor: pic.name,
        },
      });
    } else if (status === 'Paused') {
      const pauseDate = new Date(anchorMs - 25 * 60_000);
      timedHistory.push({
        ts: pauseDate.getTime(),
        item: {
          time: formatDateTimeWIB(pauseDate),
          text: 'Live → Paused (klarifikasi teknis vendor)',
          actor: pic.name,
        },
      });
    }

    if (status !== 'Draf') {
      timedHistory.push({
        ts: liveDate.getTime(),
        item: {
          time: formatDateTimeWIB(liveDate),
          text: 'Draf → Live',
          actor: pic.name,
        },
      });
    }

    timedHistory.push({
      ts: createdDate.getTime(),
      item: {
        time: formatDateTimeWIB(createdDate),
        text: `Sesi Submit Penawaran dibuat (${rfqVersion})`,
        actor: pic.name,
      },
    });

    timedHistory.sort((a, b) => b.ts - a.ts);
    const history: AuctionHistoryItem[] = timedHistory.map((entry) => entry.item);

    const deadlineStr =
      status === 'Live'
        ? `Batas: ${formatDateTimeWIB(deadlineDate)}`
        : status === 'Paused'
        ? `Dijeda · Batas ${formatDateTimeWIB(deadlineDate)}`
        : status === 'Draf'
        ? `Draf · Dibuat ${formatDateTimeWIB(createdDate)}`
        : status === 'Dibatalkan'
        ? `Dibatalkan · ${formatDateTimeWIB(deadlineDate)}`
        : `Selesai · ${formatDateTimeWIB(deadlineDate)}`;

    const ruleStr =
      status === 'Live' || status === 'Paused'
        ? `Sesi Submit Penawaran ditutup saat batas waktu tercapai · ${formatDateTimeWIB(deadlineDate)}`
        : status === 'Draf'
        ? `Menunggu publikasi ke ${vendorCount} vendor terundang`
        : status === 'Dibatalkan'
        ? 'Lelang dibatalkan oleh Tim Procurement sebelum penutupan'
        : `Submit Penawaran telah selesai pada ${formatDateTimeWIB(deadlineDate)}`;

    const discussions: AuctionDiscussionMessage[] = [];
    if (status !== 'Draf' && selectedVendorObjs.length >= 2) {
      const v0 = selectedVendorObjs[0];
      const v1 = selectedVendorObjs[1];
      const t1 = new Date(liveDate.getTime() + 18 * 60_000);
      const t2 = new Date(liveDate.getTime() + 24 * 60_000);
      const t3 = new Date(liveDate.getTime() + 31 * 60_000);

      discussions.push(
        {
          id: `disc-${id}-1`,
          senderRole: 'vendor',
          alias: getVendorAliasForAuction(id, v0.id),
          vendorId: v0.id,
          vendorCompany: v0.company,
          vendorName: v0.name,
          text: `Untuk ${tpl.category.toLowerCase()}, apakah pengiriman ke ${hub.label} dapat dilakukan bertahap atau wajib 1 batch penuh?`,
          time: formatClockWIB(t1),
        },
        {
          id: `disc-${id}-2`,
          senderRole: 'procurement',
          alias: 'PR',
          procurementPic: pic.name,
          text: `Klarifikasi resmi: Pengiriman ke ${hub.label} diutamakan 1 batch penuh beserta surat jalan dan dokumen garansi/QC resmi.`,
          time: formatClockWIB(t2),
        },
        {
          id: `disc-${id}-3`,
          senderRole: 'vendor',
          alias: getVendorAliasForAuction(id, v1.id),
          vendorId: v1.id,
          vendorCompany: v1.company,
          vendorName: v1.name,
          text: `Apakah harga penawaran di kolom Excl. PPN sudah harus termasuk ongkos kirim dan bongkar muat di lokasi?`,
          time: formatClockWIB(t3),
        }
      );
    }

    result.push({
      id,
      rfq: rfqVersion,
      title,
      status,
      secondsLeft,
      deadline: deadlineStr,
      rule: ruleStr,
      spec: `${tpl.specPrefix} · Kode Paket ${id.slice(-6)}`,
      qty,
      address: hub.address,
      bids,
      history,
      vendors,
      discussions,
    });
  }

  return result;
}

function getAuctionStatusRank(status: AuctionStatus): number {
  switch (status) {
    case 'Live':
      return 0;
    case 'Paused':
      return 1;
    case 'Draf':
      return 2;
    case 'Ditutup':
      return 3;
    case 'Dibatalkan':
      return 4;
  }
}

export function compareAuctionsByUrgency(a: ReverseAuction, b: ReverseAuction): number {
  const rankDiff = getAuctionStatusRank(a.status) - getAuctionStatusRank(b.status);
  if (rankDiff !== 0) return rankDiff;
  if (a.status === 'Live' || a.status === 'Paused') {
    return a.secondsLeft - b.secondsLeft;
  }
  return 0;
}

export const INITIAL_AUCTIONS: ReverseAuction[] = [
  ...FEATURED_AUCTIONS,
  ...generateRemainingAuctions(197),
].sort(compareAuctionsByUrgency);
