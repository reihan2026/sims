# Pemeriksaan koordinator
27 Desember 2026, checkout implementasi restore.
- node --test tests/restore.test.js: 27 tes lulus, 0 gagal (fixture dan database palsu).
- Browser nyata membuka tests/restore-ui.html lewat server lokal. Klik Backup lengkap menampilkan tanggal 31 Januari 2026, versi v8, tabel jumlah data, keterangan cakupan, tombol Batal dan Ganti data dengan backup ini.
- Klik Ganti data pada fixture sintetis menampilkan Restore berhasil dan sudah diverifikasi di server lalu Memuat ulang halaman. Reload asli ditiru oleh fixture.
- Pemeriksaan ini tidak menjalankan restore produksi. Jika kode berubah setelah pemeriksaan, ulangi pengujian sesuai dampaknya.
- Browser desktop: JSON rusak dan relasi putus memunculkan penolakan tanpa tombol eksekusi. Kegagalan tambahan menampilkan daftar dokumen dan tombol Coba lagi; retry berhasil lalu menampilkan konfirmasi server.
- Browser viewport 390x844: ringkasan dan pesan data utama ditolak terlihat tanpa terpotong horizontal, tombol Batal/Coba lagi terlihat pada footer. Klik Coba lagi berhasil dan menampilkan sukses terverifikasi. Viewport dikembalikan ke default.
