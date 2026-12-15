-- ============================================================================
-- SIREK - MIGRATION UNIT-BASED ACCESS CONTROL & PENYEMPURNAAN HAK AKSES (v3)
-- Jalankan di SQL Editor Supabase (project yang SUDAH berjalan).
-- Additif & idempotent: aman dijalankan ulang, TIDAK menghapus/mengubah data
-- rekrutmen yang sudah ada (pelamar, lamaran, dokumen, nilai, hasil).
-- ============================================================================
-- Isi:
--   A. Tabel user_units (penugasan unit kerja, maksimal 4 unit per akun)
--   B. Helper otorisasi unit (dipakai RLS + RPC) - server-side, tidak percaya frontend
--   C. RPC penugasan unit (khusus Superadmin, teraudit)
--   D. RPC detail peserta untuk penguji/pewawancara (biodata + metadata dokumen)
--   E. Pengetatan RPC bisnis: keputusan tahapan, hasil akhir, CBT, rekap, dashboard
--   F. Pengetatan RPC manajemen akun (role/status/detail hanya sesuai matriks)
--   G. Pembaruan RLS: pembatasan berbasis unit untuk seluruh tabel seleksi
--   H. Pengetatan akses bank soal CBT & audit log + GRANT fungsi baru
-- ============================================================================
-- MATRIKS HAK AKSES yang diberlakukan:
--   superadmin  : akses penuh seluruh unit & modul (menjalankan tugas semua role)
--   team        : hanya unit penugasannya; keputusan HANYA tahap 2 (administrasi);
--                 tidak dapat: bank soal CBT, hasil akhir, publikasi CBT, ubah role,
--                 reset password, atur unit, kelola akun non-pelamar
--   examiner    : hanya unit penugasannya; hanya penilaian skill
--   interviewer : hanya unit penugasannya; hanya penilaian wawancara
--   applicant   : TIDAK berubah (policies miliknya dipertahankan apa adanya)
-- ============================================================================

-- A. TABEL user_units ----------------------------------------------------------
create table if not exists public.user_units (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  unit_name text not null check (length(trim(unit_name)) > 0),
  assigned_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (user_id, unit_name)
);

create index if not exists idx_userunits_user on public.user_units(user_id);
create index if not exists idx_userunits_unit on public.user_units(unit_name);

-- Maksimal 4 unit per akun (diberlakukan di level database, bukan hanya UI)
create or replace function public.guard_user_units_max4()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cnt int;
begin
  if tg_op = 'DELETE' then return old; end if;
  select count(*) into v_cnt from public.user_units
    where user_id = new.user_id and id <> new.id;
  if v_cnt >= 4 then
    raise exception 'Maksimal 4 unit penugasan per akun. Hapus salah satu unit terlebih dahulu.';
  end if;
  return new;
end $$;

drop trigger if exists trg_user_units_max4 on public.user_units;
create trigger trg_user_units_max4
before insert or update on public.user_units
for each row execute function public.guard_user_units_max4();

alter table public.user_units enable row level security;

-- baca: pemilik unit atau admin (team/superadmin); tulis hanya via RPC (tidak ada
-- policy insert/update/delete -> INSERT langsung dari frontend otomatis ditolak RLS)
drop policy if exists p_userunits_select on public.user_units;
create policy p_userunits_select on public.user_units for select to authenticated
  using (user_id = auth.uid() or public.is_team());

grant select on public.user_units to authenticated;
grant all on public.user_units to service_role;

-- B. HELPER OTORISASI UNIT ------------------------------------------------------
-- Daftar unit penugasan pengguna saat ini (dari user_units).
create or replace function public.auth_units()
returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_units text[];
begin
  if auth.uid() is null then return '{}'::text[]; end if;
  select coalesce(array_agg(u.unit_name order by u.unit_name), '{}'::text[])
    into v_units
  from public.user_units u
  where u.user_id = auth.uid();
  return coalesce(v_units, '{}'::text[]);
end $$;

-- Satu unit boleh diakses oleh pengguna saat ini?
-- superadmin: selalu true (tanpa pembatasan unit).
-- team: unit kosong/legacy ('') boleh; unit terisi harus ada di penugasan.
-- examiner/interviewer: wajib unit terisi & ada di penugasan.
-- applicant/roles lain: false.
create or replace function public.can_access_unit(p_unit text)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t;
begin
  v_role := public.app_role();
  if v_role is null then return false; end if;           -- akun nonaktif/suspended
  if v_role = 'superadmin' then return true; end if;
  if v_role not in ('team', 'examiner', 'interviewer') then return false; end if;
  if p_unit is null or btrim(p_unit) = '' then
    return v_role = 'team';
  end if;
  return p_unit = any (public.auth_units());
end $$;

