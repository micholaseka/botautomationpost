# PRD: Penyelesaian Gap Full Auto AutoPost Bot

## Status

Draft pekerjaan lanjutan setelah MVP full-auto.

## Tujuan

Menyelesaikan gap tersisa agar implementasi memenuhi PRD utama tanpa mengubah ruang lingkup produk.

## Kondisi saat ini

Sudah tersedia:

- Posting full-auto.
- Pemilihan lokasi bertingkat.
- Ledger `runs.sqlite`.
- Monitor run.
- Retry form sampai dua kali.
- Pause, stop, dan resume manual.
- Verifikasi publish berbasis bukti.
- Perlindungan terhadap pengulangan item yang berhenti saat publish.
- 51 test lulus.

Gap ini tetap harus diselesaikan sebelum fitur disebut patuh penuh terhadap PRD utama.

## Ruang lingkup

Dokumen ini mencakup:

1. Keamanan resume dan anti-duplikasi.
2. Kelengkapan pause, resume, dan recovery.
3. Validasi foto dan payload.
4. Konsistensi modul serta data Marketplace.
5. Kelengkapan monitor.
6. Test fixture dan test integrasi.
7. Peringatan SafeStorage.
8. Kebersihan release dan dokumentasi.

## Di luar ruang lingkup

- Anti-detection.
- Scraping lokasi baru.
- Multi-akun.
- Web app atau mobile app.
- Perubahan strategi prioritas lokasi.
- Pengiriman listing tanpa tindakan pengguna.
- Menyembunyikan checkpoint, captcha, atau permintaan login.

## Sasaran penerimaan

- Tidak ada item yang diposting ulang otomatis setelah crash saat publish.
- Item `UNCONFIRMED` tidak diulang tanpa pemeriksaan halaman listing akun.
- Pause berhenti aman di antara dua posting.
- Resume melanjutkan item yang aman dan tidak mengulang item yang berisiko dobel.
- Semua foto lolos validasi ukuran, ekstensi, path, dan keberadaan file.
- Kategori dan kondisi memiliki satu sumber data.
- Selector Marketplace berada di registry terpusat.
- Test mencakup fixture lokasi dan simulasi crash.
- UI memberi peringatan jika sesi tidak dapat disimpan secara terenkripsi.
- Monitor menampilkan status, waktu, alasan gagal, persentase, dan sisa estimasi.
- `npm test` lulus tanpa test yang sengaja melewati perilaku penting.

## Rencana pekerjaan

### GAP-01: Selesaikan alur publish tidak terkonfirmasi

**Masalah:** Pemeriksaan halaman listing sudah mulai tersedia, tetapi belum memiliki test integrasi dan perlindungan lengkap untuk semua jalur error.

**Pekerjaan:**

- Pisahkan hasil pemeriksaan listing menjadi `found`, `absent`, dan `unknown`.
- Pastikan halaman listing memiliki marker valid sebelum hasil `absent` diterima.
- Cocokkan judul listing dan waktu publish bila informasi waktu tersedia.
- Izinkan maksimal satu retry setelah hasil `absent`.
- Jangan retry jika hasil `unknown`.
- Jangan mengubah `UNCONFIRMED` menjadi `PUBLISHED` tanpa bukti halaman listing atau bukti publish standar.
- Simpan alasan pemeriksaan pada ledger.

**Penerimaan:**

- Listing ditemukan: item selesai sebagai `PUBLISHED` tanpa retry.
- Listing tidak ditemukan: item boleh retry satu kali.
- Halaman tidak valid atau gagal dibaca: item tetap `UNCONFIRMED`.
- Test memastikan retry tidak pernah terjadi lebih dari satu kali.

### GAP-02: Perkuat recovery setelah crash

**Masalah:** Recovery harus membedakan item yang aman diulang dari item yang mungkin sudah terkirim.

**Pekerjaan:**

- Tandai item `PUBLISHING` saat startup recovery sebagai `UNCONFIRMED` dengan kode `CRASH_DURING_PUBLISH`.
- Jangan masukkan item tersebut ke rencana posting ulang otomatis.
- Masukkan `QUEUED`, `FILLING`, dan `LOCATING` ke antrean resume jika statusnya aman.
- Pertahankan urutan item asli.
- Tambahkan simulasi crash sebelum dan sesudah klik publish.
- Pastikan run tetap memiliki jumlah item yang konsisten.

