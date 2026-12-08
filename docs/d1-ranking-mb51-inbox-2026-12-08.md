# Optimasi D1 production, 8 Desember 2026

| Alur | Perubahan | Dampak saat data berubah |
| --- | --- | --- |
| Peringkat RFQ Procurement | Worker menyimpan hasil per rentang tanggal. Setiap permintaan staf memeriksa revisi di D1. Hasil berlaku paling lama lima menit dan berakhir lebih awal saat RFQ mencapai tenggat. | Perubahan yang memengaruhi peringkat memperbarui revisi dalam transaksi yang sama. Permintaan pertama setelah revisi atau pada Worker baru membaca ulang peringkat. |
| SLA Pengiriman | D1 B menyimpan urutan penerimaan MB51 per snapshot, PO, dan item. Perhitungan SLA tetap menggunakan tanggal WIB, termasuk untuk pengiriman terbuka. | Publikasi snapshot menulis ringkasan penerimaan. Jika penerimaan berubah atau rangkaian penerimaan terlalu besar, pembaca memakai baris SAP untuk item tersebut. |
| Inbox Live Chat Procurement | D1 A memilih satu percakapan terakhir per vendor melalui indeks yang tersedia, dengan urutan yang sama untuk waktu yang seri. | Kueri membaca keadaan terkini termasuk riwayat, pesan yang belum dijawab, dan percakapan yang dibuka kembali. |

## Verifikasi

Sebanyak 37 tes lulus, termasuk alur browser RFQ, perubahan bid, pergantian tenggat, batas akses vendor, koreksi dan pembatalan MB51, serta filter inbox.

Perbandingan baca-saja pada snapshot production sebelum rilis memberi hasil identik untuk SLA seluruh supplier (576 PO dan 1.754 item) dan vendor SAP 1000277 (24 PO dan 41 item). Ringkasan seluruh supplier membaca 5.429 baris, sebelumnya 9.182. Ketujuh filter inbox mengembalikan isi dan urutan yang sama. Filter Semua untuk 36 percakapan membaca 337 baris, sebelumnya 469. Pengukuran per permintaan ini terpisah dari lalu lintas keseluruhan D1 di Cloudflare Analytics.

## Rollback

Kembalikan commit aplikasi melalui GitHub dan periksa rilis kedua Worker. Untuk pemulihan langsung, versi sebelum optimasi adalah `a8dd2327-1ad2-4057-929a-4761d40d8fc9` untuk portal A dan `0adb0645-70a2-4ecc-97ba-dcece3c9a822` untuk layanan B. Versi sebelumnya dapat berjalan dengan migrasi tambahan `8812` dan `0003` tetap terpasang. Verifikasi peringkat, inbox dan ringkasan untuk supplier yang sama setelah pemulihan.
