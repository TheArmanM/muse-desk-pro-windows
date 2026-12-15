# Muse Deck Pro

Switcher multi-akun Muse untuk Windows. Setiap akun (“agent”) memiliki sesi
login Chromium persisten sendiri, sehingga berpindah akun tidak memerlukan
logout dan login ulang. Login selalu terjadi di halaman resmi Muse di dalam
sesi akun; aplikasi tidak pernah membaca atau menyimpan password.

## Status

Semua fase (0 sampai 5) selesai:

- Scaffold Electron 45.7.0 + electron-vite + TypeScript strict + React +
  Tailwind CSS + Zustand + react-i18next (Bahasa Indonesia default).
- SQLite (better-sqlite3) dengan migrasi berurutan, WAL, foreign keys,
  pemulihan database korup tanpa menimpa data, dan cadangan harian (7 terakhir).
- Layanan akun, setting, sesi per akun (`persist:acc-<uuid>`), dan window state.
- Kontrak IPC bertipe dengan skema zod, validasi input/output, dan pemeriksaan
  frame pengirim. Preload hanya mengekspos fungsi spesifik.
- Renderer dimuat lewat protokol kustom `app://` dengan CSP ketat.
- Electron Fuses diterapkan electron-builder lewat opsi `electronFuses` di
  `electron-builder.yml`, sebelum penandatanganan.
- CI GitHub Actions di `windows-latest`, termasuk smoke test Playwright
  Electron dan upload artefak installer.
- Satu `WebContentsView` per akun yang dibuat malas, dihibernasi saat idle
  (default 15 menit), dan dipulihkan saat dipilih; bounds view hanya
  berasal dari slot konten renderer.
- Navigasi aman dengan allowlist host, izin media per akun dengan
  konfirmasi, unduhan ke folder Downloads dengan nama unik, pintasan
  Ctrl+1 sampai Ctrl+9 dan zoom per akun, serta overlay snapshot
  `capturePage`.

- Frontend lengkap: onboarding nama tampilan, dasbor, CRUD akun dengan
  ikon/warna/grup dan urutan seret, palet perintah, tema terang/gelap/sistem
  dengan aksen yang dikoreksi kontras WCAG AA, bahasa Indonesia/Inggris,
  sidebar ciut, dan dialog Radix yang menjebak fokus.
- Monitor status login dan pemakaian dari probe isolated world (hanya
  angka dan status), riwayat harian 90 hari dalam grafik, status
  jaringan/VPN dan ping saat jendela terlihat, lookup IP publik opsional
  yang dimasker, notifikasi akun selesai, dan tray.
- Update otomatis electron-updater dari GitHub Releases dengan kanal
  stabil/beta, ekspor/impor metadata dan accounts.json 1.x, diagnostik
  bersih, mulai bersama Windows, dan workflow rilis bertag.

## Menjalankan

Prasyarat: Node.js 24 dan npm 10.9 atau lebih baru.

```bash
npm ci
npm run dev
```

## Menguji dan memeriksa kualitas

```bash
npm run lint
npm run typecheck
npm run format:check
npm run test:coverage
npm run build
npm run test:e2e
```

## Membangun installer Windows

```bash
npm run package:win
```

Installer NSIS x64 dihasilkan di folder `dist/`. Penandatanganan kode dan
publikasi rilis dibahas di `docs/RELEASING.md`.

## Catatan kompatibilitas

- TypeScript dipin ke 6.0.3 karena `typescript-eslint` 8.76.0 menyatakan peer
  `typescript >=4.8.4 <6.1.0`; TypeScript 7 belum kompatibel dengan linter.
- `better-sqlite3` 13.x memakai Node-API, sehingga prebuild yang sama dipakai
  Node 24 untuk tes dan Electron 45 (Node 24) untuk aplikasi.
- Lisensi proyek belum dipilih; keputusan ada pada pemilik proyek.
