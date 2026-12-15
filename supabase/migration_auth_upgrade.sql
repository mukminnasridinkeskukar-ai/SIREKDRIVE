-- ============================================================================
-- SIREK - MIGRATION PENYEMPURNAAN AUTENTIKASI & MANAJEMEN AKUN (v2)
-- Jalankan di SQL Editor Supabase (project yang SUDAH berjalan).
-- Additif & idempotent: aman dijalankan ulang, tidak mengubah data rekrutmen.
-- ============================================================================
-- Isi:
--   A. Peran baru: superadmin (hak akses penuh seluruh modul)
--   B. Status akun: active / inactive / suspended (profiles.account_status)
--   C. Audit log diperkaya: target_user_id + data before/after + keterangan
--   D. Proteksi akun superadmin terakhir (trigger + RPC)
--   E. RPC manajemen akun baru (status, detail, audit)
--   F. Pembukaan akses superadmin pada seluruh RPC bisnis yang ada
--   G. Penguatan RLS: audit log hanya penuh untuk superadmin
-- ============================================================================

-- A. ENUM PERAN: tambah 'superadmin' ------------------------------------------
alter type public.user_role_t add value if not exists 'superadmin';

-- B. STATUS AKUN --------------------------------------------------------------
-- Pendaftaran TANPA verifikasi email (berlaku apapun seting "Confirm email"):
-- setiap akun baru dengan email otomatis dikonfirmasi di level database.
create or replace function public.auto_confirm_new_email_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is not null and new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_auto_confirm on auth.users;
create trigger on_auth_user_auto_confirm
before insert on auth.users
for each row execute function public.auto_confirm_new_email_user();

alter table public.profiles
  add column if not exists account_status text not null default 'active';

-- rapikan nilai lama agar konsisten dengan is_active
update public.profiles
  set account_status = case when is_active then 'active' else 'inactive' end
  where account_status not in ('active', 'inactive', 'suspended');

do $$ begin
  alter table public.profiles add constraint profiles_account_status_chk
    check (account_status in ('active', 'inactive', 'suspended'));
exception when duplicate_object then null; end $$;

create index if not exists idx_profiles_status   on public.profiles(account_status);
create index if not exists idx_profiles_email    on public.profiles(lower(email));
create index if not exists idx_profiles_created  on public.profiles(created_at desc);

-- C. AUDIT LOG: objek tindakan (target user) ----------------------------------
alter table public.activity_logs
  add column if not exists target_user_id uuid references public.profiles(id) on delete set null;
create index if not exists idx_logs_target on public.activity_logs(target_user_id, created_at desc);

-- D. FUNGSI HELPER PERAN (diperbarui: superadmin + status akun) ---------------
-- app_role(): null bila akun nonaktif/ditangguhkan -> seluruh tulisan RLS terkunci.
-- Catatan: seluruh helper memakai LANGUAGE plpgsql karena nilai enum baru
--   'superadmin' belum valid untuk fungsi `language sql` pada transaksi yang
--   sama dengan ALTER TYPE ... ADD VALUE.
create or replace function public.app_role()
returns user_role_t
language plpgsql stable security definer set search_path = public as $$
declare
  v_role user_role_t;
begin
  select p.role into v_role from public.profiles p
  where p.id = auth.uid() and p.account_status = 'active';
  return v_role;
end;
$$;

create or replace function public.is_superadmin() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_role user_role_t := 'superadmin';
begin
  return coalesce(public.app_role() = v_role, false);
end;
$$;

create or replace function public.is_team() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_team user_role_t := 'team';
  v_super user_role_t := 'superadmin';
begin
  return coalesce(public.app_role() in (v_team, v_super), false);
end;
$$;

create or replace function public.is_applicant() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_applicant user_role_t := 'applicant';
  v_super user_role_t := 'superadmin';
begin
  return coalesce(public.app_role() in (v_applicant, v_super), false);
end;
$$;

create or replace function public.is_examiner() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_examiner user_role_t := 'examiner';
  v_super user_role_t := 'superadmin';
begin
  return coalesce(public.app_role() in (v_examiner, v_super), false);
end;
$$;

create or replace function public.is_interviewer() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_interviewer user_role_t := 'interviewer';
  v_super user_role_t := 'superadmin';
begin
  return coalesce(public.app_role() in (v_interviewer, v_super), false);
end;
$$;

-- penghitung superadmin aktif (untuk proteksi akun terakhir)
create or replace function public.active_superadmin_count()
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v_super user_role_t := 'superadmin';
  v_cnt int;
