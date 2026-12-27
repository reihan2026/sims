# Validasi pembayaran vendor

Semua pengujian memakai data sintetis dan Firestore tiruan di memori.

## Status

| Pemeriksaan | Hasil |
|---|---|
| `node --test tests/pembayaran/pembayaran.test.js` | **belum dijalankan** setelah revisi round 2 |
| Pratinjau browser `?auto=1` | **belum dijalankan** |

Penulis revisi round 2 tidak punya akses shell maupun browser. Isi tabel ini
setelah keduanya benar-benar dijalankan; jangan anggap lulus sebelum itu.

## Cara memverifikasi UI

```
node tests/pembayaran/buat-pratinjau.js
```

Buka URL "Otomatis" yang dicetak di Chrome. Judul tab menjadi `LULUS` atau `GAGAL`,
rinciannya di panel kiri atas. Tambahkan `&henti=N` untuk berhenti setelah langkah N
dan mengambil tangkapan layar.

| # | Yang diperiksa |
|---|---|
| 1 | tombol "Rekam bayar" tampil di kartu invoice |
| 2 | empat field dan labelnya tampil, tombol simpan aktif |
| 3 | status "Menyimpan" tampil dan tombol terkunci |
| 4 | jawaban hilang sesudah commit: status gagal, isian bertahan, "Coba simpan lagi" |
| 5 | retry menutup form; satu pembayaran, satu audit |
| 6 | invoice dilunasi pengguna lain: pembayaran ditolak, isian bertahan |
| 7 | menekan simpan lagi tanpa mengubah isian tetap ditolak |
| 8 | Cashflow: utang dan sudah bayar cocok |
| 9 | Rekening: pemakaian cocok |

Isolasi: SDK Firebase dibuang dari halaman dan CSP `connect-src 'none'` memblokir
fetch, XHR, dan WebSocket. SheetJS dan Chart.js tetap dimuat dari CDN publik.

## Belum diuji

- Firestore nyata atau emulator, rules, dan batas 1 MB dokumen.
- Tab yang masih menjalankan versi lama: versi itu menulis tanpa transaksi dan
  masih bisa menimpa pembayaran sampai halamannya dimuat ulang.
