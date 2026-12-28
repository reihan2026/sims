# Pengujian navigasi ponsel

```sh
node tests/ponsel/buat-uji.js /tmp/sims-ponsel
```

Buka `ringkasan.html` yang dicetak, langsung sebagai `file://`. `index.html`,
`css/style.css`, dan `js/` yang asli dijalankan dengan Firebase tiruan dan data
sintetis di desktop 1280×800, laptop 1024×768, desktop ringkas 768×768, ponsel 390×844, dan ponsel kecil 320×700,
masing-masing untuk akun tim dan akun dapur. Judul halaman menjadi `LULUS n/n` atau `GAGAL n/n`.
Jalankan ulang perintah di atas setelah mengubah `index.html` atau CSS. Tanpa membuka jendela:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless \
  --user-data-dir="$(mktemp -d)" --window-size=1400,7000 --virtual-time-budget=180000 \
  --dump-dom "file:///tmp/sims-ponsel/ringkasan.html"
```

Ganti `--dump-dom` dengan `--screenshot=/tmp/sims-ponsel.png` untuk gambar.
Kalau `/tmp` tidak boleh ditulis, pakai `.uji-ponsel` di root repo (diabaikan git) sebagai
folder tujuan, dan sesuaikan alamat berkas serta `--user-data-dir` di perintah di atas.

Yang diperiksa: judul header, nav bawah dan penanda aktif, buka/tutup menu (Menu,
overlay, Escape, pilih halaman) beserta fokus dan kunci scroll, back/forward, detail PO,
modal (setiap isian terlihat bersama labelnya, judul dan footer tetap), mode dapur, ukuran target sentuh, font isian, dan lebar setiap halaman. Di ponsel juga:
KPI, agenda, dan PO aktif di dashboard; filter, tombol kartu, dan menu ⋯ di Daftar PO dan
kedua halaman invoice; isian item berlabel dan tombol Simpan di form PO; kartu pengguna,
kartu vendor/mitra (nama panjang, rekening, aksi, keadaan kosong), dan
ukuran semua tombol di Master Data; di desktop keduanya tetap tabel. Di desktop dan
laptop: enam kartu KPI terpisah beserta susunan barisnya, kontras teks kepala halaman, filter
dan sidebar, agenda di layar pertama, dan PO aktif tanpa geser samping. Di semua lebar
(akun tim): warna permukaan palet Pastel Sage dan kontras teks dashboard minimal 4,5:1.

Batasnya: semua script eksternal dan Google Fonts dibuang, jadi grafik kosong dan
lebar huruf sedikit berbeda. Di iframe `env(safe-area-inset-*)` selalu 0 dan Escape berupa event
buatan. Periksa manual di iPhone (Safari): nav bawah dan footer modal di atas home indicator,
tidak ada zoom saat mengisi form, scroll belakang tertahan saat menu terbuka, dan
posisi mendatar. Garis fokus diperiksa dengan tombol Tab di `sims.html` pada jendela sempit.
Selama belum dijalankan, tampilan belum boleh disebut terverifikasi.

# Pengujian restore

Semua pengujian memakai data sintetis dan Firestore tiruan di memori
(`firestore-palsu.js`). Jangan memakai backup asli atau menjalankan restore di
SIMS produksi untuk menguji.

## Otomatis

```sh
node --test tests/restore.test.js
```

Butuh Node 18+ tanpa instalasi paket. Mencakup JSON rusak, validasi tipe (isi baris
master dan setiap bidang di `RESTORE_ATURAN`), format baris lama, versi dan relasi, backup lama, kegagalan dokumen tambahan
(ditolak, tanpa konfirmasi, gagal di indeks, gagal verifikasi setelah tertulis),
kegagalan dan ketiadaan konfirmasi data utama, verifikasi tidak cocok, retry
(juga setelah halaman dimuat ulang), edit lokal tertunda, dan reload setelah
verifikasi. Uji cetak menjalankan `printInvDFormal` asli atas hasil restore
(alamat/telepon berupa angka, teks, dan kosong; tiga tata letak kop, dengan dan
tanpa logo) dan memeriksa HTML untuk jendela cetak dan PDF. Pembuatan berkas PDF oleh
html2canvas/jsPDF dan dialog cetak browser tidak termasuk.

Backup versi 9 (arsip, lampiran, Kopra, BGN), penyaringan rahasia, pemulihannya, dan
alat `tools/backup` diuji dengan `node --test tests/cadangan.test.js`. Cakupan dan
prosedurnya di `docs/backup-pemulihan.md`. Uji pemulihan pada Firestore Emulator dengan data sintetis memakai `tests/backup-emulator.js` sesuai langkah di dokumen tersebut.

Interaksi restore dengan transaksi pembayaran (menunggu yang berjalan, menolak
yang baru dan mengantre, `_dasar` setelah gagal, edit yang ditolak selama menunggu
antrean atau pemuatan ulang data, tab lain setelah sukses) diuji
dengan dua klien di `node --test tests/pembayaran/pembayaran.test.js`.

## Tampilan

```sh
python3 -m http.server 8123 --bind 127.0.0.1
```

Dari root repo, lalu buka `http://127.0.0.1:8123/tests/restore-ui.html`. Halaman ini memakai modal
dan tombol dari `index.html` asli.