begin
  select count(*) into v_cnt from public.profiles
  where role = v_super and account_status = 'active';
  return coalesce(v_cnt, 0);
end;
$$;

-- E. TRIGGER PROTEKSI PROFILES (peran, status; anti-eskalasi + superadmin
--    terakhir) ------------------------------------------------------------------
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_caller text;
  v_sa int;
begin
  v_caller := coalesce(public.app_role()::text, '');

  if (new.role is distinct from old.role)
     or (new.is_active is distinct from old.is_active)
     or (new.account_status is distinct from old.account_status) then

    -- service key / admin server (auth.uid() null) melewati proteksi ini
    if auth.uid() is not null then

      if auth.uid() = new.id then
        -- tidak ada akun yang dapat meningkatkan hak aksesnya sendiri
        if new.role is distinct from old.role then
          raise exception 'Peran akun tidak dapat diubah sendiri.';
        end if;
        -- akun tidak dapat mengubah statusnya sendiri (reactivasi mandiri dilarang)
        if v_caller not in ('team', 'superadmin')
           and ((new.is_active is distinct from old.is_active)
             or (new.account_status is distinct from old.account_status)) then
          raise exception 'Status akun tidak dapat diubah sendiri. Hubungi Tim Rekrutmen / Superadmin.';
        end if;
      else
        -- wajib admin (tim/superadmin) untuk mengubah akun pengguna lain
        if v_caller not in ('team', 'superadmin') then
          raise exception 'Hanya Tim Rekrutmen / Superadmin yang dapat mengubah peran atau status akun pengguna lain.';
        end if;
      end if;

      -- proteksi superadmin terakhir: jangan turunkan peran / matikan akunnya
      if (old.role = 'superadmin') and (
           (new.role is distinct from 'superadmin')
           or (coalesce(new.account_status, 'active') <> 'active')
           or (new.is_active = false)
         ) then
        v_sa := public.active_superadmin_count();
        if v_sa <= 1 then
          raise exception 'Proteksi: hanya tersisa satu Superadmin aktif. Angkat Superadmin lain terlebih dahulu.';
        end if;
      end if;

    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profiles on public.profiles;
create trigger trg_protect_profiles before update on public.profiles
for each row execute function public.protect_profile_columns();

-- sinkronkan is_active dengan account_status (kompatibilitas kode lama)
create or replace function public.sync_account_status()
returns trigger language plpgsql as $$
begin
  new.is_active := (new.account_status = 'active');
  return new;
end $$;

drop trigger if exists trg_sync_account_status on public.profiles;
create trigger trg_sync_account_status before update on public.profiles
for each row execute function public.sync_account_status();

-- F. RPC MANAJEMEN AKUN (tim / superadmin; teraudit) --------------------------

-- 1) ubah peran: diperluas ke superadmin + proteksi superadmin terakhir + audit
create or replace function public.set_user_role(p_user_id uuid, p_role user_role_t)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_email text;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;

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

-- 2) aktif/nonaktif (peta lama -> status baru)
create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.set_account_status(
    p_user_id,
    case when p_active then 'active' else 'inactive' end,
    null
  );
end $$;

-- 3) status akun: active / inactive / suspended + audit + proteksi superadmin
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

-- 4) ubah data profil akun (nama, telepon) + audit before/after
create or replace function public.admin_set_user_details(
  p_user_id uuid, p_full_name text default null, p_phone text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;

  select jsonb_build_object('full_name', full_name, 'phone', phone)
  into v_old from public.profiles where id = p_user_id;
  if not found then raise exception 'Pengguna tidak ditemukan.'; end if;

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

-- 5) audit log administratif (actor, target, before/after, keterangan)
create or replace function public.write_admin_log(
  p_action text,
  p_target_user_id uuid default null,
  p_entity text default null,
  p_entity_id uuid default null,
  p_detail jsonb default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen / Superadmin berwenang.'; end if;
  insert into public.activity_logs
    (user_id, user_email, role, action, entity, entity_id, detail, target_user_id)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    public.app_role()::text,
    p_action, p_entity, p_entity_id, p_detail, p_target_user_id
  );
end $$;

-- 6) riwayat aktivitas satu akun (actor ATAU target) untuk halaman Manajemen
--    Pengguna; hanya tim/superadmin
create or replace function public.get_user_activity(p_user_id uuid, p_limit int default 50)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb)
  from (
    select to_jsonb(l) x
    from public.activity_logs l
    where public.is_team() and (l.user_id = p_user_id or l.target_user_id = p_user_id)
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) t;
$$;

