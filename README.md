# Marketplace AutoPost Bot

Aplikasi desktop (Electron) untuk membantu menyiapkan dan memposting listing di Facebook Marketplace. Versi saat ini adalah **v3.0.3**.

Aplikasi berjalan di desktop, membuka browser Chromium terpisah untuk sesi Facebook, dan menyediakan data lokasi Indonesia (kota, provinsi, kode pos) dari database SQLite lokal.

## Kebutuhan

- **Node.js 22 atau lebih baru** (wajib, karena aplikasi memakai modul bawaan `node:sqlite`).
- npm (ikut terpasang bersama Node.js).
- Windows 10/11 atau Linux x64 untuk build installer. macOS tidak termasuk target build saat ini.

> **Catatan `node:sqlite`:** Node.js akan menampilkan peringatan `ExperimentalWarning: SQLite is an experimental feature` saat aplikasi atau test dijalankan. Peringatan ini **normal dan tidak perlu diperbaiki**. Aplikasi tetap berjalan.

## Instalasi

Jalankan dari root project:

```bash
npm ci
```

Gunakan `npm install` bila `package-lock.json` sedang diubah.

## Data lokasi

Database lokasi dibaca dari `data/locations.sqlite`. File ini sudah ada di repository dan dapat diedit langsung dari aplikasi melalui kartu **Database Lokasi** (tambah, edit, hapus kota dan lokasi/kode pos). Pada aplikasi terpaket, database disalin ke folder data pengguna saat pertama kali dijalankan agar perubahan pengguna tersimpan.

Saat bot ragu memilih lokasi lalu Anda memilih lokasinya secara manual di jendela Chromium, label yang Anda pilih disimpan otomatis ke kolom `verified_label` pada baris lokasi tersebut. Pada posting berikutnya bot memakai label terverifikasi itu lebih dulu sehingga tidak mengulang alarm verifikasi untuk lokasi yang sama. Label verifikasi juga terlihat dan bisa diedit atau dihapus di kartu **Database Lokasi**.

Dari kartu **Database Lokasi** Anda juga bisa mengekspor database ke CSV, XLSX, atau SQLite (`.db`), lalu mengimpornya kembali. Saat impor, pilih **Gabung** untuk menambah data ke database yang ada atau **Ganti Semua** untuk mengganti seluruh isi database lokasi. Format CSV lama (kolom kota berpasangan) tetap bisa diimpor.

Database juga bisa dibuat ulang dari CSV (perintah ini menimpa perubahan manual pada database).

CSV default: `AKUN BARU STRATEGI BARU(kota).csv`.

```bash
npm run import:locations
```

Perintah tersebut membuat/menimpor ulang `data/locations.sqlite`.

Untuk memakai CSV atau database lain:

```bash
node scripts/import-locations.mjs <path-csv> <path-database>
```

Saat aplikasi dipaketkan, database disalin sebagai resource `locations.sqlite` (lihat `build.extraResources` di `package.json`).

## Menjalankan aplikasi

```bash
npm start
```

Perintah ini menjalankan `electron .` dengan entry point `desktop/main.js`.

Alur singkat:

1. Aplikasi membuka jendela utama.
2. Login Facebook dilakukan lewat browser sesi yang dikelola aplikasi.
3. Pilih kota/kode pos dari data lokasi.
4. Isi data listing, lalu jalankan proses dari antarmuka.

## Test

```bash
npm test
```

Menjalankan seluruh test Node.js di folder `test/` (unit test lokasi, ledger run, verifikasi publish, parsing harga, dan service automation).

Hanya test lokasi:

```bash
npm run test:locations
```

Coverage gate:

```bash
npm run coverage
```

Gate mewajibkan minimal 90% line coverage untuk `location-selector.js` dan `run-ledger.js`. `run-controller.js` berisi orkestrasi Playwright; jalur keamanannya diuji oleh `test/run-lifecycle.test.mjs` tanpa browser nyata, sehingga line coverage-nya tidak digate 90% (pengecualian tertulis).

## Build

```bash
npm run build
```

`build` menjalankan `npm run import:locations` lalu `electron-builder --publish never`.

Installer khusus platform:

```bash
npm run dist:win     # NSIS + portable x64 (.exe)
npm run dist:linux   # .deb + .rpm x64
```

Kedua perintah `dist:*` menjalankan `prepare:chromium` lebih dulu untuk menyiapkan Chromium yang dibundel.

Bila folder Chromium belum tersedia:

```bash
npm run prepare:chromium
```

## Struktur modul

```text
desktop/
  main.js                  Proses utama Electron: window, IPC, path database, service
  preload.cjs              Bridge aman (contextBridge) antara renderer dan main
  renderer/
    index.html             Antarmuka aplikasi
    app.js                 Logika UI dan pemanggilan IPC
    styles.css             Gaya antarmuka
  services/
    automation.js          Facade publik AutomationService (kompatibel dengan main.js)
    browser-session.js     Browser, context, page, login, sesi, dan penutupan aman
    listing-form.js        Foto, judul, harga, SKU, label, brand, kategori, kondisi, deskripsi
    location-selector.js   Ranking dan verifikasi lokasi (murni, tanpa browser)
    listing-utils.js       Parsing harga, spintax, batas posting, estimasi run
    marketplace-fields.js  Loader bersama kategori dan kondisi Marketplace
    publisher.js           Delivery, klik publish, bukti publish, cek listing
    run-controller.js      Plan, retry, pause, stop, resume, ledger, summary
    location-db.js         Akses baca database lokasi (node:sqlite)
    publish-verifier.js    Aturan bukti publish (PUBLISHED vs UNCONFIRMED)
    run-ledger.js          Ledger run di runs.sqlite (userData)
    selectors.js           Registry selector dan teks UI Facebook
scripts/
  import-locations.mjs     Import CSV lokasi ke SQLite
  prepare-chromium.mjs     Unduh/siapkan Chromium untuk dibundel
test/
  automation.test.mjs      Test service automation
  run-lifecycle.test.mjs   Test crash boundary, listing check, retry, summary
  service-modules.test.mjs Test pemisahan modul dan kebijakan fokus Chromium
  location-db.test.mjs     Test database lokasi
  location-selector.test.mjs
  listing-utils.test.mjs
  publish-verifier.test.mjs
  run-ledger.test.mjs
config/
  location-priority.json   Kata prioritas pemilih lokasi (Tier 1/2/3)
  marketplace-fields.json   Sumber kategori, subkategori, dan kondisi
```

