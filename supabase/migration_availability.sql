-- =====================================================================
-- Migrasi: tabel ketersediaan petugas (login: migration_volunteer_login.sql).
-- Jalankan di Supabase > SQL Editor SEBELUM deploy. Aman bila terjalankan dua kali.
-- =====================================================================
begin;

-- Siapa sudah mengisi form bulan apa
create table if not exists isian_form (
  petugas_id uuid not null references petugas(id) on delete cascade,
  bulan text not null check (bulan ~ '^\d{4}-\d{2}$'),
  catatan text,
  diisi_pada timestamptz not null default now(),
  primary key (petugas_id, bulan)
);

-- Hanya menyimpan yang TIDAK bisa atau RAGU. jam '' = seharian.
create table if not exists ketersediaan (
  petugas_id uuid not null references petugas(id) on delete cascade,
  tanggal date not null,
  jam text not null default '',
  primary key (petugas_id, tanggal, jam)
);
alter table ketersediaan add column if not exists status text not null default 'tidak' check (status in ('tidak', 'ragu'));

alter table isian_form   enable row level security;
alter table ketersediaan enable row level security;

drop policy if exists "isian_form: admin" on isian_form;
create policy "isian_form: admin" on isian_form for all using (is_admin()) with check (is_admin());
drop policy if exists "ketersediaan: admin" on ketersediaan;
create policy "ketersediaan: admin" on ketersediaan for all using (is_admin()) with check (is_admin());

commit;
