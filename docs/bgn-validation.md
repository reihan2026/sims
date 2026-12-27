# Validasi BGN putaran pertama

Koordinator menjalankan pada commit f662231, 27 Desember 2026:
- node --test tests/bgn/app.test.js: 10/10 lulus (juga diulang reviewer).
- Firestore Emulator demo-sims-bgn, firebase-tools 13, Java Temurin 21, node --test rules.test.js: 11/11 lulus, exit script 0. Tidak memakai database produksi.
- Browser nyata pada tests/bgn/preview.html?peran=pemilik&kasus=modal: tombol persetujuan dan input alasan terlihat. Menekan Setujui dengan alasan kosong memunculkan alert wajib alasan.
- Browser nyata pada ?peran=dapur&kasus=setuju: terlihat empat tombol unduh bertanda tangan, alasan selisih, dan tombol unduh empat dokumen. Tombol persetujuan pemilik tidak dirender.

## Putaran kedua

`js/bgn.js` dan rules v2 tidak berubah sejak f662231, jadi keluaran emulator di `docs/bgn-emulator-result.txt` tetap berlaku untuk rules itu. Tes dan pratinjau berubah setelahnya, dan versi barunya belum dijalankan karena lingkungan pengeditan tidak punya shell atau browser:

| Bukti | Status |
|---|---|
| `node --test tests/bgn/app.test.js` (kini 11 tes) | belum dijalankan |
| Emulator dengan alur di `tests/bgn/alur.js` (11 tes, LULUS 1–6, keluaran ke `tests/bgn/hasil-rules.tap`) | belum dijalankan; log yang ada berasal dari versi sebelumnya |
| Browser `preview.html?peran=dapur&kasus=alur&auto=1`: unggah empat PDF sampai unduh | belum dijalankan; unggah empat dokumen lewat browser belum punya bukti lain |

Catatan log emulator: sebagian penolakan pemilik memuat `maximum of 1000 expressions`. Persetujuan yang sah lulus, baik di tes tersendiri maupun lewat batch aplikasi, dan contoh yang hanya berbeda di alasan kosong ditolak. Artinya penolakan itu memang karena alasannya. Namun rules v2 dekat dengan batas ini, jadi setiap penambahan syarat harus diuji ulang di emulator.

## Cakupan putaran pertama

Bukti ini berlaku untuk commit tersebut. Perubahan berikutnya perlu pengujian sesuai dampaknya. Rules produksi belum diverifikasi atau dideploy. Browser menggunakan fixture sintetis dan tidak menguji pemrosesan PDF asli.
- Browser nyata tim/siap: tombol Upload dan empat dokumen terlihat; bagian persetujuan menampilkan Menunggu persetujuan pemilik, tanpa tombol setujui/tolak.
- Keluaran lengkap emulator ulang tersedia di docs/bgn-emulator-result.txt (11 lulus, 0 gagal, script exit 0).
