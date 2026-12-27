# Jadwal Petugas Multimedia

Web app (React + Vite + Supabase) untuk jadwal tim multimedia GKI Depok, pengganti jadwal di Excel.
Siapa pun bisa melihat jadwal tanpa login. Admin login untuk tambah, ubah, hapus.

## Setup (sekitar 10 menit)

1. Buat project di https://supabase.com.
2. Supabase > SQL Editor: jalankan isi `supabase/schema.sql`, lalu `supabase/seed.sql` (data awal Desember 2026).
3. Supabase > Authentication > Users > Add user: buat akun admin (email + password).
4. Jadikan akun itu admin di SQL Editor:
   ```sql
   insert into admin_users(user_id) select id from auth.users where email = 'email-admin@contoh.com';
   ```
   Data awal dari `seed.sql` berstatus draft; tekan **Publikasikan** di halaman Jadwal agar terlihat pengunjung.

   Database yang sudah berjalan sebelum ada status terbit: jalankan `supabase/migrasi_publikasi.sql` sekali
   **sebelum** deploy. Bulan yang sudah berisi jadwal otomatis ditandai terbit.
5. Di folder ini:
   ```bash
   cp .env.example .env     # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (Project Settings > API)
   npm install
   npm run dev              # buka http://localhost:5173
   ```

Tips: di Authentication > Providers, matikan "Allow new users to sign up" agar orang lain tidak bisa
membuat akun. Meskipun ada yang mendaftar, mereka tetap tidak bisa menulis data karena bukan admin (RLS).

## Deploy

```bash
npm run build      # hasil di folder dist/
npm run preview    # coba hasil build di lokal
```

Upload `dist/` ke Vercel, Netlify, atau Cloudflare Pages, dengan dua environment variable yang sama seperti di `.env`.
`vercel.json` sudah mengarahkan semua alamat ke `index.html` (di hosting lain, atur rewrite serupa).

## Fitur

### Untuk semua orang

- **Jadwal**: tampilan satu bulan; per tanggal ada judul hari (Adven 2, Malam Natal) dan beberapa sesi.
- **Filter petugas**: pilih nama untuk melihat "jadwal saya" beserta ringkasan tugasnya. Tombol **Salin tautan**
  menghasilkan link yang langsung membuka jadwal petugas itu.
- **Buka/tutup per hari**: tanggal yang sudah lewat tertutup secara bawaan.
- **Peringatan**: posisi belum terisi, dan petugas ganda di jam yang sama pada hari yang sama.
- **Rekap**: jumlah tugas per petugas per bulan (pengganti COUNTIF/Leaderboard di Excel).
- **Petugas**: daftar petugas beserta bidangnya (Visual, Audio, Monitoring, Camera, Magang).

### Khusus admin

- **Draft / Terbit per bulan**: bulan baru berstatus draft dan hanya terlihat admin sampai tombol **Publikasikan**
  ditekan. Penyembunyian dilakukan di database (RLS).
- **Muat ibadah rutin**: menambahkan sesi 06.00, 10.00, dan 18.00 untuk setiap hari Minggu di bulan yang dibuka.
  Sesi yang jamnya sudah ada tidak diubah; petugas dibiarkan kosong.
- **Hari dan sesi**: tambah, ubah, hapus. Sesi bisa dibuat dari template (IM, LS, KOREM, ...) sehingga posisi
  terisi otomatis, lalu bisa ditambah, dihapus, atau diurutkan. Tanda ★ = posisi utama.
- **Pilih petugas**: daftar disaring sesuai bidang posisinya (bisa diabaikan dengan "Tampilkan semua petugas"),
  dilengkapi beban tugas tiap petugas di bulan itu.
- **Catatan per hari** (mis. Req Bisa/Tidak Bisa).
- **Export ke pesan**: draf pesan broadcast WhatsApp untuk satu bulan, bisa diedit sebelum disalin.
- **Export lengkap (Excel)**: jadwal satu bulan beserta catatan hari dan catatan petugas.
- **Petugas**: tambah, ubah, nonaktifkan, hapus.
- **Template Ibadah**: kelola template sesi, daftar posisi, dan bidang yang boleh mengisi tiap posisi.
  Satu template boleh punya beberapa jam bawaan (mis. 06.00 dan 18.00).

> Catatan hari dan catatan petugas hanya disembunyikan di tampilan; datanya tetap bisa dibaca lewat API Supabase.
> Jangan menulis hal yang bersifat pribadi di sana.

## Import bulan lain dari Excel

Butuh Python 3 dengan `openpyxl` (`pip install openpyxl`). Argumen: file Excel, nama sheet, file SQL hasil.

```bash
python3 -I scripts/make_seed.py "Jadwal Petugas Multimedia.xlsx" 01_2027 supabase/seed_01_2027.sql
```

Jalankan hasilnya di SQL Editor **satu kali saja**. Petugas yang sudah ada tidak diduplikasi, dan penugasan
otomatis menautkan petugas berdasarkan nama.

> Jika tanggalnya sudah ada di jadwal, sesi dari Excel tetap ditambahkan ke tanggal itu. Menjalankan file yang
> sama dua kali akan menggandakan sesi.

## Pengembangan

Arsitektur dan konvensi kode dijelaskan di [CLAUDE.md](CLAUDE.md).
