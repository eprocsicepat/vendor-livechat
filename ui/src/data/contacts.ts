import type {
  ContactColor,
  DirectThread,
  ThreadMessage,
  VendorContact,
} from '../types/chat';
import { generateUniqueAvatar } from '../utils/avatarGenerator';
import { PROCUREMENT_TEAM } from './procurementTeam';

const MALE_FIRST_NAMES = [
  'Agus', 'Ahmad', 'Andi', 'Arif', 'Bagus', 'Bambang', 'Bayu', 'Budi',
  'Cahyo', 'Darmawan', 'Dedi', 'Denny', 'Dimas', 'Dwi', 'Eko', 'Fajar',
  'Farhan', 'Ferry', 'Galih', 'Gunawan', 'Hadi', 'Handoko', 'Hendra',
  'Hendrik', 'Heru', 'Ilham', 'Imam', 'Indra', 'Irfan', 'Iwan',
  'Joko', 'Kurniawan', 'Lukman', 'Nugroho', 'Panji', 'Prasetyo', 'Putra',
  'Rahmat', 'Rama', 'Rendy', 'Reza', 'Ridwan', 'Rizky', 'Roni',
  'Satria', 'Sigit', 'Slamet', 'Surya', 'Taufik', 'Teguh', 'Wahyu', 'Yusuf',
];

const FEMALE_FIRST_NAMES = [
  'Ayu', 'Amalia', 'Anisa', 'Bella', 'Citra', 'Dewi', 'Dian', 'Dina',
  'Eka', 'Endang', 'Farah', 'Fitri', 'Gita', 'Hana', 'Indah', 'Intan',
  'Kartika', 'Laras', 'Lestari', 'Lina', 'Maya', 'Mega', 'Melati', 'Mira',
  'Nadia', 'Novi', 'Nurul', 'Putri', 'Rahma', 'Ratna', 'Rina', 'Rini',
  'Sari', 'Sinta', 'Siti', 'Sri', 'Suci', 'Tari', 'Tiara', 'Tri',
  'Utami', 'Vina', 'Wati', 'Widia', 'Wulan', 'Yanti', 'Yuli', 'Zahra',
];

const LAST_NAMES = [
  'Adiputra', 'Anggraini', 'Budiman', 'Cahyono', 'Damayanti', 'Efendi',
  'Fauzi', 'Gunadi', 'Hakim', 'Halim', 'Hartono', 'Hidayat',
  'Irawan', 'Jaya', 'Kartono', 'Kusuma', 'Laksana', 'Lesmana',
  'Mahendra', 'Mulyono', 'Nugraha', 'Oktavian', 'Permana', 'Prabowo',
  'Pramono', 'Pratama', 'Purnama', 'Putranto', 'Rachman', 'Rahardjo',
  'Ramadhan', 'Salim', 'Santoso', 'Saputra', 'Setiawan', 'Siahaan',
  'Siregar', 'Subagyo', 'Sudrajat', 'Suharto', 'Sukarno', 'Sulistyo',
  'Supriadi', 'Susanto', 'Syahputra', 'Tanoto', 'Utomo', 'Wibowo',
  'Widodo', 'Wijaya', 'Wirawan', 'Yulianto',
];

const COMPANY_PREFIXES = ['PT', 'CV', 'PT', 'PT', 'UD'];
const COMPANY_ROOTS = [
  'Sumber Makmur', 'Karya Mandiri', 'Nusantara Logistik', 'Jaya Abadi',
  'Mitra Sejahtera', 'Sinar Harapan', 'Prima Kemasan', 'Global Ekspres',
  'Sentosa Teknik', 'Bintang Timur', 'Cipta Solusi', 'Mega Persada',
  'Artha Graha', 'Duta Packaging', 'Berkah Niaga', 'Multi Armada',
  'Panca Warna', 'Cahaya Gemilang', 'Tunas Muda', 'Indah Tekstil',
];
const COMPANY_SUFFIXES = [
  'Indonesia', 'Nusantara', 'Utama', 'Sejahtera', 'Mandiri',
  'Persada', 'Perkasa', 'Sentosa', 'Pratama', 'Group',
];

