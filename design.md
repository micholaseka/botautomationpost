# Design

Alur utama tetap. Yang berubah hanya penanganan status.

## Status run
`RUNNING` → `COMPLETED` / `CANCELLED` / `FAILED` / `PAUSED` (baru).

- `PAUSED`: browser ditutup, 3 gagal beruntun, butuh login, atau dijeda pengguna.
- `FAILED`: error tak dikenal. Tetap bisa dilanjutkan kalau masih ada antrean.

## Perubahan per kebutuhan

| ID | File | Rancangan |
| --- | --- | --- |
| R1 | `run-controller.js` | Set `this.currentRunItem = null` setelah `finalizeRunItem()` |
| R2 | `run-controller.js`, `publisher.js` | Hapus jalur ulang lewat `lookupListingOnAccount`; `UNCONFIRMED` langsung final |
| R3 | `publish-verifier.js` | `PUBLISHED` hanya dari teks sukses atau path sukses hasil T0 |
| R4 | `run-ledger.js`, `run-controller.js` | `findResumableRun` menerima `RUNNING`, `PAUSED`, `FAILED` yang punya antrean; saat dilanjutkan status kembali `RUNNING` |
| R5 | `run-ledger.js`, `main.js` | Method baru `recoverInterrupted(): number`, dipanggil sekali saat aplikasi mulai |
| R6 | `listing-form.js` | Setelah klik, baca `inputValue()` kolom lokasi dan cocokkan (dinormalisasi) dengan saran |
| R7 | `listing-utils.js`, `main.js`, `app.js`, `index.html` | Konstanta `MAX_POSTS = 200` |

## Kompatibilitas
Kolom status tidak punya batasan di database, jadi `PAUSED` tidak butuh migrasi.

## Risiko
Kalau teks atau path sukses Facebook tidak dikenali, banyak item jadi `UNCONFIRMED`. Itu lebih aman daripada sukses palsu.
