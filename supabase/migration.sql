-- ============================================================================
-- SIREK - Sistem Rekrutmen SDM Kesehatan Kabupaten Kutai Kartanegara
-- MIGRATION SUPABASE (jalankan seluruh file di SQL Editor Supabase)
-- ============================================================================
-- Isi:
--   1. Ekstensi & sequence
--   2. Enum tipe
--   3. Fungsi helper peran (RBAC)
--   4. Tabel (32 tabel) + constraint + relasi
--   5. Indeks
--   6. Trigger (updated_at, akun baru, proteksi eskalasi peran)
--   7. Row Level Security (RLS) seluruh tabel
--   8. Fungsi bisnis (RPC, security definer, anti-manipulasi)
--   9. Seed konfigurasi sistem
-- ============================================================================

-- 1. EKSTENSI & SEQUENCE ------------------------------------------------------
create extension if not exists "pgcrypto";
create sequence if not exists public.sirek_participant_seq start 1;

-- 2. ENUM --------------------------------------------------------------------
create type public.user_role_t        as enum ('applicant', 'team', 'examiner', 'interviewer');
create type public.formation_status_t as enum ('draft', 'open', 'closed');
create type public.application_status_t as enum ('submitted', 'under_review', 'in_progress', 'rejected', 'completed');
create type public.stage_status_t     as enum ('pending', 'scheduled', 'ongoing', 'passed', 'failed');
create type public.doc_status_t       as enum ('unverified', 'approved', 'revision');
create type public.announcement_category_t as enum ('urgent', 'important', 'normal');
create type public.cbt_session_status_t as enum ('ongoing', 'submitted', 'graded', 'abandoned');
create type public.final_status_t     as enum ('passed', 'failed');
create type public.recommendation_t   as enum ('recommended', 'not_recommended');

-- 4. TABEL --------------------------------------------------------------------

-- 4.1 profiles (akun & peran)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role user_role_t not null default 'applicant',
  phone text,
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.2 user_roles (riwayat penugasan peran)
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role user_role_t not null,
  is_active boolean not null default true,
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now()
);

-- 4.3 applicants (ringkasan akun pelamar)
create table public.applicants (
  id uuid primary key references public.profiles(id) on delete cascade,
  full_name text not null default '',
  phone text,
  gender text check (gender in ('L', 'P')),
  is_profile_complete boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.4 applicant_biodata (biodata lengkap pelamar)
create table public.applicant_biodata (
  id uuid primary key references public.profiles(id) on delete cascade,
  nik char(16) not null check (nik ~ '^[0-9]{16}$'),
  place_of_birth text,
  date_of_birth date,
  gender text check (gender in ('L', 'P')),
  address text,
  province text,
  regency text,
  phone text check (phone is null or phone ~* '^(\+62|62|0)[0-9]{8,13}$'),
  email text,
  religion text,
  education_level text,
  major text,
  institution text,
  graduation_year int check (graduation_year is null or graduation_year between 1970 and 2100),
  profession text,
  str_number text,
  str_expiry_date date,
  work_experience text,
  certification text,
  updated_at timestamptz not null default now()
);

-- 4.5 formations (formasi & lowongan)
create table public.formations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit_placement text not null,
  profession text not null,
  description text,
  quota int not null default 1 check (quota > 0),
  required_documents text[] not null default '{}',
  registration_open timestamptz,
  registration_close timestamptz,
  status formation_status_t not null default 'draft',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.6 formation_requirements (persyaratan umum & khusus)
create table public.formation_requirements (
  id uuid primary key default gen_random_uuid(),
  formation_id uuid not null references public.formations(id) on delete cascade,
  requirement text not null,
  is_special boolean not null default false,
  sort_order int not null default 0
);

-- 4.7 applications (pengajuan lamaran)
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  formation_id uuid not null references public.formations(id) on delete cascade,
  participant_no text not null unique,
  status application_status_t not null default 'submitted',
  current_stage int not null default 2 check (current_stage between 2 and 7),
  applied_at timestamptz not null default now(),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (applicant_id, formation_id)
);

-- 4.8 applicant_documents (metadata dokumen; file fisik di Google Drive)
create table public.applicant_documents (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  doc_type text not null,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null check (file_size > 0),
  drive_file_id text not null,
  notes text,
  verification_status doc_status_t not null default 'unverified',
  verification_notes text,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.9 announcements (pengumuman resmi)
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  category announcement_category_t not null default 'normal',
  audience user_role_t not null default 'applicant',
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.10 announcement_attachments (lampiran PDF pengumuman)
create table public.announcement_attachments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  file_name text not null,
  drive_file_id text not null,
  mime_type text not null,
  file_size bigint not null default 0,
  created_at timestamptz not null default now()
);

-- 4.11 selection_stages (status tiap tahapan per lamaran)
create table public.selection_stages (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  stage_no int not null check (stage_no between 1 and 7),
  status stage_status_t not null default 'pending',
  score numeric(5,2),
  notes text,
  result_published boolean not null default false,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, stage_no)
);

-- 4.12 selection_schedules (jadwal resmi tiap tahapan)
create table public.selection_schedules (
  id uuid primary key default gen_random_uuid(),
  stage_no int not null check (stage_no between 2 and 7),
  formation_id uuid references public.formations(id) on delete cascade, -- null = semua formasi
  title text not null,
  instructions text,
  location text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  is_active boolean not null default true,
  cbt_bank_id uuid, -- khusus tahap CBT
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.13 administrative_verifications (hasil verifikasi berkas)
create table public.administrative_verifications (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications(id) on delete cascade,
  verifier_id uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revision')),
  checklist jsonb not null default '{}',
  notes text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.14-4.16 bank soal CBT
create table public.cbt_question_banks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  formation_id uuid references public.formations(id) on delete set null,
  duration_minutes int not null default 60 check (duration_minutes between 5 and 300),
  number_of_questions int not null default 20 check (number_of_questions between 1 and 200),
  passing_score numeric(5,2) not null default 60 check (passing_score >= 0 and passing_score <= 100),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cbt_questions (
  id uuid primary key default gen_random_uuid(),
  bank_id uuid not null references public.cbt_question_banks(id) on delete cascade,
  question_text text not null,
  points int not null default 1 check (points between 1 and 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cbt_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.cbt_questions(id) on delete cascade,
  option_text text not null,
  is_correct boolean not null default false,
  sort_order int not null default 0
);

-- 4.17-4.19 sesi, jawaban, hasil CBT
create table public.cbt_sessions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  bank_id uuid not null references public.cbt_question_banks(id),
  question_ids uuid[] not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  status cbt_session_status_t not null default 'ongoing',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, bank_id)
);

create table public.cbt_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.cbt_sessions(id) on delete cascade,
  question_id uuid not null references public.cbt_questions(id) on delete cascade,
  option_id uuid references public.cbt_options(id) on delete set null,
  is_flagged boolean not null default false,
  answered_at timestamptz not null default now(),
  unique (session_id, question_id)
);

