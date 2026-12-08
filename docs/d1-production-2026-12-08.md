# Optimasi D1 production · 8 Desember 2026

| Alur | Perubahan |
| --- | --- |
| Daftar RFQ | Klien memeriksa revisi setiap delapan detik saat tab aktif. Server memeriksa hak akses ke RFQ yang sedang terbuka dan mengembalikan daftar lengkap hanya saat diperlukan. Klien lama tetap menerima daftar lengkap. Migrasi 8811 pada D1 portal mencatat perubahan daftar dalam transaksi bid, undangan, atau RFQ. |
| Badge Topik | Kueri mulai dari topik yang terlihat oleh akun dan menghitung pesan yang belum dibaca per topik. |
| Dashboard vendor | Peringkat dihitung terhadap semua pesaing dalam RFQ yang bisa dilihat dan pernah ditawar vendor. Urutan tetap memakai nilai setelah pajak. |
| Katalog dan Pengguna | Pencarian spesifikasi memakai indeks kode barang yang tersedia. Jumlah vendor dihitung dari daftar pengguna yang sudah dimuat. |
| Ringkasan PO dan SLA | Untuk ringkasan Procurement tanpa filter tanggal atau pengiriman, Worker REO membaca supplier lalu menelusuri PO-nya. Untuk halaman nomor PO, pencarian vendor dilakukan bila ada teks pencarian. Rincian, total per mata uang, dan perhitungan MB51 tetap memakai item PO yang sama. |

## Pengujian dan penggunaan kuota

Perbandingan memakai revisi awal `a13a498`. Angka mewakili baris D1 yang dibaca per skenario. Penulisan baru di A berupa penanda revisi per perubahan RFQ. Pengecekan RFQ saat daftar tetap tidak menulis data.

| Operasi dan sampel | Sebelum | Sesudah |
| --- | ---: | ---: |
| Enam pengecekan RFQ tanpa perubahan, Procurement (D1 lokal) | 564 | 54 |
| Enam pengecekan RFQ tanpa perubahan, Vendor (D1 lokal) | 702 | 66 |
| Badge Topik, enam akun (D1 production, baca-saja) | 1.392 | 615 |
| Spesifikasi RFQ, dua kode barang (D1 production, baca-saja) | 68 | 8 |
| Ringkasan MB51, seluruh 1.754 item (D1 production, baca-saja) | 10.769 | 9.180 |
| Ringkasan MB51, pencarian TOKO AN (41 item) | 3.698 | 2.109 |
| Nomor PO halaman pertama Procurement, 26 baris termasuk penanda halaman berikut | 162 | 81 |

Hasil kueri dashboard sebelum dan sesudah dicocokkan per item pada tanggal penilaian 8 Desember 2026. Hasil seluruh Procurement adalah 576 PO dan Rp28.120.691.230. Untuk TOKO AN, Procurement dan akun dengan lingkup supplier 1000277 menghasilkan 24 PO dan Rp734.440.400, termasuk penerimaan parsial dan pembatalan MB51. Dari 41 item, 24 tepat waktu, 15 terlambat dan 2 belum terverifikasi. Perbandingan per role menggunakan fungsi yang dipakai Worker dan SELECT terhadap D1 production.

Uji Chrome dua tab dengan build production dan database uji melihat bid baru setelah 8,02 detik dan pencabutan undangan setelah 7,96 detik. Periksa juga versi aktif Worker A dan B, status rilis GitHub, aset portal yang terbit dan akses endpoint setelah rilis.

## Urutan rilis dan pemulihan

Terapkan hanya `migrations/8811-auction-list-revision.sql` ke D1 `vdp-livechat-db` sebelum aktivasi Worker A. Periksa catatan migrasi, tabel revisi dan trigger. Skema D1 akun B tidak berubah. Pada saat pemeriksaan, daftar migrasi umum A juga memuat migrasi lama yang belum tercatat meskipun beberapa objeknya sudah ada. Gunakan direktori migrasi khusus rilis ini.

Jika perlu mengembalikan aplikasi, revert commit optimasi di `main` dan periksa kedua rilis GitHub. Untuk pemulihan segera, versi Cloudflare sebelum rilis ini adalah `780a794a-d850-4e67-a919-ea8e505c612e` pada `vendor-livechat` dan `a0a963fd-b100-4e07-a444-3fdbd671eee5` pada `pct-reo-production`. Worker portal sebelumnya kompatibel dengan penambahan 8811. Rollback kode tidak memerlukan pemulihan data atau penghapusan transaksi baru.
