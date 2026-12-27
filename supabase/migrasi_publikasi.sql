-- =====================================================================
-- Migrasi: status Draft / Terbit per bulan (untuk database yang sudah ada).
-- Jalankan sekali di Supabase > SQL Editor. Aman bila terjalankan dua kali.
-- =====================================================================
begin;

-- Hanya saat pertama kali: bulan yang sudah berisi jadwal dianggap terbit supaya tidak mendadak hilang.
-- (Dijalankan ulang tidak menerbitkan draft.)
do $$
begin
  if to_regclass('public.publikasi') is null then
    create table public.publikasi (
      bulan text primary key check (bulan ~ '^\d{4}-\d{2}$')
    );
    insert into public.publikasi select distinct to_char(tanggal, 'YYYY-MM') from public.hari;
  end if;
end $$;

alter table publikasi enable row level security;
drop policy if exists "publikasi: publik baca" on publikasi;
create policy "publikasi: publik baca" on publikasi for select using (true);
drop policy if exists "publikasi: admin tulis" on publikasi;
create policy "publikasi: admin tulis" on publikasi for all using (is_admin()) with check (is_admin());

drop policy if exists "hari: publik baca" on hari;
create policy "hari: publik baca" on hari for select
  using (is_admin() or exists (select 1 from publikasi p where p.bulan = to_char(hari.tanggal, 'YYYY-MM')));
drop policy if exists "sesi: publik baca" on sesi;
create policy "sesi: publik baca" on sesi for select
  using (exists (select 1 from hari h where h.id = sesi.hari_id));
drop policy if exists "penugasan: publik baca" on penugasan;
create policy "penugasan: publik baca" on penugasan for select
  using (exists (select 1 from sesi s where s.id = penugasan.sesi_id));

commit;
