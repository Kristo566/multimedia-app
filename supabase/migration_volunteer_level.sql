-- Level senioritas dan catatan admin per petugas.
-- Disimpan di data_petugas (hanya bisa dibaca admin). Jalankan sesudah migration_volunteer_data.sql.
-- Aman dijalankan ulang.

alter table data_petugas add column if not exists level text;
alter table data_petugas add column if not exists catatan text;
