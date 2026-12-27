# Pemeriksaan browser koordinator
27 Desember 2026, checkout pembayaran revisi putaran 1.
Preview dibuat dengan tests/pembayaran/buat-pratinjau.js. SDK Firebase diganti database tiruan; base URL disesuaikan server HTTP lokal.
Browser nyata ?bayar=V1&gagal=sesudah menampilkan form Rekam Pembayaran ke Vendor, nominal 100000, tanggal, rekening uji, catatan, dan tombol Rekam pembayaran. Klik menampilkan Menyimpan pembayaran ke server dan tombol disabled. Sesudah respons hilang, pesan Belum terkonfirmasi terlihat, isian tetap ada dan tombol Coba simpan lagi tampil. Klik retry menutup modal setelah konfirmasi; ringkasan berubah dari belum dibayar Rp420000 ke Rp320000 dan lunas Rp100000.
Pengujian ini memakai data sintetis dan database palsu, bukan produksi. Semantik idempotensi diuji terpisah dalam suite unit. Perubahan setelah pemeriksaan perlu diuji sesuai dampaknya.

# Perubahan sesudah pemeriksaan browser di atas
Pelunasan otomatis pass-through (`syncPassthroughInvV` di `js/misc.js`) sekarang menghitung sisa dan menulis audit di dalam transaksi dari data server. Penggabungan (`js/gabung.js`) tidak lagi mempertahankan status lunas bila hasil gabungan kurang bayar. HTML dan kode form Rekam Pembayaran ke Vendor tidak diubah.

Pelaksana perubahan ini tidak punya akses shell atau browser. Karena itu, yang berikut BELUM dijalankan terhadap kode sekarang:

- `node --test tests/pembayaran/pembayaran.test.js`, termasuk regresi baru: revisi bersamaan dengan sinkronisasi (tiga urutan), retry sesudah commit, Rekam terima pass-through, dan penggabungan dua status lunas.
- Pratinjau otomatis: `node tests/pembayaran/buat-pratinjau.js`, lalu buka URL Otomatis (`?auto=1`). Judul halaman menjadi LULUS bila semua langkah lulus.
- Tombol pemicu "Rekam bayar" di kartu invoice. Pemeriksaan di atas membuka form lewat `?bayar=V1`, jadi tidak membuktikan tombol ini; `?auto=1` memeriksanya pada langkah pertama.
- Tombol "Sync vendor" / "Sync vendor lunas" dan pesan sesudah Rekam terima pass-through. Pratinjau belum mencakup keduanya.

# Keterbatasan
- Belum diuji dengan Firestore nyata atau emulator, rules, maupun batas dokumen 1 MB.
- Tab yang masih memakai versi lama menulis tanpa transaksi dan tetap bisa menimpa data sampai dimuat ulang.
- Kekurangan bayar pass-through lama yang sudah berstatus lunas tidak diperbaiki otomatis, karena itu berarti migrasi massal.

## Pemeriksaan ulang commit c28ed60
Koordinator 27/12/2026 20.33 WIB menjalankan node --test tests/pembayaran/pembayaran.test.js: 25 lulus, 0 gagal. Browser Chrome 159 nyata menjalankan preview terbaru ?auto=1 dan menampilkan judul LULUS dengan sembilan langkah lulus: tombol Rekam bayar, empat field/label, Menyimpan, gagal dengan isian tetap, retry satu pembayaran+satu audit, penolakan pembayaran berlebih dua kali, Cashflow utang Rp130000/sudah bayar Rp290000, dan Rekening pemakaian Rp290000. Preview memakai CSP connect-src none dan database palsu, bukan produksi.
