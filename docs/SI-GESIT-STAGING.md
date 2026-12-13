# Si Gesit · staging uji portal

Branch khusus ini tidak untuk digabung ke main. Gunakan PR #4 untuk memindahkan perubahan UI saja.

- Basis portal 26bcd1e. Maskot V13.1.9 dari feature/si-gesit-13-1-9.
- Worker hanya vendor-livechat-gesit-staging, D1 hanya vendor-livechat-gesit-staging-db. Penyimpanan ChatRoom mengikuti namespace Worker baru.
- Struktur kosong dari docs/production-schema.sql dan migrasi 8810. Tidak ada penyalinan akun, data transaksi, token atau sertifikat.
- Tanpa sinkronisasi Drive, cron, dan akses SAP production. Gunakan data uji. Integrasi pihak ketiga perlu kredensial khusus staging.
- Uji tamu di /#/si-gesit. Uji dashboard di /#/dashboard sesudah masuk, desktop minimal 993 x 540. Klik Tampilkan Si Gesit, ketuk atau tahan, seret, buka dialog, tutup, pindah halaman, dan periksa logout.
- Admin pertama menggunakan /#/setup-staging dan endpoint resmi /api/setup. Atur SETUP_SECRET khusus pada Worker ini lewat Cloudflare, kemudian hapus kunci setelah setup. Untuk login berikutnya siapkan pasangan reCAPTCHA staging. Jangan pakai rahasia produksi.
- Pemulihan pada Deployments untuk Worker ini saja. Jangan mengembalikan atau menghapus D1 bersama deployment kode.
