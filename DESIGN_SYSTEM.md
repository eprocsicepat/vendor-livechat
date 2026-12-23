# Standar tampilan Vendor Livechat

## Ukuran

Gunakan ukuran dalam piksel CSS. Variabel bersama ditetapkan di `ui/public/portal-glass-v2.css` dan `assets/portal-glass-v2.css`. Jaga kedua berkas itu identik agar halaman utama dan halaman tertanam berbagi ukuran yang sama.

| Elemen | Variabel | Acuan |
| --- | --- | --- |
| Semua teks, termasuk judul, KPI, label, lencana, masukan dan tombol | `--spm-ui-font`, `--spm-ui-size` | Font sistem sidebar, 13 px |
| Judul dan angka utama | `--spm-title-size` mengikuti `--spm-ui-size` | 13 px, tebal 600 atau 700 |
| Ikon dan teks, kelompok aksi dan tombol filter | `--spm-gap-action` | 8 px |
| Kolom, panel, jarak antarkartu | `--spm-gap` | 12 px |
| Ruang dalam kartu dan tepi halaman | `--spm-pad` | 16 px, 12 px pada ruang sempit |
| Kontrol utama satu baris | `--spm-control-h` | 38 px |
| Sudut kartu biasa | `--spm-radius` | 12 px |
| Ruang gulir akhir bila ada tombol menu melayang | `--spm-mobile-clearance` | 76 px ditambah area aman bawah perangkat |

Pada layar sangat sempit, ruang luar 8 px dapat membantu menjaga tombol dan tabel tetap terjangkau. Pertahankan area sentuh besar untuk pemicu menu dan login seluler. Biarkan label dua baris memperbesar tinggi bila perlu. Pertahankan ukuran ikon dan tinggi baris virtual. `--spm-control` menyimpan warna.

## Penerapan

- Bedakan hierarki teks dengan ketebalan. Periksa ukuran hasil render, termasuk judul dan peringkat RFQ setelah memilih penawaran, label otomatis tabel seluler, teks dalam dialog, placeholder, dan dokumen tertanam. Jaga ukuran dasar rem, ikon, dan gaya cetak.

- Sejajarkan tepi kiri dan kanan panel utama. Gunakan satu sumber jarak di tiap baris atau kolom. Hindari penjumlahan gap dan margin antarelemen. Beri kolom fleksibel lebar minimum nol. Judul dan kategori panjang boleh turun baris tanpa menimpa kartu tetangga.
- Untuk ruang percakapan, cek lebar aktual setelah dikurangi sidebar. Ukur daftar dan detail. Pertahankan baris virtual kontak staf 56 px. Jaga tombol kirim dan tombol menu melayang tidak bertumpuk.
- Gulir sampai akhir daftar dan periksa posisi kartu, nilai terakhir, navigasi halaman serta tombol aksi terhadap menu dan Si Gesit. Tambahkan ruang pada wadah yang bergulir, tanpa memperbesar jarak antarbaris. Ulangi di layar mendatar dan tablet dengan sidebar terbuka.
- Di lebar 320 px, cek tombol pemulihan akun dan Edit profil dengan pilihan PIN terbuka. Pasangan tombol harus tampil sejajar dengan jarak 8 px. Batalkan tanpa mengirim formulir.
- Pertahankan sidebar merah, logo putih, sudut kanan 22 px, serta pilihan efek salju. Daftar menu dan pengaturan berjarak 2 px di dalam kelompok. Ikon, awal teks dan target tindakan sejajar. Panduan hanya dibuka manual.
- Tabel lebar dapat bergulir di panelnya. Pastikan kolom aksi terakhir bisa dicapai. Jaga pengguliran dialog dan fokus keyboard. Jangan memotong konten dengan menyembunyikan overflow seluruh halaman.
- Periksa CSS yang dimuat belakangan. Dashboard memiliki berkas tersendiri dan aturan lebar kontainer. Perubahan bersama di `ui/src/spacing-forms.css` dan `ui/src/spacing-panes.css` dimuat lewat `ui/src/index.css`. Update memakai dokumen srcdoc. Gaya layar modul tertanam termasuk dialog di luar #app ada di `assets/views/modules-v5.css`.

## Verifikasi yang dapat diulang

Dari root repo, gunakan build UI dengan `VITE_SI_GESIT=1`, dependensi UI yang terpasang dan Python Playwright dengan Chromium. Contoh berikut memakai PowerShell. Simpan hasil visual di luar repo. Semua perintah tes di bawah menggunakan sesi tiruan.

```powershell
$env:VITE_SI_GESIT='1'
npm run build:ui
python tests/ui_spacing.py --baseline --out ../ui-before
```

Sesudah perubahan, bangun ulang sebelum mengambil pembanding dengan lebar yang sama.

```powershell
npm run build:ui
python tests/ui_spacing.py --out ../ui-after
python tests/sidebar.py
python tests/menu_guide.py
python tests/edge_motion.py
python tests/dashboard.py
python tests/modules.py
python tests/glass.py
```

Ukur pada 1366 × 634, 768 × 900 dan 360 × 740. Pakai opsi `--widths 320 960 1024` untuk batas tambahan. Cocokkan daftar menu di `tests/sidebar.py` dengan hak peran yang dirender. Cek ringkasan JSON, tangkapan layar, pemotongan teks, fokus, serta status terbuka, kosong dan berisi. Tes ukuran tidak bisa menilai semua tumpang tindih. Uji kembali tema gelap, layar pendek, zoom, cetak dan tombol kembali bila komponen terkait berubah.