create table public.cbt_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.cbt_sessions(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  score numeric(5,2) not null,
  correct_count int not null default 0,
  total_questions int not null default 0,
  is_published boolean not null default false,
  published_at timestamptz,
  graded_at timestamptz not null default now()
);

-- 4.20 skill_tests (jadwal tes keterampilan per lamaran)
create table public.skill_tests (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  skill_kind text not null default 'Keterampilan Klinis',
  title text not null,
  instructions text,
  location text,
  scheduled_at timestamptz not null,
  end_at timestamptz,
  status stage_status_t not null default 'scheduled',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id)
);

-- 4.21 skill_assessments (penilaian penguji)
create table public.skill_assessments (
  id uuid primary key default gen_random_uuid(),
  skill_test_id uuid not null references public.skill_tests(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  examiner_id uuid not null references public.profiles(id),
  score numeric(5,2) check (score between 0 and 100),
  notes text,
  recommendation recommendation_t,
  published boolean not null default false,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (skill_test_id, examiner_id)
);

-- 4.22 interview_schedules
create table public.interview_schedules (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  scheduled_at timestamptz not null,
  location text,
  meet_link text,
  instructions text,
  status stage_status_t not null default 'scheduled',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id)
);

-- 4.23 interview_assessments (penilaian pewawancara per indikator)
create table public.interview_assessments (
  id uuid primary key default gen_random_uuid(),
  interview_schedule_id uuid not null references public.interview_schedules(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  interviewer_id uuid not null references public.profiles(id),
  scores jsonb not null default '{}', -- {"komunikasi": 16, ...}
  total numeric(5,2) check (total between 0 and 100),
  recommendation recommendation_t,
  notes text,
  published boolean not null default false,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (interview_schedule_id, interviewer_id)
);

-- 4.24 medical_examinations (tes kesehatan)
create table public.medical_examinations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  scheduled_at timestamptz not null,
  location text,
  instructions text,
  status stage_status_t not null default 'scheduled',
  result_summary text,
  notes text,
  examined_by text,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id)
);

-- 4.25 final_results (hasil akhir)
create table public.final_results (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications(id) on delete cascade,
  status final_status_t not null,
  placement_unit text,
  follow_up text,
  is_published boolean not null default false,
  published_at timestamptz,
  decided_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4.26-4.27 penguji & pewawancara
create table public.examiners (
  id uuid primary key references public.profiles(id) on delete cascade,
  employee_no text,
  expertise text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.interviewers (
  id uuid primary key references public.profiles(id) on delete cascade,
  employee_no text,
  expertise text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4.28-4.29 penugasan
create table public.examiner_assignments (
  id uuid primary key default gen_random_uuid(),
  examiner_id uuid not null references public.profiles(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  skill_test_id uuid not null references public.skill_tests(id) on delete cascade,
  assigned_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (examiner_id, skill_test_id)
);

create table public.interviewer_assignments (
  id uuid primary key default gen_random_uuid(),
  interviewer_id uuid not null references public.profiles(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  interview_schedule_id uuid not null references public.interview_schedules(id) on delete cascade,
  assigned_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (interviewer_id, interview_schedule_id)
);

-- 4.30 notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  type text not null default 'info',
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 4.31 activity_logs (audit log)
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  user_email text,
  role text,
  action text not null,
  entity text,
  entity_id uuid,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- 4.32 system_settings (konfigurasi sistem)
create table public.system_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- 3. FUNGSI HELPER PERAN (dipakai kebijakan RLS) ------------------------------
create or replace function public.app_role()
returns user_role_t
language sql stable security definer set search_path = public as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.is_active = true;
$$;

create or replace function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() = 'team', false);
$$;

create or replace function public.is_applicant() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() = 'applicant', false);
$$;

create or replace function public.is_examiner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() = 'examiner', false);
$$;

create or replace function public.is_interviewer() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.app_role() = 'interviewer', false);
$$;


-- 5. INDEKS -------------------------------------------------------------------
create index idx_profiles_role            on public.profiles(role);
create index idx_applications_applicant   on public.applications(applicant_id);
create index idx_applications_formation   on public.applications(formation_id);
create index idx_applications_status      on public.applications(status);
create index idx_applications_stage       on public.applications(current_stage);
create index idx_documents_applicant      on public.applicant_documents(applicant_id);
create index idx_documents_status         on public.applicant_documents(verification_status);
create index idx_documents_drive          on public.applicant_documents(drive_file_id);
create index idx_stages_application       on public.selection_stages(application_id);
create index idx_schedules_stage          on public.selection_schedules(stage_no, is_active);
create index idx_schedules_formation      on public.selection_schedules(formation_id);
create index idx_announcements_published  on public.announcements(is_published, published_at desc);
create index idx_questions_bank           on public.cbt_questions(bank_id);
create index idx_options_question         on public.cbt_options(question_id);
create index idx_sessions_application     on public.cbt_sessions(application_id);
create index idx_answers_session          on public.cbt_answers(session_id);
create index idx_results_application      on public.cbt_results(application_id);
create index idx_skilltests_application   on public.skill_tests(application_id);
create index idx_skillassess_app          on public.skill_assessments(application_id);
create index idx_interviewsch_application on public.interview_schedules(application_id);
create index idx_interviewassess_app      on public.interview_assessments(application_id);
create index idx_medical_application      on public.medical_examinations(application_id);
create index idx_final_application        on public.final_results(application_id);
create index idx_examinerassign_examiner  on public.examiner_assignments(examiner_id);
create index idx_interviewerassign_user   on public.interviewer_assignments(interviewer_id);
create index idx_notifications_user       on public.notifications(user_id, is_read);
create index idx_logs_user                on public.activity_logs(user_id);
create index idx_logs_created             on public.activity_logs(created_at desc);

-- 6. TRIGGER ------------------------------------------------------------------

-- 6.1 updated_at otomatis
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','applicants','applicant_biodata','formations','applications',
    'applicant_documents','announcements','selection_stages','selection_schedules',
    'administrative_verifications','cbt_question_banks','cbt_questions',
    'cbt_sessions','skill_tests','skill_assessments','interview_schedules',
    'interview_assessments','medical_examinations','final_results','system_settings'
  ] loop
    execute format('drop trigger if exists trg_touch_%1$s on public.%1$s;
      create trigger trg_touch_%1$s before update on public.%1$s
      for each row execute function public.touch_updated_at();', t);
  end loop;
end $$;

-- 6.2 akun baru -> profile + applicants + biodata kosong
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          'applicant')
  on conflict (id) do nothing;

  insert into public.applicants (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;

  return new;
exception when others then
  return new; -- jangan gagalkan pendaftaran akun
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 6.3 proteksi eskalasi peran (hanya tim boleh ubah role/is_active akun lain)
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role) or (new.is_active is distinct from old.is_active) then
    if coalesce(public.app_role()::text, '') <> 'team' and auth.uid() is not null
       and auth.uid() <> new.id then
      raise exception 'Hanya Tim Rekrutmen yang dapat mengubah peran atau status aktif akun lain.';
    end if;
    if auth.uid() = new.id and (new.role is distinct from old.role) then
      raise exception 'Peran akun tidak dapat diubah sendiri.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profiles on public.profiles;