## CI / Release

Workflow `.github/workflows/release.yml` berjalan pada:

- `pull_request` — hanya job `test`.
- push ke branch `main` — test, build Windows/Linux, lalu otomatis membuat GitHub Release dengan tag dari versi `package.json` (saat ini `v3.0.3`).
- push tag `v*` — test, build Windows/Linux, lalu publish release untuk tag tersebut.
- `workflow_dispatch` — test dan build; publish release dengan tag dari versi `package.json` secara default (`publish_release` default `true`).

Build installer tidak berjalan pada push ke branch selain `main`.

## Mode full auto

Mulai versi ini, alur posting berjalan penuh otomatis setelah tombol **Mulai Posting Otomatis** ditekan:

- Lokasi diketik persis dari nilai database SQL.
- Kata prioritas (`East Java`/`Jawa Timur`, `Indonesia`, lalu kode pos) hanya dipakai untuk memilih saran Facebook.
- Saran yang tidak lolos gerbang relevansi dilewati dan dicatat, bukan ditebak.
- Publish hanya dianggap `PUBLISHED` bila ada bukti URL berubah atau teks sukses. Selain itu dicatat `UNCONFIRMED`.
- Hasil setiap item dicatat ke `runs.sqlite` di direktori `userData` aplikasi; run yang terputus bisa dilanjutkan.
- Panel Monitor menampilkan hitungan status, tabel per lokasi, log, tangkapan layar terakhir, dan ekspor CSV/JSON.

Daftar kata prioritas lokasi dapat diubah di `config/location-priority.json` tanpa mengubah kode. UI tidak menyediakan input untuk kata prioritas tersebut.

## Chromium visible dan fokus jendela

Chromium selalu berjalan dengan `headless: false` agar login manual, checkpoint, dan captcha tetap terlihat. Pengaturan **Tampilkan Chromium saat sesi dimulai** aktif secara default.

- Saat sesi dimulai, Chromium boleh tampil dan mengambil fokus satu kali.
- Setelah sesi berjalan, pengisian field, scroll, klik, navigasi, dan publish tidak memanggil `window.focus()`, `bringToFront`, atau `BrowserWindow.focus()`.
- Tab formulir dipakai ulang. Bot tidak membuka tab baru di tengah batch karena tab baru dapat membawa Chromium ke depan.
- Jika pengaturan dimatikan, Chromium tetap visible tetapi jendelanya dimulai minimized. Mode ini bukan headless.
- Pengguna tetap dapat memilih jendela Chromium secara manual.
- Menutup Chromium atau tab kerja menghentikan run dengan status `FAILED` dan kode `BROWSER_CLOSED`. Jika publish sudah diklik, item aktif dicatat `UNCONFIRMED` dengan `CRASH_DURING_PUBLISH`.

Status item penting:

- `PUBLISHED` — bukti publish standar atau listing ditemukan di halaman listing akun.
- `SKIPPED` — lokasi tidak lolos gerbang relevansi/tier.
- `FAILED` — form gagal sebelum publish atau browser ditutup sebelum publish.
- `UNCONFIRMED` — publish sudah diklik tetapi belum ada bukti; jangan ulangi sebelum memeriksa daftar listing.
- `UI_CHANGED` — tiga kegagalan form beruntun; batch dihentikan agar tidak melanjutkan secara tidak aman.

## Troubleshooting

- **`Location database tidak ditemukan`** — jalankan `npm run import:locations` dari root project. Pastikan `data/locations.sqlite` ada.
- **Database tidak berubah setelah CSV diedit** — impor ulang dengan `npm run import:locations`.
- **`ExperimentalWarning: SQLite is an experimental feature`** — peringatan normal dari `node:sqlite`. Abaikan; bukan error.
- **`node:sqlite` tidak ditemukan / sintaks tidak dikenal** — versi Node.js terlalu lama. Pakai Node.js 22 atau lebih baru (`node -v`).
- **Build gagal karena Chromium belum ada** — jalankan `npm run prepare:chromium`, lalu ulangi build.
- **Installer Windows tidak ditemukan di `dist/`** — pastikan `npm run dist:win` selesai tanpa error. Cek juga `CSC_IDENTITY_AUTO_DISCOVERY=false` bila build dijalankan di CI.
- **Path custom CSV/database** — tulis path CSV lalu path database sebagai argumen `scripts/import-locations.mjs`.
- **Login Facebook gagal** — sesi browser disimpan di direktori `userData` aplikasi. Coba login ulang dari aplikasi, dan jangan hapus folder sesi saat aplikasi berjalan.
