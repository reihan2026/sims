# Pemeriksaan koordinator
27 Desember 2026, checkout implementasi restore.
- node --test tests/restore.test.js: 27 tes lulus, 0 gagal (fixture dan database palsu).
- Browser nyata membuka tests/restore-ui.html lewat server lokal. Klik Backup lengkap menampilkan tanggal 31 Januari 2026, versi v8, tabel jumlah data, keterangan cakupan, tombol Batal dan Ganti data dengan backup ini.
- Klik Ganti data pada fixture sintetis menampilkan Restore berhasil dan sudah diverifikasi di server lalu Memuat ulang halaman. Reload asli ditiru oleh fixture.
- Pemeriksaan ini tidak menjalankan restore produksi. Jika kode berubah setelah pemeriksaan, ulangi pengujian sesuai dampaknya.
- Browser desktop: JSON rusak dan relasi putus memunculkan penolakan tanpa tombol eksekusi. Kegagalan tambahan menampilkan daftar dokumen dan tombol Coba lagi; retry berhasil lalu menampilkan konfirmasi server.
- Browser viewport 390x844: ringkasan dan pesan data utama ditolak terlihat tanpa terpotong horizontal, tombol Batal/Coba lagi terlihat pada footer. Klik Coba lagi berhasil dan menampilkan sukses terverifikasi. Viewport dikembalikan ke default.
- Browser nyata harness tests/restore-ui.html?bukti=1: heading akhir LULUS 34/34. Matriks iframe Desktop 1280x800 dan Ponsel 390x844 masing-masing lulus ringkasan+eksekusi backup lengkap/lama, penolakan JSON/relasi/master rusak, gagal+retry dokumen tambahan/indeks log/verifikasi tambahan/utama, serta timeout tanpa konfirmasi+retry. Hasil dibaca dari heading b-judul dan tabel b-tabel di DOM ter-render. Database tetap palsu, bukan server Firestore nyata.

# Status revisi validasi tipe bidang
Revisi ini menambah aturan tipe per bidang di js/restore.js, tes otomatisnya, dan skenario UI "Tipe bidang salah". Hasil 34/34 di atas berasal dari harness sebelum skenario itu ada (17 tahap × 2 layar); harness sekarang berisi 36.

Reviewer menjalankan tes otomatis pada commit 9d7dc56: 51 lulus, 21 gagal. Penyebabnya invoice di fixture tidak punya `tgl`, sehingga ditolak validasi sebelum mencapai skenario yang diuji.

Perbaikannya di fixture (`tests/firestore-palsu.js`), bukan di aturan. Semua jalur pembuatan invoice di SIMS mengisi `tgl`, dan daftar invoice belum dibayar di `js/dashboard.js` memanggil `a.tgl.localeCompare` tanpa pengaman, jadi backup tanpa `tgl` akan merusak dashboard setelah reload. Teks kosong tetap diterima. Tes baru memastikan fixture dasar lolos validasi dan `tgl` yang hilang ditolak.

Sesi yang menulis perbaikan ini hanya punya alat baca/tulis berkas, tanpa terminal atau browser, jadi belum ada yang dijalankan atas perbaikan ini:

| Pemeriksaan | Perintah | Hasil |
| --- | --- | --- |
| Tes otomatis | `node --test tests/restore.test.js` | belum dijalankan |
| Render semua skenario, 1280×800 dan 390×844 | `tests/restore-ui.html?bukti=1` (cara: `tests/README.md`) | belum dijalankan; harapan `LULUS 36/36` |

Setelah dijalankan, ganti kolom hasil dengan keluaran sebenarnya beserta tanggal, versi Chrome, dan commit.

## Pemeriksaan ulang commit 5ec3450
Koordinator 27/12/2026 20.32 WIB, Chrome 159.0.0.0 browser nyata: reload tests/restore-ui.html?bukti=1 menghasilkan heading LULUS 36/36 pada 20.32.05 WIB (desktop dan ponsel termasuk tipe rusak). node --test tests/restore.test.js menghasilkan 75 lulus, 0 gagal. Seluruh data sintetis dengan database palsu, bukan server produksi.

# Perbaikan cetak invoice setelah restore
Restore menerima alamat/telepon berupa angka dari data lama, tetapi `printInvDFormal` di `js/vendor.js` memanggil `.replace()` langsung pada nilainya sehingga cetak dan PDF gagal. Perbaikannya di fungsi cetak: nilai diubah ke teks dulu. Validasi tidak diperketat supaya backup lama tetap bisa dipulihkan, dan data angka yang sudah ada di server ikut tertangani.

Tes baru memulihkan backup sintetis, memuat ulang dari server tiruan, lalu menjalankan `printInvDFormal` asli untuk 18 kombinasi. Sesi penulisnya tidak punya terminal atau browser, jadi `node --test tests/restore.test.js` **belum dijalankan** atas perubahan ini. Hasil 75/75 dan 36/36 di atas berasal dari kode sebelumnya. Modal restore dan harness UI tidak berubah.