create trigger trg_protect_profiles before update on public.profiles
for each row execute function public.protect_profile_columns();

-- 7. ROW LEVEL SECURITY -------------------------------------------------------
alter table public.profiles                  enable row level security;
alter table public.user_roles                enable row level security;
alter table public.applicants                enable row level security;
alter table public.applicant_biodata         enable row level security;
alter table public.formations                enable row level security;
alter table public.formation_requirements    enable row level security;
alter table public.applications              enable row level security;
alter table public.applicant_documents       enable row level security;
alter table public.announcements             enable row level security;
alter table public.announcement_attachments  enable row level security;
alter table public.selection_stages          enable row level security;
alter table public.selection_schedules       enable row level security;
alter table public.administrative_verifications enable row level security;
alter table public.cbt_question_banks        enable row level security;
alter table public.cbt_questions             enable row level security;
alter table public.cbt_options               enable row level security;
alter table public.cbt_sessions              enable row level security;
alter table public.cbt_answers               enable row level security;
alter table public.cbt_results               enable row level security;
alter table public.skill_tests               enable row level security;
alter table public.skill_assessments         enable row level security;
alter table public.interview_schedules       enable row level security;
alter table public.interview_assessments     enable row level security;
alter table public.medical_examinations      enable row level security;
alter table public.final_results             enable row level security;
alter table public.examiners                 enable row level security;
alter table public.interviewers              enable row level security;
alter table public.examiner_assignments      enable row level security;
alter table public.interviewer_assignments   enable row level security;
alter table public.notifications             enable row level security;
alter table public.activity_logs             enable row level security;
alter table public.system_settings           enable row level security;

-- profiles
create policy p_profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_team());
create policy p_profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_team())
  with check (id = auth.uid() or public.is_team());

-- user_roles: baca sendiri/tim; tulis hanya tim (biasanya lewat RPC)
create policy p_userroles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_team());
create policy p_userroles_write on public.user_roles for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- applicants
create policy p_applicants_select on public.applicants for select to authenticated
  using (id = auth.uid() or public.is_team() or public.is_examiner() or public.is_interviewer());
create policy p_applicants_write on public.applicants for update to authenticated
  using (id = auth.uid() or public.is_team())
  with check (id = auth.uid() or public.is_team());

-- applicant_biodata (penguji/pewawancara TIDAK berbasis tabel langsung -> NIK aman)
create policy p_bio_select on public.applicant_biodata for select to authenticated
  using (id = auth.uid() or public.is_team());
create policy p_bio_insert on public.applicant_biodata for insert to authenticated
  with check (id = auth.uid() or public.is_team());
create policy p_bio_update on public.applicant_biodata for update to authenticated
  using (id = auth.uid() or public.is_team())
  with check (id = auth.uid() or public.is_team());

-- formations & requirements: semua pengguna terautentikasi boleh membaca
create policy p_formations_select on public.formations for select to authenticated using (true);
create policy p_formations_write on public.formations for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_formreq_select on public.formation_requirements for select to authenticated using (true);
create policy p_formreq_write on public.formation_requirements for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- applications: pelamar hanya miliknya; tulis via RPC submit_application
create policy p_apps_select on public.applications for select to authenticated
  using (applicant_id = auth.uid() or public.is_team());
create policy p_apps_update on public.applications for update to authenticated
  using (public.is_team()) with check (public.is_team());

-- dokumen: pelamar miliknya; tim verifikasi; penguji/pewawancara tidak ada akses
create policy p_docs_select on public.applicant_documents for select to authenticated
  using (applicant_id = auth.uid() or public.is_team());
create policy p_docs_insert on public.applicant_documents for insert to authenticated
  with check (applicant_id = auth.uid());
create policy p_docs_update on public.applicant_documents for update to authenticated
  using (applicant_id = auth.uid() or public.is_team())
  with check (applicant_id = auth.uid() or public.is_team());

-- announcements
create policy p_ann_select on public.announcements for select to authenticated
  using (public.is_team() or (is_published = true));
create policy p_ann_write on public.announcements for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_annatt_select on public.announcement_attachments for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.announcements a
    where a.id = announcement_id and a.is_published = true));
