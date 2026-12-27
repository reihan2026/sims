# Pengujian restore

Semua pengujian memakai data sintetis dan Firestore tiruan di memori
(`firestore-palsu.js`). Jangan memakai backup asli atau menjalankan restore di
SIMS produksi untuk menguji.

## Otomatis

```sh
node --test tests/restore.test.js
```

Butuh Node 18+ tanpa instalasi paket. Mencakup JSON rusak, validasi tipe, versi
dan relasi, backup lama, kegagalan dokumen tambahan, kegagalan dan ketiadaan
konfirmasi data utama, verifikasi tidak cocok, retry (juga setelah halaman
dimuat ulang), edit lokal tertunda, dan reload setelah verifikasi.

## Tampilan

```sh
python3 -m http.server 8123 --bind 127.0.0.1
```

Dari root repo, lalu buka `http://127.0.0.1:8123/tests/restore-ui.html`. Halaman ini memakai modal
dan tombol dari `index.html` asli. Skenario juga bisa dibuka langsung lewat URL;
`&jalan=1` langsung menekan tombol restore.

| URL | Yang harus terlihat |
| --- | --- |
| `?skenario=sukses` | Tanggal, tabel jumlah data, cakupan, tombol "Ganti data dengan backup ini" dan "Batal" |
| `?skenario=sukses&jalan=1` | Kotak hijau terverifikasi, lalu "RELOAD dipanggil" |
| `?skenario=lama` | Peringatan tanpa versi, bidang "data sekarang dipertahankan" |
| `?skenario=rusak` | Pesan JSON rusak, tanpa tombol restore |
| `?skenario=relasi` | Invoice yang merujuk PO hilang, tanpa tombol restore |
| `?skenario=tambahan&jalan=1` | Data utama tidak diubah, daftar dokumen yang sudah tertulis, "Coba lagi" |
| `?skenario=utama&jalan=1` | Data utama tidak diubah, "Coba lagi" |
| `?skenario=gantung&jalan=1` | Setelah ±2 detik: belum terverifikasi, "Muat ulang halaman" dan "Coba lagi" |

Pada tiga skenario terakhir, "Coba lagi" harus berhasil. Uji juga pemilih file:
klik "Unduh backup sintetis", lalu "⬆ Restore" dan pilih file itu. Periksa
tampilan pada lebar desktop dan ponsel (±390 px).
