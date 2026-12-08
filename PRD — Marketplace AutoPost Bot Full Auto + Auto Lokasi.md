# PRD — Marketplace AutoPost Bot: Full Auto + Auto Lokasi

**Pemilik produk:** Miko  |  **Repo:** micholaseka/botautomationpost  |  **Basis:** branch `main` (v3.0.0)  |  **Status:** Draft 1  |  **Tanggal:** 8 Desember 2026

---

## 1. Ringkasan

Aplikasi desktop (Electron + Playwright) yang mengisi dan menerbitkan listing Facebook Marketplace. Saat ini aplikasi masih **semi-otomatis**: ada langkah manual, konfirmasi publish tidak selalu pasti, dan pemilihan lokasi masih bergantung pada pencocokan teks sederhana (`locationMatches`).

PRD ini menetapkan target berikut:

1. **Full auto.** User hanya mengisi isi listing dan menekan Mulai. Sisanya jalan sendiri.
2. **Auto pilih lokasi** dengan logika prioritas kata: `East Java / Jawa Timur` > `Indonesia` > `kode pos asli` (contoh 60111).
3. **Monitoring langsung di aplikasi.** User tidak perlu melihat jendela browser.
4. **Stabil dan bisa diaudit.** Tidak ada posting dobel, tidak ada "sukses palsu", dan setiap posting punya catatan hasil.

**Keputusan pemilik:** risiko platform/akun sudah diketahui dan diterima. PRD ini **tidak** menyentuh bagian anti-deteksi (stealth, fingerprint, spintax). Bagian itu dibiarkan apa adanya dan di luar scope.

---

## 2. Kondisi sekarang (hasil audit)

| Masalah | Dampak ke goal |
| --- | --- |
| `autoPublish` mengembalikan `true` walau konfirmasi Facebook tidak jelas | "Sukses palsu" dan risiko posting dobel; full auto tidak bisa dipercaya |
| Ada jalur `manual_action_required` / `waitForManualLocationAndPublish` | Bertentangan dengan goal full auto |
| `locationMatches` memakai `includes` dua arah | Bisa salah pilih lokasi; tidak ada logika prioritas |
| Total posting `loops × lokasi` tanpa batas | Satu klik bisa berjalan berjam-jam tanpa kendali |
| `main.js` membuat `LocationDatabase` di level atas | App crash saat start jika file DB hilang |
| `automation.js` 2.601 baris, satu class | Sulit diubah dan sulit dites |
| Test hanya ±150 baris, kebanyakan mock | Perubahan berisiko merusak alur |
| CI jalan di semua push ke semua branch | Boros menit build |
| Branch `release/v1.0.2` dan `v1.0.5` sudah jauh tertinggal | Bingung versi mana yang resmi |

---

## 3. Goals dan Non-goals

### Goals

- **G1.** Batch berjalan dari awal sampai akhir tanpa campur tangan user.
- **G2.** Lokasi dipilih otomatis dan benar, memakai aturan prioritas di Bagian 5.
- **G3.** Semua status terlihat live di aplikasi.
- **G4.** Nol posting dobel akibat retry atau crash.
- **G5.** Kode terpecah per modul dan punya test untuk logika yang penting.

### Non-goals

- Mengubah, menambah, atau memperkuat fitur anti-deteksi.
- Scraping data lokasi dari Facebook (itu urusan proyek `fb-location-scrapper`).
- Fitur multi-akun (lihat Pertanyaan Terbuka).
- Versi web atau mobile.

---

## 4. Pengguna dan alur utama

**Pengguna:** Miko dan operator internal yang tidak teknis.

**Alur ideal (User Story utama):**

1. Buka aplikasi. Sesi login Facebook sudah tersimpan.
2. Isi form: foto, judul, harga, kategori, subkategori, kondisi, deskripsi.
3. Pilih kota target. Daftar lokasi diambil dari database SQLite.
4. Lihat **Pratinjau Run**: "Akan membuat 40 posting, estimasi 18 menit."
5. Tekan **Mulai**.
6. Pantau di tab **Monitor**: progres, status per lokasi, log.
7. Selesai: ringkasan hasil dan tombol **Ekspor CSV**.

Selama langkah 6, user **tidak perlu** mengklik apa pun di browser Playwright.

---

## 5. Fitur utama: Auto Pilih Lokasi

### 5.1 Prinsip (wajib)

1. **Teks yang diketik ke kolom lokasi Facebook = nilai persis dari database SQL.** Tidak diubah, tidak ditambah kata apa pun.
2. **Kata prioritas (`East Java`, `Jawa Timur`, `Indonesia`) hanya dipakai untuk MEMILIH** salah satu saran (suggestion) dari dropdown Facebook. Kata itu tidak pernah diketik, tidak ditambahkan ke input, dan tidak ditampilkan sebagai input di UI.
3. Jika tidak ada saran yang memenuhi syarat, bot **melewati** lokasi itu dan mencatat alasannya. Bot tidak menebak.

