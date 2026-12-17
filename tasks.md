# Tasks

Kerjakan berurutan. Tiap tugas: tulis tes gagal → perbaiki → `npm test` dan `npm run lint` lulus → commit.

- [ ] **T0. Cek halaman sukses.** Posting 1 barang secara manual, catat alamat dan teks yang muncul. Simpan sebagai contoh tes.
- [ ] **T1 (R1).** `test/run-lifecycle.test.mjs`: item 1 terbit, login putus. Harapan: `['PUBLISHED','QUEUED']`.
- [ ] **T2 (R2).** Tes: `executeSinglePost` mengembalikan `UNCONFIRMED`. Harapan: dipanggil 1 kali. Lalu hapus jalur posting ulang.
- [ ] **T3 (R3, butuh T0).** `test/publish-verifier.test.mjs`: URL beranda menghasilkan `UNCONFIRMED`; contoh dari T0 menghasilkan `PUBLISHED`.
- [ ] **T4 (R4).** `test/run-ledger.test.mjs`: run `PAUSED` dan `FAILED` dengan antrean bisa ditemukan dan dilanjutkan. Item `PUBLISHED` tidak diulang.
- [ ] **T5 (R5).** Tes: satu-satunya item berstatus `PUBLISHING`, panggil `recoverInterrupted()`. Harapan: `UNCONFIRMED`, dan run tanpa antrean ditutup `COMPLETED`.
- [ ] **T6 (R6).** Tes: isi kolom setelah klik berbeda. Harapan: `skipped`, alasan `LOCATION_VERIFY_FAILED`.
- [ ] **T7 (R7).** Tes: `clampMaxPosts(1000)` menghasilkan `200`. Perbarui tes lama yang memakai batas 1000.
- [ ] **T8. Uji akhir.** Coba run kecil (2 item): jeda, tutup browser, lanjutkan. Cek tidak ada listing dobel.

## Selesai jika
Semua tes lulus dan T8 berhasil.
