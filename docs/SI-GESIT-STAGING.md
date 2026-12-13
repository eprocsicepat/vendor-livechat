# Si Gesit · staging uji portal

Branch khusus ini tidak untuk digabung ke main. Gunakan PR #4 untuk memindahkan perubahan UI saja.

- Basis portal 26bcd1e. Maskot V13.1.9 dari feature/si-gesit-13-1-9.
- Worker hanya vendor-livechat-gesit-staging, D1 hanya vendor-livechat-gesit-staging-db. Penyimpanan ChatRoom mengikuti namespace Worker baru.
- Struktur kosong dari docs/production-schema.sql dan migrasi 8810. Tidak ada penyalinan akun, data transaksi, token atau sertifikat.
- Tanpa sinkronisasi Drive, cron, dan akses SAP production. Gunakan data uji. Integrasi pihak ketiga perlu kredensial khusus staging.
- Uji tamu di /#/si-gesit. Uji dashboard di /#/dashboard sesudah masuk, desktop minimal 993 x 540. Klik Tampilkan Si Gesit, ketuk atau tahan, seret, buka dialog, tutup, pindah halaman, dan periksa logout.
- Admin pertama menggunakan /#/setup-staging dan endpoint resmi /api/setup. Atur SETUP_SECRET khusus pada Worker ini lewat Cloudflare, kemudian hapus kunci setelah setup. Login, pemulihan akun dan pendaftaran vendor di staging menggunakan Turnstile Managed. TURNSTILE_SITE_KEY dipasang sebagai variabel Worker dan TURNSTILE_SECRET_KEY sebagai secret terenkripsi. Batasi widget ke vendor-livechat-gesit-staging.eprocsicepat.workers.dev. Jangan pakai rahasia produksi.
- Pemulihan pada Deployments untuk Worker ini saja. Jangan mengembalikan atau menghapus D1 bersama deployment kode.

## Verifikasi

- Build staging 51c7495 berhasil. Di Chrome, verifikasi Turnstile otomatis di halaman login dan pemulihan tampil berhasil. Alur registrasi vendor mensyaratkan setup admin pertama.
- Uji GitHub Actions #49122215950 menggunakan salinan lokal Worker, database sekali pakai, dan browser Chrome dengan akses eksternal diblokir. Uji mencakup autentikasi admin pertama, dashboard, reaksi dan menu, fokus input, viewport, mount berulang, pengaturan, logout, konteks tamu, drag, dan pindah halaman.
- Pengujian ini tidak mencakup login akun sebenarnya di hosting, verifikasi transaksi, pengujian perangkat fisik, atau persetujuan produksi.
- Build ini mewarisi peringatan audit npm dari versi dasar. Tinjau dependensi sebelum mempertimbangkan rilis ke produksi.