-- Staff (team/examiner/interviewer/superadmin) boleh MELIHAT lamaran ini?
create or replace function public.staff_can_view_application(p_application_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t; v_unit text;
begin
  v_role := public.app_role();
  if v_role not in ('team', 'examiner', 'interviewer', 'superadmin') then return false; end if;
  select f.unit_placement into v_unit
  from public.applications ap
  join public.formations f on f.id = ap.formation_id
  where ap.id = p_application_id;
  if not found then return false; end if;
  return public.can_access_unit(v_unit);
end $$;

-- Hanya team/superadmin, unit sesuai: boleh MENGELOLA lamaran (verifikasi, keputusan).
create or replace function public.staff_can_manage_application(p_application_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t;
begin
  v_role := public.app_role();
  if v_role not in ('team', 'superadmin') then return false; end if;
  return public.staff_can_view_application(p_application_id);
end $$;

-- Staff boleh MELIHAT dokumen milik applicant ini (ada lamaran di unit penugasannya)?
create or replace function public.staff_can_view_applicant(p_applicant_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t;
begin
  v_role := public.app_role();
  if v_role not in ('team', 'examiner', 'interviewer', 'superadmin') then return false; end if;
  if v_role = 'superadmin' then return true; end if;
  return exists (
    select 1
    from public.applications ap
    join public.formations f on f.id = ap.formation_id
    where ap.applicant_id = p_applicant_id
      and public.can_access_unit(f.unit_placement)
  );
end $$;

-- Hanya team/superadmin: boleh MENGELOLA (verifikasi) dokumen applicant ini.
create or replace function public.staff_can_manage_applicant(p_applicant_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t;
begin
  v_role := public.app_role();
  if v_role not in ('team', 'superadmin') then return false; end if;
  if v_role = 'superadmin' then return true; end if;
  return exists (
    select 1
    from public.applications ap
    join public.formations f on f.id = ap.formation_id
    where ap.applicant_id = p_applicant_id
      and public.can_access_unit(f.unit_placement)
  );
end $$;

-- Master unit: daftar unit penempatan unik dari tabel formasi (TIDAK hardcode).
create or replace function public.list_master_units()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x), '[]'::jsonb)
  from (
    select distinct f.unit_placement x
    from public.formations f
    where f.unit_placement is not null and btrim(f.unit_placement) <> ''
  ) t;
$$;

-- C. RPC PENUGASAN UNIT (khusus Superadmin, teraudit) ---------------------------

-- Baca unit penugasan satu akun (diri sendiri atau Superadmin).
create or replace function public.admin_get_user_units(p_user_id uuid)
returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v_units text[];
begin
  if auth.uid() is null then raise exception 'Tidak terautentikasi.'; end if;
  if auth.uid() <> p_user_id and not public.is_superadmin() then
    raise exception 'Hanya Superadmin yang dapat melihat unit penugasan akun lain.';
  end if;
  select coalesce(array_agg(u.unit_name order by u.unit_name), '{}'::text[]) into v_units
  from public.user_units u where u.user_id = p_user_id;
  return coalesce(v_units, '{}'::text[]);
end $$;

-- Tetapkan unit penugasan akun (maksimal 4, wajib dari master unit formasi).
create or replace function public.admin_set_user_units(p_user_id uuid, p_units text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_old text[];
  v_clean text[];
  v_u text;
  v_master jsonb;
  v_bad text;
begin
  if not public.is_superadmin() then
    raise exception 'Pengaturan unit penugasan hanya dapat dilakukan oleh Superadmin.';
  end if;
  select role::text into v_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;
  if v_role = 'applicant' and (p_units is not null and array_length(p_units, 1) > 0) then
    raise exception 'Akun pelamar tidak menggunakan unit penugasan internal.';
  end if;

  -- bersihkan: trim, buang kosong, dedupe
  v_clean := '{}'::text[];
  if p_units is not null then
    foreach v_u in array p_units loop
      v_u := btrim(coalesce(v_u, ''));
      if v_u <> '' and not (v_u = any (v_clean)) then
        if array_length(v_clean, 1) >= 4 then
          raise exception 'Maksimal 4 unit penugasan per akun. Simpan dibatalkan karena terpilih lebih dari 4 unit.';
        end if;
        v_clean := array_append(v_clean, v_u);
      end if;
    end loop;
  end if;

  -- validasi unit harus berasal dari master unit (formations.unit_placement)
  v_master := public.list_master_units();
  foreach v_u in array v_clean loop
    if not exists (select 1 from jsonb_array_elements_text(v_master) m where m = v_u) then
      v_bad := v_u;
      exit;
    end if;
  end loop;
  if v_bad is not null then
    raise exception 'Unit "%" tidak ada di master unit/formasi. Gunakan unit yang terdaftar.', v_bad;
  end if;

  select coalesce(public.admin_get_user_units(p_user_id), '{}'::text[]) into v_old;

  delete from public.user_units where user_id = p_user_id;
  if array_length(v_clean, 1) > 0 then
    insert into public.user_units (user_id, unit_name, assigned_by)
    select p_user_id, u, auth.uid() from unnest(v_clean) as u;
  end if;

  perform public.write_admin_log('set_user_units', p_user_id, 'user_units', p_user_id,
    jsonb_build_object('before', to_jsonb(v_old), 'after', to_jsonb(v_clean),
      'note', 'Unit penugasan akun diubah oleh Superadmin: ' ||
        case when array_length(v_clean,1) is null then '(kosong)' else array_to_string(v_clean, ', ') end));
end $$;

-- D. DETAIL PESERTA UNTUK PENGUJI / PEWAWANCARA ---------------------------------
-- Biodata yang diperlukan pengujian (NIK disamarkan) + metadata dokumen (preview
-- divalidasi Apps Script) + jadwal & penilaian miliknya. Tidak membuka data verifikasi.
create or replace function public.get_assessment_detail(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role_t;
  v_app public.applications;
  v_out jsonb;
begin
  v_role := public.app_role();
  if v_role not in ('examiner', 'interviewer', 'superadmin') then
    raise exception 'Hanya Penguji / Pewawancara / Superadmin yang berwenang.';
  end if;
  if not public.staff_can_view_application(p_application_id) then
    raise exception 'Lamaran ini di luar unit penugasan Anda.';
  end if;

  select * into v_app from public.applications where id = p_application_id;
  if not found then raise exception 'Lamaran tidak ditemukan.'; end if;

  select jsonb_build_object(
    'application', jsonb_build_object(
      'id', ap.id, 'participant_no', ap.participant_no,
      'status', ap.status, 'current_stage', ap.current_stage),
    'formation', (select jsonb_build_object('code', f.code, 'name', f.name,
                   'unit', f.unit_placement, 'profession', f.profession)
                  from public.formations f where f.id = ap.formation_id),
    'profile', (select jsonb_build_object('full_name', p.full_name, 'email', p.email)
                from public.profiles p where p.id = ap.applicant_id),
    'biodata', (select case when b.id is null then null else jsonb_build_object(
                  'nik_masked', overlay(b.nik placing '**********' from 7 for 10),
                  'place_of_birth', b.place_of_birth, 'date_of_birth', b.date_of_birth,
                  'gender', b.gender, 'education_level', b.education_level,
                  'major', b.major, 'institution', b.institution,
                  'profession', b.profession, 'str_number', b.str_number,
                  'work_experience', b.work_experience) end
                from public.applicant_biodata b where b.id = ap.applicant_id),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'doc_type', d.doc_type, 'file_name', d.file_name,
               'mime_type', d.mime_type, 'file_size', d.file_size,
               'drive_file_id', d.drive_file_id,
               'verification_status', d.verification_status)
             order by d.created_at)
      from public.applicant_documents d where d.applicant_id = ap.applicant_id), '[]'::jsonb),
    'skill_test', (select to_jsonb(st) - 'created_by' from public.skill_tests st
                   where st.application_id = ap.id),
    'my_skill_assessment', (select to_jsonb(sa) from public.skill_assessments sa
                            where sa.application_id = ap.id and sa.examiner_id = auth.uid()),
    'interview_schedule', (select to_jsonb(iv) - 'created_by' from public.interview_schedules iv
                           where iv.application_id = ap.id),
    'my_interview_assessment', (select to_jsonb(ia) from public.interview_assessments ia
                                where ia.application_id = ap.id and ia.interviewer_id = auth.uid())
  ) into v_out
  from public.applications ap where ap.id = p_application_id;

  return v_out;
end $$;

-- E. PENGETATAN RPC BISNIS ------------------------------------------------------

