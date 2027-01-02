-- =====================================================================
-- Migrasi Tahap 1 (bot WA, baca saja): log pesan dan fungsi baca untuk bot.
-- Jalankan SESUDAH migration_bot_foundation.sql. Aman bila terjalankan dua kali.
-- =====================================================================
begin;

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

commit;
