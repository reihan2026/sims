# Pemeriksaan koordinator backup versi 9
27 Desember 2026, implementasi commit 157939b.
- node --test tests/cadangan.test.js: 26 lulus, 0 gagal. Semua fixture sintetis dan database palsu.
- Browser nyata Chrome 159 pada tests/restore-ui.html?bukti=1 menghasilkan LULUS 40/40 pada 20.58.53 WIB. Matriks desktop 1280x800 dan ponsel 390x844 mencakup backup versi 9 beserta label Arsip PO, Lampiran & PDF, Batch Kopra, Dokumen BGN, dan cakupan yang dikecualikan; sukses terverifikasi lalu reload, invalid JSON/relasi/master/tipe, gagal parsial, timeout, dan retry.
- Pengujian ini tidak mengaktifkan jadwal backup, tidak memakai database produksi, dan tidak membuktikan IAM atau perilaku server Firestore nyata.

## Pemeriksaan ulang revisi 286d54b
Koordinator 27/12/2026 21.07 WIB: node --test tests/cadangan.test.js tests/restore.test.js tests/pembayaran/pembayaran.test.js tests/bgn/app.test.js lulus 175/175. Reload browser nyata Chrome 159 pada tests/restore-ui.html?bukti=1 menghasilkan LULUS 56/56 pada 21.07.51 WIB, termasuk kasus BGN dan berkas yang ditambahkan setelah review pertama. Data sintetis/database palsu.

## Revisi setelah 286d54b (struktur gambar, hari BGN lain di indeks server)
Belum diperiksa: tes otomatis dan matriks browser belum dijalankan untuk revisi ini. Matriks bertambah menjadi 62 (skenario `versi9hari` dan `backuprusak`); hasil 56/56 di atas tidak berlaku untuknya. Isi waktu, commit, versi browser, dan hasilnya di sini setelah dijalankan.