create policy p_annatt_write on public.announcement_attachments for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- selection_stages: pelamar hanya baris yang sudah dipublikasi (detail via RPC)
create policy p_stages_select on public.selection_stages for select to authenticated
  using (public.is_team() or (
    result_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid())));
create policy p_stages_write on public.selection_stages for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- jadwal: semua terautentikasi membaca
create policy p_sched_select on public.selection_schedules for select to authenticated using (true);
create policy p_sched_write on public.selection_schedules for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- verifikasi administrasi: pelamar melihat miliknya
create policy p_adminver_select on public.administrative_verifications for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()));
create policy p_adminver_write on public.administrative_verifications for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- CBT: bank/soal/opsi hanya tim (pelamar lewat RPC tanpa kunci jawaban)
create policy p_bank_select on public.cbt_question_banks for select to authenticated
  using (public.is_team());
create policy p_bank_write on public.cbt_question_banks for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_q_select on public.cbt_questions for select to authenticated
  using (public.is_team());
create policy p_q_write on public.cbt_questions for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_opt_select on public.cbt_options for select to authenticated
  using (public.is_team());
create policy p_opt_write on public.cbt_options for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- sesi & jawaban CBT: pelamar melihat miliknya untuk resume; tulis via RPC
create policy p_session_select on public.cbt_sessions for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()));
create policy p_answers_select on public.cbt_answers for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.cbt_sessions s
    join public.applications ap on ap.id = s.application_id
    where s.id = session_id and ap.applicant_id = auth.uid()));

-- hasil CBT: pelamar hanya jika dipublikasi
create policy p_cbtr_select on public.cbt_results for select to authenticated
  using (public.is_team() or (
    is_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid())));
create policy p_cbtr_write on public.cbt_results for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- tes skill
create policy p_skilltest_select on public.skill_tests for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid())
    or (public.is_examiner() and exists (
    select 1 from public.examiner_assignments ea
    where ea.application_id = skill_tests.application_id and ea.examiner_id = auth.uid())));
create policy p_skilltest_write on public.skill_tests for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_skillassess_select on public.skill_assessments for select to authenticated
  using (public.is_team() or (examiner_id = auth.uid()) or (
    published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid())));
create policy p_skillassess_write on public.skill_assessments for all to authenticated
  using (public.is_team() or examiner_id = auth.uid())
  with check (public.is_team() or examiner_id = auth.uid());

-- wawancara
create policy p_intsch_select on public.interview_schedules for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid())
    or (public.is_interviewer() and exists (
    select 1 from public.interviewer_assignments ia
    where ia.application_id = interview_schedules.application_id and ia.interviewer_id = auth.uid())));
create policy p_intsch_write on public.interview_schedules for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_intassess_select on public.interview_assessments for select to authenticated
  using (public.is_team() or (interviewer_id = auth.uid()) or (
    published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid())));
create policy p_intassess_write on public.interview_assessments for all to authenticated
  using (public.is_team() or interviewer_id = auth.uid())
  with check (public.is_team() or interviewer_id = auth.uid());

-- tes kesehatan
create policy p_medical_select on public.medical_examinations for select to authenticated
  using (public.is_team() or exists (
    select 1 from public.applications ap
    where ap.id = application_id and ap.applicant_id = auth.uid()));
create policy p_medical_write on public.medical_examinations for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- hasil akhir: pelamar hanya jika dipublikasi
create policy p_final_select on public.final_results for select to authenticated
  using (public.is_team() or (
    is_published = true and exists (
      select 1 from public.applications ap
      where ap.id = application_id and ap.applicant_id = auth.uid())));
create policy p_final_write on public.final_results for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- penguji & pewawancara
create policy p_examiners_select on public.examiners for select to authenticated
  using (id = auth.uid() or public.is_team() or public.is_applicant() or public.is_interviewer());
create policy p_examiners_write on public.examiners for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_interviewers_select on public.interviewers for select to authenticated
  using (id = auth.uid() or public.is_team() or public.is_applicant() or public.is_examiner());
create policy p_interviewers_write on public.interviewers for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- penugasan: hanya pemilik penugasan + tim
create policy p_exassign_select on public.examiner_assignments for select to authenticated
  using (examiner_id = auth.uid() or public.is_team());
create policy p_exassign_write on public.examiner_assignments for all to authenticated
  using (public.is_team()) with check (public.is_team());
create policy p_intassign_select on public.interviewer_assignments for select to authenticated
  using (interviewer_id = auth.uid() or public.is_team());
create policy p_intassign_write on public.interviewer_assignments for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- notifikasi: milik pengguna; tim boleh mengirim
create policy p_notif_select on public.notifications for select to authenticated
  using (user_id = auth.uid() or public.is_team());
create policy p_notif_insert on public.notifications for insert to authenticated
  with check (user_id = auth.uid() or public.is_team());
create policy p_notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid() or public.is_team())
  with check (user_id = auth.uid() or public.is_team());
create policy p_notif_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid() or public.is_team());

-- audit log: pengguna baca miliknya, tim semua; insert via RPC write_log
create policy p_logs_select on public.activity_logs for select to authenticated
  using (user_id = auth.uid() or public.is_team());

-- settings: semua terautentikasi baca; tim ubah
create policy p_settings_select on public.system_settings for select to authenticated using (true);
create policy p_settings_write on public.system_settings for all to authenticated
  using (public.is_team()) with check (public.is_team());

-- 8. FUNGSI BISNIS (RPC, security definer) ------------------------------------