**Penerimaan:**

- Crash sebelum publish dapat melanjutkan item yang belum publish.
- Crash saat atau setelah klik publish tidak mengulang item otomatis.
- Summary akhir memenuhi:

  `PUBLISHED + SKIPPED + FAILED + UNCONFIRMED = total rencana`

### GAP-03: Lengkapi pause, resume, dan stop

**Masalah:** Pause sudah memiliki tombol, tetapi recovery dan status UI perlu diuji sebagai satu alur.

**Pekerjaan:**

- Pastikan pause hanya berhenti setelah item aktif selesai.
- Pastikan item berikutnya tetap `QUEUED`.
- Tampilkan status pause di monitor.
- Sediakan tombol resume untuk run yang dijeda.
- Nonaktifkan tombol pause saat tidak ada run aktif.
- Pastikan stop tidak memulai item baru.
- Bedakan status `CANCELLED`, `PAUSED`, dan `FAILED` di UI atau event yang sesuai.

**Penerimaan:**

- Pause tidak memotong form aktif.
- Resume melanjutkan item antrean.
- Stop tidak memproses item setelah permintaan stop diterima.
- Test mencakup pause saat cooldown dan pause setelah item selesai.

### GAP-04: Validasi foto dan payload

**Masalah:** Validasi belum memeriksa ekstensi, ukuran file, dan keberadaan file secara lengkap.

**Pekerjaan:**

- Validasi path foto berupa string non-kosong.
- Validasi file benar-benar ada.
- Validasi ekstensi yang didukung: `.jpg`, `.jpeg`, `.png`, `.webp`.
- Validasi MIME type jika tersedia.
- Tetapkan batas ukuran file melalui konstanta konfigurasi.
- Tolak file kosong atau rusak bila dapat diperiksa tanpa membuka browser.
- Gunakan pesan error bahasa Indonesia yang jelas.
- Terapkan validasi pada renderer dan main process.
- Jangan mengandalkan validasi renderer sebagai batas keamanan.

**Penerimaan:**

- File ekstensi tidak didukung ditolak sebelum batch dimulai.
- File terlalu besar ditolak sebelum batch dimulai.
- Path file hilang ditolak sebelum browser membuka form.
- Test mencakup ekstensi, ukuran, file hilang, dan file valid.

### GAP-05: Persistensi pengaturan max posts

**Masalah:** Batas default `maxPosts` belum tersimpan sebagai pengaturan pengguna.

**Pekerjaan:**

- Tambahkan penyimpanan pengaturan di direktori `userData`.
- Simpan nilai default max posts.
- Clamp nilai ke rentang 1 sampai 1000.
- Muat nilai saat aplikasi dibuka.
- Sediakan kontrol pengaturan sederhana di UI.
- Jangan simpan data sensitif bersama pengaturan biasa.

**Penerimaan:**

- Nilai max posts tetap ada setelah aplikasi ditutup dan dibuka kembali.
- Nilai di bawah 1 menjadi 1.
- Nilai di atas 1000 menjadi 1000.
- Kegagalan membaca pengaturan memakai default aman.

### GAP-06: Peringatan SafeStorage

**Masalah:** Aplikasi saat ini dapat terus berjalan tanpa memberi tahu pengguna saat SafeStorage tidak tersedia.

**Pekerjaan:**

- Deteksi SafeStorage tidak tersedia atau enkripsi gagal.
- Kirim event status keamanan ke renderer.
- Tampilkan peringatan yang menjelaskan bahwa sesi login tidak akan disimpan terenkripsi.
- Jangan menyimpan sesi login dalam bentuk plaintext.
- Beri pengguna pilihan untuk melanjutkan tanpa persistensi sesi atau menutup proses login.
- Catat kegagalan tanpa menulis token atau cookie ke log.

**Penerimaan:**

- SafeStorage tersedia: tidak ada peringatan error.
- SafeStorage tidak tersedia: peringatan terlihat di UI.
- Tidak ada file sesi plaintext yang dibuat.
- Test memastikan data sesi tidak ditulis saat enkripsi tidak tersedia.

### GAP-07: Pecah `automation.js` menjadi modul

