-- ============================================================================
-- SIREK - PEMBENAHAN UPLOAD DOKUMEN (403 "new row violates row-level security")
-- Jalankan di: Supabase Dashboard -> SQL Editor -> Run (idempotent, aman diulang).
--
-- Gejala   : Pelamar upload dokumen gagal dengan HTTP 403 setelah file masuk
--            ke Google Drive (metadata tidak tersimpan).
-- Penyebab : Insert metadata tidak menyertakan applicant_id, padahal policy
--            p_docs_insert menuntut with check (applicant_id = auth.uid()).
-- Efek     : Memberi nilai default auth.uid() pada kolom applicant_id sehingga
--            insert dari pelamar yang login selalu memenuhi policy RLS.
--            Tidak mengubah data lama, tidak melonggarkan keamanan (RLS tetap).
-- ============================================================================

alter table public.applicant_documents
  alter column applicant_id set default auth.uid();
