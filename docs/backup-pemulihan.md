# Backup dan pemulihan SIMS

**Status: kode dan prosedur saja.** Belum ada backup terjadwal yang berjalan, belum
ada service account yang dibuat, dan tidak ada yang diubah di Firebase produksi.
Jadwal baru aktif setelah pemilik menjalankan langkah di bawah dan mencatat hasilnya.

## Dua jenis backup

| | Backup biasa | Backup terlindungi |
|---|---|---|
| Dibuat dari | Tombol ⬇ Backup di aplikasi | `tools/backup/sims-backup.js`, terjadwal |
| Bentuk | JSON versi 9, **tidak terenkripsi** | `.simsbk`, AES-256-GCM |
| Paraf mitra, PDF BGN bertanda tangan | tidak, hanya didaftar | ya |
| Data Kopra | hanya jika dibuat akun pemilik Kopra | ya |
| Dipulihkan lewat | ⬆ Restore di aplikasi | alat yang sama, ke database uji kosong |

Backup biasa tetap memuat harga, nomor rekening, dan lampiran. Simpan di tempat
pribadi, jangan dikirim lewat chat atau di-commit.

PDF bertanda tangan tidak ikut backup biasa karena gambar tanda tangannya bisa
diambil dari dalam PDF.

## Peta dokumen

| Dokumen | Isi | Bagian backup |
|---|---|---|
| `sims/data` | PO, invoice, master, log terbaru, ringkasan & indeks arsip, nomor | bidang tingkat atas (15 bidang) |
| `sims/akons_{YYYY-MM}` | konsumsi arsip | `akons` |
| `sims/log_{YYYY-MM}`, `sims/log_idx` | log lama | `log_lama` |
| `sims_arsip/{YYYY-MM}` | PO dan invoice arsip | `arsip` |
| `sims_files/{file_key, nota_key}` | lampiran invoice/nota, aktif dan arsip | `berkas` |
| `sims_files/kop_{id}` | logo kop mitra | `berkas` |
| `sims_files/paraf_{id}` | gambar paraf mitra | `berkas`, terlindungi saja |
| `sims/kopra`, `sims/kopra_b_{id}` | riwayat, remark, setting, batch | `kopra`, tanpa rahasia |
| `sims/bgn_h_{YYYYMMDD}`, `sims/bgn_idx` | dokumen BGN per hari dan indeks | `bgn` |
| `sims/bgn_cfg` | setting BGN | `bgn.cfg`, tanpa rahasia |
| `sims_files/bgn_{key}_{i}` | potongan PDF BGN | `berkas`; yang bertanda tangan terlindungi saja |
| `sims/bgn_ttd_{uid}` | gambar tanda tangan pemilik | **tidak pernah** |
| `sims/config` | API key Scan AI | **tidak pernah** |

Juga tidak pernah ikut, termasuk di backup terlindungi: token dan URL Apps Script,
pemilik halaman (`owner_*`), dan daftar email akses. Versi lama PDF BGN yang sudah
diganti tidak dirujuk data mana pun, jadi tidak ikut. Akun Firebase Auth dan
Firestore rules bukan bagian dari Firestore; simpan salinan rules terpisah
(`docs/bgn-rules.md`).

## Manifest

`manifest` (versi 1) memuat cakupan, `lengkap`, total (jumlah dan nilai), sidik tiap
bagian dan berkas, serta empat daftar:

- `masalah`: PO/invoice yang tercatat di data aktif sekaligus arsip, sehingga total
  terhitung dua kali. Pembacaan diulang tiga kali; kalau tetap ganda, backup dibuat
  tetapi `lengkap: false`. Arsipkan lagi periodenya, lalu buat backup baru;
- `hilang`: dirujuk data tetapi tidak terbaca di server atau isinya rusak;
- `dikecualikan`: paraf/PDF bertanda tangan yang dirujuk tetapi sengaja tidak dibawa;
- `tidak_termasuk`: penjelasan cakupan.

Semua dibaca dari server; lampiran di cache browser tidak dipakai. Lampiran harus berupa
data URL base64 yang isinya memang PNG/JPG/GIF/WebP/PDF dan tidak terpotong. Struktur
gambar ditelusuri sampai penanda akhirnya (ukuran, data gambar, CRC untuk PNG), tetapi
pikselnya tidak didekode. Jenis lain (mis. HEIC) hanya dicek base64-nya. PDF BGN harus
berformat PDF utuh (kepala, objek, penanda akhir) **dan** cocok dengan SHA-256 di
metadatanya; halamannya tidak dirender. `lengkap: false` membuat nama file memuat
`TIDAK-LENGKAP`. Sidik manifest mendeteksi kerusakan, bukan pemalsuan; backup
terlindungi menolak keduanya.

## Restore di aplikasi

Backup tanpa versi sampai versi 8 tetap diterima. Bagian yang tidak ada di file
tidak diubah di server.

