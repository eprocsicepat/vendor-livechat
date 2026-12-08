# Dashboard REO production

Di portal akun A, Pengguna → Edit akun → Kode supplier SAP menghubungkan satu akun vendor ke satu kode SAP. Superadmin dapat mengisi atau mengosongkannya. Pertahankan nol di depan sesuai MKVZ. Perubahan berlaku pada permintaan dashboard berikutnya dan dicatat di audit portal. Procurement dan Superadmin melihat seluruh PGR REO. Kedua kartu menggunakan sesi portal yang sama dengan fitur lain.

Portal A meminta data melalui Worker `pct-reo-production` di akun B. Worker B memverifikasi tanda tangan, batas waktu, nonce dan lingkup vendor sebelum membaca D1 `pct-reo-db-production`. Dashboard mengakses versi yang ditunjuk oleh tabel `published` dan dikonfirmasi lengkap. Simpan rahasia koneksi hanya sebagai secret Worker (A `REO_DASHBOARD_HMAC`, B `PCT_HMAC_CURRENT`).

## Rekonsiliasi SAP

Jika cakupan ekspor belum dikonfirmasi, pengelola dapat memilih satu versi hasil rekonsiliasi untuk dashboard internal dengan mengisi `procurement_dashboard_source` pada D1 akun B. Catat ID versi yang disetujui. Procurement dan Superadmin dapat melihat PO dan SLA dari versi tersebut selama belum ada publikasi lengkap. Untuk menariknya kembali, hapus baris pilihan internal dengan mencocokkan ID versinya. Akun vendor membaca versi dari `published` sesuai kode supplier yang disimpan Superadmin.

Simpan hash berkas serta kontrol per supplier, item PO, mata uang dan pergerakan MB51 di manifest D1 privat. Sebelum publikasi, pemilik ekspor perlu mengonfirmasi periode seleksi, tanggal ekstraksi serta kelengkapan PO terbuka.

## Rilis dan pengembalian versi

Portal menggunakan Workers Builds pada main. Worker B menggunakan GitHub Actions dengan secret REO_B_WORKER_DEPLOY_TOKEN, terbatas pada Individual Workers Editor untuk pct-reo-production. Konfigurasi deploy ada di procurement-service/wrangler.production.json.

Sebelum publikasi data, rekonsiliasi jumlah per supplier, nilai per mata uang, rincian per item dan tanggal/kuantitas MB51. Catat metadata ekspor yang dikonfirmasi pemilik, keluarkan perbedaan yang belum terselesaikan dari persetujuan dan simpan persetujuan versi. Ganti penunjuk data secara transaksional setelah kontrol lolos. Untuk mengembalikan data pilih versi terakhir yang disetujui, atau kosongkan penunjuk `published` untuk menutup akses. Pertahankan snapshot dan pemetaan untuk audit. Untuk membatalkan rilis aplikasi, revert commit rilis pada GitHub dan periksa versi Worker yang melayani traffic.
