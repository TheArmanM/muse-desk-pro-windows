# Changelog

Semua perubahan penting Muse Deck Pro dicatat di sini.
Format mengikuti Keep a Changelog; versi mengikuti Semantic Versioning.

## [0.1.15] - 2026-12-21

### Diperbaiki

- Popup konektor/OAuth (mis. hubungkan Gmail) kini dibuka sebagai
  jendela anak dengan sesi akun yang sama dan preferensi aman, bukan
  ditolak sebagai pop-up terblokir. Popup hanya boleh navigasi https,
  host pelacak tetap diblokir diam-diam, dan popup tidak bisa membuka
  popup lagi.

## [0.1.14] - 2026-12-17

### Diperbaiki

- Notifikasi "Unduhan selesai/gagal" kini hilang sendiri setelah
  8 detik dan memiliki tombol tutup (X); sebelumnya banner tersebut
  menetap di atas halaman sampai aplikasi ditutup.

## [0.1.13] - 2026-12-16

### Diubah

- Sidebar akun kini hanya menampilkan nama, status, pintasan, dan tombol
  edit. Aksi jarang (hibernasi manual, keluarkan sesi, hapus akun)
  dipindahkan ke bagian "Aksi akun" di halaman edit dengan label dan
  penjelasan yang jelas; keluarkan sesi dan hapus meminta konfirmasi.

## [0.1.12] - 2026-12-15

### Diperbaiki

- Host pelacak iklan yang dikenal (DoubleClick dan sejenisnya) diblokir
  diam-diam tanpa banner dan tanpa dibuka di browser eksternal.

## [0.1.11] - 2026-12-15

### Diperbaiki

- Formulir tambah/edit akun kini halaman sendiri, bukan dialog yang
  menumpuk di atas halaman lain. Akun baru tidak lagi otomatis dipilih
  sebelum halaman chat dibuka, sehingga view Muse tidak muncul
  menutupi dasbor/formulir. Dialog hapus dan palet perintah selalu
  menyembunyikan view native selama terbuka.

## [0.1.10] - 2026-12-15

### Diperbaiki

- Tes unit untuk penjepitan bounds view; cakupan cabang kembali di
  atas ambang 80% (sebelumnya 79,96% dan menggagalkan rilis).

## [0.1.9] - 2026-12-15

### Diubah

- Sapaan dasbor kini tampil sebagai kartu tersendiri dengan tanggal
  hari ini, agar posisinya jelas.

## [0.1.8] - 2026-12-15

### Diperbaiki

- Timeout tes Vitest dinaikkan ke 20 detik; tes cadangan pre-migrate
  pernah timeout 5 detik di runner Windows dan menggagalkan rilis
  0.1.5-0.1.7.

## [0.1.7] - 2026-12-15

### Diperbaiki

- Ikon navigasi, tombol tambah akun, dan ikon akun kini rata tengah
  saat sidebar diciutkan.

## [0.1.6] - 2026-12-15

### Diperbaiki

- Kepala sidebar yang diciutkan kini menumpuk vertikal; tombol
  buka/tutup sidebar tidak lagi menimpa judul halaman pada jendela
  sempit. Audit visual dasbor, chat, monitor, pengaturan, dan palet
  perintah pada lebar 1280 dan 760 px tidak menemukan tumpang tindih
  lain.

## [0.1.5] - 2026-12-15

### Diperbaiki

- Bounds view native dijepit ke ukuran area konten jendela di main
  process, agar sisi kanan halaman tidak terpotong bila bounds dari
  renderer sesaat lebih besar dari jendela.

## [0.1.4] - 2026-12-15

### Diperbaiki

- `artifactName` installer dipaku tanpa spasi
  (`Muse-Deck-Pro-Setup-<versi>.exe`); sebelumnya GitHub mengubah spasi
  nama file menjadi titik saat unggah sehingga URL di `latest.yml`
  mengembalikan 404 dan auto-update gagal.