1. Validasi seluruh file, belum menulis apa pun.
2. Lampiran dan batch Kopra yang belum ada di server diisi.
3. Data utama ditulis sekaligus dan diverifikasi.
4. Arsip, data Kopra, dan lampiran yang isinya berbeda disamakan.
5. Dokumen BGN: hanya hari/PDF yang hilang diisi. Hari yang sudah ada tidak ditimpa.
6. Semua berkas yang dirujuk hasil akhir di server diperiksa ada dan utuh, termasuk yang
   dipertahankan (format dan SHA-256 untuk PDF BGN) dan hari BGN lain di indeks server yang tidak
   dibawa backup. Hanya untuk backup versi 9.

Kalau langkah 5–6 menemukan kekurangan, hasilnya "pemulihan BELUM LENGKAP" beserta
daftarnya, dan halaman tidak dimuat ulang sendiri. Berkas rusak di server tidak ditimpa:

- PDF BGN rusak atau hilang: unggah ulang di halaman Dokumen BGN (menjadi versi baru dan
  perlu persetujuan baru), atau ambil PDF lama dari backup terlindungi yang dipulihkan
  ke database uji;
- paraf atau lampiran: unggah ulang di halaman asalnya;
- hari BGN yang berbeda dengan backup: periksa; versi di server yang dipakai.

Gagal sebelum langkah 3 selesai: arsip dan lampiran lama belum tersentuh. Gagal di
langkah 4: halaman tetap terkunci dan "Coba lagi" melanjutkan tanpa menulis ulang
data utama.

Rules BGN v2 menolak penulisan ulang hari yang sudah disetujui, juga oleh pemilik.
Restore melaporkannya dan tetap menyelesaikan bagian lain. Token, URL, dan pemilik yang
ada di server dipertahankan. Di database baru semuanya harus diisi dan diklaim ulang.

Dokumen arsip di server untuk periode yang tidak ada di backup dibiarkan. PO yang
menjadi aktif lagi dibuang dari dokumen itu saat periodenya diarsipkan berikutnya.

## Memasang backup terjadwal (dilakukan pemilik)

Pakai Mac/komputer yang menyala setiap hari dengan disk terenkripsi. Jangan memakai
GitHub Actions: repo ini publik.

1. Google Cloud Console, proyek SIMS → IAM → Service Accounts: buat `sims-backup`
   dengan **satu** peran, `Cloud Datastore Viewer` (`roles/datastore.viewer`). Peran ini
   hanya bisa membaca. Unduh kuncinya.
2. Simpan kunci dan kata sandi di luar repo:

   ```sh
   mkdir -p ~/.config/sims-backup && chmod 700 ~/.config/sims-backup
   mv ~/Downloads/<kunci>.json ~/.config/sims-backup/kunci.json
   openssl rand -base64 36 > ~/.config/sims-backup/sandi
   chmod 600 ~/.config/sims-backup/*
   ```

   Salin isi `sandi` ke password manager. **Tanpa kata sandi itu backup tidak bisa
   dibuka.**
3. Pasang dan coba sekali:

   ```sh
   cd <repo>/tools/backup && npm install
   export GOOGLE_APPLICATION_CREDENTIALS=~/.config/sims-backup/kunci.json
   export SIMS_BACKUP_SANDI_FILE=~/.config/sims-backup/sandi
   node sims-backup.js buat --proyek sims-supply --keluar ~/SIMS-Backup --simpan 30
   ```

   Kode keluar: 0 lengkap, 2 tersimpan tetapi tidak lengkap, 1 gagal. Hanya backup
   lengkap yang memicu pembuangan file di luar 30 terbaru.
