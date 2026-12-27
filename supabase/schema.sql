-- =====================================================================
-- Jadwal Petugas Multimedia - skema Supabase
-- Jalankan di Supabase Dashboard > SQL Editor
-- =====================================================================


-- Daftar admin (terhubung ke Supabase Auth)
create table if not exists admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admin_users where user_id = auth.uid());
$$;

-- Petugas (multi bidang: Visual, Audio, Monitoring, Camera, Magang)
create table if not exists petugas (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique,
  bidang text[] not null default '{}',
  aktif boolean not null default true,
  catatan text,                       -- constraint umum, mis. "Tidak bisa ibadah minggu jam 6 dan 10"
  created_at timestamptz not null default now()
);

-- Master posisi (Slide, Stream, Audio, ...). bidang kosong = semua petugas boleh
create table if not exists posisi (
  nama text primary key,
  bidang text[] not null default '{}',
  urutan int not null default 0
);

-- Template sesi, mis. LS = Slide, Stream, Audio, Camera, Switcher*, Monitoring, Magang
create table if not exists template_sesi (
  id uuid primary key default gen_random_uuid(),
  nama text not null unique,
  jam text,
  posisi jsonb not null default '[]'   -- [{"posisi":"Slide","utama":false}, ...]
);

-- Satu baris per tanggal
create table if not exists hari (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null unique,
  judul text,                          -- mis. "Adven 2", "Malam Natal"
  catatan text                         -- mis. "Req Tidak Bisa: Ghe, Hizkia"
);

-- Sesi di dalam satu hari (IM 06.00, LS 10.00, ...)
create table if not exists sesi (
  id uuid primary key default gen_random_uuid(),
  hari_id uuid not null references hari(id) on delete cascade,
  nama text not null,
  jam text,                            -- format "HH.MM"
  urutan int not null default 0
);
create index if not exists sesi_hari_idx on sesi(hari_id);

-- Penugasan petugas pada posisi di satu sesi
create table if not exists penugasan (
  id uuid primary key default gen_random_uuid(),
  sesi_id uuid not null references sesi(id) on delete cascade,
  posisi text not null,
  utama boolean not null default false, -- tanda * di Excel
  petugas_id uuid references petugas(id) on delete set null,
  urutan int not null default 0
);
create index if not exists penugasan_sesi_idx on penugasan(sesi_id);
create index if not exists penugasan_petugas_idx on penugasan(petugas_id);

-- Bulan yang sudah diterbitkan ("2027-01"). Bulan tanpa baris di sini = draft, hanya terlihat admin.
create table if not exists publikasi (
  bulan text primary key check (bulan ~ '^\d{4}-\d{2}$')
);

-- ---------------------------------------------------------------------
-- Row Level Security: hanya admin boleh TULIS; jadwal hanya bisa dibaca publik bila bulannya sudah terbit
-- ---------------------------------------------------------------------
alter table admin_users  enable row level security;
alter table petugas      enable row level security;
alter table posisi       enable row level security;
alter table template_sesi enable row level security;
alter table hari         enable row level security;
alter table sesi         enable row level security;
alter table penugasan    enable row level security;
alter table publikasi    enable row level security;

create policy "admin_users: baca baris sendiri" on admin_users
  for select using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['petugas','posisi','template_sesi','publikasi'] loop
    execute format('create policy "%1$s: publik baca" on %1$s for select using (true)', t);
  end loop;
  foreach t in array array['petugas','posisi','template_sesi','publikasi','hari','sesi','penugasan'] loop
    execute format('create policy "%1$s: admin tulis" on %1$s for all using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- sesi & penugasan mengikuti hari: subquery di policy juga terkena RLS tabel yang dibaca
create policy "hari: publik baca" on hari for select
  using (is_admin() or exists (select 1 from publikasi p where p.bulan = to_char(hari.tanggal, 'YYYY-MM')));
create policy "sesi: publik baca" on sesi for select
  using (exists (select 1 from hari h where h.id = sesi.hari_id));
create policy "penugasan: publik baca" on penugasan for select
  using (exists (select 1 from sesi s where s.id = penugasan.sesi_id));

-- ---------------------------------------------------------------------
-- Menjadikan seseorang admin:
-- 1) Buat user di Dashboard > Authentication > Users (email + password)
-- 2) Jalankan:
--    insert into admin_users(user_id)
--    select id from auth.users where email = 'email-admin@contoh.com';
-- ---------------------------------------------------------------------
