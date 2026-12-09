# PRD: Lanjutan Gap Full Auto dan Chromium Background

## Status
Draft lanjutan setelah `PRD — Sisa Gap Full Auto AutoPost Bot.md`.

## Tujuan
Menyelesaikan pekerjaan yang tertunda tanpa mengubah perilaku engine automasi yang sudah stabil. Browser Chromium harus berjalan di background dan tidak merebut fokus dari aplikasi lain.

## Latar Belakang
Implementasi saat ini sudah mencakup posting full-auto, ledger, recovery konservatif, validasi payload, SafeStorage warning, monitor run, fixture lokasi, dan coverage gate.

Pekerjaan tersisa:

1. Memecah `automation.js` berdasarkan tanggung jawab.
2. Menambah test lifecycle runner untuk crash sebelum dan sesudah klik publish.
3. Menghilangkan gangguan Chromium yang otomatis muncul atau mengambil fokus.

## Ruang Lingkup

### GAP-N1: Pisahkan tanggung jawab AutomationService

Buat modul internal berikut tanpa memutus API publik `AutomationService`:

- `browser-session.js`: browser, context, page, login, session state.
- `listing-form.js`: foto, judul, harga, SKU, label, brand, kategori, kondisi, deskripsi.
- `publisher.js`: delivery, klik publish, bukti publish, pemeriksaan listing.
- `run-controller.js`: plan, retry, pause, stop, resume, ledger, summary.
- `location-selector.js`: tetap menjadi modul ranking dan verifikasi lokasi.
- `selectors.js`: satu registry selector dan teks Marketplace.

**Acceptance criteria:**

- `AutomationService` tetap dapat dipakai oleh `desktop/main.js` tanpa perubahan API IPC.
- `automation.js` menjadi facade atau coordinator tipis.
- Tidak ada selector Marketplace penting yang tetap inline tanpa alasan tertulis.
- Test lama tetap lulus.
- Setiap modul baru memiliki test untuk perilaku yang dipindahkan.
- Refactor tidak mengubah urutan posting, retry, pause, stop, resume, atau status ledger.

### GAP-N2: Test lifecycle runner dan crash boundary

Tambahkan fake page dan fake ledger untuk menguji lifecycle tanpa membuka browser nyata.

**Skenario wajib:**

- Crash sebelum klik publish: item aman dilanjutkan.
- Crash saat atau setelah klik publish: item menjadi `UNCONFIRMED` dengan `CRASH_DURING_PUBLISH`.
- Item berisiko tidak masuk resume otomatis.
- Listing `found` menjadi `PUBLISHED` tanpa retry.
- Listing `absent` dapat retry maksimal satu kali.
- Listing `unknown` tidak retry.
- Tiga kegagalan UI beruntun menyimpan `UI_CHANGED` dan menghentikan continuation yang tidak aman.
- Summary memenuhi:

  `PUBLISHED + SKIPPED + FAILED + UNCONFIRMED = total rencana`

**Acceptance criteria:**

- Test gagal jika item setelah klik publish diposting ulang otomatis.
- Test memeriksa status akhir, error code, attempt count, dan urutan item.
- Test berjalan dalam `npm test` dan tidak bergantung pada browser atau jaringan.

### GAP-N3: Pertahankan Chromium visible tanpa merebut fokus saat automasi

Chromium tetap terbuka dan visible agar pengguna dapat memantau proses. Perbaikan hanya menargetkan perilaku yang mengalihkan fokus setiap kali script mengisi field atau berinteraksi dengan form.

**Perilaku wajib:**

- Chromium tetap memakai `headless: false`.
- Membuka Chromium boleh menampilkan jendelanya sekali saat sesi dimulai.
- Setelah sesi dimulai, pengisian field, scrolling, klik, navigasi, dan publish tidak boleh memanggil aksi yang membawa Chromium ke depan.
- Jangan memanggil `window.focus()`, `bringToFront`, `BrowserWindow.focus()`, atau mekanisme setara selama loop automasi.
- Jangan mengubah fokus atau posisi jendela aplikasi lain.
- Playwright tetap boleh mengirim aksi ke page visible tanpa menjadikan Chromium active window.
- Login manual, checkpoint, dan captcha tetap terlihat di Chromium serta dilaporkan ke UI aplikasi.
- Sediakan pengaturan `Tampilkan Chromium saat sesi dimulai` dengan default aktif.
- Pengguna tetap dapat memilih Chromium secara manual jika perlu.
- Menutup Chromium atau browser context tetap menghentikan run dengan status error yang jelas.

**Acceptance criteria:**

- Saat field diisi berulang kali, fokus keyboard pengguna tidak berpindah ke Chromium setiap kali interaksi.
- Tidak ada pemanggilan API yang memaksa Chromium ke depan dari `humanMouseMove`, `humanType`, `humanScrollTo`, `fillWhenReady`, atau loop posting.
- Chromium tetap visible dan engine tetap berjalan normal.
- Test atau pemeriksaan kode membuktikan fokus tidak dipaksa selama pengisian form.
- Dokumentasi menjelaskan bahwa Chromium visible, tetapi tidak otomatis mengambil fokus setelah sesi dimulai.

## Di luar Ruang Lingkup

- Anti-detection atau penyamaran aktivitas browser.
- Multi-akun.
- Scraping lokasi baru.
- Perubahan strategi prioritas lokasi.
- Web app atau mobile app.
- Menyembunyikan login, checkpoint, atau captcha.
- Perubahan perilaku posting yang sudah berjalan baik.

## Keamanan dan Privasi

- Jangan menulis token atau cookie ke log.
- Jangan membuat salinan sesi plaintext.
- Jangan menjalankan browser dengan izin tambahan yang tidak diperlukan.
- Jangan mengontrol jendela aplikasi lain.
- Kegagalan background mode harus menghasilkan status yang dapat dipahami pengguna.

## Rencana Implementasi

1. Bekukan perilaku saat ini dengan test lifecycle runner.
2. Tambahkan opsi `showBrowser` dengan default `false`.
3. Ubah pembuatan browser/context agar tidak merebut fokus.
4. Tambahkan event status browser background dan fallback aman.
5. Pecah `automation.js` secara bertahap, satu tanggung jawab per commit.
6. Jalankan test penuh dan coverage gate.
7. Jalankan pemeriksaan manual: mulai run saat fokus berada di aplikasi lain, pause, resume, checkpoint, dan close browser.
8. Perbarui README dan changelog.

## Pembagian Commit

1. `test: cover runner crash boundaries`
2. `feat: keep chromium in background by default`
3. `refactor: split automation service responsibilities`
4. `docs: document background browser mode`

## Verifikasi

- `npm test`
- `npm run coverage`
- `npm run lint`
- `git diff --check`
- Pemeriksaan manual fokus window pada Windows dan Linux bila tersedia.

## Definition of Done

- Semua acceptance criteria GAP-N1 sampai GAP-N3 terpenuhi.
- Chromium default tidak merebut fokus.
- Mode visible tetap dapat dipilih pengguna.
- Crash sebelum dan sesudah publish memiliki perilaku berbeda dan aman.
- Tidak ada retry buta setelah klik publish.
- API `AutomationService` tetap kompatibel.
- Test, coverage, lint, dan CI lulus.
- README dan changelog menjelaskan mode background serta batasannya.
