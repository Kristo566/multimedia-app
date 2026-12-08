# Jadwal Petugas Multimedia

Web app (React + Vite + Supabase) pengganti Excel jadwal multimedia.
User hanya melihat jadwal tanpa login. Admin login untuk tambah, ubah, hapus.

## Setup (sekitar 10 menit)

1. Buat project di https://supabase.com.
2. Supabase > SQL Editor: jalankan isi `supabase/schema.sql`, lalu `supabase/seed.sql` (data awal Desember 2026).
3. Supabase > Authentication > Users > Add user: buat akun admin (email + password).
4. Jadikan akun itu admin di SQL Editor:
   ```sql
   insert into admin_users(user_id) select id from auth.users where email = 'email-admin@contoh.com';
   ```
5. Di folder ini:
   ```bash
   cp .env.example .env     # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (Project Settings > API)
   npm install
   npm run dev              # buka http://localhost:5173
   ```
6. Deploy: `npm run build`, lalu upload folder `dist/` ke Vercel, Netlify, atau Cloudflare Pages
   (isi dua environment variable yang sama).

Tips: di Authentication > Providers, matikan "Allow new users to sign up" agar orang lain tidak bisa
membuat akun. Meskipun ada yang mendaftar, mereka tetap tidak bisa menulis data karena bukan admin (RLS).

## Fitur

- **Jadwal**: tampilan satu bulan; per tanggal ada judul hari (Adven 2, Malam Natal), catatan (Req Bisa/Tidak Bisa),
  dan beberapa sesi. Cari nama untuk melihat "jadwal saya".
- **Sesi dari template**: pilih template (IM, LS, KOREM, ...), posisi terisi otomatis, bisa ditambah/dihapus/diurutkan.
  Tanda `*` = posisi utama. Satu template boleh punya beberapa jam bawaan (mis. 06.00 dan 18.00); disimpan di kolom
  `jam` sebagai teks dipisah koma, jadi tidak perlu migrasi database.
- **Petugas multi-bidang** (Visual, Audio, Monitoring, Camera, Magang). Dropdown petugas di jadwal disaring
  sesuai bidang posisinya (bisa diabaikan dengan centang "tampilkan semua petugas").
- **Peringatan**: posisi belum terisi, dan petugas ganda di jam yang sama pada hari yang sama.
- **Rekap**: jumlah tugas per petugas per bulan (pengganti COUNTIF/Leaderboard di Excel).
- **Template & Posisi**: kelola template sesi, daftar posisi, dan bidang yang boleh mengisi tiap posisi.

## Import bulan lain dari Excel

```bash
python3 -I scripts/make_seed.py "Jadwal Petugas Multimedia.xlsx" 01_2027 supabase/seed_01_2027.sql
```
Jalankan hasilnya di SQL Editor satu kali per bulan. Petugas yang sudah ada tidak diduplikasi, dan penugasan
otomatis menautkan petugas berdasarkan nama. Jika tanggal sudah ada, hari itu dilewati.
