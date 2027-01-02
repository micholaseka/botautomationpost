# Changelog

## 3.0.4 — 2027-01-02

- Upload foto menerima gambar AI walau ekstensi tidak sesuai dengan isi file (misalnya `.jpg` berisi PNG/WebP), serta mendukung AVIF dan `.jfif`; MIME dan ekstensi dikirim sesuai isi asli.
- Batas maksimal posting per run dan batas 150 putaran dihapus; semua rencana lokasi × putaran dijalankan.
- Impor database lokasi otomatis menghapus awalan nomor seperti `1.`, `2)`, atau `No. 3.` dari kota, nilai lokasi, provinsi, dan label verifikasi.
- Workflow rilis otomatis menaikkan tag patch (`v*.*.+1`) saat push ke `main`.

## 3.0.3 — 2026-12-28

- Kartu **Database Lokasi** kini mendukung ekspor database lokasi ke CSV, XLSX, dan SQLite (`.db`).
- Impor database lokasi dari CSV, XLSX/XLS, dan SQLite (`.db`) dengan mode **Gabung** atau **Ganti Semua**.
- Format CSV lama dengan kolom kota berpasangan tetap dapat diimpor.
- Data yang diekspor/diimpor mencakup kota, provinsi, nilai lokasi/kode pos, jenis, dan label verifikasi.
- Workflow release otomatis membuat GitHub Release dengan tag `v3.0.3` saat push ke `main`.

## 3.0.2 — 2026-12-17

- Bot mengingat verifikasi lokasi manual yang dipilih pengguna dan menyimpannya ke kolom `verified_label` di database lokasi, lalu memakainya ulang pada posting berikutnya.
- Database lokasi dapat diedit dari panel **Edit DB** (kota, lokasi/kode pos, dan label verifikasi).
- Judul listing dibatasi maksimal 99 karakter.
- Input harga menampilkan pemisah ribuan titik otomatis (misalnya `1.500.000`).
- Kolom Label Marketplace diisi lalu dikonfirmasi dengan tombol Enter agar label tersimpan dan terdeteksi.
- Bagian "Detail selengkapnya" dibuka otomatis; selector label mengarah ke textarea "Label produk" dan tidak lagi menyentuh switch label AI.
- Tampilan aplikasi memakai panel samping: Listing, Edit DB, Monitor Run, dan Log.
- Workflow release otomatis membuat GitHub Release dengan tag `v3.0.2` saat push ke `main`.

## 3.0.1 — 2026-12-09

- `automation.js` dipecah menjadi `browser-session.js`, `listing-form.js`, `publisher.js`, dan `run-controller.js`; `AutomationService` tetap menjadi facade yang kompatibel.
- Selector dan teks Marketplace dipusatkan di `selectors.js`; data kategori/kondisi memakai loader `marketplace-fields.js`.
- Test lifecycle baru mencakup crash sebelum/sesudah publish, listing `found`/`absent`/`unknown`, retry maksimal satu kali, `UI_CHANGED`, dan invariant summary.
- Chromium tetap visible tetapi tidak mengambil fokus setelah sesi dimulai. Pengaturan **Tampilkan Chromium saat sesi dimulai** aktif secara default; jika dimatikan, jendela dimulai minimized (bukan headless).
- Menutup Chromium saat run berjalan menghasilkan status gagal yang jelas (`BROWSER_CLOSED`), dan item setelah klik publish dicatat `UNCONFIRMED` dengan `CRASH_DURING_PUBLISH`.
- Validasi foto sekarang memeriksa path, ekstensi, ukuran, file kosong, dan akses baca.
- Pengaturan batas posting tersimpan di direktori userData.
- SafeStorage yang tidak tersedia memberi peringatan dan tidak menulis sesi plaintext.
- Kategori, subkategori, dan kondisi Marketplace memakai `config/marketplace-fields.json`.
- CI menjalankan test coverage.
