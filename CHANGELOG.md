# Changelog

Semua perubahan penting Muse Deck Pro dicatat di sini.
Format mengikuti Keep a Changelog; versi mengikuti Semantic Versioning.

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
