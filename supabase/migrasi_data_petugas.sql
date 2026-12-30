-- Data tambahan petugas: nama lengkap, nomor WhatsApp, masa cuti, tanggal lahir.
-- Tabel terpisah dan hanya bisa dibaca admin, karena `petugas` terbaca publik.
-- Aman dijalankan ulang.

create table if not exists data_petugas (
  petugas_id uuid primary key references petugas(id) on delete cascade,
  nama_lengkap text,
  wa text check (wa ~ '^\d{9,15}$'),
  cuti_mulai date,
  cuti_sampai date,
  check ((cuti_mulai is null) = (cuti_sampai is null)),
  check (cuti_sampai >= cuti_mulai)
);

alter table data_petugas add column if not exists tanggal_lahir date;

alter table data_petugas enable row level security;
drop policy if exists "data_petugas: admin" on data_petugas;
create policy "data_petugas: admin" on data_petugas for all using (is_admin()) with check (is_admin());
