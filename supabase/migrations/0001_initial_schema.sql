-- SkillGauge: initial schema (Phase 1)
-- Target: Supabase PostgreSQL. Timestamps stored in UTC (timestamptz).
-- Employees never access tables directly; all access goes through server
-- route handlers using the service role key. RLS is enabled everywhere,
-- and admin read policies are provided for Supabase Auth users only.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------
create type admin_role as enum ('super_admin', 'coordinator');
create type session_status as enum ('ready', 'in_progress', 'completed', 'cancelled');
create type participant_status as enum ('selected', 'joined', 'removed', 'started', 'completed', 'auto_submitted');
create type attempt_status as enum ('in_progress', 'submitted', 'auto_submitted');
create type answer_option as enum ('A', 'B', 'C', 'D');

-- ---------------------------------------------------------------
-- Admin profiles (linked to Supabase Auth users)
-- ---------------------------------------------------------------
create table admin_profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  role admin_role not null default 'coordinator',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index departments_name_unique on departments (lower(name));

-- ---------------------------------------------------------------
-- Employees: ONLY name, mobile, department, status and timestamps
-- ---------------------------------------------------------------
create table employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  mobile_number text not null check (mobile_number ~ '^[6-9][0-9]{9}$'),
  department_id uuid not null references departments(id) on delete restrict,
  is_active boolean not null default true,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index employees_mobile_unique on employees (mobile_number);
create index employees_department_idx on employees (department_id);
create index employees_name_idx on employees (lower(full_name));

-- ---------------------------------------------------------------
-- Excel import batches (metadata only; source file is not stored)
-- ---------------------------------------------------------------
create table employee_import_batches (
  id uuid primary key default gen_random_uuid(),
  imported_by uuid not null references admin_profiles(id) on delete restrict,
  total_rows integer not null default 0,
  inserted_rows integer not null default 0,
  updated_rows integer not null default 0,
  rejected_rows integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Training topics and questions
-- ---------------------------------------------------------------
create table training_topics (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index training_topics_name_unique on training_topics (lower(name));

create table questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references training_topics(id) on delete restrict,
  question_text text not null check (length(trim(question_text)) > 0),
  option_a text not null check (length(trim(option_a)) > 0),
  option_b text not null check (length(trim(option_b)) > 0),
  option_c text not null check (length(trim(option_c)) > 0),
  option_d text not null check (length(trim(option_d)) > 0),
  correct_option answer_option not null,
  -- Normalised text used for duplicate detection within a topic
  dedupe_key text not null,
  is_active boolean not null default true,
  created_by uuid references admin_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index questions_topic_active_idx on questions (topic_id, is_active);
create unique index questions_dedupe_unique on questions (topic_id, dedupe_key);

-- ---------------------------------------------------------------
-- Exam templates (defaults; a session copies them at creation)
-- ---------------------------------------------------------------
create table exam_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  topic_id uuid not null references training_topics(id) on delete restrict,
  total_questions integer not null default 20 check (total_questions > 0),
  duration_minutes integer not null default 20 check (duration_minutes > 0),
  passing_percentage numeric(5,2) not null default 80 check (passing_percentage between 1 and 100),
  allow_skip boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Exam sessions
-- Only hashes of QR token and session code are stored.
-- ---------------------------------------------------------------
create table exam_sessions (
  id uuid primary key default gen_random_uuid(),
  template_id uuid references exam_templates(id) on delete set null,
  topic_id uuid not null references training_topics(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 160),
  total_questions integer not null check (total_questions > 0),
  duration_minutes integer not null check (duration_minutes > 0),
  passing_percentage numeric(5,2) not null check (passing_percentage between 1 and 100),
  allow_skip boolean not null default false,
  status session_status not null default 'ready',
  qr_token_hash text not null unique,
  session_code_hash text not null,
  join_expires_at timestamptz not null,
  -- Official exam timestamps, set once by the server at start
  started_at timestamptz,
  ends_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid not null references admin_profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_sessions_start_end_check
    check ((started_at is null and ends_at is null) or (ends_at > started_at)),
  constraint exam_sessions_cancel_reason_check
    check (status <> 'cancelled' or cancel_reason is not null)
);
create index exam_sessions_status_idx on exam_sessions (status);
create index exam_sessions_topic_idx on exam_sessions (topic_id);

-- ---------------------------------------------------------------
-- Session participants (Admin-selected employees for one session)
-- ---------------------------------------------------------------
create table session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references exam_sessions(id) on delete restrict,
  employee_id uuid not null references employees(id) on delete restrict,
  status participant_status not null default 'selected',
  is_latecomer boolean not null default false,
  joined_at timestamptz,
  removed_at timestamptz,
  removal_reason text,
  -- Hash of the opaque participant credential issued on join (single device)
  participant_token_hash text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint session_participants_unique unique (session_id, employee_id),
  constraint session_participants_removed_check
    check (status <> 'removed' or removal_reason is not null)
);
create index session_participants_session_status_idx on session_participants (session_id, status);

-- ---------------------------------------------------------------
-- Exam attempts (one per participant per session; retests are new sessions)
-- ---------------------------------------------------------------
create table exam_attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references exam_sessions(id) on delete restrict,
  employee_id uuid not null references employees(id) on delete restrict,
  participant_id uuid not null references session_participants(id) on delete restrict,
  attempt_number integer not null check (attempt_number > 0),
  status attempt_status not null default 'in_progress',
  started_at timestamptz,
  submitted_at timestamptz,
  score_correct integer not null default 0 check (score_correct >= 0),
  score_wrong integer not null default 0 check (score_wrong >= 0),
  score_unanswered integer not null default 0 check (score_unanswered >= 0),
  score_percentage numeric(5,2),
  is_passed boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_attempts_participant_unique unique (participant_id),
  constraint exam_attempts_employee_session_unique unique (session_id, employee_id)
);
create index exam_attempts_employee_idx on exam_attempts (employee_id, created_at);
create index exam_attempts_session_idx on exam_attempts (session_id, status);

