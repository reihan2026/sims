# Pemeriksaan koordinator backup versi 9
27 Desember 2026, implementasi commit 157939b.
- node --test tests/cadangan.test.js: 26 lulus, 0 gagal. Semua fixture sintetis dan database palsu.
- Browser nyata Chrome 159 pada tests/restore-ui.html?bukti=1 menghasilkan LULUS 40/40 pada 20.58.53 WIB. Matriks desktop 1280x800 dan ponsel 390x844 mencakup backup versi 9 beserta label Arsip PO, Lampiran & PDF, Batch Kopra, Dokumen BGN, dan cakupan yang dikecualikan; sukses terverifikasi lalu reload, invalid JSON/relasi/master/tipe, gagal parsial, timeout, dan retry.
- Pengujian ini tidak mengaktifkan jadwal backup, tidak memakai database produksi, dan tidak membuktikan IAM atau perilaku server Firestore nyata.