**Masalah:** `automation.js` masih terlalu besar dan mencampur beberapa tanggung jawab.

**Target modul:**

- `browser-session.js`: browser, context, page, login, session state.
- `listing-form.js`: pengisian foto, judul, harga, kategori, kondisi, deskripsi.
- `location-selector.js`: ranking dan verifikasi lokasi.
- `publisher.js`: delivery, publish click, evidence, listing check.
- `run-controller.js`: plan, retry, pause, stop, resume, ledger, summary.
- `selectors.js`: semua selector dan teks UI Marketplace.

**Pekerjaan:**

- Pindahkan fungsi berdasarkan tanggung jawab.
- Pertahankan API publik `AutomationService` selama migrasi.
- Hindari perubahan perilaku dalam commit refactor.
- Hapus selector inline setelah registry memiliki nilai setara.
- Tambahkan test setiap modul sebelum menghapus implementasi lama.

**Penerimaan:**

- `automation.js` hanya menjadi facade atau service coordinator.
- Tidak ada selector Marketplace penting yang tersisa inline.
- Tidak ada logika kategori atau kondisi duplikat.
- Test lama tetap lulus.

### GAP-08: Satu sumber data kategori dan kondisi

**Masalah:** Data kategori dan kondisi diduplikasi di service dan renderer.

**Pekerjaan:**

- Buat file data bersama, misalnya `config/marketplace-fields.json`.
- Simpan kode, label Indonesia, label Inggris, alias, dan subkategori.
- Muat data di main/service dan renderer melalui sumber yang aman.
- Hapus definisi duplikat.
- Validasi kategori dan subkategori terhadap data bersama.

**Penerimaan:**

- Menambah kategori membutuhkan perubahan satu file data.
- Service dan renderer menghasilkan pilihan yang sama.
- Kategori invalid ditolak.
- Test mencakup kategori tanpa subkategori.

### GAP-09: Lengkapi selector registry

**Masalah:** Sebagian selector masih tertanam di `automation.js`.

**Pekerjaan:**

- Pindahkan selector foto, judul, harga, SKU, label, brand, kategori, kondisi, deskripsi, tombol, delivery, dan lokasi.
- Pindahkan semua label bahasa Indonesia dan Inggris.
- Tambahkan tanggal verifikasi selector.
- Hapus duplikasi selector dan teks.
- Tambahkan test bahwa fungsi utama memakai registry.

**Penerimaan:**

- Selector Marketplace tidak tersebar di banyak fungsi.
- Registry memiliki fallback bahasa Indonesia dan Inggris.
- Perubahan selector dapat dilakukan dari satu modul.

### GAP-10: Lengkapi monitor run

**Masalah:** Monitor belum menampilkan waktu, alasan gagal, persentase eksplisit, dan sisa estimasi.

**Pekerjaan:**

- Tambahkan kolom waktu mulai dan selesai per item.
- Tambahkan kolom alasan gagal atau pesan status.
- Tampilkan persentase numerik.
- Hitung estimasi sisa waktu dari item selesai dan waktu aktual.
- Tampilkan status `UNCONFIRMED` dengan peringatan jelas.
- Pastikan tabel tetap terbaca pada ukuran jendela kecil.
- Pertahankan penggunaan `textContent` untuk data ledger.

**Penerimaan:**

- Pengguna dapat melihat item aktif, status, waktu, tier, label, dan alasan.
- Persentase berubah saat event `run_update` masuk.
- Sisa estimasi berubah setelah item selesai.
- Data ledger tidak diproses sebagai HTML.

### GAP-11: Tambahkan fixture dan test lokasi

**Masalah:** Test lokasi belum memakai fixture 100 lokasi.

**Pekerjaan:**

- Tambahkan `test/fixtures/location-suggestions.json`.
- Isi fixture dengan 100 lokasi nyata atau sintetis yang mewakili variasi nama.
- Sertakan kota benar, kota mirip, provinsi, kode pos, duplikasi, dan saran tidak relevan.
- Test tidak boleh bergantung pada browser.
- Verifikasi bahwa tidak ada kota salah yang dipilih.
- Tambahkan test exact typing untuk `kind: "location"` dan `kind: "postal_code"`.

**Penerimaan:**