-- 8.1 audit log
create or replace function public.write_log(
  p_action text, p_entity text default null, p_entity_id uuid default null, p_detail jsonb default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.activity_logs (user_id, user_email, role, action, entity, entity_id, detail)
  values (
    auth.uid(),
    (select email from public.profiles where id = auth.uid()),
    public.app_role()::text,
    p_action, p_entity, p_entity_id, p_detail
  );
end $$;

-- 8.2 pengajuan lamaran (validasi formasi terbuka + window pendaftaran)
create or replace function public.submit_application(p_formation_id uuid)
returns public.applications
language plpgsql security definer set search_path = public as $$
declare
  v_formation public.formations;
  v_app public.applications;
begin
  if public.app_role() is distinct from 'applicant' then
    raise exception 'Hanya pelamar yang dapat mengajukan lamaran.';
  end if;

  -- biodata & NIK wajib lengkap sebelum mendaftar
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

  -- inisialisasi seluruh tahapan; tahap 1 (pendaftaran) otomatis lulus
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

-- 8.3 keputusan kelulusan tahapan (hanya tim; kelulusan bertahap + audit)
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
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  if p_stage_no not between 2 and 6 then raise exception 'Tahapan tidak valid.'; end if;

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

-- 8.4 penetapan hasil akhir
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
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;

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

-- 8.5 publikasi nilai CBT oleh tim
create or replace function public.publish_cbt_result(p_application_id uuid, p_publish boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  update public.cbt_results
  set is_published = p_publish, published_at = case when p_publish then now() else null end
  where application_id = p_application_id;
  perform public.write_log('publish_cbt_result', 'applications', p_application_id,
    jsonb_build_object('publish', p_publish));
end $$;

-- 8.6 CBT: informasi sesi pelamar
create or replace function public.get_cbt_info(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_app public.applications;
  v_sched public.selection_schedules;
  v_bank public.cbt_question_banks;
  v_sess public.cbt_sessions;
  v_res public.cbt_results;
  v_out jsonb;
begin
  select * into v_app from public.applications
  where id = p_application_id and applicant_id = auth.uid();
  if not found then raise exception 'Lamaran tidak ditemukan.'; end if;

  select * into v_sched from public.selection_schedules
  where stage_no = 3 and is_active
    and (formation_id = v_app.formation_id or formation_id is null)
  order by start_at desc limit 1;

  v_out := jsonb_build_object(
    'schedule', case when v_sched.id is null then null else to_jsonb(v_sched) - 'created_by' - 'updated_at' end,
    'eligible', v_app.current_stage >= 3 and v_app.status <> 'rejected',
    'server_now', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  if v_sched.id is not null then
    v_out := v_out || jsonb_build_object('bank_id', v_sched.cbt_bank_id);
    if v_sched.cbt_bank_id is not null then
      select * into v_bank from public.cbt_question_banks where id = v_sched.cbt_bank_id;
      v_out := jsonb_build_object(
        'bank', case when v_bank.id is null then null else jsonb_build_object(
          'id', v_bank.id, 'name', v_bank.name, 'duration_minutes', v_bank.duration_minutes,
          'number_of_questions', v_bank.number_of_questions, 'passing_score', v_bank.passing_score
        ) end
      ) || v_out;
    end if;
  end if;

  select * into v_sess from public.cbt_sessions
  where application_id = p_application_id
  order by started_at desc limit 1;

  if v_sess.id is not null then
    v_out := v_out || jsonb_build_object('session', jsonb_build_object(
      'id', v_sess.id, 'status', v_sess.status, 'started_at', v_sess.started_at,
      'expires_at', v_sess.expires_at, 'submitted_at', v_sess.submitted_at,
      'expired', now() > v_sess.expires_at
    ));
  end if;

  select * into v_res from public.cbt_results where application_id = p_application_id;
  if v_res.id is not null then
    v_out := v_out || jsonb_build_object('result', case
      when v_res.is_published or public.is_team() then jsonb_build_object(
        'score', v_res.score, 'correct_count', v_res.correct_count,
        'total_questions', v_res.total_questions, 'is_published', v_res.is_published)
      else jsonb_build_object('is_published', false)
    end);
  end if;
  return v_out;
end $$;

-- 8.7 CBT: mulai / lanjutkan sesi (anti pengerjaan ganda)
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
  if public.app_role() is distinct from 'applicant' then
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

  -- satu sesi aktif/riwayat per lamaran: cegah pengerjaan ganda
  select * into v_sess from public.cbt_sessions where application_id = p_application_id;
  if found then
    if v_sess.status in ('submitted', 'graded') then
      raise exception 'Anda sudah menyelesaikan tes ini. Jawaban tidak dapat dikerjakan ulang.';
    end if;
    return v_sess; -- lanjutkan sesi berjalan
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

-- 8.8 CBT: ambil soal (TANPA kunci jawaban)
create or replace function public.get_cbt_questions(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sess public.cbt_sessions;
  v_app public.applications;
  v_out jsonb;
  v_q jsonb;
begin
  select * into v_sess from public.cbt_sessions s where s.id = p_session_id;
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  select * into v_app from public.applications ap
  where ap.id = v_sess.application_id and ap.applicant_id = auth.uid();
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  if v_sess.status <> 'ongoing' then raise exception 'Sesi sudah selesai.'; end if;

  v_out := '[]'::jsonb;
  for v_q in
    select jsonb_build_object(
      'id', q.id, 'question_text', q.question_text, 'points', q.points,
      'options', (
        select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'option_text', o.option_text)
                        order by o.sort_order, o.id), '[]'::jsonb)
        from public.cbt_options o where o.question_id = q.id)
    )
    from public.cbt_questions q
    join unnest(v_sess.question_ids) with ordinality as u(qid, ord) on q.id = u.qid
    order by u.ord
  loop
    v_out := v_out || to_jsonb(v_q);
  end loop;
  return v_out;
end $$;

-- 8.9 CBT: simpan jawaban (autosave berkala, validasi sisi server)
create or replace function public.save_cbt_answer(
  p_session_id uuid, p_question_id uuid, p_option_id uuid, p_flagged boolean default false
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_sess public.cbt_sessions;
  v_count int;
begin
  select s.* into v_sess
  from public.cbt_sessions s join public.applications ap on ap.id = s.application_id
  where s.id = p_session_id and ap.applicant_id = auth.uid();
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  if v_sess.status <> 'ongoing' then raise exception 'Sesi sudah selesai.'; end if;
  if now() > v_sess.expires_at then raise exception 'Waktu tes sudah habis. Tekan Kirim Jawaban.'; end if;
  if not (p_question_id = any (v_sess.question_ids)) then
    raise exception 'Soal tidak termasuk sesi ini.';
  end if;

  insert into public.cbt_answers (session_id, question_id, option_id, is_flagged, answered_at)
  values (p_session_id, p_question_id, p_option_id, p_flagged, now())
  on conflict (session_id, question_id) do update set
    option_id = excluded.option_id, is_flagged = excluded.is_flagged, answered_at = now();

  select count(*) into v_count from public.cbt_answers where session_id = p_session_id;
  return v_count;
end $$;

-- 8.10 CBT: tandai soal (flag) tanpa mengubah jawaban
create or replace function public.flag_cbt_question(p_session_id uuid, p_question_id uuid, p_flagged boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare v_sess public.cbt_sessions;
begin
  select s.* into v_sess
  from public.cbt_sessions s join public.applications ap on ap.id = s.application_id
  where s.id = p_session_id and ap.applicant_id = auth.uid();
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  if v_sess.status <> 'ongoing' then raise exception 'Sesi sudah selesai.'; end if;
  update public.cbt_answers set is_flagged = p_flagged
  where session_id = p_session_id and question_id = p_question_id;
end $$;

-- 8.11 CBT: kirim & nilai otomatis (skor dihitung server, tidak dari client)
create or replace function public.submit_cbt_session(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sess public.cbt_sessions;
  v_app public.applications;
  v_total int;
  v_correct int;
  v_score numeric;
begin
  select * into v_sess from public.cbt_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  select * into v_app from public.applications ap
  where ap.id = v_sess.application_id and ap.applicant_id = auth.uid();
  if not found then raise exception 'Sesi tidak ditemukan.'; end if;
  if v_sess.status in ('submitted', 'graded') then
    raise exception 'Jawaban sudah pernah dikirim.';
  end if;

  update public.cbt_sessions
  set status = 'graded', submitted_at = now()
  where id = p_session_id;

  v_total := cardinality(v_sess.question_ids);
  select count(*) into v_correct
  from public.cbt_answers a
  join public.cbt_options o on o.id = a.option_id
  where a.session_id = p_session_id and o.is_correct = true;

  v_score := case when v_total > 0 then round(v_correct::numeric / v_total * 100, 2) else 0 end;

  insert into public.cbt_results
    (session_id, application_id, score, correct_count, total_questions, is_published)
  values (p_session_id, v_app.id, v_score, v_correct, v_total, false)
  on conflict (session_id) do nothing;

  insert into public.notifications (user_id, title, body, type, link)
  values (v_app.applicant_id, 'CBT Terkirim',
    'Jawaban CBT Anda berhasil dikirim dan dinilai otomatis. Nilai akan tampil setelah dipublikasi panitia.',
    'success', '#/cbt');

  perform public.write_log('submit_cbt_session', 'cbt_sessions', p_session_id,
    jsonb_build_object('score', v_score));
  return jsonb_build_object('score', v_score, 'correct_count', v_correct, 'total_questions', v_total);
end $$;

-- 8.12 progres tahapan pelamar (skor disembunyikan sebelum publikasi)
create or replace function public.get_my_stage_progress(p_application_id uuid)
returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'stage_no', s.stage_no, 'status', s.status,
      'score', case when s.result_published then s.score else null end,
      'notes', case when s.result_published then s.notes else null end,
      'decided_at', case when s.result_published then s.decided_at else null end
    ) order by s.stage_no), '[]'::jsonb)
  from public.selection_stages s
  join public.applications ap on ap.id = s.application_id
  where s.application_id = p_application_id and ap.applicant_id = auth.uid();
$$;

-- 8.13 dashboard pelamar (satu panggilan, hemat resource)
create or replace function public.get_applicant_dashboard()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
begin
  select jsonb_build_object(
    'profile', (select to_jsonb(p) - 'email' from public.profiles p where p.id = v_uid),
    'biodata', (select to_jsonb(b) from public.applicant_biodata b where b.id = v_uid),
    'applications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ap.id, 'participant_no', ap.participant_no, 'status', ap.status,
        'current_stage', ap.current_stage, 'applied_at', ap.applied_at,
        'formation_name', f.name, 'formation_unit', f.unit_placement,
        'formation_quota', f.quota, 'formation_code', f.code
      ) order by ap.applied_at desc)
      from public.applications ap join public.formations f on f.id = ap.formation_id
      where ap.applicant_id = v_uid), '[]'::jsonb),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'application_id', s.application_id, 'stage_no', s.stage_no, 'status', s.status,
        'score', case when s.result_published then s.score else null end
      ))
      from public.selection_stages s join public.applications ap on ap.id = s.application_id
      where ap.applicant_id = v_uid and s.result_published), '[]'::jsonb),
    'docs', jsonb_build_object(
      'total', (select count(*) from public.applicant_documents d where d.applicant_id = v_uid),
      'approved', (select count(*) from public.applicant_documents d where d.applicant_id = v_uid and d.verification_status = 'approved'),
      'pending', (select count(*) from public.applicant_documents d where d.applicant_id = v_uid and d.verification_status = 'unverified'),
      'revision', (select count(*) from public.applicant_documents d where d.applicant_id = v_uid and d.verification_status = 'revision')),
    'next_schedules', coalesce((
      select jsonb_agg(x order by x->>'start_at')
      from (
        select jsonb_build_object('title', sc.title, 'start_at', sc.start_at, 'end_at', sc.end_at,
                 'location', sc.location, 'stage_no', sc.stage_no) as x
        from public.selection_schedules sc
        where sc.is_active and sc.stage_no = 3
          and sc.end_at > now()
          and exists (select 1 from public.applications ap
                      where ap.applicant_id = v_uid and ap.current_stage >= 3
                        and (sc.formation_id = ap.formation_id or sc.formation_id is null))
        union all
        select jsonb_build_object('title', 'Tes Keterampilan: ' || st.title, 'start_at', st.scheduled_at, 'end_at', st.end_at,
                 'location', st.location, 'stage_no', 4) as x
        from public.skill_tests st
        where st.scheduled_at > now() and exists (
          select 1 from public.applications ap where ap.id = st.application_id
            and ap.applicant_id = v_uid and ap.current_stage >= 4)
        union all
        select jsonb_build_object('title', 'Wawancara', 'start_at', iv.scheduled_at, 'end_at', null,
                 'location', coalesce(iv.location, iv.meet_link), 'stage_no', 5) as x
        from public.interview_schedules iv
        where iv.scheduled_at > now() and exists (
          select 1 from public.applications ap where ap.id = iv.application_id
            and ap.applicant_id = v_uid and ap.current_stage >= 5)
        union all
        select jsonb_build_object('title', 'Tes Kesehatan', 'start_at', me.scheduled_at, 'end_at', null,
                 'location', me.location, 'stage_no', 6) as x
        from public.medical_examinations me
        where me.scheduled_at > now() and exists (
          select 1 from public.applications ap where ap.id = me.application_id
            and ap.applicant_id = v_uid and ap.current_stage >= 6)
      ) s limit 5), '[]'::jsonb),
    'unread_notifications', (select count(*) from public.notifications n where n.user_id = v_uid and not n.is_read),
    'announcements', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'category', a.category,
                 'published_at', a.published_at) order by a.published_at desc)
      from (select * from public.announcements where is_published and audience in ('applicant','team')
            order by published_at desc limit 4) a), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- 8.14 detail verifikasi tim (satu panggilan)
