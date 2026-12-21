# Keamanan Muse Deck Pro

## Model ancaman singkat

Aplikasi mengelola sesi login Muse yang sah milik pengguna sendiri.
Risiko utama: renderer atau halaman akun yang dikompromikan mencoba mencapai
Node.js/IPC aplikasi, kebocoran data sesi antar akun, update yang dimanipulasi,
dan kehilangan data akun karena file rusak.

## Batas proses

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`,
  `webSecurity: true` pada jendela aplikasi.
- Tanpa tag `<webview>` dan tanpa remote module.
- Preload hanya mengekspos fungsi spesifik bertipe lewat `contextBridge`;
  `ipcRenderer` mentah tidak pernah diteruskan.
- Setiap kanal IPC didefinisikan di `src/shared/ipc-contract.ts` dengan skema
  zod untuk input dan output. Handler memeriksa `event.senderFrame` berasal
  dari renderer aplikasi (`app://renderer` atau origin dev eksplisit) sebelum
  bertindak, dan mengembalikan `Result<T>` bertipe, bukan exception mentah.
- View akun Muse tidak dapat memanggil IPC aplikasi.

## Renderer

- Dimuat dari protokol kustom `app://`, bukan `file://`.
- CSP ketat tanpa `unsafe-inline` untuk script; `object-src 'none'`,
  `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'none'`.
- Navigasi renderer keluar dari aplikasi ditolak; tautan http/https dibuka
  lewat browser sistem.

## Sesi dan izin

- Satu partisi persisten per akun (`persist:acc-<uuid>`), sehingga cookie dan
  storage antar akun terisolasi.
- `setPermissionRequestHandler` dan `setPermissionCheckHandler` dipasang per
  partisi: hanya origin Muse dan hanya `clipboard-sanitized-write` serta
  `notifications`. Media hanya untuk origin Muse dan meminta konfirmasi
  pengguna per akun. Izin lain ditolak.
- Aplikasi tidak menyimpan atau membaca password, tidak melakukan spoofing
  fingerprint, penyamaran browser, rotasi proxy otomatis, atau cara melewati
  batas pemakaian Muse.

## Navigasi view akun

- `will-navigate`, `will-redirect`, dan `setWindowOpenHandler` memakai
  allowlist host di `src/main/security/navigation-policy.ts`: `muse.ai`,
  `auth.muse.ai`, `meta.com`, dan `www.meta.com`, masing-masing dengan
  komentar alasan. Domain SSO perlu diverifikasi ulang saat tes login
  nyata di Windows.
- Skema selain https ditolak di dalam view (http hanya untuk fixture
  loopback saat tes). Tautan http/https di luar allowlist dibuka lewat
  browser sistem, tidak dimuat di view akun.
- Pengecualian: `window.open` https dari halaman Muse (alur
  konektor/OAuth yang menunggu hasil lewat opener) dibuka sebagai
  jendela popup anak dengan partisi sesi akun yang sama,
  `contextIsolation`/`sandbox` aktif, tanpa preload dan tanpa Node.
  Popup hanya boleh navigasi/redirect https, host pelacak dikenal
  tetap diblokir diam-diam, dan popup tidak dapat membuka popup lagi
  (tautan berikutnya dibuka di browser sistem).
- `certificate-error` selalu ditolak dan ditandai sebagai peringatan di
  state view.
- Unduhan disimpan ke folder Downloads dengan nama yang disanitasi dan
  unik; tidak pernah menimpa file dan tidak ada dialog simpan yang dapat
  dibajak halaman.

## Electron Fuses

Diterapkan saat packaging lewat opsi `electronFuses` di
`electron-builder.yml`. electron-builder memasang fuses sebelum
penandatanganan binary, sehingga tidak ada modifikasi binary setelah
ditandatangani dan hash integritas asar yang tertanam tetap cocok:

- Mati: `runAsNode`, `enableNodeCliInspectArguments`,
  `enableNodeOptionsEnvironmentVariable`, `grantFileProtocolExtraPrivileges`,
  `loadBrowserProcessSpecificV8Snapshot`.
- Hidup: `enableCookieEncryption`, `enableEmbeddedAsarIntegrityValidation`,
  `onlyLoadAppFromAsar`.
- `WasmTrapHandlers` tidak diekspos opsi `electronFuses` electron-builder
  26.18.0, jadi fuse itu dibiarkan pada nilai bawaan Electron dan tidak
  diklaim diatur aplikasi.

## Update dan rantai pasok

- Update hanya dari HTTPS GitHub Releases dengan verifikasi
  sha512 dari `latest.yml` oleh electron-updater. File `.bat` tanpa tanda
  tangan dari versi lama tidak dipakai.
- Dependensi dipin dan dikunci dengan `package-lock.json`; `npm audit`
  berjalan di CI dan Dependabot aktif.
- Tidak ada secret di repo. Sertifikat tanda tangan dipasang lewat secret CI
  atau layanan seperti SignPath/Azure Trusted Signing; lihat
  `docs/RELEASING.md`. Tanpa tanda tangan, Windows SmartScreen dapat
  menampilkan peringatan “Windows protected your PC” saat instalasi pertama.

## Data yang gagal dibaca

Database hanya dipindahkan ke file `.corrupt-<timestamp>` bila terbukti
korup (`integrity_check` gagal, `SQLITE_CORRUPT`, atau `SQLITE_NOTADB`)
dan tidak pernah ditimpa. Error lain, termasuk migrasi gagal dan skema
yang lebih baru dari aplikasi, menampilkan dialog error dan aplikasi
keluar tanpa menyentuh file. Sebelum migrasi pending pada database yang
sudah ada, database disalin ke `backups/pre-migrate-<versi>.sqlite3`.
Window state yang korup juga dipindahkan, tidak ditimpa. Setting yang tidak valid
dikembalikan ke nilai bawaan tanpa menimpa baris tersimpan sampai pengguna
mengubah setting secara eksplisit.
