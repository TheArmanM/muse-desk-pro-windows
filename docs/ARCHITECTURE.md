# Arsitektur Muse Deck Pro

## Prinsip

- Main process adalah “backend” lokal: layanan terpisah dengan dependency
  injection lewat constructor, tanpa server cloud.
- Renderer tidak pernah menyentuh Node.js, filesystem, atau `ipcRenderer`
  mentah. Semua komunikasi lewat kontrak IPC bertipe di `src/shared`.
- Data akun tidak pernah ditimpa bila gagal dibaca.
- Tidak ada polling di jalur panas; perubahan state didorong lewat event.

## Alur antar proses

```text
Renderer (React, app://)
  │  window.museDeck.*  (fungsi spesifik bertipe)
  ▼
Preload (contextBridge, sandbox; zod terbundel karena sandbox hanya
menyediakan modul 'electron')
  │  ipcRenderer.invoke(kanal kontrak, input)
  ▼
Main: registerIpcHandlers
  │  1. periksa event.senderFrame adalah renderer aplikasi
  │  2. validasi input dengan skema zod kontrak
  │  3. panggil handler layanan
  │  4. validasi output, kembalikan Result<T>
  ▼
Layanan main (accounts, settings, sessions, window state)
  │
  ├─ SQLite di userData (WAL, migrasi berurutan)
  └─ Partisi Chromium per akun (persist:acc-<uuid>)
```

Main mengirim delta state per bagian ke renderer lewat event
`event:accounts-changed` dan `event:settings-changed`, bukan seluruh state.

## Penyimpanan

- Database: `userData/muse-deck-pro.sqlite3`, mode WAL, `foreign_keys = ON`.
- Migrasi SQL berurutan di `src/main/db/migrations.ts`; setiap migrasi berjalan
  dalam satu transaksi bersama pencatatan `schema_version`.
- Tabel: `accounts`, `settings`, `usage_samples`, `events`, `schema_version`.
- Bila database terbukti korup (`integrity_check` gagal, `SQLITE_CORRUPT`,
  atau `SQLITE_NOTADB`), file dipindahkan ke `.corrupt-<timestamp>`
  (beserta `-wal`/`-shm`), database baru dibuat, dan renderer menampilkan
  banner pemulihan. Error lain tidak menyentuh file: dialog error
  ditampilkan dan aplikasi keluar.
- Skema yang lebih baru dari yang didukung aplikasi ditolak dengan pesan
  untuk memperbarui aplikasi.
- Sebelum migrasi pending pada database yang sudah ada, database disalin
  ke `backups/pre-migrate-<versi>.sqlite3` (WAL di-checkpoint dulu).
- Cadangan otomatis harian di `userData/backups/` berdasarkan tanggal
  lokal pengguna, menyimpan 7 terakhir.
- Window state disimpan terpisah di `userData/window-state.json`, ditulis
  dengan debounce dan penulisan atomik (file sementara lalu rename).

## Sesi akun

- Satu partisi persisten per akun: `persist:acc-<uuid>`.
- “Keluarkan sesi” membersihkan cookie dan storage partisi itu saja.
- Menghapus akun membersihkan partisinya terlebih dahulu, lalu menghapus
  baris akun, agar data login tidak tertinggal.
- Handler izin dipasang per partisi: hanya origin Muse dan hanya
  `clipboard-sanitized-write` serta `notifications`. Media hanya untuk
  origin Muse dan selalu meminta konfirmasi pengguna per akun; keputusan
  diingat selama aplikasi berjalan.

## Renderer dan protokol app://

- Renderer produksi dimuat dari `app://renderer/index.html`, bukan `file://`.
- Handler protokol memetakan URL ke folder renderer hasil build, menolak
  path traversal, dan menyertakan CSP ketat tanpa `unsafe-inline` untuk script.
- Saat dev, renderer dimuat dari dev server electron-vite; pemeriksaan
  pengirim IPC menerima origin dev tersebut secara eksplisit.

## View akun dan layout (Fase 2)

- Satu `WebContentsView` per akun, dibuat malas saat pertama dipilih dan
  dimuat dari beranda atau URL terakhir di memori setelah hibernasi.
- Renderer mengukur slot konten dengan `ResizeObserver` dan mengirim
  bounds ke main maksimal satu kali per frame; main hanya menerapkan
  bounds itu. Lebar sidebar punya satu sumber kebenaran di token
  `--sidebar-width`. Tidak ada posisi view yang dihitung di dua tempat.
- Overlay memakai snapshot `capturePage` sebagai pengganti view selama
  overlay terbuka, karena lebih sederhana daripada mengelola
  `WebContentsView` overlay terpisah dan menjaga fokus keyboard tetap di
  renderer.
- Akun idle lebih dari `hibernateAfterMinutes` (default 15, dapat diatur,
  `null` menonaktifkan) dihibernasi dengan timer per akun, bukan polling.
  Akun aktif dan akun yang sedang bekerja tidak pernah dihibernasi.
- Status kerja diturunkan dari event Electron (`did-start-loading`,
  `did-stop-loading`, `did-navigate`, `did-fail-load`,
  `render-process-gone`, `page-title-updated` sebagai penanda aktivitas
  tanpa membaca judul). Crash memicu reload exponential backoff maksimal
  3 kali, lalu state error dengan tombol coba lagi.
- Zoom per akun disimpan di database (migrasi 3) dan dipulihkan saat view
  dibuat ulang.

## Keputusan yang diambil di Fase 0–1

- TypeScript dipin ke 6.0.3 karena peer `typescript-eslint` belum mendukung
  TypeScript 7.
- Frame jendela memakai frame bawaan sistem; tidak ada tombol jendela palsu.

## Frontend, monitor, dan update (Fase 3-5)

- Renderer dibagi per fitur (`dashboard`, `agents`, `monitor`, `settings`,
  `about`) dengan komponen bersama di `components/` dan store Zustand
  sebagai satu-satunya state global. Dialog memakai Radix (menjebak dan
  mengembalikan fokus) di atas snapshot overlay Fase 2.
- Tema memakai design tokens CSS variables; aksen pengguna digelapkan
  otomatis sampai kontras terhadap putih memenuhi WCAG AA.
- Probe pemakaian berjalan di isolated world per view dengan
  `MutationObserver` yang dithrottle minimal 2 detik antar laporan dan
  berhenti saat view dihibernasi atau jendela tersembunyi. Skrip hanya
  mengembalikan status login dan persen; teks halaman tidak keluar view.
  Selector dan regex ada di satu file konfigurasi berversi
  (`probe-config.ts`) dengan tes fixture.
- Jaringan diperiksa di main process; ping ke host Muse hanya saat
  jendela terlihat. Lookup IP publik default mati dan hasilnya dimasker.
- Update memakai electron-updater: cek latar belakang pada build
  terpasang, unduhan atas persetujuan pengguna, verifikasi sha512
  `latest.yml`, kanal stabil/beta, pasang saat keluar atau sekarang.
- Tray menyediakan menu cepat pindah akun; minimize ke tray dan mulai
  bersama Windows mengikuti setting pengguna.