### 5.2 Urutan prioritas

Setelah target diketik dan dropdown muncul, setiap saran diberi **tier**:

| Tier | Syarat saran | Keterangan |
| --- | --- | --- |
| **1** | Mengandung `east java` atau `jawa timur` | Prioritas tertinggi |
| **2** | Tidak masuk Tier 1, tapi mengandung `indonesia` | Cadangan pertama |
| **3** | Tidak masuk Tier 1 dan 2, tapi mengandung **kode pos asli** | Cadangan terakhir |

**Kode pos asli** = angka 5 digit yang ada di database sebagai `postal_code` untuk kota target (contoh `60111` untuk Surabaya). Bukan angka 5 digit sembarang.

### 5.3 Algoritma pemilih

```
INPUT  : target (dari SQL: city, value, kind), daftar saran dari Facebook
OUTPUT : saran terpilih ATAU skip(alasan)

1. NORMALISASI teks saran dan kata prioritas:
   huruf kecil, Unicode NFKC, hapus tanda baca berlebih, spasi tunggal.
2. GERBANG RELEVANSI (agar tidak salah kota):
   saran harus cocok dengan target:
   - kind = location     : nama kota/lokasi target ada di teks saran
   - kind = postal_code  : kode pos target ada di teks saran
   Saran yang tidak lolos gerbang dibuang.
3. BERI TIER ke setiap saran yang lolos (Tier 1 / 2 / 3 / tanpa tier).
4. Ambil tier terkecil yang punya anggota.
5. Jika ada beberapa saran di tier itu:
   pilih yang pertama di urutan dropdown (deterministik).
   Catat jumlah kandidat di log.
6. Jika tidak ada saran bertier -> SKIP dengan kode NO_QUALIFIED_SUGGESTION.
7. Klik saran terpilih, lalu VERIFIKASI label lokasi yang tampil di form
   masih lolos langkah 2-3. Jika tidak -> SKIP (LOCATION_VERIFY_FAILED).
```

### 5.4 Contoh perilaku

Target dari SQL: kota **Surabaya**, nilai **60111** (`postal_code`).

| Saran yang muncul di Facebook | Hasil |
| --- | --- |
| `Surabaya, East Java` · `Surabaya, Indonesia` · `60111 Surabaya` | Pilih **`Surabaya, East Java`** (Tier 1) |
| `Surabaya, Indonesia` · `60111 Surabaya` | Pilih **`Surabaya, Indonesia`** (Tier 2) |
| `60111 Surabaya` saja | Pilih **`60111 Surabaya`** (Tier 3) |
| `Surabaya, Jawa Timur` · `Surabaya, East Java` | Pilih yang **pertama** di dropdown (sama-sama Tier 1) |
| `Malang, East Java` saja | **SKIP**: tidak lolos gerbang relevansi |
| Dropdown kosong | **SKIP**: `NO_SUGGESTIONS` |

### 5.5 Konfigurasi

- Daftar kata prioritas disimpan di **file config** (`config/location-priority.json`), bukan hard-code di kode.
- Isi awal: `[["east java","jawa timur"],["indonesia"],["<postal-from-db>"]]`.
- Config bisa diubah tanpa mengubah kode, tapi **UI tidak menyediakan kolom input untuk kata ini**.

### 5.6 Kriteria penerimaan

- **AC-L1.** Test otomatis membuktikan string yang diketik sama persis dengan nilai dari SQL, untuk semua kind.
- **AC-L2.** Tidak ada jalur kode yang menambahkan kata prioritas ke input.
- **AC-L3.** Semua baris tabel Bagian 5.4 lulus sebagai unit test pada fungsi `rankSuggestions()` murni (tanpa browser).
- **AC-L4.** Setiap keputusan dicatat: target, jumlah kandidat, tier terpilih, label akhir, atau alasan skip.
- **AC-L5.** Pada 100 lokasi uji, tidak ada pemilihan kota yang salah.

---

## 6. Fitur: Mode Full Auto

### 6.1 Kebutuhan

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FA-1 | Hapus jalur `manual_action_required`. Gantinya: retry otomatis, lalu skip + laporan | P0 |
| FA-2 | Pratinjau Run sebelum Mulai (jumlah posting, estimasi waktu, ringkasan listing) | P0 |
| FA-3 | Batas total posting per run (default dapat diatur di Pengaturan) | P0 |
| FA-4 | Tombol Jeda, Lanjut, Stop. Stop berhenti dengan aman di antara dua posting | P1 |
| FA-5 | Lanjut otomatis setelah crash atau app ditutup (resume dari ledger) | P1 |
| FA-6 | Foto: tetap 1 foto per posting, hentikan batch jika foto kurang (perilaku saat ini) | P0 |
| FA-7 | Validasi form lebih ketat: harga, jumlah foto, ukuran/ekstensi file | P1 |