4. Jadwalkan pukul 02.00 lewat `~/Library/LaunchAgents/id.sims.backup.plist`. Ganti
   `/Users/NAMA`, `/JALUR/REPO`, dan jalur node (`which node`):

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0"><dict>
     <key>Label</key><string>id.sims.backup</string>
     <key>ProgramArguments</key><array>
       <string>/opt/homebrew/bin/node</string>
       <string>/JALUR/REPO/tools/backup/sims-backup.js</string>
       <string>buat</string>
       <string>--proyek</string><string>sims-supply</string>
       <string>--keluar</string><string>/Users/NAMA/SIMS-Backup</string>
       <string>--simpan</string><string>30</string>
     </array>
     <key>EnvironmentVariables</key><dict>
       <key>GOOGLE_APPLICATION_CREDENTIALS</key><string>/Users/NAMA/.config/sims-backup/kunci.json</string>
       <key>SIMS_BACKUP_SANDI_FILE</key><string>/Users/NAMA/.config/sims-backup/sandi</string>
     </dict>
     <key>StartCalendarInterval</key><dict><key>Hour</key><integer>2</integer><key>Minute</key><integer>0</integer></dict>
     <key>StandardOutPath</key><string>/Users/NAMA/SIMS-Backup/log.txt</string>
     <key>StandardErrorPath</key><string>/Users/NAMA/SIMS-Backup/log.txt</string>
   </dict></plist>
   ```

   ```sh
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/id.sims.backup.plist
   launchctl kickstart gui/$(id -u)/id.sims.backup   # jalankan sekarang
   tail ~/SIMS-Backup/log.txt
   ```

   Mac yang tidur menjalankannya saat bangun; Mac yang mati melewatkannya.
5. Salin `~/SIMS-Backup` ke lokasi kedua (disk luar atau cloud drive pribadi). File
   sudah terenkripsi. Jangan simpan kata sandinya di lokasi yang sama.

Mingguan: pastikan file terbaru berumur kurang dari dua hari dan `log.txt` berisi
`LENGKAP`. Tidak ada pemberitahuan otomatis kalau jadwal gagal.

Alternatif: backup terjadwal bawaan Firestore (perlu paket Blaze). Itu mencakup semua
dokumen termasuk rahasia, tetapi berada di akun Google yang sama, jadi
tidak menggantikan salinan di luar.

## Uji pemulihan (bulanan)

Selalu ke emulator lokal kosong. Perlu Java dan `npm install` di `tests/bgn`.
`firebase emulators:exec` mengisi `FIRESTORE_EMULATOR_HOST`; data hilang saat selesai.

```sh
cd <repo>/tests/bgn
export SIMS_BACKUP_SANDI_FILE=~/.config/sims-backup/sandi
node ../../tools/backup/sims-backup.js periksa ~/SIMS-Backup/<file>.simsbk
npx firebase emulators:exec --only firestore --project demo-sims-uji \
  "node ../../tools/backup/sims-backup.js pulihkan $HOME/SIMS-Backup/<file>.simsbk --proyek demo-sims-uji"
```

`Pulih` berarti setiap dokumen dibaca ulang dan sama, lalu backup baru dari database
uji menghasilkan total, sidik bagian, dan sidik berkas yang sama. Bandingkan `Total`
dengan angka di aplikasi pada hari backup. Catat tanggal, nama file, total, dan
hasilnya.

Alat selalu menolak `sims-supply` dan database yang tidak kosong. Untuk proyek uji di
cloud, tambahkan `--konfirmasi <proyek>` dan pakai kredensial proyek itu.

## Jika produksi benar-benar rusak

1. Hentikan pengguna, lalu simpan backup keadaan sekarang walau rusak.
2. Uji file yang akan dipakai di emulator seperti di atas.
3. Data utama, arsip, lampiran, Kopra: pakai ⬆ Restore dengan backup biasa.
4. Hari BGN yang disetujui, paraf, dan PDF bertanda tangan: pulihkan backup terlindungi
   ke proyek Firebase baru yang kosong, lalu putuskan pemindahan aplikasi ke sana.
   Alat ini sengaja tidak bisa menulis ke produksi.
5. Isi ulang API key, token, URL, pemilik, daftar email, gambar tanda tangan, dan rules.

## Batas

- Browser dan alat terjadwal sama-sama memproses backup sebagai satu teks, batasnya
  ±500 MB. Di atas itu backup gagal dengan pesan, dan formatnya perlu dipecah. Pantau
  ukuran file; HP bisa kehabisan memori lebih awal, jadi pakai komputer.
- Setiap backup membaca semua dokumen, jadi memakai kuota baca Firestore.
- Akun biasa menemukan hari BGN lewat indeks dan tanggal batch Kopra. Alat admin
  mendaftar semua dokumen.

## Pengujian

```sh
node --test tests/cadangan.test.js tests/restore.test.js tests/pembayaran/pembayaran.test.js
```

Fixture: satu PO aktif + nota, satu PO arsip + lampiran, satu batch Kopra, satu hari
BGN dengan empat PDF dan versi bertanda tangannya. PNG dan PDF-nya sintetis tetapi
berformat sah; tes membukanya lagi setelah pemulihan. Database-nya tiruan di memori.

Hasil per commit dicatat di `docs/backup-validation.md`. Hasil gabungan Tahap 1:

| Pemeriksaan | Hasil |
|---|---|
| Tes otomatis | 195/195 lulus, 28/12/2026 |
| `tests/restore-ui.html?bukti=1` | LULUS 62/62 di Chrome 159, desktop dan ponsel |
| Pemulihan ke Firestore Emulator | LULUS, 29 sumber → 27 dipulihkan; total, sidik dan berkas cocok |
| Backup terjadwal di produksi | **belum dipasang** |

Uji emulator sintetis yang dapat diulang (pasang dependensi di `tools/backup` dan
`tests/bgn` terlebih dahulu):

```sh
cd <repo>/tests/bgn
npx firebase emulators:exec --only firestore --project demo-sims-backup-source \
  "node ../backup-emulator.js"
```

Tes ini tidak memakai backup atau kredensial produksi.