-- E.1 detail verifikasi: wajib team/superadmin DENGAN unit sesuai
create or replace function public.get_verification_detail(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  if not public.staff_can_manage_application(p_application_id) then
    raise exception 'Lamaran ini berada di luar unit penugasan Anda.';
  end if;
  select jsonb_build_object(
    'application', (select to_jsonb(ap) from public.applications ap where ap.id = p_application_id),
    'formation', (select to_jsonb(f) from public.formations f
                  where f.id = (select formation_id from public.applications where id = p_application_id)),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p
                where p.id = (select applicant_id from public.applications where id = p_application_id)),
    'biodata', (select to_jsonb(b) from public.applicant_biodata b
                where b.id = (select applicant_id from public.applications where id = p_application_id)),
    'documents', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.created_at)
      from public.applicant_documents d
      where d.applicant_id = (select applicant_id from public.applications where id = p_application_id)),
      '[]'::jsonb),
    'verification', (select to_jsonb(v) from public.administrative_verifications v where v.application_id = p_application_id),
    'stages', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.stage_no)
      from public.selection_stages s where s.application_id = p_application_id), '[]'::jsonb),
    'cbt_result', (select to_jsonb(r) from public.cbt_results r where r.application_id = p_application_id),
    'skill_test', (select to_jsonb(st) from public.skill_tests st where st.application_id = p_application_id),
    'skill_assessments', coalesce((
      select jsonb_agg(to_jsonb(sa) order by sa.created_at)
      from public.skill_assessments sa where sa.application_id = p_application_id), '[]'::jsonb),
    'interview_schedule', (select to_jsonb(iv) from public.interview_schedules iv where iv.application_id = p_application_id),
    'interview_assessments', coalesce((
      select jsonb_agg(to_jsonb(ia) order by ia.created_at)
      from public.interview_assessments ia where ia.application_id = p_application_id), '[]'::jsonb),
    'medical', (select to_jsonb(me) from public.medical_examinations me where me.application_id = p_application_id),
    'final_result', (select to_jsonb(fr) from public.final_results fr where fr.application_id = p_application_id),
    'examiner_assignments', coalesce((
      select jsonb_agg(jsonb_build_object('id', ea.id, 'examiner_id', ea.examiner_id,
                 'examiner_name', ep.full_name))
      from public.examiner_assignments ea join public.profiles ep on ep.id = ea.examiner_id
      where ea.application_id = p_application_id), '[]'::jsonb),
    'interviewer_assignments', coalesce((
      select jsonb_agg(jsonb_build_object('id', ia.id, 'interviewer_id', ia.interviewer_id,
                 'interviewer_name', ip.full_name))
      from public.interviewer_assignments ia join public.profiles ip on ip.id = ia.interviewer_id
      where ia.application_id = p_application_id), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- E.2 keputusan tahapan: superadmin semua tahap; team HANYA tahap 2 + unit sesuai
create or replace function public.decide_stage(
  p_application_id uuid,
  p_stage_no int,
  p_passed boolean,
  p_score numeric default null,
  p_notes text default null,
  p_publish boolean default true
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_app public.applications;
  v_status stage_status_t;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  if p_stage_no not between 2 and 6 then raise exception 'Tahapan tidak valid.'; end if;
  if public.app_role() <> 'superadmin' and p_stage_no <> 2 then
    raise exception 'Tim Rekrutmen hanya berwenang menetapkan kelulusan seleksi administrasi (tahap 2).';
  end if;
  if not public.staff_can_manage_application(p_application_id) then
    raise exception 'Lamaran ini berada di luar unit penugasan Anda.';
  end if;

  select * into v_app from public.applications where id = p_application_id for update;
  if not found then raise exception 'Lamaran tidak ditemukan.'; end if;
  if v_app.status = 'rejected' then raise exception 'Lamaran sudah dinyatakan tidak lolos.'; end if;
  if v_app.current_stage < p_stage_no then
    raise exception 'Tahapan % belum aktif untuk lamaran ini.', p_stage_no;
  end if;

  v_status := case when p_passed then 'passed' else 'failed' end;

  insert into public.selection_stages
    (application_id, stage_no, status, score, notes, result_published, decided_by, decided_at)
  values
    (p_application_id, p_stage_no, v_status, p_score, p_notes, p_publish, auth.uid(), now())
  on conflict (application_id, stage_no) do update set
    status = excluded.status, score = excluded.score, notes = excluded.notes,
    result_published = excluded.result_published, decided_by = excluded.decided_by,
    decided_at = excluded.decided_at, updated_at = now();

  if p_stage_no = 2 then
    insert into public.administrative_verifications (application_id, verifier_id, status, notes, verified_at)
    values (p_application_id, auth.uid(), case when p_passed then 'approved' else 'rejected' end, p_notes, now())
    on conflict (application_id) do update set
      verifier_id = excluded.verifier_id, status = excluded.status,
      notes = excluded.notes, verified_at = excluded.verified_at, updated_at = now();
  end if;

  if p_stage_no = 4 then
    update public.skill_assessments set published = p_publish where application_id = p_application_id;
  end if;
  if p_stage_no = 5 then
    update public.interview_assessments set published = p_publish where application_id = p_application_id;
  end if;

  if p_passed then
    update public.applications
    set current_stage = greatest(current_stage, p_stage_no + 1), status = 'in_progress'
    where id = p_application_id;
  else
    update public.applications
    set status = 'rejected', decided_at = now()
    where id = p_application_id;
  end if;

  insert into public.notifications (user_id, title, body, type, link)
  values (
    v_app.applicant_id,
    case when p_passed then 'Lulus Tahapan ' else 'Tidak Lulus Tahapan ' end || p_stage_no::text,
    case when p_passed
      then 'Selamat! Anda dinyatakan LULUS pada tahapan nomor ' || p_stage_no || '. Pantau jadwal tahapan berikutnya.'
      else 'Mohon maaf, Anda dinyatakan TIDAK LULUS pada tahapan nomor ' || p_stage_no || '.' end,
    case when p_passed then 'success' else 'danger' end,
    '#/hasil-seleksi'
  );

  perform public.write_log('decide_stage', 'applications', p_application_id,
    jsonb_build_object('stage', p_stage_no, 'passed', p_passed, 'score', p_score, 'notes', p_notes));
end $$;

-- E.3 hasil akhir: khusus Superadmin (tim tidak dapat mengubah hasil akhir)
create or replace function public.set_final_result(
  p_application_id uuid,
  p_passed boolean,
  p_placement text default null,
  p_follow_up text default null,
  p_publish boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare v_app public.applications;
begin
  if not public.is_superadmin() then
    raise exception 'Penetapan hasil akhir hanya dapat dilakukan oleh Superadmin.';
  end if;

  select * into v_app from public.applications where id = p_application_id for update;
  if not found then raise exception 'Lamaran tidak ditemukan.'; end if;

  insert into public.final_results
    (application_id, status, placement_unit, follow_up, is_published, published_at, decided_by)
  values
    (p_application_id,
     case when p_passed then 'passed'::final_status_t else 'failed'::final_status_t end,
     p_placement, p_follow_up, p_publish, case when p_publish then now() else null end, auth.uid())
  on conflict (application_id) do update set
    status = excluded.status, placement_unit = excluded.placement_unit,
    follow_up = excluded.follow_up, is_published = excluded.is_published,
    published_at = excluded.published_at, decided_by = excluded.decided_by, updated_at = now();

  update public.applications
  set current_stage = 7, status = 'completed', decided_at = now()
  where id = p_application_id;

  update public.selection_stages
  set status = case when p_passed then 'passed'::stage_status_t else 'failed'::stage_status_t end,
      result_published = p_publish, decided_by = auth.uid(), decided_at = now()
  where application_id = p_application_id and stage_no = 7;

  if p_publish then
    insert into public.notifications (user_id, title, body, type, link)
    values (v_app.applicant_id, 'Pengumuman Hasil Akhir',
      'Hasil akhir seleksi telah ditetapkan. Silakan cek menu Hasil Akhir.', 'info', '#/hasil-akhir');
  end if;

  perform public.write_log('set_final_result', 'applications', p_application_id,
    jsonb_build_object('passed', p_passed, 'placement', p_placement, 'publish', p_publish));
end $$;

-- E.4 publikasi nilai CBT: khusus Superadmin (tim tidak dapat mengubah hasil CBT)
create or replace function public.publish_cbt_result(p_application_id uuid, p_publish boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() then
    raise exception 'Publikasi nilai CBT hanya dapat dilakukan oleh Superadmin.';
  end if;
  update public.cbt_results
  set is_published = p_publish, published_at = case when p_publish then now() else null end
  where application_id = p_application_id;
  perform public.write_log('publish_cbt_result', 'applications', p_application_id,
    jsonb_build_object('publish', p_publish));
end $$;

-- E.5 dashboard tim/superadmin: statistik terbatas unit penugasan (bukan superadmin)
create or replace function public.get_team_dashboard_stats()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_out jsonb;
  v_super boolean := public.is_superadmin();
  v_units text[] := public.auth_units();
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;

  select jsonb_build_object(
    'units', to_jsonb(v_units),
    'is_superadmin', v_super,
    'applicants_total', (select count(*) from public.applications ap
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)),
    'applications_total', (select count(*) from public.applications ap
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)),
    'formations_total', (select count(*) from public.formations f
        where v_super or public.can_access_unit(f.unit_placement)),
    'quota_total', (select coalesce(sum(f.quota), 0) from public.formations f
        where v_super or public.can_access_unit(f.unit_placement)),
    'docs_pending', (select count(*) from public.applicant_documents d
        where d.verification_status = 'unverified'
          and (v_super or public.staff_can_view_applicant(d.applicant_id))),
    'admin_passed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 2 and s.status = 'passed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'admin_failed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 2 and s.status = 'failed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'cbt_participants', (select count(*) from public.cbt_results r
        join public.applications ap on ap.id = r.application_id
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)),
    'cbt_passed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 3 and s.status = 'passed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'cbt_failed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 3 and s.status = 'failed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'skill_participants', (select count(*) from public.skill_assessments sa
        join public.applications ap on ap.id = sa.application_id
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)),
    'skill_passed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 4 and s.status = 'passed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'interview_participants', (select count(*) from public.interview_assessments ia
        join public.applications ap on ap.id = ia.application_id
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)),
    'interview_passed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 5 and s.status = 'passed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'medical_participants', (select count(*) from public.medical_examinations me
        join public.applications ap on ap.id = me.application_id
        join public.formations f on f.id = ap.formation_id
        where me.status in ('passed','failed')
          and (v_super or public.can_access_unit(f.unit_placement))),
    'medical_passed', (select count(*) from public.selection_stages s
        join public.applications ap on ap.id = s.application_id
        join public.formations f on f.id = ap.formation_id
        where s.stage_no = 6 and s.status = 'passed'
          and (v_super or public.can_access_unit(f.unit_placement))),
    'final_passed', (select count(*) from public.final_results fr
        join public.applications ap on ap.id = fr.application_id
        join public.formations f on f.id = ap.formation_id
        where fr.status = 'passed' and (v_super or public.can_access_unit(f.unit_placement))),
    'final_failed', (select count(*) from public.final_results fr
        join public.applications ap on ap.id = fr.application_id
        join public.formations f on f.id = ap.formation_id
        where fr.status = 'failed' and (v_super or public.can_access_unit(f.unit_placement))),
    'per_formation', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'code', f.code, 'name', f.name, 'profession', f.profession,
        'unit', f.unit_placement, 'quota', f.quota, 'applicants', coalesce(c.cnt, 0)
      ) order by f.code)
      from public.formations f
      left join (select formation_id, count(*) cnt from public.applications group by formation_id) c
        on c.formation_id = f.id
      where v_super or public.can_access_unit(f.unit_placement)), '[]'::jsonb),
    'by_profession', coalesce((
      select jsonb_agg(jsonb_build_object('profession', p.profession, 'count', p.cnt) order by p.cnt desc)
      from (
        select f.profession, coalesce(sum(c.cnt), 0) cnt
        from public.formations f
        left join (select formation_id, count(*) cnt from public.applications group by formation_id) c
          on c.formation_id = f.id
        where v_super or public.can_access_unit(f.unit_placement)
        group by f.profession
      ) p), '[]'::jsonb),
    'by_stage', coalesce((
      select jsonb_agg(jsonb_build_object('stage_no', ap.current_stage, 'count', cnt))
      from (
        select ap.current_stage, count(*) cnt
        from public.applications ap
        join public.formations f on f.id = ap.formation_id
        where v_super or public.can_access_unit(f.unit_placement)
        group by ap.current_stage
      ) ap), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- E.6 rekap nilai: dibatasi unit penugasan untuk tim (superadmin seluruh unit)
create or replace function public.get_rekap(p_formation_id uuid default null)
returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'participant_no'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'application_id', ap.id,
      'participant_no', ap.participant_no,
      'applicant_name', pr.full_name,
      'formation_name', f.name,
      'formation_id', ap.formation_id,
      'unit', f.unit_placement,
      'profession', f.profession,
      'status', ap.status,
      'current_stage', ap.current_stage,
      'admin_score', (select s.score from public.selection_stages s where s.application_id = ap.id and s.stage_no = 2),
      'admin_status', (select s.status from public.selection_stages s where s.application_id = ap.id and s.stage_no = 2),
      'cbt_score', (select r.score from public.cbt_results r where r.application_id = ap.id),
      'cbt_status', (select s.status from public.selection_stages s where s.application_id = ap.id and s.stage_no = 3),
      'skill_score', (select round(avg(sa.score),2) from public.skill_assessments sa where sa.application_id = ap.id),
      'skill_status', (select s.status from public.selection_stages s where s.application_id = ap.id and s.stage_no = 4),
      'interview_score', (select round(avg(ia.total),2) from public.interview_assessments ia where ia.application_id = ap.id),
      'interview_status', (select s.status from public.selection_stages s where s.application_id = ap.id and s.stage_no = 5),
      'medical_status', (select s.status from public.selection_stages s where s.application_id = ap.id and s.stage_no = 6),
      'final_status', (select fr.status from public.final_results fr where fr.application_id = ap.id)
    ) x
    from public.applications ap
    join public.profiles pr on pr.id = ap.applicant_id
    left join public.formations f on f.id = ap.formation_id
    where public.is_team()
      and public.can_access_unit(f.unit_placement)
      and (p_formation_id is null or ap.formation_id = p_formation_id)
  ) t;
