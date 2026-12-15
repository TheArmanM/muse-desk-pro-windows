# Privasi Muse Deck Pro

## Yang disimpan di perangkat pengguna

- Metadata akun: nama, peran, ikon, warna, grup, dan urutan.
- Setting aplikasi, termasuk nama tampilan yang diisi pengguna sendiri.
- Sesi login Chromium per akun di partisi `persist:acc-<uuid>` (cookie dan
  storage situs Muse), dikelola Chromium dan dienkripsi cookie-nya lewat
  Electron Fuses.
- Sampel pemakaian berupa angka dan status, serta riwayat hariannya
  (retensi 90 hari).
- Log aplikasi lokal dengan rotasi ukuran, dan cadangan database harian lokal.

Semua data di atas berada di folder `userData` aplikasi pada komputer
pengguna. Tidak ada server cloud milik aplikasi ini.

## Yang tidak disimpan

- Password. Login selalu terjadi di halaman resmi Muse di dalam sesi akun.
- Isi percakapan. Probe pemakaian hanya menghasilkan angka dan status; teks
  halaman tidak pernah keluar dari view akun.
- Telemetri. Laporan crash hanya opt-in dan belum diaktifkan.
- IP publik secara bawaan. Lookup IP publik bersifat opsional, default mati,
  dijalankan di main process, dan IP dimasker sebelum ditampilkan.

## Tujuan jaringan

Tujuan jaringan aplikasi adalah host Muse (`https://muse.ai` beserta
domain SSO yang benar-benar dibutuhkan untuk login), server update rilis
(GitHub Releases), dan — hanya bila pengguna mengaktifkannya — layanan
lookup IP publik `api.ipify.org`. Tidak ada panggilan ke pihak ketiga lain.

## Ekspor dan diagnostik

Ekspor metadata akun hanya berisi metadata, tanpa cookie atau sesi.
Ekspor diagnostik dibersihkan dari data pribadi sebelum dibagikan.