-- Questions assigned to an attempt, in display order, with the option
-- mapping after shuffling. correct_option_shuffled stays server-side only.
create table attempt_questions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references exam_attempts(id) on delete restrict,
  question_id uuid not null references questions(id) on delete restrict,
  display_order integer not null check (display_order > 0),
  -- Maps displayed letter to original option letter, e.g. {"A":"C","B":"A",...}
  option_map jsonb not null,
  correct_option_shuffled answer_option not null,
  constraint attempt_questions_order_unique unique (attempt_id, display_order),
  constraint attempt_questions_question_unique unique (attempt_id, question_id)
);

create table attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references exam_attempts(id) on delete restrict,
  attempt_question_id uuid not null references attempt_questions(id) on delete restrict,
  selected_option answer_option,
  is_correct boolean,
  answered_at timestamptz not null default now(),
  constraint attempt_answers_one_per_question unique (attempt_question_id)
);
create index attempt_answers_attempt_idx on attempt_answers (attempt_id);

-- ---------------------------------------------------------------
-- Results (immutable; corrections create audited rows)
-- ---------------------------------------------------------------
create table exam_results (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null unique references exam_attempts(id) on delete restrict,
  employee_id uuid not null references employees(id) on delete restrict,
  topic_id uuid not null references training_topics(id) on delete restrict,
  score_percentage numeric(5,2) not null,
  is_passed boolean not null,
  computed_at timestamptz not null default now()
);
create index exam_results_employee_topic_idx on exam_results (employee_id, topic_id);

-- Topic clearance: once cleared, further attempts are blocked unless re-enabled
create table topic_clearances (
  employee_id uuid not null references employees(id) on delete restrict,
  topic_id uuid not null references training_topics(id) on delete restrict,
  cleared_at timestamptz not null default now(),
  source_attempt_id uuid not null references exam_attempts(id) on delete restrict,
  reexam_enabled boolean not null default false,
  primary key (employee_id, topic_id)
);

-- ---------------------------------------------------------------
-- Audit logs and settings
-- ---------------------------------------------------------------
create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references admin_profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs (created_at);
create index audit_logs_entity_idx on audit_logs (entity_type, entity_id);

create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references admin_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'admin_profiles','departments','employees','training_topics','questions',
    'exam_templates','exam_sessions','session_participants','exam_attempts'
  ]
  loop
    execute format(
      'create trigger %I_set_updated_at before update on %I
         for each row execute function set_updated_at()', t, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------
-- Row Level Security
-- Enabled on every table. Employees and anonymous clients get no policies,
-- so they cannot read or write directly. The server uses the service role,
-- which bypasses RLS. Admins (signed-in Supabase Auth users with an active
-- admin_profiles row) get read-only access to the tables the dashboard needs.
-- Writes by admins also go through server routes so they can be audited.
-- ---------------------------------------------------------------
create or replace function is_active_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from admin_profiles
    where id = auth.uid() and is_active = true
  );
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'admin_profiles','departments','employees','employee_import_batches',
    'training_topics','questions','exam_templates','exam_sessions',
    'session_participants','exam_attempts','attempt_questions','attempt_answers',
    'exam_results','topic_clearances','audit_logs','app_settings'
  ]
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end;
$$;

-- Each admin can read only their own profile (used by the admin layout role check).
create policy admin_read_self on admin_profiles for select using (id = auth.uid());

-- Admin read access (dashboard). No anon/authenticated write policies.
create policy admin_read_departments on departments for select using (is_active_admin());
create policy admin_read_employees on employees for select using (is_active_admin());
create policy admin_read_topics on training_topics for select using (is_active_admin());
create policy admin_read_questions on questions for select using (is_active_admin());
create policy admin_read_templates on exam_templates for select using (is_active_admin());
create policy admin_read_sessions on exam_sessions for select using (is_active_admin());
create policy admin_read_participants on session_participants for select using (is_active_admin());
create policy admin_read_attempts on exam_attempts for select using (is_active_admin());
create policy admin_read_results on exam_results for select using (is_active_admin());
create policy admin_read_clearances on topic_clearances for select using (is_active_admin());
create policy admin_read_audit on audit_logs for select using (is_active_admin());

-- Explicitly NOT exposed to any client role, even to admins:
--   attempt_questions (contains correct_option_shuffled)
--   attempt_answers   (reveals per-question answers during an active exam)
--   admin_profiles role changes (managed server-side only)
--   app_settings      (server-side only)
-- Do not add select policies to these tables.

-- Lock down direct privileges for anonymous and authenticated roles on
-- the sensitive tables, in addition to RLS.
revoke all on attempt_questions, attempt_answers, app_settings from anon, authenticated;
