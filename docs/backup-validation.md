# Pemeriksaan koordinator backup versi 9
27 Desember 2026, implementasi commit 157939b.
- node --test tests/cadangan.test.js: 26 lulus, 0 gagal. Semua fixture sintetis dan database palsu.
- Browser nyata Chrome 159 pada tests/restore-ui.html?bukti=1 menghasilkan LULUS 40/40 pada 20.58.53 WIB. Matriks desktop 1280x800 dan ponsel 390x844 mencakup backup versi 9 beserta label Arsip PO, Lampiran & PDF, Batch Kopra, Dokumen BGN, dan cakupan yang dikecualikan; sukses terverifikasi lalu reload, invalid JSON/relasi/master/tipe, gagal parsial, timeout, dan retry.
- Pengujian ini tidak mengaktifkan jadwal backup, tidak memakai database produksi, dan tidak membuktikan IAM atau perilaku server Firestore nyata.

## Pemeriksaan ulang revisi 286d54b
Koordinator 27/12/2026 21.07 WIB: node --test tests/cadangan.test.js tests/restore.test.js tests/pembayaran/pembayaran.test.js tests/bgn/app.test.js lulus 175/175. Reload browser nyata Chrome 159 pada tests/restore-ui.html?bukti=1 menghasilkan LULUS 56/56 pada 21.07.51 WIB, termasuk kasus BGN dan berkas yang ditambahkan setelah review pertama. Data sintetis/database palsu.

## Revisi setelah 286d54b (struktur gambar, hari BGN lain di indeks server)
Koordinator 28/12/2026 05.52 WIB, commit 6ca8e78: `node --test tests/cadangan.test.js tests/restore.test.js tests/pembayaran/pembayaran.test.js tests/bgn/app.test.js` lulus **180/180**. Browser nyata Chrome 159 pada `tests/restore-ui.html?bukti=1`, setelah reload, menghasilkan **LULUS 62/62** pada 05.52.33 WIB, tanpa skenario gagal. Matriks desktop 1280×800 dan ponsel 390×844 mencakup tombol ⬇ Backup, ringkasan, hasil unduhan, buka 3 PNG/5 PDF, kegagalan dan retry, PDF BGN hari tambahan di indeks server, serta backup gambar rusak. Database dan berkas sintetis. Emulator Firestore, jadwal produksi, dan IAM tidak diperiksa.

## Revisi setelah f20cb68 (format PDF BGN diperiksa walau SHA-256 cocok)
Regresi ditambahkan di `tests/cadangan.test.js`. Tes otomatis dan browser **belum dijalankan** untuk revisi ini; hasil 180/180 dan 62/62 di atas berlaku untuk commit 6ca8e78 saja.

## Hasil integrasi Tahap 1 (28/12/2026)
- Setelah backup commit a780161 digabung dengan main 92dcd34: `node --test tests/cadangan.test.js tests/restore.test.js tests/pembayaran/pembayaran.test.js tests/bgn/app.test.js` **195/195 lulus**. Semua JS lolos `node --check`; hash SHA-1 cache asset pada `index.html` cocok.
- Browser nyata Chrome 159 pada `tests/restore-ui.html?bukti=1` hasil gabungan **LULUS 62/62** pukul 05.58.49 WIB. Mencakup desktop 1280×800, ponsel 390×844, tombol ⬇ Backup/⬆ Restore, ringkasan, kesalahan, retry, dan pembukaan PNG/PDF.
- Firestore Emulator lokal dengan proyek `demo-sims-backup-source` dan `demo-sims-backup-target`: `tests/backup-emulator.js` **LULUS**. Dari 29 dokumen sumber sintetis, 27 dokumen dalam cakupan dipulihkan; total data, sidik, dan berkas cocok setelah dibaca ulang. `sims/config` dan gambar tanda tangan pemilik tidak dipulihkan. Pemulihan ulang ke tujuan tidak kosong ditolak.
- Batas: tidak membaca/menulis produksi; jadwal backup, IAM, dan rules produksi belum diaktifkan atau diverifikasi.
