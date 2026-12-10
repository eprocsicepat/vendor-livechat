# Perpanjangan RFQ tertutup

Superadmin membuka **Submit Penawaran → Ditutup**, memilih RFQ, lalu menekan **Perpanjang RFQ**. Pilih satu atau lebih vendor aktif yang sudah diundang dan masukkan tanggal serta jam berakhir dalam WIB. Setelah dikonfirmasi, perpanjangan langsung dimulai. Percobaan membuka RFQ berstatus dibatalkan ditolak.

Vendor terpilih dapat melanjutkan penawaran pada RFQ yang sama. Bid lama tetap menjadi dasar validasi harga berikutnya. Untuk vendor lain, akses mengikuti aturan RFQ tertutup. Daftar publik dan pendaftaran vendor otomatis melewati perpanjangan terbatas. Pada tenggat yang ditentukan, basis data langsung menolak bid selanjutnya. Superadmin juga dapat menutup perpanjangan lebih awal.

## Rilis dan pemulihan

Terapkan migrasi portal D1 A `8814-restricted-rfq-extension.sql` sebelum merilis Worker portal. Migrasi menyiapkan tabel dan aturan untuk perpanjangan berikutnya. RFQ yang sudah ada baru dibuka kembali ketika Superadmin mengonfirmasi vendor dan tenggat. Laporan sebelumnya diarsipkan dalam transaksi yang membuka perpanjangan. Penutupan berikutnya membentuk laporan akhir dari seluruh bid sah.

Sebelum kembali ke Worker yang mendahului fitur ini, hentikan pembuatan perpanjangan baru dan periksa `SELECT auction_id,deadline FROM auction_extensions`. Tutup semua perpanjangan aktif melalui Superadmin dan pastikan hasil kueri kosong. Worker lama menampilkan RFQ berstatus Live kepada seluruh vendor. Pertahankan tabel riwayat saat memulihkan kode.
