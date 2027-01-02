-- Data PALSU untuk proyek Supabase khusus uji. JANGAN dijalankan di proyek asli.
do $$
begin
  if (select count(*) from petugas where nama not in ('Budi', 'Andi')) > 0 then
    raise exception 'Database ini sudah berisi petugas lain. Pakai proyek Supabase khusus uji.';
  end if;

  insert into petugas (id, nama, bidang) values
    ('00000000-0000-0000-0000-0000000000b1', 'Budi', '{Audio}'),
    ('00000000-0000-0000-0000-0000000000a1', 'Andi', '{Audio}')
  on conflict do nothing;
  insert into data_petugas (petugas_id, wa) values
    ('00000000-0000-0000-0000-0000000000b1', '628111111111'),
    ('00000000-0000-0000-0000-0000000000a1', '628222222222')
  on conflict do nothing;
  insert into hari (id, tanggal) values ('00000000-0000-0000-0000-00000000000d', '2027-01-10') on conflict do nothing;
  insert into sesi (id, hari_id, nama, jam) values
    ('00000000-0000-0000-0000-00000000005e', '00000000-0000-0000-0000-00000000000d', 'IM', '06.00')
  on conflict do nothing;
  insert into penugasan (id, sesi_id, posisi, petugas_id) values
    ('00000000-0000-0000-0000-00000000009e', '00000000-0000-0000-0000-00000000005e', 'Audio', '00000000-0000-0000-0000-0000000000b1')
  on conflict do nothing;
  insert into publikasi (bulan) values ('2027-01') on conflict do nothing;
end $$;