## [0.1.3] - 2026-12-15

### Diperbaiki

- Workflow rilis mengunggah aset dalam satu langkah `gh release create`;
  unggahan paralel electron-builder membuat rilis duplikat dan
  kehilangan installer/`latest.yml` pada v0.1.2.

## [0.1.2] - 2026-12-15

### Diperbaiki

- Host `auth.meta.com` diizinkan di view; banner host terblokir
  melaporkannya saat tes login nyata di Windows.

## [0.1.1] - 2026-12-15

### Diperbaiki

- Zoom shell dikunci 100% dan menu bawaan Electron dimatikan, agar
  Ctrl+plus/minus/0 hanya men-zoom halaman Muse dan bounds view native
  tidak bergeser.
- Subdomain `*.muse.ai` serta domain login Meta
  (`accounts.meta.com`, `www.facebook.com`, `www.instagram.com`)
  diizinkan di view; host yang diblokir kini ditampilkan di banner.
- Bounds view dikirim ulang setelah transisi lebar sidebar selesai.
- Dependensi `tar` dan `node-gyp` di-override ke versi aman dan
  kompatibel; akhir baris dipaku LF lewat `.gitattributes`.

## [Belum dirilis]

### Diperbaiki

- Preload kini membundel zod (`externalizeDepsPlugin({ exclude: ['zod'] })`)
  karena preload sandbox tidak dapat me-require paket npm; tes integrasi
  membangun preload dan memastikan hanya `electron` yang di-require.
- Database hanya dipindahkan ke `.corrupt-<timestamp>` bila terbukti korup;
  error lain menampilkan dialog dan keluar tanpa menyentuh file. Skema
  lebih baru ditolak dengan pesan memperbarui aplikasi, dan cadangan
  `pre-migrate-<versi>.sqlite3` dibuat sebelum migrasi pending.
- Electron Fuses dipindah ke opsi `electronFuses` electron-builder agar
  dipasang sebelum penandatanganan.
- Pemeriksaan navigasi renderer memakai perbandingan origin penuh, dan
  hari cadangan harian dihitung dengan waktu lokal.

### Ditambahkan

- Fase 3: onboarding, dasbor, CRUD akun lengkap dengan ikon/warna/grup dan
  urutan seret, palet perintah, tema dan aksen WCAG AA, sidebar ciut,
  dialog Radix.
- Fase 4: probe pemakaian isolated world, riwayat 90 hari dan grafik,
  status jaringan/VPN/ping, IP publik opsional termasker, notifikasi akun
  selesai, tray.
- Fase 5: electron-updater kanal stabil/beta, ekspor/impor metadata dan
  legacy 1.x, diagnostik bersih, mulai bersama Windows, workflow rilis.

- Fase 2: ViewManager dengan view malas per akun, hibernasi idle dan
  pemulihan, sinkronisasi bounds dari renderer, overlay snapshot
  `capturePage`, navigasi aman dengan allowlist host, izin media per akun
  dengan konfirmasi, unduhan aman ke folder Downloads, pintasan
  Ctrl+1 sampai Ctrl+9 dan zoom per akun, migrasi 3 untuk zoom dan
  terakhir dipilih, serta smoke test Playwright Electron di CI dengan
  upload artefak installer.

- Fase 0: scaffold Electron 45.7.0, electron-vite, TypeScript strict,
  ESLint, Prettier, Vitest, electron-builder NSIS x64, CI windows-latest,
  Dependabot, dan Electron Fuses saat packaging.
- Fase 1: SQLite dengan migrasi berurutan, pemulihan database korup tanpa
  menimpa data, cadangan harian, layanan akun/setting/sesi/window state,
  kontrak IPC bertipe dengan validasi zod dan pemeriksaan pengirim,
  protokol renderer `app://` dengan CSP ketat, dan single instance lock.
