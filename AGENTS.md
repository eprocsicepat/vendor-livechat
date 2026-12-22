# Tampilan Vendor Livechat

Untuk tugas UI, ikuti [standar tampilan](DESIGN_SYSTEM.md). Gunakan skill `$livechat-ui-audit` jika tersedia. Terapkan panduan ini pada perubahan visual portal sesuai lingkup permintaan.

- Mulai dengan inventarisasi peran dan menu. Untuk audit lengkap cek Super Admin, Procurement, Vendor, serta Profil dan pengaturan. Sertakan halaman yang dimuat terpisah dan panduan manual.
- Jika pengguna hanya meminta audit, laporkan hasilnya. Untuk perapian visual utamakan CSS yang dibatasi ke komponen terkait. Jaga aksi, API, database, izin, login, fungsi chat, penawaran, perhitungan SLA dan PO tetap utuh. Pisahkan temuan nonvisual dari perubahan UI.
- Bagi pemeriksaan berdasarkan kelompok halaman bila bermanfaat. Satu pengelola menyatukan perubahan dan menguji hasil build gabungan. Periksa diff terhadap titik awal dan pertahankan perubahan pengguna.
- Gunakan fixture lokal untuk interaksi dan bukti visual. Pisahkan hasil pengujian lokal dari verifikasi produksi. Publikasi, login akun asli dan operasi data mengikuti izin yang diberikan untuk tugas berjalan.
- Jalankan pengukuran yang dijelaskan dalam DESIGN_SYSTEM.md. Sebutkan cakupan, hasil sebelum dan sesudah, dan keterbatasan yang masih ada. Jangan masukkan kredensial, tangkapan layar akun asli atau isi transaksi dalam repo.
