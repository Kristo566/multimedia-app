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

-- ---------------------------------------------------------------------
-- Form ketersediaan petugas (sama dengan migrasi_ketersediaan.sql)
-- ---------------------------------------------------------------------
-- Token link pribadi. Tabel terpisah karena `petugas` terbaca publik.
create table if not exists link_petugas (
  petugas_id uuid primary key references petugas(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);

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

alter table link_petugas enable row level security;
alter table isian_form   enable row level security;
alter table ketersediaan enable row level security;

drop policy if exists "link_petugas: admin" on link_petugas;
create policy "link_petugas: admin" on link_petugas for all using (is_admin()) with check (is_admin());
drop policy if exists "isian_form: admin" on isian_form;
create policy "isian_form: admin" on isian_form for all using (is_admin()) with check (is_admin());
drop policy if exists "ketersediaan: admin" on ketersediaan;
create policy "ketersediaan: admin" on ketersediaan for all using (is_admin()) with check (is_admin());

-- Pengunjung tanpa login hanya bisa lewat dua fungsi ini, dan harus memegang token.
-- Mengembalikan null bila token tidak berlaku atau petugas nonaktif.
create or replace function form_baca(p_token uuid, p_bulan text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid; v_nama text;
begin
  select p.id, p.nama into v_id, v_nama
    from link_petugas l join petugas p on p.id = l.petugas_id
   where l.token = p_token and p.aktif;
  if v_id is null then return null; end if;
  if p_bulan is null or p_bulan !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_bulan < to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM') then
    raise exception 'bulan tidak berlaku';
  end if;

  return jsonb_build_object(
    'nama', v_nama,
    'catatan', (select catatan from isian_form where petugas_id = v_id and bulan = p_bulan),
    'diisi_pada', (select diisi_pada from isian_form where petugas_id = v_id and bulan = p_bulan),
    'tidak_bisa', coalesce((select jsonb_agg(jsonb_build_object('tanggal', tanggal, 'jam', jam, 'status', status))
        from ketersediaan where petugas_id = v_id and to_char(tanggal, 'YYYY-MM') = p_bulan), '[]'::jsonb),
    'hari', coalesce((select jsonb_agg(jsonb_build_object(
        'tanggal', h.tanggal, 'judul', h.judul,
        'sesi', (select jsonb_agg(jsonb_build_object('nama', s.nama, 'jam', s.jam)) from sesi s where s.hari_id = h.id)
      ) order by h.tanggal)
      from hari h
     where to_char(h.tanggal, 'YYYY-MM') = p_bulan and exists (select 1 from sesi s where s.hari_id = h.id)), '[]'::jsonb)
  );
end $$;

-- Mengganti seluruh isian petugas untuk satu bulan (atomik).
create or replace function form_simpan(p_token uuid, p_bulan text, p_tidak_bisa jsonb, p_catatan text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select p.id into v_id
    from link_petugas l join petugas p on p.id = l.petugas_id
   where l.token = p_token and p.aktif;
  if v_id is null then raise exception 'link tidak berlaku'; end if;
  if p_bulan is null or p_bulan !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_bulan < to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM') then
    raise exception 'bulan tidak berlaku';
  end if;
  if jsonb_typeof(p_tidak_bisa) is distinct from 'array' or jsonb_array_length(p_tidak_bisa) > 200 then
    raise exception 'isian tidak valid';
  end if;

  delete from ketersediaan where petugas_id = v_id and to_char(tanggal, 'YYYY-MM') = p_bulan;
  insert into ketersediaan (petugas_id, tanggal, jam, status)
  select distinct on ((x->>'tanggal')::date, left(coalesce(x->>'jam', ''), 10))
         v_id, (x->>'tanggal')::date, left(coalesce(x->>'jam', ''), 10),
         case when x->>'status' = 'ragu' then 'ragu' else 'tidak' end
    from jsonb_array_elements(p_tidak_bisa) x
   where to_char((x->>'tanggal')::date, 'YYYY-MM') = p_bulan;

  insert into isian_form (petugas_id, bulan, catatan, diisi_pada)
  values (v_id, p_bulan, nullif(left(trim(coalesce(p_catatan, '')), 500), ''), now())
  on conflict (petugas_id, bulan) do update set catatan = excluded.catatan, diisi_pada = excluded.diisi_pada;
end $$;

revoke all on function form_baca(uuid, text) from public;
revoke all on function form_simpan(uuid, text, jsonb, text) from public;
grant execute on function form_baca(uuid, text) to anon, authenticated;
grant execute on function form_simpan(uuid, text, jsonb, text) to anon, authenticated;

-- Data tambahan petugas (sama dengan migrasi_data_petugas.sql)
-- Tabel terpisah karena `petugas` terbaca publik.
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
