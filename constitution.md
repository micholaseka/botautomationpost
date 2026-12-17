# Constitution: botautomationpost

Aturan dasar yang tidak boleh dilanggar saat mengerjakan perbaikan ini.

1. **Jangan sampai dobel posting.** Kalau ragu sudah terbit atau belum, statusnya `UNCONFIRMED` dan manusia yang cek.
2. **Jujur soal status.** `PUBLISHED` hanya kalau ada bukti yang jelas.
3. **Antrean tidak boleh hilang.** Item yang belum selesai harus tetap bisa dilanjutkan setelah gagal atau aplikasi mati.
4. **Tes dulu (TDD).** Tulis tes yang gagal, perbaiki kode, pastikan lulus. Satu tugas, satu commit.
5. **Perubahan kecil.** Tidak ada refactor di luar tugas, tidak ada dependensi baru.
6. **Tidak menambah penyamaran otomatisasi.** Tidak mengakali checkpoint atau captcha. Kalau muncul, bot berhenti dan menunggu pengguna.
7. **Data lama aman.** `runs.sqlite` versi 3.0.1 tetap bisa dibuka.
