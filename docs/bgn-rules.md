# Akses Dokumen BGN: rules, tes, rilis

Generator: `_bRules` di `js/bgn.js` (versi `BGN_RULES_VERSI`). Salinan berversi
dengan akun sintetis: `tests/bgn/rules/`. Email dan UID asli hanya diisi dari
Setting di aplikasi; jangan di-commit.

**Status rules produksi: belum terverifikasi.** Repo ini tidak punya akses ke
rules yang aktif di Firebase. Selama v2 belum dipublish, pembatasan di bawah
hanya berlaku di antarmuka, bukan di server.

## Hak akses v2

| Aksi | Dapur | Tim SIMS | Pemilik |
|---|---|---|---|
| Unggah empat dokumen (versi baru) | ya | ya | ya |
| Baca hari, unduh hasil bertanda tangan | ya | ya | ya |
| Salin acuan transfer Kopra | tidak | ya | ya |
| Ubah kelompok/porsi transfer, setting | tidak | tidak | ya |
| Setujui, tolak, batalkan, dan entri historinya | tidak | tidak | ya |
| Tulis file bertanda tangan | tidak | tidak | ya |
| Baca/tulis gambar tanda tangan | tidak | tidak | ya |

- Pemilik dikenali dari UID yang ditulis di rules, bukan dari `bgn_cfg`.
- Persetujuan terikat versi dokumen. Unggahan baru menggugurkannya; catatannya
  tetap ada.
- Jika `nx > 0`, rules menolak persetujuan tanpa alasan. `nx` dihitung aplikasi
  pemilik; rules tidak menghitung ulang isi PDF.
- Generator lama memakai `match /sims/{d}/{sub=**}`. Pada rules versi 2 pola itu
  juga cocok dengan `/sims/{d}`, sehingga seluruh tim bisa membaca gambar tanda
  tangan. v2 memperbaikinya.

## Tes

```sh
node --test tests/bgn/app.test.js          # tanpa instalasi
cd tests/bgn && npm install && npm test    # termasuk emulator; perlu Java
```

Tampilan: jalankan `python3 -m http.server` di akar repo, buka
`/tests/bgn/preview.html`, periksa tiap peran dan kasus. Halaman itu tidak
terhubung ke Firebase.

## Rilis

1. Semua tes di atas lulus.
2. Salin rules yang aktif dari Firebase console ke tempat pribadi, di luar repo.
   Bandingkan dengan v2: aturan tambahan yang tidak ada di generator akan hilang.
3. Rilis aplikasi dulu. Aplikasi baru dirancang tetap jalan dengan rules lama.
4. Minta semua pengguna memuat ulang SIMS. Tab lama akan gagal mengunggah di v2.
5. Pemilik memeriksa daftar email di Setting, Simpan, Salin rules, lalu Publish.
   Langkah ini di luar cakupan brief dan dilakukan pemilik.
6. Uji dengan ketiga akun: dapur unggah dan unduh, tim tanpa tombol persetujuan,
   pemilik menyetujui. Setelah itu catat versi aktif sebagai terverifikasi.

## Rollback

1. Publish kembali salinan rules dari langkah 2 (atau dari riwayat di console).
2. Jika aplikasi juga bermasalah, baru revert commit aplikasi. Urutan ini penting:
   aplikasi lama tidak bisa mengunggah selama v2 aktif.
3. Tidak ada migrasi data. Pada aplikasi lama, penolakan yang sudah gugur karena
   unggahan baru dapat tampil lagi sampai ada unggahan berikutnya.
