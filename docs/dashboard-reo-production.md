# Dashboard REO production

Di portal akun A, Superadmin mengatur kode supplier SAP untuk setiap akun vendor melalui tab Pengguna. Beberapa akun dapat menggunakan kode yang sama jika mereka berwenang melihat PO dan SLA supplier tersebut. Pertahankan nol di depan sesuai MKVZ. Mengosongkan kode mencabut akses PO dan SLA untuk akun itu pada permintaan berikutnya. Perubahan pemetaan dicatat di audit portal. Procurement dan Superadmin melihat seluruh PGR REO.

Portal A meminta data melalui Worker `pct-reo-production` di akun B. Worker B memverifikasi tanda tangan, batas waktu, nonce dan lingkup vendor sebelum membaca D1 `pct-reo-db-production`. Dashboard mengutamakan versi terkonfirmasi di tabel `published`. Simpan rahasia koneksi hanya sebagai secret Worker (A `REO_DASHBOARD_HMAC`, B `PCT_HMAC_CURRENT`).

## Rekonsiliasi SAP

Selama belum ada publikasi lengkap, pengelola dapat memilih satu versi hasil rekonsiliasi di `procurement_dashboard_source` pada D1 akun B. Catat ID versi yang disetujui. Kedua dashboard membaca versi pilihan tersebut. Portal membatasi seluruh ringkasan, pencarian, rincian PO dan penerimaan MB51 vendor berdasarkan kode supplier akun yang sedang login.

Simpan hash berkas serta kontrol per supplier, item PO, mata uang dan pergerakan MB51 di manifest D1 privat. Sebelum publikasi, pemilik ekspor perlu mengonfirmasi periode seleksi, tanggal ekstraksi serta kelengkapan PO terbuka.

## Rilis dan pengembalian versi

Portal menggunakan Workers Builds pada main. Worker B menggunakan GitHub Actions dengan secret REO_B_WORKER_DEPLOY_TOKEN, terbatas pada Individual Workers Editor untuk pct-reo-production. Konfigurasi deploy ada di procurement-service/wrangler.production.json.

Sebelum publikasi data, rekonsiliasi jumlah per supplier, nilai per mata uang, rincian per item dan tanggal/kuantitas MB51. Catat metadata ekspor yang dikonfirmasi pemilik, keluarkan perbedaan yang belum terselesaikan dari persetujuan dan simpan persetujuan versi. Ganti penunjuk data secara transaksional setelah kontrol lolos. Untuk mengembalikan data, pilih versi terakhir yang disetujui. Untuk menghentikan penyajian seluruh data SAP, kosongkan kedua penunjuk `published` dan `procurement_dashboard_source` dalam satu transaksi dengan memeriksa ID versi masing-masing. Pertahankan snapshot dan pemetaan untuk audit. Untuk membatalkan rilis aplikasi, revert commit rilis pada GitHub dan periksa versi Worker yang melayani traffic.