$$;

-- E.7 penugasan penguji: miliknya + unit sesuai; superadmin melihat semua
create or replace function public.get_examiner_assignments()
returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'scheduled_at'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'assignment_id', ea.id,
      'application_id', ea.application_id,
      'skill_test_id', st.id,
      'participant_no', ap.participant_no,
      'applicant_name', pr.full_name,
      'nik_masked', overlay(b.nik placing '**********' from 7 for 10),
      'formation_name', f.name,
      'formation_unit', f.unit_placement,
      'profession', f.profession,
      'skill_kind', st.skill_kind,
      'title', st.title,
      'scheduled_at', st.scheduled_at,
      'location', st.location,
      'instructions', st.instructions,
      'assessment', (select to_jsonb(sa) from public.skill_assessments sa
                     where sa.skill_test_id = st.id and sa.examiner_id = ea.examiner_id)
    ) x
    from public.examiner_assignments ea
    join public.skill_tests st on st.id = ea.skill_test_id
    join public.applications ap on ap.id = ea.application_id
    join public.profiles pr on pr.id = ap.applicant_id
    left join public.applicant_biodata b on b.id = ap.applicant_id
    left join public.formations f on f.id = ap.formation_id
    where (ea.examiner_id = auth.uid() or public.is_superadmin())
      and (public.is_superadmin() or public.can_access_unit(f.unit_placement))
  ) t;
