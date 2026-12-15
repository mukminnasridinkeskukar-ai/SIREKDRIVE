-- ============================================================================
-- SIREK - PERBAIKAN DARURAT: "permission denied for table profiles" (42501)
-- Jalankan di: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Aman dijalankan ulang (idempotent), TIDAK mengubah data maupun struktur.
--
-- Gejala  : Login gagal untuk SEMUA akun dengan pesan
--           "permission denied for table profiles".
-- Penyebab : Hak akses (GRANT) PostgREST pada objek schema public hilang,
--           sehingga setiap query tabel ditolak walau RLS/policy benar.
--           Supabase Auth sendiri normal (login/password terverifikasi).
-- Efek     : Hanya memulihkan GRANT standar Supabase. RLS tetap aktif
--           sehingga anon tetap tidak bisa melihat data apa pun.
-- ============================================================================

-- 1) Role aplikasi harus bisa "memakai" schema public
grant usage on schema public to anon, authenticated, service_role;

-- 2) Kembalikan GRANT standar Supabase pada SEMUA tabel & sequence yang ada
grant all on all tables    in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

-- 3) Kembalikan hak eksekusi SEMUA fungsi & prosedur/RPC ke authenticated & service_role
grant execute on all functions  in schema public to authenticated, service_role;
grant execute on all procedures in schema public to authenticated, service_role;

-- 4) Hardening anon (seperti desain semula): anon tidak mengeksekusi RPC.
--    Semua panggilan RPC di aplikasi SIREK hanya dilakukan SETELAH login.
revoke execute on all functions  in schema public from anon;
revoke execute on all procedures in schema public from anon;

-- 5) Agar tabel/fungsi yang dibuat DI MASA DEPAN tidak kehilangan hak lagi.
--    Catatan: ALTER DEFAULT PRIVILEGES hanya mengenal TABLES, SEQUENCES,
--    FUNCTIONS dan ROUTINES (ROUTINES mencakup fungsi + prosedur).
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
alter default privileges in schema public grant execute on routines to authenticated, service_role;

-- ============================================================================
-- VERIFIKASI (opsional): jalankan di query baru setelah script di atas sukses.
-- Harus muncul BANYAK baris (profiles, formations, announcements, dst.).
-- ============================================================================
-- select grantee, table_name, privilege_type
-- from information_schema.table_privileges
-- where table_schema = 'public' and grantee in ('anon','authenticated')
-- order by table_name, grantee;