### 6.2 Penanganan kegagalan

| Situasi | Aksi otomatis |
| --- | --- |
| Elemen form tidak ketemu | Retry sampai 2 kali, lalu `FAILED` + screenshot |
| Lokasi tidak lolos | `SKIPPED` + alasan (Bagian 5) |
| Logout / checkpoint / captcha terdeteksi | **Jeda seluruh batch**, notifikasi di app. Bot tidak mencoba melewati |
| Konfirmasi publish tidak jelas | Cek halaman "Listing Anda" dulu sebelum retry (lihat 7.2) |
| UI Facebook berubah (banyak selector gagal beruntun) | Hentikan batch, tandai `UI_CHANGED` |

---

## 7. Fitur: Keandalan dan Anti-Dobel

### 7.1 Ledger run (database tulis)

`locations.sqlite` bersifat read-only. Tambahkan database baru **`runs.sqlite`** di folder data pengguna (`userData`).

**Tabel `runs`:** id, mulai, selesai, status, total\_rencana, ringkasan listing (judul, harga, kategori).

**Tabel `run_items`:** id, run\_id, urutan, target\_value, target\_kind, city, status, attempts, tier\_terpilih, label\_lokasi\_akhir, error\_code, pesan, waktu\_mulai, waktu\_selesai.

**Status item:** `QUEUED` → `FILLING` → `LOCATING` → `PUBLISHING` → `PUBLISHED` / `SKIPPED` / `FAILED` / `UNCONFIRMED`.

### 7.2 Aturan konfirmasi publish

- `PUBLISHED` **hanya** jika ada bukti: URL berubah dari `/marketplace/create/item` **atau** teks sukses terbaca.
- Jika tidak ada bukti: status `UNCONFIRMED`. Bot **tidak boleh** mengulang posting sebelum memeriksa daftar listing milik akun (cocokkan judul + waktu).
- Hanya setelah pemeriksaan membuktikan listing tidak ada, item boleh diulang (maksimal 1 kali).
- Log "kemungkinan berhasil" dengan `return true` **dihapus**.

### 7.3 Kriteria penerimaan

- **AC-R1.** Pada simulasi crash di tengah publish, setelah restart tidak ada listing dobel.
- **AC-R2.** Laporan akhir: jumlah PUBLISHED + SKIPPED + FAILED + UNCONFIRMED = total rencana.
- **AC-R3.** Tidak ada `return true` tanpa bukti.

---

## 8. Fitur: Monitor Langsung

### 8.1 Layar Monitor

- **Progress bar:** `selesai / total`, persen, estimasi sisa waktu.
- **Kartu hitungan:** Published · Skipped · Failed · Unconfirmed · Antrean.
- **Tabel per lokasi:** nama lokasi, status, tier yang terpilih, label akhir, waktu, alasan jika gagal.
- **Langkah aktif:** misalnya "Mengisi harga", "Memilih lokasi (Tier 1)", "Menerbitkan".
- **Log hidup** dengan filter level (info/warn/error).
- **Cuplikan layar terakhir** dari browser, untuk pantauan tanpa membuka jendela Chromium.
- **Banner masalah** untuk kejadian yang menjeda batch (logout, checkpoint).
- **Ekspor CSV/JSON** dari `run_items`.

### 8.2 Kriteria penerimaan

- **AC-M1.** UI memperbarui status tiap item kurang dari 1 detik setelah perubahan.
- **AC-M2.** Setelah app ditutup lalu dibuka, riwayat run terakhir tetap bisa dilihat.
- **AC-M3.** Semua string log di UI dirender dengan `textContent` (tetap aman dari XSS).

---

## 9. Pekerjaan teknis (refactor dan perbaikan)

| ID | Pekerjaan | Prioritas |
| --- | --- | --- |
| T-1 | Pecah `automation.js` menjadi modul: `browser-session`, `listing-form`, `location-selector`, `publisher`, `run-controller`, `selectors` | P0 |
| T-2 | Pindahkan data statis (kategori, kondisi) ke file data sendiri | P1 |
| T-3 | Semua selector dan regex teks UI di **satu** file `selectors.js` (ID + EN), dengan komentar tanggal terakhir diuji | P0 |
| T-4 | `main.js`: buka database lokasi lewat `openLocationDatabase()` di dalam `try/catch`, tampilkan dialog error jelas | P0 |
| T-5 | Sesi: jika `safeStorage` tidak tersedia, tampilkan peringatan di UI (bukan diam-diam) | P1 |
| T-6 | IPC: validasi payload di proses main (tipe, panjang, path foto, ekstensi) | P1 |
| T-7 | `setWindowOpenHandler` dan blok navigasi di jendela utama | P2 |
| T-8 | Perbaiki parsing harga (`1,5` tidak boleh jadi `15`) | P1 |
| T-9 | CI: build hanya pada tag `v*` dan `workflow_dispatch`; test jalan di setiap PR | P1 |
| T-10 | `workflow_dispatch`: `publish_release` default `false` | P1 |
| T-11 | Rapikan branch: tandai `release/v1.0.2` dan `v1.0.5` sebagai arsip (tag, lalu hapus branch), hapus `release-setup/` | P2 |
| T-12 | README lengkap: deskripsi, instalasi, cara pakai, struktur modul | P2 |
| T-13 | Rapikan metadata: author, email placeholder, nama file CSV tanpa spasi | P2 |