$$;

-- E.8 penugasan pewawancara: miliknya + unit sesuai; superadmin melihat semua
create or replace function public.get_interviewer_assignments()
returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'scheduled_at'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'assignment_id', ia.id,
      'application_id', ia.application_id,
      'interview_schedule_id', iv.id,
      'participant_no', ap.participant_no,
      'applicant_name', pr.full_name,
      'nik_masked', overlay(b.nik placing '**********' from 7 for 10),
      'formation_name', f.name,
      'formation_unit', f.unit_placement,
      'profession', f.profession,
      'scheduled_at', iv.scheduled_at,
      'location', iv.location,
      'meet_link', iv.meet_link,
      'instructions', iv.instructions,
      'assessment', (select to_jsonb(via) from public.interview_assessments via
                     where via.interview_schedule_id = iv.id and via.interviewer_id = ia.interviewer_id)
    ) x
    from public.interviewer_assignments ia
    join public.interview_schedules iv on iv.id = ia.interview_schedule_id
    join public.applications ap on ap.id = ia.application_id
    join public.profiles pr on pr.id = ap.applicant_id
    left join public.applicant_biodata b on b.id = ap.applicant_id
    left join public.formations f on f.id = ap.formation_id
    where (ia.interviewer_id = auth.uid() or public.is_superadmin())
      and (public.is_superadmin() or public.can_access_unit(f.unit_placement))
  ) t;
$$;

