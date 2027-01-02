-- =====================================================================
-- Migrasi Tahap 0 (fondasi bot WA): simpan sesi yang aman, versi sesi, audit log, nomor WA unik.
-- Jalankan di Supabase > SQL Editor SEBELUM deploy web versi baru. Aman bila terjalankan dua kali.
-- Web versi lama tetap jalan sesudah migrasi ini.
-- =====================================================================
begin;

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

commit;
