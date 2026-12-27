# Validasi Dokumen BGN

Semua pengujian memakai data sintetis. **Status rules produksi: belum
terverifikasi**, dan deployment-nya di luar cakupan brief.

## Hasil terkini (27 Desember 2026)

| Pemeriksaan | Dijalankan oleh | Hasil |
|---|---|---|
| `node --test tests/bgn/app.test.js` | reviewer | 11/11 lulus |
| `rules.test.js` di Firestore Emulator `demo-sims-bgn`, dengan `alur.js` | koordinator | 11/11 lulus, exit 0 |
| Browser `preview.html?peran=dapur&kasus=alur&auto=1` | koordinator | 11/11 langkah LULUS |

Reviewer tidak bisa mengulang emulator dan browser karena batasan sandbox-nya.

## Emulator: rules ditegakkan

Keluaran lengkap: `docs/bgn-emulator-result.txt`. Log ini berasal dari suite yang
memakai `alur.js` dan menggantikan log putaran pertama. Tes "alur penuh" menjalankan
`js/bgn.js` asli terhadap rules v2; hanya pembacaan PDF yang ditiru:

1. Dapur mengunggah empat dokumen.
2. Persetujuan selisih tanpa alasan ditolak dan data tidak berubah.
3. Pemilik menyetujui selisih dengan alasan.
4. Dapur mengambil empat hasil bertanda tangan.
5. Unggah ulang menggugurkan persetujuan.
6. Pemilik menolak dengan catatan.

Pada langkah 2 aplikasi menolak sebelum menulis ke server. Penolakan alasan kosong
oleh rules dibuktikan tes "persetujuan dengan selisih wajib alasan dan jumlah yang
cocok".

Sebagian penolakan pemilik di log memuat `maximum of 1000 expressions`. Tes itu
menerima persetujuan yang sama jika alasannya diisi, jadi pembedanya memang alasan.
Namun rules v2 dekat dengan batas ini: setiap penambahan syarat harus diuji ulang di
emulator.

## Browser: tampilan ketiga peran

Alur memakai tombol dan input file aplikasi, PDF sintetis asli (pdf-lib), pembacaan
dan render pdf.js, serta database memori. Rules tidak ditegakkan di sini.

| # | Peran | Yang diperiksa |
|---|---|---|
| 1 | dapur | empat PDF terunggah dan dikenali, status Ada selisih |
| 2 | dapur | tidak ada tombol persetujuan |
| 3 | tim | ada upload, tidak ada tombol persetujuan |
| 4 | pemilik | tombol setujui dan tolak tampil |
| 5 | pemilik | modal selisih menampilkan kolom alasan dan empat halaman PDF ter-render |
| 6 | pemilik | alasan kosong ditolak, modal tetap terbuka, belum disetujui |
| 7 | pemilik | persetujuan dengan alasan tersimpan |
| 8 | dapur | alasan selisih terlihat, tetap tanpa tombol persetujuan |
| 9 | dapur | empat PDF bertanda tangan terunduh dengan header PDF valid |
| 10 | dapur | unggah ulang menggugurkan persetujuan dan unduhan |
| 11 | dapur | catatan penolakan pemilik terlihat |

Percobaan pertama gagal karena pemeriksaan teks peka huruf besar, sedangkan CSS
mengubah kapitalisasi. Helper di `preview-alur.js` diperbaiki, lalu semua langkah lulus.

## Perubahan setelah pengujian

`kasus=modal` dihapus dari `preview.html` karena memakai PDF kosong dan mematikan
render; langkah 5 dan 6 di atas menggantikannya. `preview-alur.js`, `js/bgn.js`,
rules, dan suite emulator tidak ikut berubah. Halaman pratinjau belum dibuka lagi
setelah penghapusan ini.

## Belum diuji

- Rules yang aktif di produksi dan ketiga akun asli.
- PDF asli dari Excel atau aplikasi BGN pada putaran ini; hanya PDF sintetis.
- Browser dan rules bersama-sama dalam satu alur; keduanya diuji terpisah.

Langkah rilis dan rollback: `docs/bgn-rules.md`.