-- G. AKSES SUPERADMIN PADA RPC BISNIS YANG ADA --------------------------------
-- (superadmin dapat menjalankan seluruh tugas pelamar/penguji/pewawancara)

create or replace function public.submit_application(p_formation_id uuid)
returns public.applications
language plpgsql security definer set search_path = public as $$
declare
  v_formation public.formations;
  v_app public.applications;
begin
  if public.app_role() not in ('applicant', 'superadmin') then
    raise exception 'Hanya pelamar yang dapat mengajukan lamaran.';
  end if;

  if not exists (select 1 from public.applicant_biodata b where b.id = auth.uid() and b.nik is not null) then
    raise exception 'Lengkapi biodata (termasuk NIK) sebelum mengajukan lamaran.';
  end if;

  select * into v_formation from public.formations where id = p_formation_id;
  if not found then raise exception 'Formasi tidak ditemukan.'; end if;
  if v_formation.status is distinct from 'open' then
    raise exception 'Formasi % sudah ditutup.', v_formation.name;
  end if;
  if v_formation.registration_open is not null and now() < v_formation.registration_open then
    raise exception 'Pendaftaran formasi % belum dibuka.', v_formation.name;
  end if;
  if v_formation.registration_close is not null and now() > v_formation.registration_close then
    raise exception 'Masa pendaftaran formasi % sudah berakhir.', v_formation.name;
  end if;

  insert into public.applications (applicant_id, formation_id, participant_no)
  values (
    auth.uid(), p_formation_id,
    'KKK-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.sirek_participant_seq')::text, 5, '0')
  )
  returning * into v_app;

  insert into public.selection_stages (application_id, stage_no, status, notes, decided_at)
  values
    (v_app.id, 1, 'passed', 'Lamaran berhasil dikirim', now()),
    (v_app.id, 2, 'pending', null, null),
    (v_app.id, 3, 'pending', null, null),
    (v_app.id, 4, 'pending', null, null),
    (v_app.id, 5, 'pending', null, null),
    (v_app.id, 6, 'pending', null, null),
    (v_app.id, 7, 'pending', null, null);

  insert into public.notifications (user_id, title, body, type, link)
  values (auth.uid(), 'Lamaran Terkirim',
    'Lamaran Anda untuk formasi ' || v_formation.name || ' berhasil dikirim. Nomor peserta: ' || v_app.participant_no,
    'success', '#/lamaran');

  perform public.write_log('submit_application', 'applications', v_app.id,
    jsonb_build_object('formation', v_formation.code, 'participant_no', v_app.participant_no));
  return v_app;
end $$;

create or replace function public.start_cbt_session(p_application_id uuid)
returns public.cbt_sessions
language plpgsql security definer set search_path = public as $$
declare
  v_app public.applications;
  v_sched public.selection_schedules;
  v_bank public.cbt_question_banks;
  v_sess public.cbt_sessions;
  v_ids uuid[];
begin
  if public.app_role() not in ('applicant', 'superadmin') then
    raise exception 'Hanya pelamar yang dapat memulai sesi CBT.';
  end if;

  select * into v_app from public.applications
  where id = p_application_id and applicant_id = auth.uid() for update;
  if not found then raise exception 'Lamaran tidak ditemukan.'; end if;
  if v_app.status = 'rejected' then raise exception 'Lamaran tidak aktif.'; end if;
  if v_app.current_stage < 3 then raise exception 'Anda belum lolos seleksi administrasi.'; end if;

  select * into v_sched from public.selection_schedules
  where stage_no = 3 and is_active and cbt_bank_id is not null
    and (formation_id = v_app.formation_id or formation_id is null)
  order by start_at desc limit 1;
  if not found then raise exception 'Jadwal CBT belum ditetapkan panitia.'; end if;
  if now() < v_sched.start_at then
    raise exception 'Tes belum dimulai. Mulai: %', to_char(v_sched.start_at, 'DD-MM-YYYY HH24:MI');
  end if;
  if now() > v_sched.end_at then raise exception 'Jadwal CBT sudah berakhir.'; end if;

  select * into v_bank from public.cbt_question_banks
  where id = v_sched.cbt_bank_id and is_active;
  if not found then raise exception 'Bank soal tidak tersedia.'; end if;

  select * into v_sess from public.cbt_sessions where application_id = p_application_id;
  if found then
    if v_sess.status in ('submitted', 'graded') then
      raise exception 'Anda sudah menyelesaikan tes ini. Jawaban tidak dapat dikerjakan ulang.';
    end if;
    return v_sess;
  end if;

  select coalesce(array_agg(id order by random()), '{}') into v_ids
  from (
    select id from public.cbt_questions
    where bank_id = v_bank.id and is_active
    order by random()
    limit v_bank.number_of_questions
  ) q;

  if cardinality(v_ids) = 0 then raise exception 'Bank soal kosong. Hubungi panitia.'; end if;

  insert into public.cbt_sessions (application_id, bank_id, question_ids, expires_at)
  values (p_application_id, v_bank.id, v_ids, now() + make_interval(mins => v_bank.duration_minutes))
  returning * into v_sess;

  perform public.write_log('start_cbt_session', 'cbt_sessions', v_sess.id,
    jsonb_build_object('application', p_application_id));
  return v_sess;