create or replace function public.get_verification_detail(p_application_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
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

-- 8.15 dashboard statistik tim (satu panggilan, hanya tim)
create or replace function public.get_team_dashboard_stats()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_out jsonb;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  select jsonb_build_object(
    'applicants_total',   (select count(*) from public.profiles where role = 'applicant'),
    'applications_total', (select count(*) from public.applications),
    'formations_total',   (select count(*) from public.formations),
    'quota_total',        (select coalesce(sum(quota), 0) from public.formations),
    'docs_pending',       (select count(*) from public.applicant_documents where verification_status = 'unverified'),
    'admin_passed',       (select count(*) from public.selection_stages where stage_no = 2 and status = 'passed'),
    'admin_failed',       (select count(*) from public.selection_stages where stage_no = 2 and status = 'failed'),
    'cbt_participants',   (select count(*) from public.cbt_results),
    'cbt_passed',         (select count(*) from public.selection_stages where stage_no = 3 and status = 'passed'),
    'cbt_failed',         (select count(*) from public.selection_stages where stage_no = 3 and status = 'failed'),
    'skill_participants', (select count(*) from public.skill_assessments),
    'skill_passed',       (select count(*) from public.selection_stages where stage_no = 4 and status = 'passed'),
    'interview_participants', (select count(*) from public.interview_assessments),
    'interview_passed',   (select count(*) from public.selection_stages where stage_no = 5 and status = 'passed'),
    'medical_participants', (select count(*) from public.medical_examinations where status in ('passed','failed')),
    'medical_passed',     (select count(*) from public.selection_stages where stage_no = 6 and status = 'passed'),
    'final_passed',       (select count(*) from public.final_results where status = 'passed'),
    'final_failed',       (select count(*) from public.final_results where status = 'failed'),
    'per_formation', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'code', f.code, 'name', f.name, 'profession', f.profession,
        'unit', f.unit_placement, 'quota', f.quota, 'applicants', coalesce(c.cnt, 0)
      ) order by f.code)
      from public.formations f
      left join (select formation_id, count(*) cnt from public.applications group by formation_id) c
        on c.formation_id = f.id), '[]'::jsonb),
    'by_profession', coalesce((
      select jsonb_agg(jsonb_build_object('profession', p.profession, 'count', p.cnt) order by p.cnt desc)
      from (
        select f.profession, coalesce(sum(c.cnt), 0) cnt
        from public.formations f
        left join (select formation_id, count(*) cnt from public.applications group by formation_id) c
          on c.formation_id = f.id
        group by f.profession
      ) p), '[]'::jsonb),
    'by_stage', coalesce((
      select jsonb_agg(jsonb_build_object('stage_no', ap.current_stage, 'count', cnt))
      from (select current_stage, count(*) cnt from public.applications group by current_stage) ap), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- 8.16 penugasan penguji (daftar peserta, NIK disamarkan)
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
    where ea.examiner_id = auth.uid()
  ) t;