-- E.9 simpan penilaian skill: penguji (unit sesuai) atau Superadmin
create or replace function public.upsert_skill_assessment(
  p_assignment_id uuid, p_score numeric, p_notes text, p_recommendation text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_assign public.examiner_assignments;
  v_unit text;
begin
  if public.app_role() not in ('examiner', 'superadmin') then
    raise exception 'Hanya Penguji / Superadmin yang dapat mengisi penilaian skill.';
  end if;
  select * into v_assign from public.examiner_assignments
  where id = p_assignment_id
    and (examiner_id = auth.uid() or public.is_superadmin());
  if not found then raise exception 'Penugasan tidak ditemukan.'; end if;
  if not public.is_superadmin() then
    select f.unit_placement into v_unit
    from public.applications ap join public.formations f on f.id = ap.formation_id
    where ap.id = v_assign.application_id;
    if not public.can_access_unit(v_unit) then
      raise exception 'Peserta ini berada di luar unit penugasan Anda.';
    end if;
  end if;
  if p_score < 0 or p_score > 100 then raise exception 'Nilai harus 0-100.'; end if;
  if p_recommendation not in ('recommended', 'not_recommended') then
    raise exception 'Rekomendasi tidak valid.';
  end if;

  insert into public.skill_assessments
    (skill_test_id, application_id, examiner_id, score, notes, recommendation, submitted_at)
  values
    (v_assign.skill_test_id, v_assign.application_id, auth.uid(), p_score, p_notes,
     p_recommendation::public.recommendation_t, now())
  on conflict (skill_test_id, examiner_id) do update set
    score = excluded.score, notes = excluded.notes, recommendation = excluded.recommendation,
    submitted_at = now(), updated_at = now();

  perform public.write_log('submit_skill_assessment', 'skill_assessments', v_assign.application_id,
    jsonb_build_object('score', p_score, 'recommendation', p_recommendation));
end $$;

-- E.10 simpan penilaian wawancara: pewawancara (unit sesuai) atau Superadmin
create or replace function public.upsert_interview_assessment(
  p_assignment_id uuid, p_scores jsonb, p_notes text, p_recommendation text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_assign public.interviewer_assignments;
  v_total numeric;
  v_key text;
  v_val numeric;
  v_unit text;
begin
  if public.app_role() not in ('interviewer', 'superadmin') then
    raise exception 'Hanya Pewawancara / Superadmin yang dapat mengisi penilaian wawancara.';
  end if;
  select * into v_assign from public.interviewer_assignments
  where id = p_assignment_id
    and (interviewer_id = auth.uid() or public.is_superadmin());
  if not found then raise exception 'Penugasan tidak ditemukan.'; end if;
  if not public.is_superadmin() then
    select f.unit_placement into v_unit
    from public.applications ap join public.formations f on f.id = ap.formation_id
    where ap.id = v_assign.application_id;
    if not public.can_access_unit(v_unit) then
      raise exception 'Peserta ini berada di luar unit penugasan Anda.';
    end if;
  end if;
  if p_recommendation not in ('recommended', 'not_recommended') then
    raise exception 'Rekomendasi tidak valid.';
  end if;

  v_total := 0;
  for v_key, v_val in
    select key, value::numeric from jsonb_each_text(p_scores)
  loop
    if v_key not in ('komunikasi','motivasi','etika','pengetahuan','kemampuan') then
      raise exception 'Indikator penilaian tidak dikenal: %', v_key;
    end if;
    if v_val < 0 or v_val > 20 then raise exception 'Nilai % harus 0-20.', v_key; end if;
    v_total := v_total + v_val;
  end loop;
  if v_total <= 0 then raise exception 'Nilai indikator belum diisi.'; end if;

  insert into public.interview_assessments
    (interview_schedule_id, application_id, interviewer_id, scores, total, notes, recommendation, submitted_at)
  values
    (v_assign.interview_schedule_id, v_assign.application_id, auth.uid(), p_scores, v_total, p_notes,
     p_recommendation::public.recommendation_t, now())
  on conflict (interview_schedule_id, interviewer_id) do update set
    scores = excluded.scores, total = excluded.total, notes = excluded.notes,
    recommendation = excluded.recommendation, submitted_at = now(), updated_at = now();

  perform public.write_log('submit_interview_assessment', 'interview_assessments', v_assign.application_id,
    jsonb_build_object('total', v_total, 'recommendation', p_recommendation));
end $$;

-- E.11 jadwal tahapan massal: formasi harus di unit penugasan (non-superadmin)
create or replace function public.bulk_create_stage_schedule(
  p_stage_no int, p_formation_id uuid,
  p_title text, p_scheduled_at timestamptz, p_location text,
  p_instructions text, p_skill_kind text default null
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_rec record;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  if p_stage_no not in (4, 5, 6) then raise exception 'Tahapan massal hanya untuk tes skill, wawancara, atau kesehatan.'; end if;
  if not public.can_access_unit(
       (select f.unit_placement from public.formations f where f.id = p_formation_id)) then
    raise exception 'Formasi ini berada di luar unit penugasan Anda.';
  end if;

  for v_rec in
    select ap.id from public.applications ap
    where ap.formation_id = p_formation_id
      and ap.status <> 'rejected'
      and ap.current_stage >= p_stage_no
  loop
    if p_stage_no = 4 then
      insert into public.skill_tests (application_id, skill_kind, title, instructions, location, scheduled_at, created_by)
      values (v_rec.id, coalesce(p_skill_kind, 'Keterampilan Klinis'), p_title, p_instructions, p_location, p_scheduled_at, auth.uid())
      on conflict (application_id) do update set
        title = excluded.title, scheduled_at = excluded.scheduled_at, location = excluded.location,
        instructions = excluded.instructions, skill_kind = excluded.skill_kind, updated_at = now();
    elsif p_stage_no = 5 then
      insert into public.interview_schedules (application_id, scheduled_at, location, instructions, created_by)
      values (v_rec.id, p_scheduled_at, p_location, p_instructions, auth.uid())
      on conflict (application_id) do update set
        scheduled_at = excluded.scheduled_at, location = excluded.location,
        instructions = excluded.instructions, updated_at = now();
    else
      insert into public.medical_examinations (application_id, scheduled_at, location, instructions)
      values (v_rec.id, p_scheduled_at, p_location, p_instructions)
      on conflict (application_id) do update set
        scheduled_at = excluded.scheduled_at, location = excluded.location,
        instructions = excluded.instructions, updated_at = now();
    end if;
    v_count := v_count + 1;
  end loop;

  perform public.write_log('bulk_create_stage_schedule', 'selection_schedules', null,
    jsonb_build_object('stage', p_stage_no, 'formation', p_formation_id, 'count', v_count, 'at', p_scheduled_at));
  return v_count;
end $$;

-- E.12 penugasan massal: unit penguji/pewawancara target juga divalidasi
create or replace function public.bulk_assign(
  p_stage_no int, p_formation_id uuid, p_user_id uuid
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_rec record;
  v_target_role text;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  if not public.can_access_unit(
       (select f.unit_placement from public.formations f where f.id = p_formation_id)) then
    raise exception 'Formasi ini berada di luar unit penugasan Anda.';
  end if;
  select role::text into v_target_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna penugasan tidak ditemukan.'; end if;
  -- penguji/pewawancara hanya dapat ditugaskan di unit penugasannya sendiri
  if v_target_role in ('examiner', 'interviewer') then
    if not exists (
      select 1
      from public.formations f
      join public.user_units uu on uu.user_id = p_user_id and uu.unit_name = f.unit_placement
      where f.id = p_formation_id
    ) then
      raise exception 'Unit formasi ini bukan unit penugasan penguji/pewawancara yang dipilih.';
    end if;
  end if;

  if p_stage_no = 4 then
    if v_target_role not in ('examiner', 'superadmin') then
      raise exception 'Penugasan tes skill hanya untuk akun Penguji / Superadmin.';
    end if;
    for v_rec in
      select st.id, ap.id app_id from public.skill_tests st
      join public.applications ap on ap.id = st.application_id
      where ap.formation_id = p_formation_id and ap.status <> 'rejected'
    loop
      insert into public.examiner_assignments (examiner_id, application_id, skill_test_id, assigned_by)
      values (p_user_id, v_rec.app_id, v_rec.id, auth.uid())
      on conflict (examiner_id, skill_test_id) do nothing;
      v_count := v_count + 1;
    end loop;
  elsif p_stage_no = 5 then
    if v_target_role not in ('interviewer', 'superadmin') then
      raise exception 'Penugasan wawancara hanya untuk akun Pewawancara / Superadmin.';
    end if;
    for v_rec in
      select iv.id, ap.id app_id from public.interview_schedules iv
      join public.applications ap on ap.id = iv.application_id
      where ap.formation_id = p_formation_id and ap.status <> 'rejected'
    loop
      insert into public.interviewer_assignments (interviewer_id, application_id, interview_schedule_id, assigned_by)
      values (p_user_id, v_rec.app_id, v_rec.id, auth.uid())
      on conflict (interviewer_id, interview_schedule_id) do nothing;
      v_count := v_count + 1;
    end loop;
  else
    raise exception 'Penugasan massal hanya untuk tahap skill (4) atau wawancara (5).';
  end if;

  perform public.write_log('bulk_assign', null, null,
    jsonb_build_object('stage', p_stage_no, 'formation', p_formation_id, 'user', p_user_id, 'count', v_count));
  return v_count;
end $$;

-- F. PENGETATAN RPC MANAJEMEN AKUN ----------------------------------------------

-- F.1 ubah role: khusus Superadmin (tim tidak dapat mengubah role pengguna)
create or replace function public.set_user_role(p_user_id uuid, p_role user_role_t)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_email text;
begin
  if not public.is_superadmin() then
    raise exception 'Perubahan role akun hanya dapat dilakukan oleh Superadmin.';
  end if;

  select role::text, email into v_old, v_email from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;
  if v_old = 'superadmin' and p_role is distinct from 'superadmin'::user_role_t
     and public.active_superadmin_count() <= 1 then
    raise exception 'Proteksi: hanya tersisa satu Superadmin aktif. Angkat Superadmin lain terlebih dahulu.';
  end if;

  update public.profiles set role = p_role where id = p_user_id;
  insert into public.user_roles (user_id, role, is_active, assigned_by)
  values (p_user_id, p_role, true, auth.uid());
  perform public.write_admin_log('change_role', p_user_id, 'profiles', p_user_id,
    jsonb_build_object('before', jsonb_build_object('role', v_old),
                       'after',  jsonb_build_object('role', p_role::text),
                       'note', 'Peran akun ' || v_email || ' diubah dari ' || v_old || ' menjadi ' || p_role::text));
end $$;

-- F.2 status akun: team hanya untuk akun pelamar; non-pelamar wajib Superadmin
create or replace function public.set_account_status(
  p_user_id uuid, p_status text, p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_role text;
  v_email text;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  if p_status not in ('active', 'inactive', 'suspended') then
    raise exception 'Status akun tidak valid (active/inactive/suspended).';
  end if;

  select account_status, role::text, email into v_old, v_role, v_email
  from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;

  if v_role <> 'applicant' and not public.is_superadmin() then
    raise exception 'Hanya Superadmin yang dapat mengubah status akun non-pelamar.';
  end if;
  if v_role = 'superadmin' and p_status <> 'active'
     and public.active_superadmin_count() <= 1 then
    raise exception 'Proteksi: hanya tersisa satu Superadmin aktif. Angkat Superadmin lain terlebih dahulu.';
  end if;

  update public.profiles
  set account_status = p_status,
      is_active = (p_status = 'active')
  where id = p_user_id;

  perform public.write_admin_log('set_account_status', p_user_id, 'profiles', p_user_id,
    jsonb_build_object('before', jsonb_build_object('account_status', v_old),
                       'after',  jsonb_build_object('account_status', p_status),
                       'note', coalesce(p_note,
                         'Status akun ' || v_email || ' diubah menjadi ' || p_status)));
end $$;

-- F.3 detail akun (nama/HP): team hanya untuk akun pelamar
create or replace function public.admin_set_user_details(
  p_user_id uuid, p_full_name text default null, p_phone text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
  v_role text;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  select role::text into v_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;
  if v_role <> 'applicant' and not public.is_superadmin() then
    raise exception 'Hanya Superadmin yang dapat mengubah data akun non-pelamar.';
  end if;

  select jsonb_build_object('full_name', full_name, 'phone', phone)
  into v_old from public.profiles where id = p_user_id;

  update public.profiles set
    full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
    phone     = coalesce(nullif(trim(p_phone), ''), phone)
  where id = p_user_id;

  perform public.write_admin_log('update_account', p_user_id, 'profiles', p_user_id,
    jsonb_build_object('before', v_old,
                       'after', jsonb_build_object('full_name', coalesce(nullif(trim(p_full_name), ''), v_old->>'full_name'),
                                                   'phone', coalesce(nullif(trim(p_phone), ''), v_old->>'phone')),
                       'note', 'Data akun diperbarui oleh admin'));
end $$;

-- F.4 riwayat aktivitas: superadmin semua akun; team hanya akun pelamar / dirinya
create or replace function public.get_user_activity(p_user_id uuid, p_limit int default 50)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb)
  from (
    select to_jsonb(l) x
    from public.activity_logs l
    where public.is_team()
      and (public.is_superadmin()
           or p_user_id = auth.uid()
           or exists (select 1 from public.profiles pt
                      where pt.id = p_user_id and pt.role = 'applicant'))
      and (l.user_id = p_user_id or l.target_user_id = p_user_id)
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) t;
$$;

-- G. PEMBARUAN RLS (unit-based; policies pelamar DIPERTAHANKAN) ------------------

-- applications: pelamar miliknya; staff sesuai unit
drop policy if exists p_apps_select on public.applications;
create policy p_apps_select on public.applications for select to authenticated
  using ((applicant_id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or public.staff_can_view_application(id));
drop policy if exists p_apps_update on public.applications;
create policy p_apps_update on public.applications for update to authenticated
  using (public.staff_can_manage_application(id))
  with check (public.staff_can_manage_application(id));

-- dokumen: pelamar miliknya (TIDAK berubah); staff lihat sesuai unit; kelola team+unit
drop policy if exists p_docs_select on public.applicant_documents;
create policy p_docs_select on public.applicant_documents for select to authenticated
  using ((applicant_id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or public.staff_can_view_applicant(applicant_id));
drop policy if exists p_docs_insert on public.applicant_documents;
create policy p_docs_insert on public.applicant_documents for insert to authenticated
  with check (applicant_id = auth.uid() and public.app_role() in ('applicant', 'superadmin'));
drop policy if exists p_docs_update on public.applicant_documents;
create policy p_docs_update on public.applicant_documents for update to authenticated
  using ((applicant_id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or public.staff_can_manage_applicant(applicant_id))
  with check ((applicant_id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or public.staff_can_manage_applicant(applicant_id));

-- biodata tetap: pelamar miliknya + team sesuai unit (penguji/pewawancara via RPC termask)
drop policy if exists p_bio_select on public.applicant_biodata;
create policy p_bio_select on public.applicant_biodata for select to authenticated
  using ((id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or (public.is_team() and public.staff_can_manage_applicant(id)));
drop policy if exists p_bio_insert on public.applicant_biodata;
create policy p_bio_insert on public.applicant_biodata for insert to authenticated
  with check ((id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or (public.is_team() and public.staff_can_manage_applicant(id)));
drop policy if exists p_bio_update on public.applicant_biodata;
create policy p_bio_update on public.applicant_biodata for update to authenticated
  using ((id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or (public.is_team() and public.staff_can_manage_applicant(id)))
  with check ((id = auth.uid() and public.app_role() in ('applicant', 'superadmin'))
         or (public.is_team() and public.staff_can_manage_applicant(id)));

-- tahapan seleksi: pelamar hanya hasil dipublikasi (tetap); staff sesuai unit
drop policy if exists p_stages_select on public.selection_stages;
create policy p_stages_select on public.selection_stages for select to authenticated
  using (public.staff_can_view_application(application_id) or (
    result_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid()
        and public.app_role() = 'applicant')));
drop policy if exists p_stages_write on public.selection_stages;
create policy p_stages_write on public.selection_stages for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));

-- verifikasi administrasi
drop policy if exists p_adminver_select on public.administrative_verifications;
create policy p_adminver_select on public.administrative_verifications for select to authenticated
  using (public.staff_can_view_application(application_id) or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant'));
drop policy if exists p_adminver_write on public.administrative_verifications;
create policy p_adminver_write on public.administrative_verifications for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));

-- bank soal CBT: hanya Superadmin (tim tidak dapat mengakses bank soal)
drop policy if exists p_bank_select on public.cbt_question_banks;
create policy p_bank_select on public.cbt_question_banks for select to authenticated
  using (public.is_superadmin());
drop policy if exists p_bank_write on public.cbt_question_banks;
create policy p_bank_write on public.cbt_question_banks for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists p_q_select on public.cbt_questions;
create policy p_q_select on public.cbt_questions for select to authenticated
  using (public.is_superadmin());
drop policy if exists p_q_write on public.cbt_questions;
create policy p_q_write on public.cbt_questions for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists p_opt_select on public.cbt_options;
create policy p_opt_select on public.cbt_options for select to authenticated
  using (public.is_superadmin());
drop policy if exists p_opt_write on public.cbt_options;
create policy p_opt_write on public.cbt_options for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

-- hasil CBT: pelamar dipublikasi (tetap); team+unit dapat membaca untuk rekap
drop policy if exists p_cbtr_select on public.cbt_results;
create policy p_cbtr_select on public.cbt_results for select to authenticated
  using (public.staff_can_manage_application(application_id) or (
    is_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid()
        and public.app_role() = 'applicant')));
drop policy if exists p_cbtr_write on public.cbt_results;
create policy p_cbtr_write on public.cbt_results for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));

-- tes skill
drop policy if exists p_skilltest_select on public.skill_tests;
create policy p_skilltest_select on public.skill_tests for select to authenticated
  using (public.staff_can_view_application(application_id) or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant')
    or (public.is_examiner() and exists (
    select 1 from public.examiner_assignments ea
    where ea.application_id = skill_tests.application_id and ea.examiner_id = auth.uid())));
drop policy if exists p_skilltest_write on public.skill_tests;
create policy p_skilltest_write on public.skill_tests for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));
drop policy if exists p_skillassess_select on public.skill_assessments;
create policy p_skillassess_select on public.skill_assessments for select to authenticated
  using (public.is_superadmin() or examiner_id = auth.uid() or (
    public.is_team() and public.staff_can_view_application(skill_assessments.application_id)) or (
    published = true and exists (
      select 1 from public.applications ap
      where ap.id = skill_assessments.application_id and ap.applicant_id = auth.uid()
        and public.app_role() = 'applicant')));
drop policy if exists p_skillassess_write on public.skill_assessments;
create policy p_skillassess_write on public.skill_assessments for all to authenticated
  using (public.is_superadmin() or examiner_id = auth.uid())
  with check (public.is_superadmin() or examiner_id = auth.uid());

-- wawancara
drop policy if exists p_intsch_select on public.interview_schedules;
create policy p_intsch_select on public.interview_schedules for select to authenticated
  using (public.staff_can_view_application(application_id) or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant')
    or (public.is_interviewer() and exists (
    select 1 from public.interviewer_assignments ia
    where ia.application_id = interview_schedules.application_id and ia.interviewer_id = auth.uid())));
drop policy if exists p_intsch_write on public.interview_schedules;
create policy p_intsch_write on public.interview_schedules for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));
drop policy if exists p_intassess_select on public.interview_assessments;
create policy p_intassess_select on public.interview_assessments for select to authenticated
  using (public.is_superadmin() or interviewer_id = auth.uid() or (
    public.is_team() and public.staff_can_view_application(interview_assessments.application_id)) or (
    published = true and exists (
      select 1 from public.applications ap
      where ap.id = interview_assessments.application_id and ap.applicant_id = auth.uid()
        and public.app_role() = 'applicant')));
drop policy if exists p_intassess_write on public.interview_assessments;
create policy p_intassess_write on public.interview_assessments for all to authenticated
  using (public.is_superadmin() or interviewer_id = auth.uid())
  with check (public.is_superadmin() or interviewer_id = auth.uid());

-- tes kesehatan
drop policy if exists p_medical_select on public.medical_examinations;
create policy p_medical_select on public.medical_examinations for select to authenticated
  using (public.staff_can_view_application(application_id) or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant'));
drop policy if exists p_medical_write on public.medical_examinations;
create policy p_medical_write on public.medical_examinations for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));

