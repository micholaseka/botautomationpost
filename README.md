# botautomationpost

## 7. Setup dan penggunaan

Jalankan dari root project.

### Instalasi

```bash
npm install
```

### Import data lokasi

CSV default berada di `AKUN BARU STRATEGI BARU(kota).csv`. Buat database di `data/locations.sqlite`:

```bash
npm run import:locations
```

Untuk memakai file atau lokasi output lain:

```bash
node scripts/import-locations.mjs <path-csv> <path-database>
```

### Menjalankan aplikasi

```bash
npm start
```

### Build

```bash
npm run build
```

Build menyertakan `data/locations.sqlite` sebagai resource aplikasi bernama `locations.sqlite`.

### Test

```bash
npm run test:locations
```

### Troubleshooting

- `Location database tidak ditemukan`: jalankan `npm run import:locations` dari root project. Pastikan `data/locations.sqlite` ada.
- Database tidak berubah: import ulang CSV dengan `npm run import:locations`.
- Build gagal karena resource Chromium belum ada: jalankan `npm run prepare:chromium`, lalu ulangi build.
- Jika memakai path custom, tulis path CSV dan database sebagai argumen pada `scripts/import-locations.mjs`.