end $$;

create or replace function public.upsert_skill_assessment(
  p_assignment_id uuid, p_score numeric, p_notes text, p_recommendation text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_assign public.examiner_assignments;
begin
  if public.app_role() not in ('examiner', 'superadmin') then
    raise exception 'Hanya penguji yang dapat mengisi penilaian ini.';
  end if;
  select * into v_assign from public.examiner_assignments
  where id = p_assignment_id and examiner_id = auth.uid();
  if not found then raise exception 'Penugasan tidak ditemukan.'; end if;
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

create or replace function public.upsert_interview_assessment(
  p_assignment_id uuid, p_scores jsonb, p_notes text, p_recommendation text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_assign public.interviewer_assignments;
  v_total numeric;
  v_key text;
  v_val numeric;
begin
  if public.app_role() not in ('interviewer', 'superadmin') then
    raise exception 'Hanya pewawancara yang dapat mengisi penilaian ini.';
  end if;
  select * into v_assign from public.interviewer_assignments
  where id = p_assignment_id and interviewer_id = auth.uid();
  if not found then raise exception 'Penugasan tidak ditemukan.'; end if;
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

-- H. RLS PENEGUATAN -----------------------------------------------------------

-- Audit log: akses penuh HANYA superadmin; pengguna lain hanya miliknya;
-- tidak ada kebijakan update/delete -> tidak dapat diubah/dihapus via API.
drop policy if exists p_logs_select on public.activity_logs;
create policy p_logs_select on public.activity_logs for select to authenticated
  using (user_id = auth.uid() or public.is_superadmin());

-- profiles: superadmin melihat seluruh akun (via is_team), termasuk kolom status
drop policy if exists p_profiles_select on public.profiles;
create policy p_profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_team());
drop policy if exists p_profiles_update_self on public.profiles;
create policy p_profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_team())
  with check (id = auth.uid() or public.is_team());

-- I. GRANT RPC BARU -----------------------------------------------------------
revoke execute on function public.set_user_role(uuid, user_role_t) from public, anon;
revoke execute on function public.set_user_active(uuid, boolean) from public, anon;
revoke execute on function public.set_account_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_user_details(uuid, text, text) from public, anon;
revoke execute on function public.write_admin_log(text, uuid, text, uuid, jsonb) from public, anon;
revoke execute on function public.get_user_activity(uuid, int) from public, anon;
revoke execute on function public.submit_application(uuid) from public, anon;
revoke execute on function public.start_cbt_session(uuid) from public, anon;
revoke execute on function public.upsert_skill_assessment(uuid, numeric, text, text) from public, anon;
revoke execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) from public, anon;

grant execute on function public.set_user_role(uuid, user_role_t) to authenticated;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
grant execute on function public.set_account_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_details(uuid, text, text) to authenticated;
grant execute on function public.write_admin_log(text, uuid, text, uuid, jsonb) to authenticated;
grant execute on function public.get_user_activity(uuid, int) to authenticated;
grant execute on function public.submit_application(uuid) to authenticated;
grant execute on function public.start_cbt_session(uuid) to authenticated;
grant execute on function public.upsert_skill_assessment(uuid, numeric, text, text) to authenticated;
grant execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) to authenticated;

-- SELESAI =====================================================================
-- Angkat superadmin pertama (setelah login, jalankan di SQL Editor):
--   update public.profiles set role = 'superadmin' where email = 'email-anda';
-- Catatan: proteksi superadmin terakhir mencegah akun terakhir diturunkan /
--   dinonaktifkan; penonaktifan di auth.users (ban) tetap mungkin dari
--   Supabase Dashboard bila darurat.
-- ============================================================================