### Semua skenario sekaligus

Buka `http://127.0.0.1:8123/tests/restore-ui.html?bukti=1`. Setiap skenario dijalankan lewat tombol
"⬆ Restore" asli di iframe selebar desktop (1280×800) dan ponsel (390×844).
Yang diperiksa dari hasil render: pesan, tombol (terlihat, tidak tertutup, bisa
diklik, tulisannya benar), modal tidak melebar, tidak ada penulisan sebelum
konfirmasi, retry, satu entri log, dan reload hanya setelah verifikasi server.
Judul halaman menjadi `LULUS n/n` atau `GAGAL n/n`, disertai waktu dan versi
browser. Kolom Bukti memuat pesan dan tombol yang terlihat di tiap tahap serta
urutan operasi sampai reload (`set data → get data server → reload`); tampilan tiap skenario tetap terlihat di bawahnya untuk tangkapan layar.

Kalau server lokal tidak diizinkan, Chrome bisa membuka berkasnya langsung.
Pakai profil sementara, jangan profil harian:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless \
  --user-data-dir="$(mktemp -d)" --allow-file-access-from-files \
  --window-size=1400,30000 --virtual-time-budget=60000 \
  --screenshot=/tmp/restore-ui.png "file://$PWD/tests/restore-ui.html?bukti=1"
```

Ganti `--screenshot=...` dengan `--dump-dom` untuk mendapat tabel hasil sebagai teks.

Skenario versi 9 memakai backup dari `buatCadangan` asli (arsip, lampiran, Kopra, BGN).
Sesudah restore, PNG dan PDF di server tiruan dibuka sungguhan; PDF memakai pdf.js dari
CDN yang sama dengan SIMS, jadi **butuh internet** (hanya mengunduh pustaka, tidak ada
data yang dikirim). Tanpa internet, tahap itu dilaporkan GAGAL.

Bukti lengkap = `LULUS 62/62` (31 tahap × 2 layar). Catat hasil, tanggal, versi
Chrome, dan commit di `docs/backup-validation.md`. Selama belum dijalankan,
tampilan belum boleh disebut terverifikasi.

### Satu per satu

Skenario juga bisa dibuka langsung lewat URL; `&jalan=1` langsung menjalankan
restore.

| URL | Yang harus terlihat |
| --- | --- |
| `?skenario=sukses` | Tanggal, tabel jumlah data, cakupan, tombol "Ganti data dengan backup ini" dan "Batal" |
| `?skenario=sukses&jalan=1` | Kotak hijau terverifikasi, lalu "RELOAD dipanggil" |
| `?skenario=versi9` | Baris Arsip PO, Lampiran & PDF, Kopra, BGN, dan daftar yang tidak termasuk |
| `?skenario=versi9kurang&jalan=1` | "pemulihan BELUM LENGKAP", daftar paraf dan PDF bertanda tangan, hanya "Muat ulang halaman" |
| `?skenario=versi9rusak&jalan=1` | "pemulihan BELUM LENGKAP", PDF lpdh rusak dan tidak ditimpa |
| `?skenario=versi9hari&jalan=1` | "pemulihan BELUM LENGKAP", PDF BGN 2026-01-06 tidak ada walau harinya tidak dibawa backup |
| `?skenario=versi9gagal&jalan=1` | Data utama sudah dipulihkan, arsip ditolak, "Coba lagi" dan "Muat ulang halaman" |
| `?skenario=backup` | File backup terunduh dan toast berisi jumlahnya |
| `?skenario=backupganda` | Peringatan backup tidak lengkap menyebut PO-UJI-1 |
| `?skenario=backuprusak` | Peringatan backup tidak lengkap menyebut lampiran invv_V1 |
| `?skenario=lama` | Peringatan tanpa versi, bidang "data sekarang dipertahankan" |
| `?skenario=rusak` | Pesan JSON rusak, tanpa tombol restore |
| `?skenario=relasi` | Invoice yang merujuk PO hilang, tanpa tombol restore |
| `?skenario=master` | Baris master yang rusak, tanpa tombol restore |
| `?skenario=tipe` | Nomor invoice dan nama item yang salah tipe, tanpa tombol restore |
| `?skenario=tambahan&jalan=1` | Data utama tidak diubah, status tiap dokumen tambahan, "Coba lagi" |
| `?skenario=indeks&jalan=1` | Log 2025-12 terverifikasi, indeksnya ditolak, "Coba lagi" |
| `?skenario=verifikasi&jalan=1` | Konsumsi arsip "tertulis tetapi belum terverifikasi", "Coba lagi" |
| `?skenario=utama&jalan=1` | Data utama tidak diubah, "Coba lagi" |
| `?skenario=gantung&jalan=1` | Setelah ±2 detik: belum terverifikasi, "Muat ulang halaman" dan "Coba lagi" |

Pada lima skenario terakhir dan `versi9gagal`, "Coba lagi" harus berhasil. Uji juga pemilih file:
klik "Unduh backup sintetis", lalu "⬆ Restore" dan pilih file itu. Periksa
tampilan pada lebar desktop dan ponsel (±390 px).
