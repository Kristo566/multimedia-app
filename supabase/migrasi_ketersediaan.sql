-- =====================================================================
-- Migrasi: form ketersediaan petugas (link pribadi tanpa login).
-- Jalankan di Supabase > SQL Editor SEBELUM deploy. Aman bila terjalankan dua kali.
-- =====================================================================
begin;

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

commit;