$$;

-- 8.17 penugasan pewawancara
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
    where ia.interviewer_id = auth.uid()
  ) t;
$$;

-- 8.18 simpan penilaian penguji
create or replace function public.upsert_skill_assessment(
  p_assignment_id uuid, p_score numeric, p_notes text, p_recommendation text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_assign public.examiner_assignments;
begin
  if public.app_role() is distinct from 'examiner' then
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

-- 8.19 simpan penilaian pewawancara (total dihitung server per indikator)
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
  if public.app_role() is distinct from 'interviewer' then
    raise exception 'Hanya pewawancara yang dapat mengisi penilaian ini.';
  end if;
  select * into v_assign from public.interviewer_assignments
  where id = p_assignment_id and interviewer_id = auth.uid();
  if not found then raise exception 'Penugasan tidak ditemukan.'; end if;
  if p_recommendation not in ('recommended', 'not_recommended') then
    raise exception 'Rekomendasi tidak valid.';
  end if;

  -- validasi indikator: hanya kriteria resmi, nilai 0-20, total maks 100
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

-- 8.20 manajemen akun (hanya tim)
create or replace function public.set_user_role(p_user_id uuid, p_role user_role_t)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  update public.profiles set role = p_role where id = p_user_id;
  insert into public.user_roles (user_id, role, is_active, assigned_by)
  values (p_user_id, p_role, true, auth.uid());
  perform public.write_log('set_user_role', 'profiles', p_user_id,
    jsonb_build_object('role', p_role::text));
end $$;

create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  update public.profiles set is_active = p_active where id = p_user_id;
  perform public.write_log('set_user_active', 'profiles', p_user_id,
    jsonb_build_object('active', p_active));
end $$;

-- 8.21 kirim notifikasi massal (hanya tim)
create or replace function public.notify_users(
  p_user_ids uuid[], p_title text, p_body text, p_type text default 'info', p_link text default null
) returns int
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  insert into public.notifications (user_id, title, body, type, link)
  select uid, p_title, p_body, p_type, p_link from unnest(p_user_ids) as uid;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- 8.22 jadwal tahapan massal (skill/wawancara/kesehatan) untuk formasi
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
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  if p_stage_no not in (4, 5, 6) then raise exception 'Tahapan massal hanya untuk tes skill, wawancara, atau kesehatan.'; end if;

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

-- 8.23 penugasan penguji/pewawancara massal per formasi
create or replace function public.bulk_assign(
  p_stage_no int, p_formation_id uuid, p_user_id uuid
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_rec record;
begin
  if not public.is_team() then raise exception 'Hanya Tim Rekrutmen berwenang.'; end if;
  if p_stage_no = 4 then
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

-- 8.24 rekap nilai seluruh tahapan (tim)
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
    where public.is_team() and (p_formation_id is null or ap.formation_id = p_formation_id)
  ) t;
$$;

-- 9. GRANTS RPC ---------------------------------------------------------------
revoke execute on function public.submit_application(uuid) from public, anon;
revoke execute on function public.decide_stage(uuid, int, boolean, numeric, text, boolean) from public, anon;
revoke execute on function public.set_final_result(uuid, boolean, text, text, boolean) from public, anon;
revoke execute on function public.publish_cbt_result(uuid, boolean) from public, anon;
revoke execute on function public.get_cbt_info(uuid) from public, anon;
revoke execute on function public.start_cbt_session(uuid) from public, anon;
revoke execute on function public.get_cbt_questions(uuid) from public, anon;
revoke execute on function public.save_cbt_answer(uuid, uuid, uuid, boolean) from public, anon;
revoke execute on function public.flag_cbt_question(uuid, uuid, boolean) from public, anon;
revoke execute on function public.submit_cbt_session(uuid) from public, anon;
revoke execute on function public.get_my_stage_progress(uuid) from public, anon;
revoke execute on function public.get_applicant_dashboard() from public, anon;
revoke execute on function public.get_verification_detail(uuid) from public, anon;
revoke execute on function public.get_team_dashboard_stats() from public, anon;
revoke execute on function public.get_examiner_assignments() from public, anon;
revoke execute on function public.get_interviewer_assignments() from public, anon;
revoke execute on function public.upsert_skill_assessment(uuid, numeric, text, text) from public, anon;
revoke execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) from public, anon;
revoke execute on function public.set_user_role(uuid, user_role_t) from public, anon;
revoke execute on function public.set_user_active(uuid, boolean) from public, anon;
revoke execute on function public.notify_users(uuid[], text, text, text, text) from public, anon;
revoke execute on function public.bulk_create_stage_schedule(int, uuid, text, timestamptz, text, text, text) from public, anon;
revoke execute on function public.bulk_assign(int, uuid, uuid) from public, anon;
revoke execute on function public.get_rekap(uuid) from public, anon;
revoke execute on function public.write_log(text, text, uuid, jsonb) from public, anon;