---

## 10. Strategi pengujian

- **Unit test (tanpa browser):** `rankSuggestions()`, normalisasi teks, `validatePayload`, parsing harga, aturan konfirmasi publish.
- **Fixture:** kumpulan daftar saran dropdown dalam JSON (nyata dan sintetis), agar pemilih lokasi bisa dites berulang.
- **Test integrasi:** runner + ledger dengan "fake page" (resume setelah crash, anti-dobel).
- **Uji manual terjadwal:** satu run kecil (3–5 lokasi) sebelum setiap rilis, pada akun uji.
- Target cakupan: modul `location-selector` dan `run-controller` ≥ 90% baris.

---

## 11. Metrik keberhasilan

| Metrik | Target |
| --- | --- |
| Run selesai tanpa intervensi user | ≥ 95% |
| Posting dobel akibat retry/crash | 0 |
| Lokasi salah kota | 0 dari 100 uji |
| Pelanggaran aturan input (kata prioritas ikut diketik) | 0 (dijaga test) |
| Item `UNCONFIRMED` yang tidak terselesaikan | < 2% |
| Waktu dari Mulai sampai posting pertama | < 60 detik |

---

## 12. Risiko

| Risiko | Tingkat | Mitigasi |
| --- | --- | --- |
| UI Facebook berubah dan selector rusak | Tinggi | Selector terpusat, fixture, deteksi `UI_CHANGED`, hentikan batch |
| Akun dibatasi atau diblokir | Tinggi (diterima pemilik) | Batas total posting, jeda antar posting, jeda otomatis saat checkpoint. **Tidak** ada pekerjaan anti-deteksi di PRD ini |
| Dropdown lokasi Facebook tidak memunculkan saran bertier | Sedang | Skip + alasan jelas, bukan tebakan |
| Data SQL kurang bersih (label ganjil seperti `(( Tambakcemandi )), Indonesia`) | Sedang | Validasi data di `import:locations`, laporan baris bermasalah |
| Refactor besar merusak alur yang sudah jalan | Sedang | Kerjakan bertahap, test dulu baru pindah kode |

---

## 13. Tahapan (urutan kerja)

| Tahap | Isi | Ukuran |
| --- | --- | --- |
| **M0 — Fondasi** | T-4, T-3, T-1 (kerangka modul), T-9, T-10 | M |
| **M1 — Auto Lokasi** | Bagian 5 lengkap: `rankSuggestions`, config, fixture, unit test, integrasi ke form | M |
| **M2 — Runner + Ledger** | `runs.sqlite`, status item, aturan konfirmasi publish, resume, batas total, hapus jalur manual | L |
| **M3 — Monitor** | Layar Monitor, pratinjau run, jeda/lanjut/stop, ekspor | M |
| **M4 — Hardening** | T-5 sampai T-8, T-11 sampai T-13, uji ujung ke ujung | S–M |

Ukuran: S = kecil, M = sedang, L = besar. Urutan penting: **M0 sebelum M1**, dan **M1 sebelum M2**, karena runner bergantung pada pemilih lokasi yang sudah teruji.

---

## 14. Pertanyaan terbuka

1. **Tafsir prioritas.** PRD ini membaca urutan `East Java/Jawa Timur > Indonesia > kode pos asli` sebagai **tier bertingkat** (turun ke tier berikutnya hanya jika tier atas kosong). Apakah benar begitu, atau maksudmu kode pos asli dipakai sebagai pemecah seri di dalam tier yang sama?
2. **Definisi "kode pos asli".** Dianggap = kode pos 5 digit milik kota target di database. Apakah cukup begitu?
3. **Jika tidak ada saran bertier:** skip (default PRD) atau pilih saran pertama yang relevan?
4. **Multi-akun.** Profil memuat banyak akun promosi. Apakah satu aplikasi perlu mengelola banyak sesi login? Jika ya, itu PRD terpisah dan akan mengubah desain `runs.sqlite`.
5. **Platform target.** Windows dan Linux seperti sekarang, atau Windows saja?
6. **Batas default** total posting per run: berapa angkanya?