-- hasil akhir
drop policy if exists p_final_select on public.final_results;
create policy p_final_select on public.final_results for select to authenticated
  using (public.staff_can_view_application(application_id) or (
    is_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid()
        and public.app_role() = 'applicant')));
drop policy if exists p_final_write on public.final_results;
create policy p_final_write on public.final_results for all to authenticated
  using (public.staff_can_manage_application(application_id))
  with check (public.staff_can_manage_application(application_id));

-- riwayat peran akun: tulis hanya Superadmin
drop policy if exists p_userroles_write on public.user_roles;
create policy p_userroles_write on public.user_roles for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

-- sesi & jawaban CBT: tim; pelamar aktif miliknya (resume CBT)
drop policy if exists p_session_select on public.cbt_sessions;
create policy p_session_select on public.cbt_sessions for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant'));
drop policy if exists p_answers_select on public.cbt_answers;
create policy p_answers_select on public.cbt_answers for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.cbt_sessions s
    join public.applications ap on ap.id = s.application_id
    where s.id = session_id and ap.applicant_id = auth.uid()
      and public.app_role() = 'applicant'));

-- audit log: superadmin semua; pengguna lain hanya log yang melibatkan dirinya
drop policy if exists p_logs_select on public.activity_logs;
create policy p_logs_select on public.activity_logs for select to authenticated
  using (user_id = auth.uid() or target_user_id = auth.uid() or public.is_superadmin());

