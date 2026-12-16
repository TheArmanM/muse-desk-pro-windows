<div align="center">

<img src="docs/assets/logo.png" alt="Logo Muse Deck Pro" width="112" height="112" />

# Muse Deck Pro

**Semua akun Muse Anda, dalam satu jendela Windows.**

Switcher multi-akun untuk [muse.ai](https://muse.ai) — setiap akun
memiliki sesi login Chromium-nya sendiri, sehingga berpindah akun tidak
memerlukan logout dan login ulang.

[![Rilis terbaru](https://img.shields.io/github/v/release/TheArmanM/muse-desk-pro-windows?style=flat-square&color=7c5cff&label=rilis)](https://github.com/TheArmanM/muse-desk-pro-windows/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/TheArmanM/muse-desk-pro-windows/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/TheArmanM/muse-desk-pro-windows/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows%2064--bit-0078d4?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-45-47848f?style=flat-square)

### [⬇️ Download untuk Windows](https://github.com/TheArmanM/muse-desk-pro-windows/releases/latest)

</div>

![Dasbor Muse Deck Pro](docs/assets/preview-dashboard.png)

<p align="center"><sub>Dasbor Muse Deck Pro dengan tiga akun contoh. Nama akun pada gambar hanya ilustrasi.</sub></p>

## Kenapa Muse Deck Pro?

Memakai lebih dari satu akun Muse di browser berarti logout dan login
berulang kali, atau membuka banyak jendela yang sulit dibedakan. Muse Deck
Pro menyimpan sesi setiap akun secara terpisah di komputer Anda: tambahkan
akun sekali, login sekali di halaman resmi Muse, lalu berpindah antar akun
cukup dengan satu klik atau pintasan keyboard.

Aplikasi ini dibuat untuk mengelola akun Anda sendiri — misalnya memisahkan
konteks pribadi, pekerjaan, dan belajar — bukan untuk melewati batas
pemakaian Muse.

## Fitur utama

- **Sesi terpisah per akun** — cookie dan storage tiap akun terisolasi dalam
  partisi Chromium-nya sendiri; tidak ada sesi yang tercampur antar akun.
- **Pindah akun sekejap** — klik di sidebar atau tekan `Ctrl+1` sampai
  `Ctrl+9`. Palet perintah `Ctrl+K` untuk melompat ke akun atau halaman.
- **Dasbor akun** — total akun, akun yang sedang login, akun terakhir
  dipakai, serta kartu per akun dengan ikon, warna, peran, dan grup yang
  dapat diatur dan diurutkan dengan seret.
- **Monitor** — status login dan pemakaian per akun (bila tersedia dari
  halaman Muse), riwayat pemakaian harian, serta status jaringan/VPN.
- **Hibernasi otomatis** — akun yang idle (default 15 menit) dihibernasi
  untuk menghemat memori dan dipulihkan saat dipilih kembali.
- **Update otomatis** — pembaruan dari GitHub Releases dengan verifikasi
  integritas, kanal stabil/beta, dan instalasi atas persetujuan Anda.
- **Personalisasi** — tema terang/gelap/sistem, warna aksen, bahasa
  Indonesia/Inggris, sidebar yang dapat diciutkan, zoom per akun, tray,
  notifikasi saat akun selesai, dan opsi mulai bersama Windows.
- **Ekspor/impor metadata** — pindahkan daftar akun (nama, ikon, warna,
  grup) antar komputer tanpa membawa cookie atau sesi login.

![Pengaturan Muse Deck Pro](docs/assets/preview-settings.png)

<p align="center"><sub>Halaman Pengaturan: tema, warna aksen, bahasa, hibernasi, dan pintasan.</sub></p>

## Download dan instalasi

**Kebutuhan:** Windows 10/11 64-bit dan akun Muse Anda sendiri.

1. Buka halaman [rilis terbaru](https://github.com/TheArmanM/muse-desk-pro-windows/releases/latest).
2. Download file installer `Muse-Deck-Pro-Setup-<versi>.exe`.
   File `latest.yml` dan `.blockmap` tidak perlu diunduh — keduanya dipakai
   fitur update otomatis di dalam aplikasi.
3. Jalankan installer dan ikuti petunjuknya.
4. Buka Muse Deck Pro, isi nama tampilan, lalu klik **+** untuk menambahkan
   akun pertama Anda.
5. Login di halaman resmi Muse yang muncul di dalam aplikasi. Selesai —
   sesi akun tersimpan di komputer Anda dan siap dipakai kapan pun.

> **Catatan SmartScreen:** installer saat ini belum ditandatangani
> sertifikat code-signing, sehingga Windows dapat menampilkan peringatan
> _"Windows protected your PC"_ saat instalasi pertama. Jika Anda
> mengunduhnya dari halaman rilis resmi di atas, klik **More info → Run
> anyway** untuk melanjutkan.

Setelah terpasang, versi berikutnya dapat diunduh dan dipasang langsung
dari dalam aplikasi melalui **Pengaturan → Pembaruan**, tanpa instal ulang
manual. Data akun dan sesi login Anda tetap tersimpan saat memperbarui.

## Pintasan keyboard

| Pintasan          | Fungsi                                         |
| ----------------- | ---------------------------------------------- |
| `Ctrl+1`–`Ctrl+9` | Pindah ke akun ke-1 sampai ke-9                |
| `Ctrl+K`          | Buka palet perintah (dapat diubah ke `Ctrl+P`) |
| `Ctrl` + `+`/`-`  | Zoom halaman akun yang sedang dibuka           |
| `Ctrl+0`          | Atur ulang zoom halaman akun                   |

Modifier pindah akun dapat diubah menjadi `Alt` di Pengaturan.

## Privasi dan keamanan

Privasi adalah batas desain aplikasi ini, bukan fitur tambahan:

- **Tidak ada password yang dibaca atau disimpan.** Login selalu terjadi di
  halaman resmi Muse di dalam sesi akun masing-masing.
- **Isi percakapan tidak disimpan.** Probe pemakaian hanya menghasilkan
  angka dan status; teks halaman tidak pernah keluar dari view akun.
- **Tanpa telemetri dan tanpa server cloud.** Semua data — metadata akun,
  setting, sesi login, dan riwayat pemakaian — berada di folder data
  aplikasi pada komputer Anda.
- **Tanpa penyamaran.** Tidak ada spoofing fingerprint, rotasi proxy
  otomatis, atau cara lain untuk melewati batas pemakaian Muse.
- **Batas proses yang ketat.** Renderer berjalan dengan `contextIsolation`
  dan sandbox, IPC bertipe dengan validasi skema, navigasi view akun
  dibatasi allowlist host, dan Electron Fuses diterapkan saat packaging.

Detail lengkapnya ada di [docs/PRIVACY.md](docs/PRIVACY.md) dan
[docs/SECURITY.md](docs/SECURITY.md).

## Pengembangan

Prasyarat: Node.js 24 dan npm 10.9 atau lebih baru.

```bash
npm ci          # pasang dependensi
npm run dev     # jalankan mode pengembangan
```

Pemeriksaan kualitas:

```bash
npm run lint          # ESLint
npm run typecheck     # TypeScript strict
npm run format:check  # Prettier
npm run test:coverage # tes unit & integrasi (Vitest)
npm run build         # build produksi
npm run test:e2e      # smoke test Electron (Playwright)
```

Membangun installer Windows (NSIS x64, hasil di folder `dist/`):

```bash
npm run package:win
```

Dokumen teknis:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — arsitektur dan batas proses
- [docs/SECURITY.md](docs/SECURITY.md) — model keamanan
- [docs/PRIVACY.md](docs/PRIVACY.md) — data yang disimpan dan yang tidak
- [docs/RELEASING.md](docs/RELEASING.md) — proses rilis dan penandatanganan
- [CHANGELOG.md](CHANGELOG.md) — riwayat perubahan per versi

Stack: Electron 45, TypeScript strict, React, Tailwind CSS, Zustand,
better-sqlite3, zod, electron-updater, dan electron-builder. CI berjalan di
`windows-latest` untuk setiap push, dan rilis diterbitkan dari tag versi.

## Status proyek

Muse Deck Pro aktif dikembangkan dan dipakai sehari-hari oleh pembuatnya.
Beberapa hal yang perlu diketahui:

- Installer belum ditandatangani sertifikat code-signing (lihat catatan
  SmartScreen di atas).
- Lisensi proyek belum dipilih; sampai ada keputusan, hak cipta tetap pada
  pemilik proyek dan penggunaan ulang kode sumber belum diizinkan secara
  eksplisit.
- Aplikasi ini adalah proyek komunitas dan **tidak berafiliasi dengan
  Meta**. Muse adalah produk Meta; gunakan aplikasi ini hanya untuk akun
  Anda sendiri dan sesuai ketentuan layanan Muse.