const COLOR_CLASSES: ContactColor[] = [
  'bg-[#f8d7da] text-[#b02a37]',
  'bg-[#d1e7dd] text-[#146c43]',
  'bg-[#cff4fc] text-[#087990]',
  'bg-[#fff3cd] text-[#997404]',
];

const ITEMS_POOL = [
  'karton packaging ukuran M',
  'lakban printing logo merah 48mm',
  'seragam kurir batch Q4',
  'barcode scanner PDA Android',
  'armada blind van rute Jawa Tengah',
  'label resi thermal 100x150mm',
  'pallet plastik gudang utama',
  'perawatan AC sentral gerai',
  'peralatan safety & rompi reflektor',
  'polybag pengiriman anti-robek',
];

const CITIES_POOL = [
  'Jakarta Sunter', 'Bekasi', 'Tangerang', 'Surabaya', 'Bandung',
  'Semarang', 'Medan', 'Makassar', 'Yogyakarta', 'Denpasar',
];

function procMeta(procId: string) {
  const m = PROCUREMENT_TEAM.find((x) => x.id === procId) ?? PROCUREMENT_TEAM[0];
  return { senderName: m.name, senderRoleLabel: m.title };
}

const FEATURED_VENDORS: VendorContact[] = [
  {
    id: 'v-1',
    initials: 'BS',
    avatarUrl: generateUniqueAvatar(0, false),
    avatarSeedIndex: 0,
    avatarIsFemale: false,
    name: 'Budi Santoso',
    company: 'PT Sumber Makmur',
    email: 'budi@sumbermakmur.co.id',
    phone: '+62 812-3456-7890',
    colorClass: 'bg-[#f8d7da] text-[#b02a37]',
    online: true,
    muted: false,
    fav: true,
    baseTime: '10.38',
    baseUnread: 2,
    basePreview: 'Siap, lampiran revisi PO #4412 sudah saya kirim.',
    assignedProcurementId: 'proc-rk',
    defaultMessages: [
      {
        sender: 'vendor',
        senderName: 'Budi Santoso',
        senderRoleLabel: 'PT Sumber Makmur',
        text: 'Halo tim Procurement, apakah penawaran v2.4 kemasan Q4 sudah sempat ditinjau?',
        time: '10.12',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-rk'),
        text: 'Halo Pak Budi. Baru selesai kami periksa, secara keseluruhan struktur harganya sudah sesuai.',
        time: '10.15',
      },
      {
        sender: 'vendor',
        senderName: 'Budi Santoso',
        senderRoleLabel: 'PT Sumber Makmur',
        text: 'Syukurlah. Apakah ada catatan revisi sebelum masuk tahap PO?',
        time: '10.18',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-rk'),
        text: 'Dua hal kecil: lampiran harga satuan karton belum diperbarui dan jadwal pengiriman cabang Surabaya perlu dikonfirmasi.',
        time: '10.22',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-kp'),
        text: 'Untuk pengiriman armada ke Hub Surabaya, pastikan driver membawa surat jalan resmi saat tiba di loading dock ya Pak.',
        time: '10.29',
      },
      {
        sender: 'vendor',
        senderName: 'Budi Santoso',
        senderRoleLabel: 'PT Sumber Makmur',
        text: 'Siap Pak Kiki dan Pak Reo, lampiran revisi PO #4412 sudah saya kirim.',
        time: '10.38',
      },
    ],
  },
  {
    id: 'v-2',
    initials: 'SW',
    avatarUrl: generateUniqueAvatar(1, true),
    avatarSeedIndex: 1,
    avatarIsFemale: true,
    name: 'Sari Wijaya',
    company: 'CV Wijaya Tekstil',
    email: 'sari@wijayatekstil.co.id',
    phone: '+62 813-2222-1111',
    colorClass: 'bg-[#d1e7dd] text-[#146c43]',
    online: true,
    muted: false,
    fav: true,
    baseTime: '09.34',
    baseUnread: 0,
    basePreview: 'Baik, sampel seragam kurir dikirim besok pagi.',
    assignedProcurementId: 'proc-dn',
    defaultMessages: [
      {
        sender: 'vendor',
        senderName: 'Sari Wijaya',
        senderRoleLabel: 'CV Wijaya Tekstil',
        text: 'Selamat pagi, bisa kami konfirmasi spesifikasi kain untuk seragam kurir batch 3?',
        time: '09.05',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-dn'),
        text: 'Pagi Bu Sari. Tetap memakai bahan American Drill warna merah marun sesuai standar sebelumnya.',
        time: '09.10',
      },
      {
        sender: 'vendor',
        senderName: 'Sari Wijaya',
        senderRoleLabel: 'CV Wijaya Tekstil',
        text: 'Baik, untuk bordir logo SiCepat di dada kiri dan punggung ukurannya tetap ya?',
        time: '09.14',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-kh'),
        text: 'Betul Bu Sari, tetap sesuai guideline. Mohon kirim 3 pcs sampel ukuran M, L, dan XL untuk approval QC.',
        time: '09.18',
      },
      {
        sender: 'vendor',
        senderName: 'Sari Wijaya',
        senderRoleLabel: 'CV Wijaya Tekstil',
        text: 'Baik, sampel seragam kurir dikirim besok pagi.',
        time: '09.34',
      },
    ],
  },
  {
    id: 'v-3',
    initials: 'AP',
    avatarUrl: generateUniqueAvatar(2, false),
    avatarSeedIndex: 2,
    avatarIsFemale: false,
    name: 'Andi Pratama',
    company: 'PT Pratama Logistik',
    email: 'andi@pratamalogistik.co.id',
    phone: '+62 811-9999-8888',
    colorClass: 'bg-[#cff4fc] text-[#087990]',
    online: false,
    muted: false,
    fav: false,
    baseTime: '08.42',
    baseUnread: 1,
    basePreview: 'Penambahan 2 unit blind van Semarang–Solo siap beroperasi.',
    assignedProcurementId: 'proc-kp',
    defaultMessages: [
      {
        sender: 'vendor',
        senderName: 'Andi Pratama',
        senderRoleLabel: 'PT Pratama Logistik',
        text: 'Selamat siang tim Procurement, notulen rapat evaluasi armada minggu lalu sudah kami unggah ke portal.',
        time: '08.15',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-kp'),
        text: 'Terima kasih Pak Andi, saya tinjau dulu bagian ketepatan waktu rute Jawa Tengah.',
        time: '08.25',
      },
      {
        sender: 'vendor',
        senderName: 'Andi Pratama',
        senderRoleLabel: 'PT Pratama Logistik',
        text: 'Penambahan 2 unit blind van Semarang–Solo siap beroperasi.',
        time: '08.42',
      },
    ],
  },
  {
    id: 'v-4',
    initials: 'HW',
    avatarUrl: generateUniqueAvatar(4, false),
    avatarSeedIndex: 4,
    avatarIsFemale: false,
    name: 'Hendrik Wijaya',
    company: 'PT Karya Kemasan Nusantara',
    email: 'hendrik@karyakemasan.id',
    phone: '+62 815-8821-4409',
    colorClass: 'bg-[#fff3cd] text-[#997404]',
    online: true,
    muted: false,
    fav: true,
    baseTime: '07.15',
    baseUnread: 1,
    basePreview: 'Stok lakban printing siap kirim 500 dus minggu ini.',
    assignedProcurementId: 'proc-mp',
    defaultMessages: [
      {
        sender: 'vendor',
        senderName: 'Hendrik Wijaya',
        senderRoleLabel: 'PT Karya Kemasan Nusantara',
        text: 'Selamat pagi, nomor PO di SAP sudah bisa kami sinkronkan dengan surat jalan?',
        time: '06.50',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-mp'),
        text: 'Pagi Pak Hendrik. Sudah rilis di SAP, silakan cocokkan nomor PO #4489 sebelum kirim ke Hub Sunter.',
        time: '07.02',
      },
      {
        sender: 'vendor',
        senderName: 'Hendrik Wijaya',
        senderRoleLabel: 'PT Karya Kemasan Nusantara',
        text: 'Stok lakban printing siap kirim 500 dus minggu ini.',
        time: '07.15',
      },
    ],
  },
  {
    id: 'v-5',
    initials: 'RM',
    avatarUrl: generateUniqueAvatar(6, false),
    avatarSeedIndex: 6,
    avatarIsFemale: false,
    name: 'Reza Maulana',
    company: 'CV Mandiri Teknik Pendingin',
    email: 'reza@mandiriteknik.co.id',
    phone: '+62 818-4920-7712',
    colorClass: 'bg-[#d1e7dd] text-[#146c43]',
    online: false,
    muted: false,
    fav: false,
    baseTime: 'Kemarin',
    baseUnread: 0,
    basePreview: 'Laporan perawatan AC sentral 12 gerai telah dikirim.',
    assignedProcurementId: 'proc-as',
    defaultMessages: [
      {
        sender: 'vendor',
        senderName: 'Reza Maulana',
        senderRoleLabel: 'CV Mandiri Teknik Pendingin',
        text: 'Selamat sore, maintenance AC sentral di 12 gerai Jabodetabek sudah rampung.',
        time: '14.05',
      },
      {
        sender: 'procurement',
        ...procMeta('proc-as'),
        text: 'Terima kasih Pak Reza. Apakah ada temuan komponen yang perlu diganti?',
        time: '14.20',
      },
      {
        sender: 'vendor',
        senderName: 'Reza Maulana',
        senderRoleLabel: 'CV Mandiri Teknik Pendingin',
        text: 'Laporan perawatan AC sentral 12 gerai telah dikirim.',
        time: '14.45',
      },
    ],
  },
];