grant execute on function public.submit_application(uuid) to authenticated;
grant execute on function public.decide_stage(uuid, int, boolean, numeric, text, boolean) to authenticated;
grant execute on function public.set_final_result(uuid, boolean, text, text, boolean) to authenticated;
grant execute on function public.publish_cbt_result(uuid, boolean) to authenticated;
grant execute on function public.get_cbt_info(uuid) to authenticated;
grant execute on function public.start_cbt_session(uuid) to authenticated;
grant execute on function public.get_cbt_questions(uuid) to authenticated;
grant execute on function public.save_cbt_answer(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.flag_cbt_question(uuid, uuid, boolean) to authenticated;
grant execute on function public.submit_cbt_session(uuid) to authenticated;
grant execute on function public.get_my_stage_progress(uuid) to authenticated;
grant execute on function public.get_applicant_dashboard() to authenticated;
grant execute on function public.get_verification_detail(uuid) to authenticated;
grant execute on function public.get_team_dashboard_stats() to authenticated;
grant execute on function public.get_examiner_assignments() to authenticated;
grant execute on function public.get_interviewer_assignments() to authenticated;
grant execute on function public.upsert_skill_assessment(uuid, numeric, text, text) to authenticated;
grant execute on function public.upsert_interview_assessment(uuid, jsonb, text, text) to authenticated;
grant execute on function public.set_user_role(uuid, user_role_t) to authenticated;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
grant execute on function public.notify_users(uuid[], text, text, text, text) to authenticated;
grant execute on function public.bulk_create_stage_schedule(int, uuid, text, timestamptz, text, text, text) to authenticated;
grant execute on function public.bulk_assign(int, uuid, uuid) to authenticated;
grant execute on function public.get_rekap(uuid) to authenticated;
grant execute on function public.write_log(text, text, uuid, jsonb) to authenticated;

-- 10. SEED KONFIGURASI SISTEM ------------------------------------------------
insert into public.system_settings (key, value, description) values
  ('app_info', '{"name": "SIREK", "long_name": "Sistem Rekrutmen SDM Kesehatan", "agency": "Dinas Kesehatan Kabupaten Kutai Kartanegara"}',
   'Identitas platform'),
  ('contact_panitia', '{"email": "humas@dinkes.kukar.go.id", "phone": "-"}',
   'Kontak panitia rekrutmen (ubah sesuai kebutuhan)'),
  ('cbt_rules', '{"anti_exit_warning": true, "show_result_after_publish": true}',
   'Aturan pelaksanaan CBT'),
  ('backup_info', '{"schedule": "Backup otomatis Supabase harian; export Excel melalui menu Export Tim Rekrutmen"}',
   'Informasi mekanisme backup dan pemulihan'),
  ('max_upload_mb', '5', 'Ukuran maksimum dokumen (MB) - sinkron dengan js/config.js')
on conflict (key) do nothing;

-- SELESAI =====================================================================
-- Langkah awal setelah menjalankan migration:
-- 1. Daftarkan akun admin lewat halaman SIREK (role default applicant).
-- 2. Di SQL Editor jalankan:
--    update public.profiles set role='team' where email='email-admin-anda';
-- 3. Login kembali sebagai admin.
-- ============================================================================
