# Panduan bot WA untuk pemula

## Apa itu Edge Function
Satu program kecil yang disimpan di Supabase dan punya alamat web sendiri. Setiap ada yang
memanggil alamat itu (nanti: gateway WA), program berjalan, menjawab, lalu berhenti.
Tidak ada server yang perlu dirawat.

Alurnya: pesan WA -> gateway -> `wa-webhook` -> database -> balasan.

## Isi folder
| File | Gunanya |
| --- | --- |
| `functions/wa-webhook/index.ts` | Pintu masuk. Jarang perlu diubah |
| `functions/_shared/http.js` | Cek token, baca kiriman |
| `functions/_shared/commands.js` | Mengubah teks pesan menjadi perintah |
| `functions/_shared/handler.js` | Aturan dan teks balasan. Paling sering diubah |
| `functions/_shared/db.js` | Baca/tulis database |
| `migration_bot_foundation.sql`, `migration_wa_bot.sql` | Perubahan database |
| `test-data/` | Data palsu dan pengirim pesan tiruan |

Semua perintah di bawah dijalankan dari folder proyek (`jadwal-multimedia`).

## Langkah 1: tes di laptop, tanpa Supabase
    node --test tests/bot.test.js
Semua baris harus `ok`.

## Langkah 2: coba di proyek Supabase UJI (bukan yang asli)
1. Buat proyek baru di supabase.com.
2. SQL Editor: jalankan `supabase/schema.sql`, lalu `supabase/test-data/test_seed.sql`.
3. Salin `supabase/functions/.env.example` menjadi `supabase/functions/.env`.
   Isi `WA_WEBHOOK_TOKEN` (teks acak panjang) dan `WA_URL` (ganti `<ref>` dengan ID proyek uji).
4. Di terminal (`<ref>` = ID proyek uji):

       npx supabase login
       npx supabase secrets set --env-file supabase/functions/.env --project-ref <ref>
       npx supabase functions deploy wa-webhook --project-ref <ref>

5. Kirim pesan tiruan:

       node supabase/test-data/send.mjs "/bantuan"
       node supabase/test-data/send.mjs "/lihatjadwal"
       node supabase/test-data/send.mjs "/tukerjadwal 10-Jan @Andi"

Balasan muncul di terminal dan tercatat di tabel `wa_pesan`. Tidak ada WA yang terkirim.
Maksimal 5 perintah per menit. Bila ada error, lihat Dashboard > Edge Functions > wa-webhook > Logs.

Data uji memakai tanggal 10 Jan 2027. Sesudah tanggal itu lewat, ganti tanggalnya di `test_seed.sql`.

## Langkah 3: proyek asli (sesudah uji lolos)
1. SQL Editor: `migration_bot_foundation.sql`, lalu `migration_wa_bot.sql`.
   Bila ditolak karena nomor WA ganda, perbaiki dulu di halaman Petugas.
2. **Sesudah itu** baru deploy web versi baru. Urutannya penting: web baru butuh `simpan_sesi`.

Fungsi bot belum perlu di-deploy ke proyek asli sebelum gateway ada.

## Yang belum ada
- Sambungan ke gateway WA (menunggu nomor bot dan hasil uji tag).
- Tukar jadwal sungguhan, `/batal`, pengingat Senin. Perintah tukar baru melaporkan siapa yang terdeteksi.
