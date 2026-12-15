# Merilis Muse Deck Pro

Workflow rilis ada di `.github/workflows/release.yml`: push tag
`v*.*.*` menjalankan lint, typecheck, format, tes, build, smoke test
Playwright, lalu packaging NSIS dan publikasi ke GitHub Releases beserta
`latest.yml`. Konfigurasi publish menunjuk ke repositori
`TheArmanM/muse-desk-pro-windows`.

## Build lokal

```bash
npm ci
npm run lint
npm run typecheck
npm run test:coverage
npm run package:win
```

Installer NSIS x64 dan `latest.yml` dihasilkan di `dist/` oleh
electron-builder. Electron Fuses diterapkan lewat opsi `electronFuses` di
`electron-builder.yml`; electron-builder memasangnya sebelum penandatanganan
binary, sehingga integritas asar dan tanda tangan tetap konsisten.

## Tanda tangan kode

Pilih salah satu jalur, lalu simpan kredensialnya sebagai secret CI
(bukan di repo):

1. Sertifikat OV/EV dari CA: simpan sertifikat `.pfx` terenkripsi base64 dan
   kata sandinya sebagai secret GitHub Actions (`CSC_LINK`, `CSC_KEY_PASSWORD`),
   yang dibaca electron-builder saat packaging di `windows-latest`.
2. SignPath: hubungkan repositori GitHub dan tandatangani artefak rilis lewat
   layanan SignPath.
3. Azure Trusted Signing: buat akun Trusted Signing, lalu konfigurasi
   penandatanganan di workflow rilis dengan kredensial Azure sebagai secret.

Tanpa tanda tangan, installer tetap berfungsi tetapi Windows SmartScreen
dapat menampilkan peringatan saat instalasi pertama, dan reputasi unduhan
tidak terbentuk. Keputusan sertifikat ada pada pemilik proyek.

## Kanal update

Kanal `stable` dan `beta` dilayani electron-updater dari GitHub Releases,
dengan verifikasi sha512 dari `latest.yml`. Aplikasi mengecek update di
latar belakang pada build terpasang; unduhan menunggu persetujuan pengguna
di Pengaturan, dan pemasangan terjadi saat keluar atau lewat tombol
"Pasang sekarang". Data pengguna di
`userData` tidak disentuh proses update maupun uninstall
(`deleteAppDataOnUninstall: false`).