-- H. GRANT FUNGSI (RPC baru & yang diganti definisi) -----------------------------
revoke execute on function public.auth_units() from public, anon;
revoke execute on function public.can_access_unit(text) from public, anon;
revoke execute on function public.staff_can_view_application(uuid) from public, anon;
revoke execute on function public.staff_can_manage_application(uuid) from public, anon;
revoke execute on function public.staff_can_view_applicant(uuid) from public, anon;
revoke execute on function public.staff_can_manage_applicant(uuid) from public, anon;
revoke execute on function public.list_master_units() from public, anon;
revoke execute on function public.admin_get_user_units(uuid) from public, anon;
revoke execute on function public.admin_set_user_units(uuid, text[]) from public, anon;
revoke execute on function public.get_assessment_detail(uuid) from public, anon;
revoke execute on function public.get_verification_detail(uuid) from public, anon;
revoke execute on function public.decide_stage(uuid, int, boolean, numeric, text, boolean) from public, anon;
revoke execute on function public.set_final_result(uuid, boolean, text, text, boolean) from public, anon;
revoke execute on function public.publish_cbt_result(uuid, boolean) from public, anon;
revoke execute on function public.get_team_dashboard_stats() from public, anon;
revoke execute on function public.get_rekap(uuid) from public, anon;
revoke execute on function public.get_examiner_assignments() from public, anon;
revoke execute on function public.get_interviewer_assignments() from public, anon;
revoke execute on function public.upsert_skill_assessment(uuid, numeric, text, text) from public, anon;
revoke execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) from public, anon;
revoke execute on function public.bulk_create_stage_schedule(int, uuid, text, timestamptz, text, text, text) from public, anon;
revoke execute on function public.bulk_assign(int, uuid, uuid) from public, anon;
revoke execute on function public.set_user_role(uuid, user_role_t) from public, anon;
revoke execute on function public.set_account_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_user_details(uuid, text, text) from public, anon;
revoke execute on function public.get_user_activity(uuid, int) from public, anon;

grant execute on function public.list_master_units() to authenticated;
grant execute on function public.admin_get_user_units(uuid) to authenticated;
grant execute on function public.admin_set_user_units(uuid, text[]) to authenticated;
grant execute on function public.get_assessment_detail(uuid) to authenticated;
grant execute on function public.get_verification_detail(uuid) to authenticated;
grant execute on function public.decide_stage(uuid, int, boolean, numeric, text, boolean) to authenticated;
grant execute on function public.set_final_result(uuid, boolean, text, text, boolean) to authenticated;
grant execute on function public.publish_cbt_result(uuid, boolean) to authenticated;
grant execute on function public.get_team_dashboard_stats() to authenticated;
grant execute on function public.get_rekap(uuid) to authenticated;
grant execute on function public.get_examiner_assignments() to authenticated;
grant execute on function public.get_interviewer_assignments() to authenticated;
grant execute on function public.upsert_skill_assessment(uuid, numeric, text, text) to authenticated;
grant execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) to authenticated;
grant execute on function public.bulk_create_stage_schedule(int, uuid, text, timestamptz, text, text, text) to authenticated;
grant execute on function public.bulk_assign(int, uuid, uuid) to authenticated;
grant execute on function public.set_user_role(uuid, user_role_t) to authenticated;
grant execute on function public.set_account_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_details(uuid, text, text) to authenticated;
grant execute on function public.get_user_activity(uuid, int) to authenticated;

-- SELESAI =======================================================================
-- Setelah migrasi:
-- 1. Login sebagai Superadmin > menu Manajemen Pengguna > kolom "Unit Penugasan".
-- 2. Tetapkan 1-4 unit per akun tim/penguji/pewawancara (nama unit dari formasi).
-- 3. Perubahan berlaku segera: RLS membatasi data & Apps Script membatasi dokumen.
-- ============================================================================