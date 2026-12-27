# sims
Sistem Internal Manajemen Suplai

## Runner Claude Code dan Codex

Dari terminal lokal yang sudah login ke kedua CLI, jalankan satu brief:

```sh
python3 tools/stage-runner.py tools/briefs/bgn-access.md
```

Runner membuat branch dari main lokal dan dua Git worktree di
`~/.local/state/sims-runner/`. Claude mengedit implementasi. Runner membuat
commit, memeriksa sintaks JavaScript yang berubah, dan meminta Codex menilai
seluruh diff dari awal di checkout read-only. Temuan dikirim ke Claude sampai
lulus atau mencapai batas putaran (default 4, dapat diubah dengan --rounds).
Kesalahan CLI atau autentikasi menghentikan run dengan exit code nonzero.
Branch, checkout, dan laporan review dipertahankan untuk pemeriksaan.

Default menyimpan hasil lokal. Tambahkan `--release pr` untuk mengambil
origin/main dan membuka PR setelah lolos, atau `--release merge` untuk juga
meminta squash merge atas SHA yang direview. Kedua mode memerlukan akun gh
dengan izin tulis, akses git push dan branch protection yang mengizinkan aksi.
Satu brief menghasilkan satu branch dan paling banyak satu PR. Isi brief
dengan lingkup dan kriteria penerimaan yang sesuai untuk satu rilis.
Jangan sertakan data produksi atau kredensial dalam brief dan laporan review.