function formatDateLabel(index: number, totalGenerated: number): string {
  const novSplit = Math.floor(totalGenerated * 0.4);
  if (index < novSplit) {
    const progress = index / novSplit;
    const novDay = Math.max(1, 24 - Math.floor(progress * 24));
    return `${novDay} Nov`;
  }
  const oktProgress = (index - novSplit) / Math.max(1, totalGenerated - novSplit);
  const oktDay = Math.max(1, 31 - Math.floor(oktProgress * 31));
  return `${oktDay} Okt`;
}

function buildVendorConversation(
  idx: number,
  name: string,
  company: string,
  procId: string,
  item: string,
  city: string,
  dateLabel: string
): { messages: ThreadMessage[]; preview: string } {
  const poNumber = 4100 + ((idx * 7) % 890);
  const baseHour = 8 + (idx % 9);
  const minA = String((idx * 13) % 50).padStart(2, '0');
  const minB = String(((idx * 13) % 50) + 4).padStart(2, '0');
  const minC = String(((idx * 13) % 50) + 8).padStart(2, '0');
  const time1 = `${String(baseHour).padStart(2, '0')}.${minA}`;
  const time2 = `${String(baseHour).padStart(2, '0')}.${minB}`;
  const time3 = `${String(baseHour).padStart(2, '0')}.${minC}`;
  const pic = procMeta(procId);

  const scenario = idx % 4;
  if (scenario === 0) {
    const messages: ThreadMessage[] = [
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Halo tim Procurement, update pengiriman ${item} (${dateLabel}) sudah kami unggah.`, time: time1 },
      { sender: 'procurement', ...pic, text: `Terima kasih ${name.split(' ')[0]}, kami cek kesesuaian harga dan kuantitas di PO #${poNumber}.`, time: time2 },
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Siap, armada menuju gudang ${city} sesuai jadwal SLA.`, time: time3 },
    ];
    return { messages, preview: messages[2].text };
  }
  if (scenario === 1) {
    const messages: ThreadMessage[] = [
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Selamat siang, apakah invoice termin PO #${poNumber} sudah diverifikasi?`, time: time1 },
      { sender: 'procurement', ...pic, text: `Siang, dokumen sudah kami terima dan diteruskan ke Admin SAP untuk verifikasi faktur.`, time: time2 },
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Baik, terima kasih informasinya.`, time: time3 },
    ];
    return { messages, preview: messages[2].text };
  }
  if (scenario === 2) {
    const messages: ThreadMessage[] = [
      { sender: 'procurement', ...pic, text: `Halo ${name.split(' ')[0]}, mohon konfirmasi estimasi tiba ${item} ke Hub ${city}.`, time: time1 },
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Unit sudah berangkat pukul ${time1}, estimasi tiba di ${city} hari ini sesuai jadwal.`, time: time2 },
      { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Surat jalan untuk PO #${poNumber} sudah kami lampirkan.`, time: time3 },
    ];
    return { messages, preview: messages[2].text };
  }
  const messages: ThreadMessage[] = [
    { sender: 'vendor', senderName: name, senderRoleLabel: company, text: `Dokumen BAST pengiriman ${item} (${dateLabel}) sudah ditandatangani PIC ${city}.`, time: time1 },
    { sender: 'procurement', ...pic, text: `Baik, terima kasih. Silakan lanjut unggah faktur pajak untuk PO #${poNumber}.`, time: time2 },
  ];
  return { messages, preview: messages[1].text };
}

