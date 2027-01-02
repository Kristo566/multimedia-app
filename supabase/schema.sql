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
-- Ketersediaan petugas (sama dengan migration_availability.sql)
-- ---------------------------------------------------------------------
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

-- Data tambahan petugas (sama dengan migration_volunteer_data.sql)
-- Tabel terpisah karena `petugas` terbaca publik.
create table if not exists data_petugas (
  petugas_id uuid primary key references petugas(id) on delete cascade,
  nama_lengkap text,
  wa text check (wa ~ '^\d{9,15}$')
);
-- Level senioritas dan catatan admin (sama dengan migration_volunteer_level.sql)
alter table data_petugas add column if not exists level text;
alter table data_petugas add column if not exists catatan text;

alter table data_petugas enable row level security;
drop policy if exists "data_petugas: admin" on data_petugas;
create policy "data_petugas: admin" on data_petugas for all using (is_admin()) with check (is_admin());

-- Login petugas untuk form ketersediaan (sama dengan migration_volunteer_login.sql)
-- Link per petugas sudah tidak dipakai (menghapus juga token lama).
drop table if exists link_petugas;

-- Bulan yang formnya sudah dibuka admin. Tanpa baris di sini, petugas belum bisa mengisi.
create table if not exists form_buka (
  bulan text primary key check (bulan ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  dibuka_pada timestamptz not null default now()
);
alter table form_buka enable row level security;
drop policy if exists "form_buka: publik baca" on form_buka;
create policy "form_buka: publik baca" on form_buka for select using (true);
drop policy if exists "form_buka: admin" on form_buka;
create policy "form_buka: admin" on form_buka for all using (is_admin()) with check (is_admin());

-- Sesi login petugas dan hitungan salah sandi. Tanpa policy: hanya fungsi di bawah yang bisa menyentuhnya.
create table if not exists sesi_petugas (
  token uuid primary key default gen_random_uuid(),
  petugas_id uuid not null references petugas(id) on delete cascade,
  berakhir timestamptz not null default now() + interval '7 days'
);
create table if not exists gagal_masuk (
  petugas_id uuid primary key references petugas(id) on delete cascade,
  salah int not null default 0,
  kunci_ke int not null default 0,
  terkunci_sampai timestamptz
);
alter table sesi_petugas enable row level security;
alter table gagal_masuk  enable row level security;

-- Sandi = 4 digit terakhir nomor WhatsApp. Tidak memakai raise, supaya hitungan salah tetap tersimpan.
-- Terkunci setelah 5x salah: 15 menit, lalu 1 jam, 4 jam, 16 jam, paling lama 24 jam.
create or replace function form_masuk(p_petugas uuid, p_sandi text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_wa text; g gagal_masuk; v_token uuid;
begin
  select d.wa into v_wa
    from petugas p left join data_petugas d on d.petugas_id = p.id
   where p.id = p_petugas;
  if not found then return jsonb_build_object('pesan', 'Nama tidak ditemukan.'); end if;
  if v_wa is null then
    return jsonb_build_object('pesan', 'Nomor WhatsApp kamu belum terdaftar. Hubungi pengurus.');
  end if;

  insert into gagal_masuk (petugas_id) values (p_petugas) on conflict do nothing;
  -- for update: percobaan bersamaan antre, tidak bisa melewati batas
  select * into g from gagal_masuk where petugas_id = p_petugas for update;
  if g.terkunci_sampai > now() then
    return jsonb_build_object('pesan', format('Terlalu banyak salah. Coba lagi dalam %s menit.',
      ceil(extract(epoch from g.terkunci_sampai - now()) / 60)));
  end if;

  if p_sandi is distinct from right(v_wa, 4) then
    if g.salah >= 4 then
      update gagal_masuk set salah = 0, kunci_ke = g.kunci_ke + 1,
             terkunci_sampai = now() + least(interval '15 minutes' * power(4, least(g.kunci_ke, 4)), interval '24 hours')
       where petugas_id = p_petugas;
      return jsonb_build_object('pesan', 'Terlalu banyak salah. Akun dikunci sementara.');
    end if;
    update gagal_masuk set salah = g.salah + 1 where petugas_id = p_petugas;
    return jsonb_build_object('pesan', format('Password salah. Sisa %s percobaan.', 4 - g.salah));
  end if;

  delete from gagal_masuk where petugas_id = p_petugas;
  delete from sesi_petugas where berakhir < now();
  insert into sesi_petugas (petugas_id) values (p_petugas) returning token into v_token;
  return jsonb_build_object('sesi', v_token);
end $$;

create or replace function form_keluar(p_sesi uuid) returns void
language sql security definer set search_path = public as $$
  delete from sesi_petugas where token = p_sesi
$$;

-- Nama parameter berubah dari versi link, jadi harus di-drop dulu
drop function if exists form_baca(uuid, text);
drop function if exists form_simpan(uuid, text, jsonb, text);

-- Mengembalikan null bila sesi tidak berlaku atau petugas nonaktif.
create or replace function form_baca(p_sesi uuid, p_bulan text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid; v_nama text;
begin
  select p.id, p.nama into v_id, v_nama
    from sesi_petugas s join petugas p on p.id = s.petugas_id
   where s.token = p_sesi and s.berakhir > now() and p.aktif;
  if v_id is null then return null; end if;
  if not exists (select 1 from form_buka where bulan = p_bulan)
     or p_bulan < to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM') then
    return jsonb_build_object('buka', false);
  end if;

  return jsonb_build_object(
    'buka', true,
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
create or replace function form_simpan(p_sesi uuid, p_bulan text, p_tidak_bisa jsonb, p_catatan text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select p.id into v_id
    from sesi_petugas s join petugas p on p.id = s.petugas_id
   where s.token = p_sesi and s.berakhir > now() and p.aktif;
  if v_id is null then raise exception 'sesi berakhir'; end if;
  if p_bulan is null or p_bulan !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_bulan < to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM') then
    raise exception 'bulan tidak berlaku';
  end if;
  if not exists (select 1 from form_buka where bulan = p_bulan) then
    raise exception 'form belum dibuka';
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

revoke all on function form_masuk(uuid, text) from public;
grant execute on function form_masuk(uuid, text) to anon, authenticated;
revoke all on function form_keluar(uuid) from public;
grant execute on function form_keluar(uuid) to anon, authenticated;

-- Petugas melihat dan mengubah datanya sendiri. Nama panggilan dan bidang tetap urusan admin.
-- Petugas nonaktif tetap bisa masuk, supaya bisa mengaktifkan dirinya lagi.
create or replace function profil_baca(p_sesi uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nama', p.nama, 'aktif', p.aktif, 'nama_lengkap', d.nama_lengkap, 'wa', d.wa)
    from sesi_petugas s
    join petugas p on p.id = s.petugas_id
    left join data_petugas d on d.petugas_id = p.id
   where s.token = p_sesi and s.berakhir > now()
$$;

create or replace function profil_simpan(p_sesi uuid, p_nama_lengkap text, p_wa text, p_aktif boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_lama text;
begin
  select petugas_id into v_id from sesi_petugas where token = p_sesi and berakhir > now();
  if v_id is null then raise exception 'sesi berakhir'; end if;
  -- Nomor wajib: 4 digit terakhirnya adalah password
  if p_wa is null or p_wa !~ '^628\d{7,11}$' then raise exception 'nomor tidak valid'; end if;

  select wa into v_lama from data_petugas where petugas_id = v_id;
  insert into data_petugas (petugas_id, nama_lengkap, wa)
  values (v_id, nullif(left(trim(coalesce(p_nama_lengkap, '')), 100), ''), p_wa)
  on conflict (petugas_id) do update set nama_lengkap = excluded.nama_lengkap, wa = excluded.wa;
  -- p_aktif diabaikan: status aktif hanya diubah admin
  -- Nomor ganti = password ganti: perangkat lain harus masuk lagi
  if v_lama is distinct from p_wa then
    delete from sesi_petugas where petugas_id = v_id and token <> p_sesi;
  end if;
end $$;

revoke all on function profil_baca(uuid) from public;
grant execute on function profil_baca(uuid) to anon, authenticated;
revoke all on function profil_simpan(uuid, text, text, boolean) from public;
grant execute on function profil_simpan(uuid, text, text, boolean) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Fondasi bot WA (sama dengan migration_bot_foundation.sql)
-- ---------------------------------------------------------------------

-- Satu nomor WA hanya boleh dimiliki satu petugas (bot mengenali orang dari nomornya)
do $$
declare v_ganda text;
begin
  select string_agg(daftar, '; ') into v_ganda from (
    select d.wa || ' dipakai ' || string_agg(p.nama, ', ' order by p.nama) as daftar
      from data_petugas d join petugas p on p.id = d.petugas_id
     where d.wa is not null group by d.wa having count(*) > 1
  ) x;
  if v_ganda is not null then
    raise exception 'Perbaiki nomor WA ganda dulu di halaman Petugas: %', v_ganda;
  end if;
end $$;
create unique index if not exists data_petugas_wa_unik on data_petugas(wa) where wa is not null;

-- ---------------------------------------------------------------------
-- Versi sesi: naik setiap isi sesi berubah, supaya editor yang usang tidak menimpa perubahan lain
-- ---------------------------------------------------------------------
alter table sesi add column if not exists versi int not null default 0;

create or replace function versi_dari_sesi() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.nama, new.jam) is distinct from (old.nama, old.jam) then new.versi := old.versi + 1; end if;
  return new;
end $$;
drop trigger if exists sesi_versi on sesi;
create trigger sesi_versi before update on sesi for each row execute function versi_dari_sesi();

create or replace function versi_dari_penugasan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update sesi set versi = versi + 1 where id = new.sesi_id;
  elsif tg_op = 'DELETE' then
    update sesi set versi = versi + 1 where id = old.sesi_id;
  elsif new is distinct from old then
    update sesi set versi = versi + 1 where id in (old.sesi_id, new.sesi_id);
  end if;
  return null;
end $$;
drop trigger if exists penugasan_versi on penugasan;
create trigger penugasan_versi after insert or update or delete on penugasan
  for each row execute function versi_dari_penugasan();

-- ---------------------------------------------------------------------
-- Simpan sesi dalam satu transaksi. ID penugasan yang sudah ada dipertahankan.
-- p_sesi = null: sesi baru. p_baris: [{ id?, posisi, utama, petugas_id }] sesuai urutan tampil.
-- ---------------------------------------------------------------------
create or replace function simpan_sesi(p_sesi uuid, p_versi int, p_hari uuid, p_nama text, p_jam text, p_baris jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid := p_sesi; v_versi int; v_baris jsonb; v_urutan int; v_pid uuid;
begin
  if not is_admin() then raise exception 'hanya admin'; end if;
  if coalesce(trim(p_nama), '') = '' then raise exception 'nama sesi wajib diisi'; end if;
  if jsonb_typeof(p_baris) is distinct from 'array' then raise exception 'isian tidak valid'; end if;

  if v_id is null then
    insert into sesi (hari_id, nama, jam, urutan)
    values (p_hari, trim(p_nama), p_jam,
            (select coalesce(max(urutan) + 1, 0) from sesi where hari_id = p_hari))
    returning id into v_id;
  else
    select versi into v_versi from sesi where id = v_id for update;
    if not found or v_versi is distinct from p_versi then raise exception 'KONFLIK_VERSI'; end if;
    update sesi set nama = trim(p_nama), jam = p_jam where id = v_id;
    delete from penugasan
     where sesi_id = v_id
       and id not in (select (x->>'id')::uuid from jsonb_array_elements(p_baris) x where x->>'id' is not null);
  end if;

  for v_baris, v_urutan in select value, ordinality - 1 from jsonb_array_elements(p_baris) with ordinality loop
    v_pid := (v_baris->>'id')::uuid;
    if v_pid is not null then
      update penugasan
         set posisi = v_baris->>'posisi', utama = coalesce((v_baris->>'utama')::boolean, false),
             petugas_id = (v_baris->>'petugas_id')::uuid, urutan = v_urutan
       where id = v_pid and sesi_id = v_id;
      if not found then raise exception 'KONFLIK_VERSI'; end if;
    else
      insert into penugasan (sesi_id, posisi, utama, petugas_id, urutan)
      values (v_id, v_baris->>'posisi', coalesce((v_baris->>'utama')::boolean, false),
              (v_baris->>'petugas_id')::uuid, v_urutan);
    end if;
  end loop;
  return v_id;
end $$;
revoke all on function simpan_sesi(uuid, int, uuid, text, text, jsonb) from public, anon;
grant execute on function simpan_sesi(uuid, int, uuid, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Audit log: diisi trigger, hanya bisa dibaca admin
-- ---------------------------------------------------------------------
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  waktu timestamptz not null default now(),
  kanal text not null,               -- 'web' | 'wa' | 'sistem'
  pelaku text,
  aksi text not null,
  tabel text not null,
  baris_id text,
  sebelum jsonb,
  sesudah jsonb
);
alter table audit_log enable row level security;
drop policy if exists "audit_log: admin baca" on audit_log;
create policy "audit_log: admin baca" on audit_log for select using (is_admin());
grant select on audit_log to authenticated, service_role;

create or replace function catat_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lama jsonb; v_baru jsonb;
begin
  if tg_op <> 'INSERT' then v_lama := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_baru := to_jsonb(new); end if;
  -- kenaikan versi saja bukan perubahan yang perlu dicatat
  if tg_op = 'UPDATE' and v_lama - 'versi' = v_baru - 'versi' then return null; end if;
  insert into audit_log (kanal, pelaku, aksi, tabel, baris_id, sebelum, sesudah)
  values (
    coalesce(nullif(current_setting('app.kanal', true), ''), case when auth.uid() is null then 'sistem' else 'web' end),
    coalesce(nullif(current_setting('app.pelaku', true), ''), auth.uid()::text),
    tg_op, tg_table_name,
    coalesce(v_baru->>'id', v_lama->>'id', v_baru->>'bulan', v_lama->>'bulan'),
    v_lama, v_baru
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['sesi', 'penugasan', 'publikasi'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function catat_audit()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Bot WA: log pesan dan fungsi baca (sama dengan migration_wa_bot.sql)
-- ---------------------------------------------------------------------

-- Hanya pesan yang ditujukan ke bot yang dicatat. Obrolan grup lain tidak disimpan.
create table if not exists wa_pesan (
  id bigint generated always as identity primary key,
  message_id text unique,             -- hanya pesan masuk; mencegah diproses dua kali
  arah text not null check (arah in ('masuk', 'keluar')),
  nomor text not null,                -- pengirim (masuk) atau tujuan (keluar)
  jenis text,
  isi text,                           -- isi balasan; isi pesan masuk tidak disimpan
  status text,                        -- 'tiruan' | 'terkirim' | 'gagal'
  dibuat timestamptz not null default now()
);
create index if not exists wa_pesan_laju_idx on wa_pesan(nomor, dibuat) where arah = 'masuk';
alter table wa_pesan enable row level security;
drop policy if exists "wa_pesan: admin baca" on wa_pesan;
create policy "wa_pesan: admin baca" on wa_pesan for select using (is_admin());
grant select on wa_pesan to authenticated;
grant select, insert, update on wa_pesan to service_role;

-- Cari petugas lewat nomor WA, atau lewat nama panggilan (cadangan bila tag tidak terbaca)
create or replace function bot_cari_petugas(p_wa text, p_nama text)
returns table (id uuid, nama text, aktif boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.nama, p.aktif
    from petugas p left join data_petugas d on d.petugas_id = p.id
   where (p_wa is not null and d.wa = p_wa)
      or (p_wa is null and p_nama is not null and lower(p.nama) = lower(trim(p_nama)))
$$;

-- Penugasan pada rentang tanggal, HANYA bulan yang sudah terbit
drop function if exists bot_jadwal(date, date); -- kolom hasil berubah, tidak bisa hanya "replace"
create or replace function bot_jadwal(p_dari date, p_sampai date)
returns table (penugasan_id uuid, tanggal date, jam text, sesi text, posisi text, petugas_id uuid, nama text,
               judul text, sesi_id uuid, urutan int, utama boolean)
language sql stable security definer set search_path = public as $$
  select pg.id, h.tanggal, s.jam, s.nama, pg.posisi, pg.petugas_id, p.nama,
         h.judul, s.id, s.urutan::int, pg.utama
    from hari h
    join publikasi pub on pub.bulan = to_char(h.tanggal, 'YYYY-MM')
    join sesi s on s.hari_id = h.id
    join penugasan pg on pg.sesi_id = s.id
    left join petugas p on p.id = pg.petugas_id
   where h.tanggal between p_dari and p_sampai
   order by h.tanggal, s.jam nulls last, s.urutan, pg.urutan
$$;

revoke all on function bot_cari_petugas(text, text) from public, anon, authenticated;
revoke all on function bot_jadwal(date, date) from public, anon, authenticated;
grant execute on function bot_cari_petugas(text, text) to service_role;
grant execute on function bot_jadwal(date, date) to service_role;
