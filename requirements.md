# Requirements

## Latar belakang
Audit alur kerja versi 3.0.1 (branch `main`) menemukan risiko posting dobel, sukses palsu, dan antrean yang hilang.

## Tujuan
Run panjang bisa dijeda, gagal, atau mati tanpa membuat listing dobel atau kehilangan antrean.

## Pengguna
Penjual laptop dan HP bekas yang memasukkan data listing lalu memantau dari aplikasi.

## Kebutuhan dan kriteria lulus

| ID | Prioritas | Kebutuhan | Lulus jika |
| --- | --- | --- | --- |
| R1 | Kritis | Item yang sudah selesai tidak berubah status | Login putus setelah item 1 terbit: item 1 tetap `PUBLISHED`, item 2 `QUEUED` |
| R2 | Kritis | Tidak ada posting ulang otomatis setelah tombol Terbitkan diklik | Hasil `UNCONFIRMED`: tombol Terbitkan hanya diklik 1 kali untuk item itu |
| R3 | Tinggi | Bukti terbit harus jelas | Terlempar ke beranda menghasilkan `UNCONFIRMED` |
| R4 | Tinggi | Run gagal bisa dilanjutkan | Setelah browser ditutup atau 3 gagal beruntun, sisa `QUEUED` bisa dilanjutkan |
| R5 | Sedang | Pemulihan setelah aplikasi mati | `PUBLISHING` yang tertinggal menjadi `UNCONFIRMED` saat aplikasi dibuka |
| R6 | Sedang | Lokasi dicek dari isi kolom setelah diklik | Isi kolom beda dari saran yang dipilih: item `SKIPPED` |
| R7 | Sedang | Batas posting konsisten | Maksimal 200 di layar, pengaturan, dan proses utama |

## Di luar cakupan
Fitur anti-deteksi, multi-akun, tampilan baru, dan tombol ubah status manual.

## Konsekuensi yang diterima
R2 membuat bot sedikit kurang otomatis: item yang meragukan harus kamu cek sendiri.

## Perlu dipastikan
Alamat halaman yang muncul setelah publish berhasil di Facebook. Lihat T0.
