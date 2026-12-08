# Marketplace AutoPost Bot

Aplikasi desktop (Electron) untuk membantu menyiapkan dan memposting listing di Facebook Marketplace. Versi saat ini adalah **v3.0.0**.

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

Database lokasi dibaca dari `data/locations.sqlite`. File ini sudah ada di repository, tetapi bisa dibuat ulang dari CSV.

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
    automation.js          Otomasi browser Playwright: sesi, login, alur posting
    location-db.js         Akses baca database lokasi (node:sqlite)
    location-selector.js   Ranking saran lokasi (murni, tanpa browser)
    listing-utils.js       Parsing harga, batas posting, estimasi run
    publish-verifier.js    Aturan bukti publish (PUBLISHED vs UNCONFIRMED)
    run-ledger.js          Ledger run di runs.sqlite (userData)
    selectors.js           Registry selector UI Facebook
scripts/
  import-locations.mjs     Import CSV lokasi ke SQLite
  prepare-chromium.mjs     Unduh/siapkan Chromium untuk dibundel
test/
  automation.test.mjs      Test service automation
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
- push tag `v*` — test, build Windows/Linux, lalu publish release.
- `workflow_dispatch` — test dan build; publish hanya jika input `publish_release` diisi `true` (default `false`).

Build installer tidak berjalan pada push biasa ke branch.

## Mode full auto

Mulai versi ini, alur posting berjalan penuh otomatis setelah tombol **Mulai Posting Otomatis** ditekan:

- Lokasi diketik persis dari nilai database SQL.
- Kata prioritas (`East Java`/`Jawa Timur`, `Indonesia`, lalu kode pos) hanya dipakai untuk memilih saran Facebook.
- Saran yang tidak lolos gerbang relevansi dilewati dan dicatat, bukan ditebak.
- Publish hanya dianggap `PUBLISHED` bila ada bukti URL berubah atau teks sukses. Selain itu dicatat `UNCONFIRMED`.
- Hasil setiap item dicatat ke `runs.sqlite` di direktori `userData` aplikasi; run yang terputus bisa dilanjutkan.
- Panel Monitor menampilkan hitungan status, tabel per lokasi, log, tangkapan layar terakhir, dan ekspor CSV/JSON.

Daftar kata prioritas lokasi dapat diubah di `config/location-priority.json` tanpa mengubah kode. UI tidak menyediakan input untuk kata prioritas tersebut.

## Troubleshooting

- **`Location database tidak ditemukan`** — jalankan `npm run import:locations` dari root project. Pastikan `data/locations.sqlite` ada.
- **Database tidak berubah setelah CSV diedit** — impor ulang dengan `npm run import:locations`.
- **`ExperimentalWarning: SQLite is an experimental feature`** — peringatan normal dari `node:sqlite`. Abaikan; bukan error.
- **`node:sqlite` tidak ditemukan / sintaks tidak dikenal** — versi Node.js terlalu lama. Pakai Node.js 22 atau lebih baru (`node -v`).
- **Build gagal karena Chromium belum ada** — jalankan `npm run prepare:chromium`, lalu ulangi build.
- **Installer Windows tidak ditemukan di `dist/`** — pastikan `npm run dist:win` selesai tanpa error. Cek juga `CSC_IDENTITY_AUTO_DISCOVERY=false` bila build dijalankan di CI.
- **Path custom CSV/database** — tulis path CSV lalu path database sebagai argumen `scripts/import-locations.mjs`.
- **Login Facebook gagal** — sesi browser disimpan di direktori `userData` aplikasi. Coba login ulang dari aplikasi, dan jangan hapus folder sesi saat aplikasi berjalan.