- Fixture memuat minimal 100 saran.
- Semua target fixture memilih kota yang benar atau menghasilkan skip.
- Tidak ada prioritas yang masuk ke teks input.
- Test menangkap perubahan indeks setelah filter saran.

### GAP-12: Test integrasi runner dan ledger

**Masalah:** Test saat ini belum mensimulasikan fake page, crash publish, dan anti-duplikasi secara penuh.

**Pekerjaan:**

- Buat fake page untuk URL, body text, locator, click, dan goto.
- Test alur item dari `QUEUED` sampai status akhir.
- Test crash sebelum publish.
- Test crash setelah publish click.
- Test listing found, absent, dan unknown.
- Test retry maksimal satu kali setelah listing absent.
- Test tiga `FAILED` beruntun menghasilkan `UI_CHANGED`.
- Test summary invariant.
- Tambahkan test `validatePayload` langsung tanpa stub.

**Penerimaan:**

- Test anti-duplikasi gagal jika item publish berisiko dijalankan ulang.
- Test memastikan `UI_CHANGED` tersimpan sebagai error code.
- Test memastikan seluruh item memiliki status akhir atau status yang sengaja menunggu resume.

### GAP-13: Coverage dan quality gate

**Pekerjaan:**

- Tambahkan script coverage untuk module pure dan runner.
- Tetapkan target coverage minimal 90% untuk `location-selector.js` dan `run-controller.js` setelah modul tersedia.
- Jalankan test biasa pada CI.
- Jalankan coverage pada pull request.
- Jangan mengejar coverage dengan test kosong atau assertion lemah.

**Penerimaan:**

- CI gagal jika test gagal.
- CI menampilkan laporan coverage.
- Module target mencapai minimal 90% statement dan branch coverage, atau gap disetujui tertulis.

### GAP-14: Release dan dokumentasi

**Pekerjaan:**

- Dokumentasikan status fitur full-auto dan recovery.
- Dokumentasikan arti `PUBLISHED`, `UNCONFIRMED`, `SKIPPED`, `FAILED`, dan `UI_CHANGED`.
- Dokumentasikan tindakan pengguna saat SafeStorage gagal.
- Perbarui nama file CSV yang masih memakai spasi jika tidak ada kompatibilitas yang harus dijaga.
- Tinjau branch release lama sesuai kebijakan repository.
- Tambahkan changelog untuk perubahan lanjutan.
- Pastikan README tidak mengklaim fitur yang belum tersedia.

**Penerimaan:**

- README selaras dengan perilaku aplikasi.
- Changelog menyebut perubahan yang terlihat pengguna.
- Nama artifact release konsisten dan mudah dipakai di script.

## Urutan implementasi

1. GAP-01 dan GAP-02: anti-duplikasi serta recovery.
2. GAP-12: test integrasi untuk mengunci perilaku aman.
3. GAP-03: pause, resume, dan stop.
4. GAP-04: validasi foto dan payload.
5. GAP-06: peringatan SafeStorage.
6. GAP-10: monitor lengkap.
7. GAP-11 dan GAP-13: fixture serta coverage.
8. GAP-07, GAP-08, dan GAP-09: refactor modul dan sumber data.
9. GAP-05: persistensi pengaturan.
10. GAP-14: dokumentasi dan release hygiene.

## Pembagian commit

Setiap kelompok berikut menjadi commit terpisah:

1. `fix: prevent duplicate publish after crash`
2. `test: cover publish recovery and listing checks`
3. `feat: add safe batch pause and resume`
4. `feat: validate listing photo files`
5. `feat: warn when encrypted session storage is unavailable`
6. `feat: complete run monitor details`
7. `test: add location fixtures and coverage gate`
8. `refactor: split automation service responsibilities`
9. `refactor: centralize marketplace field data`
10. `docs: document remaining full-auto behavior`

## Definition of done

- Semua acceptance criteria pada dokumen ini terpenuhi.
- Semua test lulus.
- Coverage target tercapai.
- Tidak ada selector penting yang masih inline tanpa alasan.
- Tidak ada data kategori dan kondisi yang diduplikasi.
- Tidak ada jalur retry buta setelah publish click.
- Tidak ada sesi login plaintext.
- CI lulus.
- README dan changelog sesuai implementasi.
- Audit akhir tidak menemukan risiko duplikasi posting yang belum ditangani.