function generateBulkVendors(targetTotal: number): VendorContact[] {
  const vendors: VendorContact[] = [...FEATURED_VENDORS];
  const remaining = Math.max(0, targetTotal - FEATURED_VENDORS.length);

  for (let i = 0; i < remaining; i++) {
    const isFemale = i % 2 === 1;
    const firstPool = isFemale ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;
    const firstName = firstPool[(i * 7 + Math.floor(i / firstPool.length)) % firstPool.length];
    const lastName = LAST_NAMES[(i * 11 + Math.floor(i / 3)) % LAST_NAMES.length];
    const name = `${firstName} ${lastName}`;
    const initials = `${firstName[0]}${lastName[0]}`.toUpperCase();
    const avatarUrl = generateUniqueAvatar(FEATURED_VENDORS.length + i, isFemale);

    const companyRoot = COMPANY_ROOTS[(i * 3) % COMPANY_ROOTS.length];
    const companySuffix = COMPANY_SUFFIXES[(i * 5) % COMPANY_SUFFIXES.length];
    const companyPrefix = COMPANY_PREFIXES[i % COMPANY_PREFIXES.length];
    const company = `${companyPrefix} ${companyRoot} ${companySuffix}`;

    const slug = `${firstName}.${lastName}`.toLowerCase().replace(/[^a-z0-9.]/g, '');
    const emailDomain = `${companyRoot.toLowerCase().replace(/\s+/g, '')}.co.id`;
    const email = `${slug}${i > 90 ? i : ''}@${emailDomain}`;

    const phoneMid = String(1000 + ((i * 37) % 8999)).padStart(4, '0');
    const phoneEnd = String(1000 + ((i * 53) % 8999)).padStart(4, '0');
    const prefixCode = ['811', '812', '813', '815', '817', '818', '821', '852'][i % 8];
    const phone = `+62 ${prefixCode}-${phoneMid}-${phoneEnd}`;

    const dateLabel = formatDateLabel(i, remaining);
    const item = ITEMS_POOL[i % ITEMS_POOL.length];
    const city = CITIES_POOL[(i * 3) % CITIES_POOL.length];
    const assignedProc = PROCUREMENT_TEAM[i % PROCUREMENT_TEAM.length].id;
    const { messages, preview } = buildVendorConversation(
      i,
      name,
      company,
      assignedProc,
      item,
      city,
      dateLabel
    );

    vendors.push({
      id: `v-${FEATURED_VENDORS.length + i + 1}`,
      initials,
      avatarUrl,
      avatarSeedIndex: FEATURED_VENDORS.length + i,
      avatarIsFemale: isFemale,
      name,
      company,
      email,
      phone,
      colorClass: COLOR_CLASSES[i % COLOR_CLASSES.length],
      online: i % 5 === 0,
      muted: i % 19 === 0,
      fav: i % 17 === 0,
      baseTime: dateLabel,
      baseUnread: i % 11 === 0 ? ((i % 3) + 1) : 0,
      basePreview: preview,
      assignedProcurementId: assignedProc,
      defaultMessages: messages,
    });
  }

  return vendors;
}

export const INITIAL_VENDORS: VendorContact[] = generateBulkVendors(1000);

export function createInitialThreads(vendors: VendorContact[]): Record<string, DirectThread> {
  const threads: Record<string, DirectThread> = {};

  vendors.slice(0, 15).forEach((v, idx) => {
    threads[v.id] = {
      messages: v.defaultMessages,
      lastTime: v.baseTime,
      unreadForVendor: idx === 0 ? 1 : 0,
      unreadForProcurement: v.baseUnread,
      updatedAt: 1000 - idx,
    };
  });

  return threads;
}
