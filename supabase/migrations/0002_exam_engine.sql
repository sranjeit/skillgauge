-- SkillGauge: Migration 0002 — Exam Engine, Passcodes, Approvals, Cooldowns & Atomic RPCs
-- Safe on both empty and populated databases (nullable -> backfill -> assert -> NOT NULL).
-- Lock order everywhere: exam_sessions first, then exam_attempts.

begin;

-- ----------------------------------------------------------------------------
-- 1. RLS Helper Functions & Coordinator Masking Hardening
-- ----------------------------------------------------------------------------
create or replace function is_active_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_profiles
    where id = (select auth.uid()) and is_active = true
  );
$$;

create or replace function is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_profiles
    where id = (select auth.uid())
      and is_active = true
      and role = 'super_admin'
  );
$$;

drop policy if exists admin_read_employees on employees;
create policy super_admin_read_employees
  on employees for select to authenticated using ((select is_super_admin()));

-- ----------------------------------------------------------------------------
-- 2. Enums
-- ----------------------------------------------------------------------------
create type approval_decision as enum ('approved', 'rejected');
create type participant_join_source as enum ('qr', 'code', 'admin_added');
create type eligibility_override_type as enum ('cooldown', 'clearance');
create type audit_actor_type as enum ('admin', 'employee', 'system');

create type participant_status_v2 as enum (
  'waiting',
  'approved',
  'rejected',
  'in_progress',
  'completed',
  'auto_submitted'
);

alter table session_participants
  drop constraint if exists session_participants_removed_check;

alter table session_participants
  alter column status drop default,
  alter column status type participant_status_v2 using (
    case status::text
      when 'selected'       then 'approved'
      when 'joined'         then 'waiting'
      when 'removed'        then 'rejected'
      when 'started'        then 'in_progress'
      when 'completed'      then 'completed'
      when 'auto_submitted' then 'auto_submitted'
    end
  )::participant_status_v2,
  alter column status set default 'waiting';

drop type participant_status;
alter type participant_status_v2 rename to participant_status;

-- ----------------------------------------------------------------------------
-- 3. Exams (merges training_topics + exam_templates) & Departments
-- ----------------------------------------------------------------------------
create table exams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 160),
  description text,
  passing_percentage numeric(5,2) not null default 80 check (passing_percentage between 1 and 100),
  cooldown_days integer check (cooldown_days is null or cooldown_days >= 0),
  questions_per_attempt integer not null default 20 check (questions_per_attempt > 0),
  duration_minutes integer not null default 20 check (duration_minutes > 0),
  allow_skip boolean not null default false,
  all_departments boolean not null default true,
  is_active boolean not null default true,
  created_by uuid references admin_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index exams_name_unique on exams (lower(name));
create index exams_active_idx on exams (is_active);
create index exams_created_by_idx on exams (created_by) where created_by is not null;

insert into exams (
  id, name, description, passing_percentage, questions_per_attempt,
  duration_minutes, allow_skip, is_active, created_at, updated_at
)
select
  t.id, t.name, t.description,
  coalesce(tpl.passing_percentage, 80),
  coalesce(tpl.total_questions, 20),
  coalesce(tpl.duration_minutes, 20),
  coalesce(tpl.allow_skip, false),
  t.is_active, t.created_at, t.updated_at
from training_topics t
left join lateral (
  select et.passing_percentage, et.total_questions, et.duration_minutes, et.allow_skip
  from exam_templates et
  where et.topic_id = t.id
  order by et.is_active desc, et.updated_at desc
  limit 1
) tpl on true
on conflict (id) do nothing;

create table exam_departments (
  exam_id uuid not null references exams(id) on delete cascade,
  department_id uuid not null references departments(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (exam_id, department_id)
);
create index exam_departments_department_idx on exam_departments (department_id);

create table question_import_batches (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete restrict,
  imported_by uuid not null references admin_profiles(id) on delete restrict,
  total_rows integer not null default 0 check (total_rows >= 0),
  inserted_rows integer not null default 0 check (inserted_rows >= 0),
  duplicate_in_bank_rows integer not null default 0 check (duplicate_in_bank_rows >= 0),
  duplicate_in_file_rows integer not null default 0 check (duplicate_in_file_rows >= 0),
  invalid_rows integer not null default 0 check (invalid_rows >= 0),
  created_at timestamptz not null default now()
);
create index question_import_batches_exam_idx on question_import_batches (exam_id, created_at desc);
create index question_import_batches_imported_by_idx on question_import_batches (imported_by);

-- ----------------------------------------------------------------------------
-- 4. Backfill Existing Tables -> Final Assertion -> SET NOT NULL
-- ----------------------------------------------------------------------------
drop index if exists questions_topic_active_idx;
drop index if exists questions_dedupe_unique;

alter table questions
  add column exam_id uuid references exams(id) on delete restrict;
update questions set exam_id = topic_id where exam_id is null;

drop index if exists exam_sessions_topic_idx;

alter table exam_sessions
  rename column total_questions to questions_per_attempt;

alter table exam_sessions
  add column exam_id uuid references exams(id) on delete restrict,
  add column cooldown_days integer not null default 7 check (cooldown_days >= 0),
  add column completed_at timestamptz,
  add column closed_by uuid references admin_profiles(id) on delete set null,
  alter column join_expires_at set default (now() + interval '4 hours');

update exam_sessions
set
  exam_id = topic_id,
  completed_at = case
    when status = 'completed' and completed_at is null then coalesce(ends_at, updated_at)
    else completed_at
  end
where exam_id is null;

create table session_join_secrets (
  session_id uuid primary key references exam_sessions(id) on delete cascade,
  qr_token text not null,
  session_code text not null,
  expires_at timestamptz not null default (now() + interval '4 hours'),
  created_at timestamptz not null default now(),
  constraint session_join_secrets_expiry_check check (expires_at > created_at)
);
create index session_join_secrets_expires_idx on session_join_secrets (expires_at);

create or replace function trg_purge_join_secret_on_status_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status <> 'ready' then
    delete from public.session_join_secrets where session_id = new.id;
  end if;
  return new;
end;
$$;

create trigger exam_sessions_purge_join_secret
  after update of status on exam_sessions
  for each row execute function trg_purge_join_secret_on_status_change();

create or replace function purge_expired_session_join_secrets() returns integer
language plpgsql set search_path = public as $$
declare v_deleted integer := 0;
begin
  delete from public.session_join_secrets sjs
  where sjs.expires_at <= now()
     or exists (select 1 from public.exam_sessions es where es.id = sjs.session_id and es.status <> 'ready');
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

alter table session_participants
  add column join_source participant_join_source not null default 'qr',
  add column approved_at timestamptz,
  add column approved_by uuid references admin_profiles(id) on delete set null,
  add column rejected_at timestamptz,
  add column rejected_by uuid references admin_profiles(id) on delete set null,
  add column rejection_reason text,
  add column last_seen_at timestamptz;

update session_participants
set
  rejected_at = coalesce(removed_at, updated_at),
  rejection_reason = coalesce(nullif(trim(removal_reason), ''), 'Migrated from legacy removed status')
where status = 'rejected' and rejection_reason is null;

update session_participants
set approved_at = coalesce(joined_at, created_at)
where status in ('approved', 'in_progress', 'completed', 'auto_submitted') and approved_at is null;

alter table session_participants
  add constraint session_participants_rejected_reason_check
    check (status <> 'rejected' or (rejection_reason is not null and length(trim(rejection_reason)) > 0)),
  drop column removed_at,
  drop column removal_reason;

create index session_participants_employee_idx on session_participants (employee_id);
create index session_participants_approved_by_idx on session_participants (approved_by) where approved_by is not null;
create index session_participants_rejected_by_idx on session_participants (rejected_by) where rejected_by is not null;

create table participant_approval_decisions (
  id bigint generated always as identity primary key,
  participant_id uuid not null references session_participants(id) on delete restrict,
  session_id uuid not null references exam_sessions(id) on delete restrict,
  employee_id uuid not null references employees(id) on delete restrict,
  decision approval_decision not null,
  reason text,
  is_bulk boolean not null default false,
  decided_by uuid not null references admin_profiles(id) on delete restrict,
  decided_at timestamptz not null default now(),
  constraint participant_approval_decisions_reject_reason_check
    check (decision <> 'rejected' or (reason is not null and length(trim(reason)) > 0))
);
create index participant_approval_decisions_session_idx on participant_approval_decisions (session_id, decided_at desc);
create index participant_approval_decisions_participant_idx on participant_approval_decisions (participant_id);
create index participant_approval_decisions_employee_idx on participant_approval_decisions (employee_id);
create index participant_approval_decisions_decided_by_idx on participant_approval_decisions (decided_by);

alter table exam_attempts
  add column exam_id uuid references exams(id) on delete restrict,
  add column current_question_order integer not null default 1 check (current_question_order > 0),
  add column answered_count integer not null default 0 check (answered_count >= 0);

update exam_attempts a
set
  exam_id = s.exam_id,
  answered_count = coalesce((select count(*)::integer from attempt_answers aa where aa.attempt_id = a.id and aa.selected_option is not null), 0),
  current_question_order = greatest(1, coalesce((select count(*)::integer + 1 from attempt_answers aa where aa.attempt_id = a.id), 1))
from exam_sessions s
where a.session_id = s.id and a.exam_id is null;

create index attempt_questions_question_idx on attempt_questions (question_id);

alter table attempt_answers
  add column is_skipped boolean not null default false,
  add constraint attempt_answers_skip_consistency_check
    check (not is_skipped or (selected_option is null and coalesce(is_correct, false) = false));

drop index if exists exam_results_employee_topic_idx;

alter table exam_results
  add column exam_id uuid references exams(id) on delete restrict,
  add column session_id uuid references exam_sessions(id) on delete restrict,
  add column original_score_percentage numeric(5,2) check (original_score_percentage between 0 and 100),
  add column original_is_passed boolean,
  add column is_corrected boolean not null default false,
  add column corrected_at timestamptz;

update exam_results r
set
  exam_id = r.topic_id,
  session_id = a.session_id,
  original_score_percentage = r.score_percentage,
  original_is_passed = r.is_passed
from exam_attempts a
where a.id = r.attempt_id
  and (r.exam_id is null or r.session_id is null or r.original_score_percentage is null or r.original_is_passed is null);

-- Final assertion: zero NULLs before enforcing NOT NULL and dropping legacy columns
do $$
declare v_nulls bigint;
begin
  select count(*) into v_nulls from public.questions where exam_id is null;
  if v_nulls > 0 then raise exception '0002 assertion failed: % questions.exam_id null', v_nulls; end if;
  select count(*) into v_nulls from public.exam_sessions where exam_id is null;
  if v_nulls > 0 then raise exception '0002 assertion failed: % exam_sessions.exam_id null', v_nulls; end if;
  select count(*) into v_nulls from public.exam_attempts where exam_id is null;
  if v_nulls > 0 then raise exception '0002 assertion failed: % exam_attempts.exam_id null', v_nulls; end if;
  select count(*) into v_nulls from public.exam_results
  where exam_id is null or session_id is null or original_score_percentage is null or original_is_passed is null;
  if v_nulls > 0 then raise exception '0002 assertion failed: % exam_results null fields', v_nulls; end if;
end;
$$;

alter table questions alter column exam_id set not null, drop column topic_id;
create index questions_exam_active_idx on questions (exam_id, is_active);
create unique index questions_dedupe_unique on questions (exam_id, dedupe_key);
create index questions_created_by_idx on questions (created_by) where created_by is not null;

alter table exam_sessions alter column exam_id set not null, drop column template_id, drop column topic_id;
create index exam_sessions_exam_idx on exam_sessions (exam_id, created_at desc);
create index exam_sessions_created_by_idx on exam_sessions (created_by);
create index exam_sessions_closed_by_idx on exam_sessions (closed_by) where closed_by is not null;
create unique index exam_sessions_ready_code_unique on exam_sessions (session_code_hash) where status = 'ready';

alter table exam_attempts alter column exam_id set not null;
create index exam_attempts_exam_employee_idx on exam_attempts (exam_id, employee_id, submitted_at desc);
create index exam_attempts_live_rank_idx on exam_attempts (session_id, score_correct desc, answered_count desc, updated_at asc);

alter table exam_results
  alter column exam_id set not null,
  alter column session_id set not null,
  alter column original_score_percentage set not null,
  alter column original_is_passed set not null,
  drop column topic_id;
create index exam_results_employee_exam_idx on exam_results (employee_id, exam_id, computed_at desc);
create index exam_results_exam_best_idx on exam_results (exam_id, score_percentage desc);
create index exam_results_session_idx on exam_results (session_id);

create table result_corrections (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references exam_results(id) on delete restrict,
  attempt_id uuid not null references exam_attempts(id) on delete restrict,
  previous_score_percentage numeric(5,2) not null check (previous_score_percentage between 0 and 100),
  new_score_percentage numeric(5,2) not null check (new_score_percentage between 0 and 100),
  previous_is_passed boolean not null,
  new_is_passed boolean not null,
  reason text not null check (length(trim(reason)) > 0),
  corrected_by uuid not null references admin_profiles(id) on delete restrict,
  corrected_at timestamptz not null default now()
);
create index result_corrections_result_idx on result_corrections (result_id, corrected_at desc);
create index result_corrections_attempt_idx on result_corrections (attempt_id);
create index result_corrections_corrected_by_idx on result_corrections (corrected_by);

-- ----------------------------------------------------------------------------
-- 5. Employee Credentials, Sessions & Telemetry (Server-Only, HMAC)
-- ----------------------------------------------------------------------------
create table employee_credentials (
  employee_id uuid primary key references employees(id) on delete restrict,
  passcode_hash text,
  must_change_passcode boolean not null default false,
  temp_passcode_expires_at timestamptz,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  passcode_set_at timestamptz,
  passcode_reset_at timestamptz,
  passcode_reset_by uuid references admin_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_credentials_temp_expiry_check
    check (temp_passcode_expires_at is null or must_change_passcode = true)
);
create index employee_credentials_reset_by_idx on employee_credentials (passcode_reset_by) where passcode_reset_by is not null;

insert into employee_credentials (employee_id) select id from employees on conflict (employee_id) do nothing;

create table employee_sessions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  session_token_hmac text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint employee_sessions_expiry_check check (expires_at > created_at)
);
create index employee_sessions_employee_active_idx on employee_sessions (employee_id, expires_at desc) where revoked_at is null;

create table passcode_attempts (
  id bigint generated always as identity primary key,
  employee_id uuid references employees(id) on delete set null,
  mobile_hmac text not null,
  ip_hmac text not null,
  endpoint text not null check (endpoint in ('login', 'join', 'reset_complete')),
  succeeded boolean not null,
  triggered_lockout boolean not null default false,
  attempted_at timestamptz not null default now()
);
create index passcode_attempts_mobile_hmac_time_idx on passcode_attempts (mobile_hmac, attempted_at desc);
create index passcode_attempts_ip_hmac_time_idx on passcode_attempts (ip_hmac, attempted_at desc);
create index passcode_attempts_attempted_at_idx on passcode_attempts (attempted_at);
create index passcode_attempts_employee_idx on passcode_attempts (employee_id, attempted_at desc) where employee_id is not null;

create table join_attempts (
  id bigint generated always as identity primary key,
  mobile_hmac text not null,
  ip_hmac text not null,
  allowed boolean not null,
  blocked_reason text check (blocked_reason is null or blocked_reason in ('mobile_rate_limit', 'ip_rate_limit')),
  attempted_at timestamptz not null default now()
);
create index join_attempts_mobile_hmac_time_idx on join_attempts (mobile_hmac, attempted_at desc);
create index join_attempts_ip_hmac_time_idx on join_attempts (ip_hmac, attempted_at desc);
create index join_attempts_attempted_at_idx on join_attempts (attempted_at);

-- ----------------------------------------------------------------------------
-- 6. Clearances, Cooldowns & Eligibility Overrides
-- ----------------------------------------------------------------------------
create table exam_clearances (
  employee_id uuid not null references employees(id) on delete restrict,
  exam_id uuid not null references exams(id) on delete restrict,
  source_attempt_id uuid not null references exam_attempts(id) on delete restrict,
  cleared_at timestamptz not null default now(),
  primary key (employee_id, exam_id)
);
create index exam_clearances_exam_idx on exam_clearances (exam_id);
create index exam_clearances_attempt_idx on exam_clearances (source_attempt_id);

insert into exam_clearances (employee_id, exam_id, source_attempt_id, cleared_at)
select tc.employee_id, tc.topic_id, tc.source_attempt_id, tc.cleared_at
from topic_clearances tc where tc.reexam_enabled = false
on conflict (employee_id, exam_id) do nothing;

drop table if exists topic_clearances;
drop table if exists exam_templates;
drop table if exists training_topics;

create table exam_cooldowns (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  exam_id uuid not null references exams(id) on delete restrict,
  source_attempt_id uuid not null unique references exam_attempts(id) on delete restrict,
  cooldown_starts_at timestamptz not null,
  cooldown_ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint exam_cooldowns_window_check check (cooldown_ends_at >= cooldown_starts_at)
);
create index exam_cooldowns_employee_exam_idx on exam_cooldowns (employee_id, exam_id, cooldown_ends_at desc);
create index exam_cooldowns_exam_idx on exam_cooldowns (exam_id);

create table exam_eligibility_overrides (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete restrict,
  exam_id uuid not null references exams(id) on delete restrict,
  override_type eligibility_override_type not null default 'cooldown',
  reason text not null check (length(trim(reason)) > 0),
  granted_by uuid not null references admin_profiles(id) on delete restrict,
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  consumed_by_session_id uuid references exam_sessions(id) on delete set null,
  consumed_at timestamptz,
  revoked_by uuid references admin_profiles(id) on delete set null,
  revoked_at timestamptz,
  constraint exam_eligibility_overrides_expiry_check check (expires_at > granted_at)
);
create index exam_eligibility_overrides_lookup_idx
  on exam_eligibility_overrides (employee_id, exam_id, granted_at desc)
  where consumed_at is null and revoked_at is null;
create index exam_eligibility_overrides_exam_idx on exam_eligibility_overrides (exam_id);
create index exam_eligibility_overrides_granted_by_idx on exam_eligibility_overrides (granted_by);
create index exam_eligibility_overrides_revoked_by_idx on exam_eligibility_overrides (revoked_by) where revoked_by is not null;
create index exam_eligibility_overrides_consumed_session_idx on exam_eligibility_overrides (consumed_by_session_id) where consumed_by_session_id is not null;

-- ----------------------------------------------------------------------------
-- 7. Audit Logs & Settings
-- ----------------------------------------------------------------------------
alter table audit_logs
  add column actor_type audit_actor_type not null default 'admin',
  add column actor_employee_id uuid references employees(id) on delete set null,
  add column ip_hmac text;

create index audit_logs_action_created_idx on audit_logs (action, created_at desc);
create index audit_logs_actor_admin_idx on audit_logs (actor_id, created_at desc) where actor_id is not null;
create index audit_logs_actor_employee_idx on audit_logs (actor_employee_id, created_at desc) where actor_employee_id is not null;

insert into app_settings (key, value) values ('default_cooldown_days', '7'::jsonb) on conflict (key) do nothing;

create trigger exams_set_updated_at before update on exams for each row execute function set_updated_at();
create trigger employee_credentials_set_updated_at before update on employee_credentials for each row execute function set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Server-Only Atomic RPC Functions
-- ----------------------------------------------------------------------------

-- 8a. Passcode lock & auth helpers
create or replace function check_passcode_lock(p_employee_id uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_cred record;
  v_is_locked boolean := false;
  v_seconds_remaining integer := 0;
begin
  select ec.passcode_hash, ec.must_change_passcode, ec.temp_passcode_expires_at, ec.failed_attempts, ec.locked_until
  into v_cred from public.employee_credentials ec where ec.employee_id = p_employee_id;

  if not found then
    return jsonb_build_object(
      'is_locked', false, 'locked_until', null, 'seconds_remaining', 0,
      'failed_attempts', 0, 'has_passcode', false, 'must_change_passcode', false, 'temp_passcode_expired', false
    );
  end if;

  if v_cred.locked_until is not null and v_cred.locked_until > now() then
    v_is_locked := true;
    v_seconds_remaining := ceil(extract(epoch from (v_cred.locked_until - now())))::integer;
  end if;

  return jsonb_build_object(
    'is_locked', v_is_locked,
    'locked_until', case when v_is_locked then v_cred.locked_until else null end,
    'seconds_remaining', v_seconds_remaining,
    'failed_attempts', case when v_cred.locked_until is not null and v_cred.locked_until <= now() then 0 else v_cred.failed_attempts end,
    'has_passcode', (v_cred.passcode_hash is not null),
    'must_change_passcode', v_cred.must_change_passcode,
    'temp_passcode_expired', (v_cred.must_change_passcode = true and v_cred.temp_passcode_expires_at is not null and v_cred.temp_passcode_expires_at <= now())
  );
end;
$$;

create or replace function record_passcode_failure(
  p_employee_id uuid, p_mobile_hmac text, p_ip_hmac text, p_endpoint text
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_cred record;
  v_was_locked boolean := false;
  v_failed_attempts integer := 0;
  v_locked_until timestamptz := null;
  v_triggered_lockout boolean := false;
begin
  if p_employee_id is not null then
    insert into public.employee_credentials (employee_id) values (p_employee_id) on conflict (employee_id) do nothing;
    select ec.failed_attempts, ec.locked_until into v_cred
    from public.employee_credentials ec where ec.employee_id = p_employee_id for update;

    v_was_locked := (v_cred.locked_until is not null and v_cred.locked_until > now());
    if v_was_locked then
      v_failed_attempts := v_cred.failed_attempts;
      v_locked_until := v_cred.locked_until;
    else
      v_failed_attempts := case when v_cred.locked_until is not null and v_cred.locked_until <= now() then 1 else v_cred.failed_attempts + 1 end;
      if v_failed_attempts >= 5 then
        v_locked_until := now() + interval '15 minutes';
        v_triggered_lockout := true;
      end if;
      update public.employee_credentials set failed_attempts = v_failed_attempts, locked_until = v_locked_until where employee_id = p_employee_id;
    end if;
  end if;

  insert into public.passcode_attempts (employee_id, mobile_hmac, ip_hmac, endpoint, succeeded, triggered_lockout)
  values (p_employee_id, p_mobile_hmac, p_ip_hmac, p_endpoint, false, v_triggered_lockout);

  return jsonb_build_object(
    'failed_attempts', v_failed_attempts, 'locked_until', v_locked_until,
    'is_locked', (v_locked_until is not null and v_locked_until > now()), 'triggered_lockout', v_triggered_lockout
  );
end;
$$;

create or replace function record_passcode_success(
  p_employee_id uuid, p_mobile_hmac text, p_ip_hmac text, p_endpoint text
) returns void language plpgsql set search_path = public as $$
begin
  update public.employee_credentials set failed_attempts = 0, locked_until = null where employee_id = p_employee_id;
  insert into public.passcode_attempts (employee_id, mobile_hmac, ip_hmac, endpoint, succeeded, triggered_lockout)
  values (p_employee_id, p_mobile_hmac, p_ip_hmac, p_endpoint, true, false);
end;
$$;

create or replace function record_join_attempt(
  p_mobile_hmac text, p_ip_hmac text,
  p_mobile_limit integer default 10, p_mobile_window_minutes integer default 5,
  p_ip_limit integer default 120, p_ip_window_minutes integer default 1
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_mobile_count integer := 0;
  v_ip_count integer := 0;
  v_allowed boolean := true;
  v_blocked_reason text := null;
begin
  -- Strict lock order: mobile advisory lock first, then IP advisory lock
  perform pg_advisory_xact_lock(hashtext('join_mobile:' || p_mobile_hmac));
  perform pg_advisory_xact_lock(hashtext('join_ip:' || p_ip_hmac));

  select count(*)::integer into v_mobile_count from public.join_attempts
  where mobile_hmac = p_mobile_hmac and attempted_at > now() - make_interval(mins => p_mobile_window_minutes);

  select count(*)::integer into v_ip_count from public.join_attempts
  where ip_hmac = p_ip_hmac and attempted_at > now() - make_interval(mins => p_ip_window_minutes);

  if v_mobile_count >= p_mobile_limit then
    v_allowed := false; v_blocked_reason := 'mobile_rate_limit';
  elsif v_ip_count >= p_ip_limit then
    v_allowed := false; v_blocked_reason := 'ip_rate_limit';
  end if;

  insert into public.join_attempts (mobile_hmac, ip_hmac, allowed, blocked_reason)
  values (p_mobile_hmac, p_ip_hmac, v_allowed, v_blocked_reason);

  return jsonb_build_object(
    'allowed', v_allowed, 'blocked_reason', v_blocked_reason,
    'mobile_count', v_mobile_count + 1, 'mobile_limit', p_mobile_limit,
    'ip_count', v_ip_count + 1, 'ip_limit', p_ip_limit
  );
end;
$$;

create or replace function purge_old_passcode_attempts(p_retention_days integer default 90)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_cutoff timestamptz := now() - make_interval(days => p_retention_days);
  v_passcode_deleted integer := 0;
  v_join_deleted integer := 0;
begin
  delete from public.passcode_attempts where attempted_at < v_cutoff;
  get diagnostics v_passcode_deleted = row_count;
  delete from public.join_attempts where attempted_at < v_cutoff;
  get diagnostics v_join_deleted = row_count;
  return jsonb_build_object('cutoff', v_cutoff, 'passcode_attempts_deleted', v_passcode_deleted, 'join_attempts_deleted', v_join_deleted);
end;
$$;

-- 8b. Passcode reset, temp code issuance, and password change
create or replace function reset_passcode(
  p_employee_id uuid, p_admin_id uuid, p_temp_passcode_hash text
) returns jsonb language plpgsql set search_path = public as $$
declare v_expires timestamptz := now() + interval '24 hours';
begin
  if not exists (select 1 from public.employees where id = p_employee_id) then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  insert into public.employee_credentials (
    employee_id, passcode_hash, must_change_passcode, temp_passcode_expires_at,
    failed_attempts, locked_until, passcode_reset_at, passcode_reset_by
  )
  values (p_employee_id, p_temp_passcode_hash, true, v_expires, 0, null, now(), p_admin_id)
  on conflict (employee_id) do update set
    passcode_hash = excluded.passcode_hash,
    must_change_passcode = true,
    temp_passcode_expires_at = v_expires,
    failed_attempts = 0,
    locked_until = null,
    passcode_reset_at = now(),
    passcode_reset_by = p_admin_id;

  update public.employee_sessions set revoked_at = now()
  where employee_id = p_employee_id and revoked_at is null;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values ('admin', p_admin_id, 'passcode.reset', 'employee', p_employee_id::text, jsonb_build_object('expires_at', v_expires));

  return jsonb_build_object('employee_id', p_employee_id, 'temp_passcode_expires_at', v_expires);
end;
$$;

create or replace function issue_temp_passcode(
  p_employee_id uuid, p_admin_id uuid, p_temp_passcode_hash text
) returns jsonb language plpgsql set search_path = public as $$
begin
  return public.reset_passcode(p_employee_id, p_admin_id, p_temp_passcode_hash);
end;
$$;

create or replace function set_new_passcode(
  p_employee_id uuid, p_new_passcode_hash text, p_ip_hmac text default null
) returns jsonb language plpgsql set search_path = public as $$
begin
  insert into public.employee_credentials (
    employee_id, passcode_hash, must_change_passcode, temp_passcode_expires_at,
    failed_attempts, locked_until, passcode_set_at
  )
  values (p_employee_id, p_new_passcode_hash, false, null, 0, null, now())
  on conflict (employee_id) do update set
    passcode_hash = excluded.passcode_hash,
    must_change_passcode = false,
    temp_passcode_expires_at = null,
    failed_attempts = 0,
    locked_until = null,
    passcode_set_at = now();

  insert into public.audit_logs (actor_type, actor_employee_id, ip_hmac, action, entity_type, entity_id)
  values ('employee', p_employee_id, p_ip_hmac, 'passcode.change', 'employee', p_employee_id::text);

  return jsonb_build_object('employee_id', p_employee_id, 'passcode_set', true);
end;
$$;

-- 8c. Eligibility overrides
create or replace function grant_override(
  p_employee_id uuid, p_exam_id uuid, p_override_type eligibility_override_type,
  p_reason text, p_admin_id uuid, p_expires_days integer default 7
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_id uuid;
  v_expires timestamptz := now() + make_interval(days => greatest(p_expires_days, 1));
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Override reason is required' using errcode = 'P0001';
  end if;

  insert into public.exam_eligibility_overrides (
    employee_id, exam_id, override_type, reason, granted_by, expires_at
  )
  values (p_employee_id, p_exam_id, p_override_type, trim(p_reason), p_admin_id, v_expires)
  returning id into v_id;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values (
    'admin', p_admin_id,
    case when p_override_type = 'clearance' then 'clearance.override' else 'cooldown.override' end,
    'exam_eligibility_override', v_id::text, trim(p_reason),
    jsonb_build_object('employee_id', p_employee_id, 'exam_id', p_exam_id, 'override_type', p_override_type, 'expires_at', v_expires)
  );

  return jsonb_build_object('id', v_id, 'employee_id', p_employee_id, 'exam_id', p_exam_id, 'override_type', p_override_type, 'expires_at', v_expires);
end;
$$;

create or replace function revoke_override(
  p_override_id uuid, p_admin_id uuid, p_reason text default null
) returns jsonb language plpgsql set search_path = public as $$
declare v_ov record;
begin
  select * into v_ov from public.exam_eligibility_overrides where id = p_override_id for update;
  if not found then raise exception 'Override not found' using errcode = 'P0002'; end if;
  if v_ov.consumed_at is not null then raise exception 'Override already consumed' using errcode = 'P0001'; end if;
  if v_ov.revoked_at is not null then raise exception 'Override already revoked' using errcode = 'P0001'; end if;

  update public.exam_eligibility_overrides set revoked_at = now(), revoked_by = p_admin_id where id = p_override_id;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values ('admin', p_admin_id, 'override.revoke', 'exam_eligibility_override', p_override_id::text, p_reason,
          jsonb_build_object('employee_id', v_ov.employee_id, 'exam_id', v_ov.exam_id, 'override_type', v_ov.override_type));

  return jsonb_build_object('id', p_override_id, 'revoked', true);
end;
$$;

-- 8d. Registration / Join & Room Approvals (Session locked first)
create or replace function register_or_join_session(
  p_session_id uuid,
  p_mobile_number text,
  p_full_name text default null,
  p_department_id uuid default null,
  p_passcode_hash text default null,
  p_join_source participant_join_source default 'qr',
  p_ip_hmac text default null
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_exam record;
  v_emp record;
  v_cred record;
  v_part record;
  v_is_new boolean := false;
  v_cooldown_ends timestamptz;
  v_has_clearance boolean := false;
  v_has_override boolean := false;
begin
  select s.* into v_session from public.exam_sessions s where s.id = p_session_id for share;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Session is not accepting participants' using errcode = 'P0001'; end if;
  if v_session.join_expires_at is not null and v_session.join_expires_at <= now() then
    raise exception 'Session join window has expired' using errcode = 'P0001';
  end if;

  select e.* into v_exam from public.exams e where e.id = v_session.exam_id;
  if not v_exam.is_active then raise exception 'Exam is inactive' using errcode = 'P0001'; end if;

  select * into v_emp from public.employees where mobile_number = p_mobile_number for update;
  if not found then
    if p_full_name is null or length(trim(p_full_name)) = 0 or p_department_id is null or p_passcode_hash is null then
      raise exception 'Full name, department, and passcode are required for new registration' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.departments where id = p_department_id and is_active = true) then
      raise exception 'Selected department does not exist or is inactive' using errcode = 'P0001';
    end if;
    insert into public.employees (full_name, mobile_number, department_id)
    values (trim(p_full_name), p_mobile_number, p_department_id)
    returning * into v_emp;

    insert into public.employee_credentials (employee_id, passcode_hash, passcode_set_at)
    values (v_emp.id, p_passcode_hash, now());
    v_is_new := true;
  else
    if not v_emp.is_active then raise exception 'Employee account is inactive' using errcode = 'P0001'; end if;
    select * into v_cred from public.employee_credentials where employee_id = v_emp.id for update;
    if v_cred.locked_until is not null and v_cred.locked_until > now() then
      raise exception 'Account is locked due to failed passcode attempts' using errcode = 'P0001';
    end if;
    -- Pre-imported / admin-created employee setting initial passcode on first QR join (Option A)
    if (v_cred.employee_id is null or v_cred.passcode_hash is null) and p_passcode_hash is not null then
      insert into public.employee_credentials (employee_id, passcode_hash, passcode_set_at)
      values (v_emp.id, p_passcode_hash, now())
      on conflict (employee_id) do update set passcode_hash = excluded.passcode_hash, passcode_set_at = now();
    end if;
  end if;

  -- Check existing participation in this session
  select * into v_part from public.session_participants
  where session_id = p_session_id and employee_id = v_emp.id for update;

  if found then
    if v_part.status = 'rejected' then
      raise exception 'You have been rejected from this session' using errcode = 'P0001';
    end if;
    update public.session_participants set last_seen_at = now() where id = v_part.id;
    return jsonb_build_object(
      'participant_id', v_part.id, 'employee_id', v_emp.id, 'full_name', v_emp.full_name,
      'department_id', v_emp.department_id, 'status', v_part.status, 'is_new_employee', v_is_new, 'reconnected', true
    );
  end if;

  -- Department applicability (hard block)
  if not v_exam.all_departments and not exists (
    select 1 from public.exam_departments where exam_id = v_exam.id and department_id = v_emp.department_id
  ) then
    raise exception 'This exam is not applicable to your department' using errcode = 'P0001';
  end if;

  -- Clearance check (do NOT consume override at join; consumed at start_session)
  select exists (select 1 from public.exam_clearances where employee_id = v_emp.id and exam_id = v_exam.id) into v_has_clearance;
  if v_has_clearance then
    select exists (
      select 1 from public.exam_eligibility_overrides
      where employee_id = v_emp.id and exam_id = v_exam.id and override_type = 'clearance'
        and consumed_at is null and revoked_at is null and expires_at > now()
    ) into v_has_override;
    if not v_has_override then
      raise exception 'You have already cleared this exam' using errcode = 'P0001';
    end if;
  end if;

  -- Cooldown check
  select max(cooldown_ends_at) into v_cooldown_ends
  from public.exam_cooldowns where employee_id = v_emp.id and exam_id = v_exam.id and cooldown_ends_at > now();
  if v_cooldown_ends is not null then
    select exists (
      select 1 from public.exam_eligibility_overrides
      where employee_id = v_emp.id and exam_id = v_exam.id and override_type = 'cooldown'
        and consumed_at is null and revoked_at is null and expires_at > now()
    ) into v_has_override;
    if not v_has_override then
      raise exception 'Retake blocked by cooldown until %', v_cooldown_ends using errcode = 'P0001';
    end if;
  end if;

  insert into public.session_participants (session_id, employee_id, status, join_source, joined_at, last_seen_at)
  values (p_session_id, v_emp.id, 'waiting', p_join_source, now(), now())
  returning * into v_part;

  if v_is_new then
    insert into public.audit_logs (actor_type, actor_employee_id, ip_hmac, action, entity_type, entity_id, details)
    values ('employee', v_emp.id, p_ip_hmac, 'employee.self_register', 'employee', v_emp.id::text, jsonb_build_object('session_id', p_session_id));
  end if;

  return jsonb_build_object(
    'participant_id', v_part.id, 'employee_id', v_emp.id, 'full_name', v_emp.full_name,
    'department_id', v_emp.department_id, 'status', v_part.status, 'is_new_employee', v_is_new, 'reconnected', false
  );
end;
$$;

create or replace function approve_participant(
  p_session_id uuid, p_participant_id uuid, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_part record;
begin
  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Approvals are locked once session starts' using errcode = 'P0001'; end if;

  select * into v_part from public.session_participants where id = p_participant_id and session_id = p_session_id for update;
  if not found then raise exception 'Participant not found' using errcode = 'P0002'; end if;
  if v_part.status <> 'waiting' then raise exception 'Only waiting participants can be approved' using errcode = 'P0001'; end if;

  update public.session_participants set status = 'approved', approved_at = now(), approved_by = p_admin_id where id = p_participant_id;
  insert into public.participant_approval_decisions (participant_id, session_id, employee_id, decision, is_bulk, decided_by)
  values (p_participant_id, p_session_id, v_part.employee_id, 'approved', false, p_admin_id);
  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values ('admin', p_admin_id, 'session.approve_participant', 'session_participant', p_participant_id::text,
          jsonb_build_object('session_id', p_session_id, 'employee_id', v_part.employee_id));

  return jsonb_build_object('participant_id', p_participant_id, 'status', 'approved');
end;
$$;

create or replace function reject_participant(
  p_session_id uuid, p_participant_id uuid, p_admin_id uuid, p_reason text
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_part record;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'Rejection reason is required' using errcode = 'P0001';
  end if;

  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Participants can only be rejected while session is ready' using errcode = 'P0001'; end if;

  select * into v_part from public.session_participants where id = p_participant_id and session_id = p_session_id for update;
  if not found then raise exception 'Participant not found' using errcode = 'P0002'; end if;
  if v_part.status not in ('waiting', 'approved') then
    raise exception 'Participant cannot be rejected from status %', v_part.status using errcode = 'P0001';
  end if;

  update public.session_participants
  set status = 'rejected', rejected_at = now(), rejected_by = p_admin_id, rejection_reason = trim(p_reason)
  where id = p_participant_id;

  insert into public.participant_approval_decisions (participant_id, session_id, employee_id, decision, reason, is_bulk, decided_by)
  values (p_participant_id, p_session_id, v_part.employee_id, 'rejected', trim(p_reason), false, p_admin_id);

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values ('admin', p_admin_id, 'session.reject_participant', 'session_participant', p_participant_id::text, trim(p_reason),
          jsonb_build_object('session_id', p_session_id, 'employee_id', v_part.employee_id));

  return jsonb_build_object('participant_id', p_participant_id, 'status', 'rejected');
end;
$$;

create or replace function approve_all_waiting(
  p_session_id uuid, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_count integer := 0;
  v_part record;
begin
  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Approvals are locked once session starts' using errcode = 'P0001'; end if;

  for v_part in
    select id, employee_id from public.session_participants
    where session_id = p_session_id and status = 'waiting' for update
  loop
    update public.session_participants set status = 'approved', approved_at = now(), approved_by = p_admin_id where id = v_part.id;
    insert into public.participant_approval_decisions (participant_id, session_id, employee_id, decision, is_bulk, decided_by)
    values (v_part.id, p_session_id, v_part.employee_id, 'approved', true, p_admin_id);
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values ('admin', p_admin_id, 'session.approve_all', 'exam_session', p_session_id::text, jsonb_build_object('approved_count', v_count));

  return jsonb_build_object('session_id', p_session_id, 'approved_count', v_count);
end;
$$;

create or replace function add_latecomer(
  p_session_id uuid, p_employee_id uuid, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_exam record;
  v_emp record;
  v_part record;
  v_cooldown_ends timestamptz;
  v_has_clearance boolean := false;
  v_has_override boolean := false;
begin
  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Latecomers can only be added while session is ready' using errcode = 'P0001'; end if;

  select * into v_exam from public.exams where id = v_session.exam_id;
  if not v_exam.is_active then raise exception 'Exam is inactive' using errcode = 'P0001'; end if;

  select * into v_emp from public.employees where id = p_employee_id;
  if not found or not v_emp.is_active then raise exception 'Employee not found or inactive' using errcode = 'P0001'; end if;

  if not v_exam.all_departments and not exists (
    select 1 from public.exam_departments where exam_id = v_exam.id and department_id = v_emp.department_id
  ) then
    raise exception 'Exam is not applicable to employee department' using errcode = 'P0001';
  end if;

  select exists (select 1 from public.exam_clearances where employee_id = p_employee_id and exam_id = v_exam.id) into v_has_clearance;
  if v_has_clearance then
    select exists (
      select 1 from public.exam_eligibility_overrides
      where employee_id = p_employee_id and exam_id = v_exam.id and override_type = 'clearance'
        and consumed_at is null and revoked_at is null and expires_at > now()
    ) into v_has_override;
    if not v_has_override then raise exception 'Employee has already cleared this exam' using errcode = 'P0001'; end if;
  end if;

  select max(cooldown_ends_at) into v_cooldown_ends
  from public.exam_cooldowns where employee_id = p_employee_id and exam_id = v_exam.id and cooldown_ends_at > now();
  if v_cooldown_ends is not null then
    select exists (
      select 1 from public.exam_eligibility_overrides
      where employee_id = p_employee_id and exam_id = v_exam.id and override_type = 'cooldown'
        and consumed_at is null and revoked_at is null and expires_at > now()
    ) into v_has_override;
    if not v_has_override then raise exception 'Employee is in cooldown until %', v_cooldown_ends using errcode = 'P0001'; end if;
  end if;

  select * into v_part from public.session_participants where session_id = p_session_id and employee_id = p_employee_id for update;
  if found then
    if v_part.status = 'rejected' then raise exception 'Employee was rejected from this session' using errcode = 'P0001'; end if;
    if v_part.status = 'waiting' then
      update public.session_participants set status = 'approved', is_latecomer = true, approved_at = now(), approved_by = p_admin_id where id = v_part.id returning * into v_part;
    end if;
  else
    insert into public.session_participants (session_id, employee_id, status, is_latecomer, join_source, joined_at, approved_at, approved_by)
    values (p_session_id, p_employee_id, 'approved', true, 'admin_added', now(), now(), p_admin_id)
    returning * into v_part;
  end if;

  insert into public.participant_approval_decisions (participant_id, session_id, employee_id, decision, is_bulk, decided_by)
  values (v_part.id, p_session_id, p_employee_id, 'approved', false, p_admin_id);

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values ('admin', p_admin_id, 'session.add_latecomer', 'session_participant', v_part.id::text,
          jsonb_build_object('session_id', p_session_id, 'employee_id', p_employee_id));

  return jsonb_build_object('participant_id', v_part.id, 'employee_id', p_employee_id, 'status', v_part.status);
end;
$$;

-- 8e. Start session: re-checks eligibility per approved participant; consumes override ONLY if it bypassed a block
create or replace function start_session(
  p_session_id uuid, p_duration_minutes integer default null
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_exam record;
  v_effective_duration integer;
  v_started_count integer := 0;
  v_waiting_count integer := 0;
  v_active_q_count integer := 0;
  v_started_at timestamptz := now();
  v_ends_at timestamptz;
  v_part record;
  v_emp record;
  v_attempt_number integer;
  v_attempt_id uuid;
  v_q record;
  v_order integer;
  v_perm text[];
  v_option_map jsonb;
  v_correct_shuffled answer_option;
  v_skipped jsonb := '[]'::jsonb;
  v_is_cleared boolean;
  v_in_cooldown boolean;
  v_clearance_ov_id uuid;
  v_cooldown_ov_id uuid;
  v_skip_reason text;
begin
  -- Lock session first
  select s.* into v_session from public.exam_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'ready' then raise exception 'Session is not in ready status (current: %)', v_session.status using errcode = 'P0001'; end if;

  select e.* into v_exam from public.exams e where e.id = v_session.exam_id;
  if not v_exam.is_active then raise exception 'Cannot start session: exam is deactivated' using errcode = 'P0001'; end if;

  v_effective_duration := coalesce(p_duration_minutes, v_session.duration_minutes);
  if v_effective_duration <= 0 then raise exception 'Duration must be greater than zero' using errcode = 'P0001'; end if;

  select count(*)::integer into v_active_q_count from public.questions where exam_id = v_session.exam_id and is_active = true;
  if v_active_q_count < v_session.questions_per_attempt then
    raise exception 'Insufficient active questions (% available, % required)', v_active_q_count, v_session.questions_per_attempt using errcode = 'P0001';
  end if;

  select count(*) filter (where status = 'waiting')::integer into v_waiting_count
  from public.session_participants where session_id = p_session_id;

  v_ends_at := v_started_at + make_interval(mins => v_effective_duration);

  for v_part in
    select sp.id as participant_id, sp.employee_id
    from public.session_participants sp
    where sp.session_id = p_session_id and sp.status = 'approved'
    order by sp.approved_at asc nulls last, sp.created_at asc
    for update
  loop
    v_skip_reason := null;
    v_clearance_ov_id := null;
    v_cooldown_ov_id := null;

    select * into v_emp from public.employees where id = v_part.employee_id;
    if not found or not v_emp.is_active then
      v_skip_reason := 'employee_inactive';
    elsif not v_exam.all_departments and not exists (
      select 1 from public.exam_departments where exam_id = v_exam.id and department_id = v_emp.department_id
    ) then
      v_skip_reason := 'department_not_applicable';
    elsif exists (
      select 1 from public.exam_attempts where employee_id = v_part.employee_id and exam_id = v_exam.id and status = 'in_progress'
    ) then
      v_skip_reason := 'existing_in_progress_attempt';
    else
      select exists (select 1 from public.exam_clearances where employee_id = v_part.employee_id and exam_id = v_exam.id) into v_is_cleared;
      if v_is_cleared then
        select o.id into v_clearance_ov_id from public.exam_eligibility_overrides o
        where o.employee_id = v_part.employee_id and o.exam_id = v_exam.id and o.override_type = 'clearance'
          and o.consumed_at is null and o.revoked_at is null and o.expires_at > v_started_at
        order by o.granted_at asc limit 1 for update;
        if v_clearance_ov_id is null then v_skip_reason := 'already_cleared'; end if;
      end if;

      if v_skip_reason is null then
        select exists (
          select 1 from public.exam_cooldowns where employee_id = v_part.employee_id and exam_id = v_exam.id and cooldown_ends_at > v_started_at
        ) into v_in_cooldown;
        if v_in_cooldown then
          select o.id into v_cooldown_ov_id from public.exam_eligibility_overrides o
          where o.employee_id = v_part.employee_id and o.exam_id = v_exam.id and o.override_type = 'cooldown'
            and o.consumed_at is null and o.revoked_at is null and o.expires_at > v_started_at
          order by o.granted_at asc limit 1 for update;
          if v_cooldown_ov_id is null then v_skip_reason := 'in_cooldown'; end if;
        end if;
      end if;
    end if;

    if v_skip_reason is not null then
      v_skipped := v_skipped || jsonb_build_object('participant_id', v_part.participant_id, 'employee_id', v_part.employee_id, 'reason', v_skip_reason);
      continue;
    end if;

    -- Consume override ONLY when it actually bypassed a block
    if v_clearance_ov_id is not null then
      update public.exam_eligibility_overrides set consumed_by_session_id = p_session_id, consumed_at = v_started_at where id = v_clearance_ov_id;
    end if;
    if v_cooldown_ov_id is not null then
      update public.exam_eligibility_overrides set consumed_by_session_id = p_session_id, consumed_at = v_started_at where id = v_cooldown_ov_id;
    end if;

    update public.session_participants set status = 'in_progress' where id = v_part.participant_id;

    select coalesce(max(a.attempt_number), 0) + 1 into v_attempt_number
    from public.exam_attempts a where a.employee_id = v_part.employee_id and a.exam_id = v_session.exam_id;

    insert into public.exam_attempts (
      session_id, exam_id, employee_id, participant_id, attempt_number, status, started_at, current_question_order, answered_count
    )
    values (p_session_id, v_session.exam_id, v_part.employee_id, v_part.participant_id, v_attempt_number, 'in_progress', v_started_at, 1, 0)
    returning id into v_attempt_id;

    v_order := 0;
    for v_q in
      select q.id, q.correct_option from public.questions q
      where q.exam_id = v_session.exam_id and q.is_active = true
      order by random() limit v_session.questions_per_attempt
    loop
      v_order := v_order + 1;
      select array_agg(opt order by random()) into v_perm from unnest(array['A','B','C','D']) as opt;
      v_option_map := jsonb_build_object('A', v_perm[1], 'B', v_perm[2], 'C', v_perm[3], 'D', v_perm[4]);
      v_correct_shuffled := (
        case when v_perm[1] = v_q.correct_option::text then 'A'
             when v_perm[2] = v_q.correct_option::text then 'B'
             when v_perm[3] = v_q.correct_option::text then 'C'
             else 'D' end
      )::answer_option;
      insert into public.attempt_questions (attempt_id, question_id, display_order, option_map, correct_option_shuffled)
      values (v_attempt_id, v_q.id, v_order, v_option_map, v_correct_shuffled);
    end loop;

    v_started_count := v_started_count + 1;
  end loop;

  if v_started_count = 0 then
    raise exception 'No eligible approved participants to start session (skipped: %)', v_skipped using errcode = 'P0001';
  end if;

  update public.exam_sessions
  set status = 'in_progress', duration_minutes = v_effective_duration, started_at = v_started_at,
      ends_at = v_ends_at, join_expires_at = least(coalesce(join_expires_at, v_started_at), v_started_at)
  where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id, 'status', 'in_progress', 'started_at', v_started_at, 'ends_at', v_ends_at,
    'duration_minutes', v_effective_duration, 'approved_started_count', v_started_count,
    'waiting_excluded_count', v_waiting_count, 'skipped_participants', v_skipped
  );
end;
$$;

-- 8f. Answer submission (Lock order: session FOR SHARE first, then attempt FOR UPDATE)
create or replace function submit_attempt_answer(
  p_attempt_id uuid, p_attempt_question_id uuid, p_selected_option answer_option, p_is_skipped boolean default false
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session_id uuid;
  v_session record;
  v_attempt record;
  v_aq record;
  v_is_correct boolean;
  v_next_order integer;
begin
  select session_id into v_session_id from public.exam_attempts where id = p_attempt_id;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;

  -- Lock session FIRST (FOR SHARE allows parallel submits while ordering cleanly against complete/cancel/close)
  select s.status, s.ends_at, s.allow_skip, s.questions_per_attempt into v_session
  from public.exam_sessions s where s.id = v_session_id for share;

  -- Lock attempt SECOND
  select a.* into v_attempt from public.exam_attempts a where a.id = p_attempt_id for update;
  if v_attempt.status <> 'in_progress' then raise exception 'Attempt is no longer in progress' using errcode = 'P0001'; end if;
  if v_session.status <> 'in_progress' or now() > v_session.ends_at then raise exception 'Session time has expired' using errcode = 'P0001'; end if;
  if p_is_skipped and not v_session.allow_skip then raise exception 'Skipping is not allowed for this exam' using errcode = 'P0001'; end if;
  if not p_is_skipped and p_selected_option is null then raise exception 'An answer option is required' using errcode = 'P0001'; end if;

  select aq.id, aq.display_order, aq.correct_option_shuffled into v_aq
  from public.attempt_questions aq where aq.id = p_attempt_question_id and aq.attempt_id = p_attempt_id;
  if not found then raise exception 'Question does not belong to this attempt' using errcode = 'P0002'; end if;
  if v_aq.display_order <> v_attempt.current_question_order then
    raise exception 'Out-of-order or already answered question' using errcode = 'P0001';
  end if;

  v_is_correct := case when p_is_skipped then false else (p_selected_option = v_aq.correct_option_shuffled) end;

  insert into public.attempt_answers (attempt_id, attempt_question_id, selected_option, is_correct, is_skipped)
  values (p_attempt_id, p_attempt_question_id, case when p_is_skipped then null else p_selected_option end, v_is_correct, p_is_skipped);

  v_next_order := v_attempt.current_question_order + 1;

  update public.exam_attempts set
    score_correct = score_correct + case when (not p_is_skipped and v_is_correct) then 1 else 0 end,
    score_wrong = score_wrong + case when (not p_is_skipped and not v_is_correct) then 1 else 0 end,
    score_unanswered = score_unanswered + case when p_is_skipped then 1 else 0 end,
    answered_count = answered_count + case when p_is_skipped then 0 else 1 end,
    current_question_order = v_next_order
  where id = p_attempt_id;

  return jsonb_build_object(
    'attempt_id', p_attempt_id, 'recorded_order', v_aq.display_order,
    'next_question_order', v_next_order, 'is_last_question', (v_aq.display_order >= v_session.questions_per_attempt)
  );
end;
$$;

-- 8g. Finalize attempt (Lock order: session FOR UPDATE first, then attempt FOR UPDATE)
create or replace function finalize_attempt(
  p_attempt_id uuid, p_auto_submit boolean default false, p_check_session boolean default true
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session_id uuid;
  v_session record;
  v_attempt record;
  v_submitted_at timestamptz;
  v_correct integer := 0;
  v_wrong integer := 0;
  v_unanswered integer := 0;
  v_score_pct numeric(5,2);
  v_is_passed boolean;
  v_attempt_status attempt_status;
  v_part_status participant_status;
  v_cooldown_ends timestamptz := null;
begin
  select session_id into v_session_id from public.exam_attempts where id = p_attempt_id;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;

  -- Lock session FIRST, then attempt SECOND (prevents deadlock with complete_session_if_done / expiry sweep)
  select s.id, s.exam_id, s.questions_per_attempt, s.passing_percentage, s.cooldown_days, s.ends_at
  into v_session from public.exam_sessions s where s.id = v_session_id for update;

  select a.* into v_attempt from public.exam_attempts a where a.id = p_attempt_id for update;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;

  if v_attempt.status in ('submitted', 'auto_submitted') then
    select ec.cooldown_ends_at into v_cooldown_ends from public.exam_cooldowns ec where ec.source_attempt_id = p_attempt_id;
    return jsonb_build_object(
      'attempt_id', v_attempt.id, 'status', v_attempt.status, 'submitted_at', v_attempt.submitted_at,
      'score_correct', v_attempt.score_correct, 'score_wrong', v_attempt.score_wrong,
      'score_unanswered', v_attempt.score_unanswered, 'score_percentage', v_attempt.score_percentage,
      'is_passed', v_attempt.is_passed, 'cooldown_ends_at', v_cooldown_ends, 'already_finalized', true
    );
  end if;

  v_submitted_at := case when p_auto_submit and v_session.ends_at is not null then least(now(), v_session.ends_at) else now() end;

  select
    count(*) filter (where is_skipped = false and is_correct = true)::integer,
    count(*) filter (where is_skipped = false and is_correct = false)::integer
  into v_correct, v_wrong from public.attempt_answers where attempt_id = p_attempt_id;

  v_unanswered := greatest(v_session.questions_per_attempt - v_correct - v_wrong, 0);
  v_score_pct := round((v_correct::numeric / greatest(v_session.questions_per_attempt, 1)) * 100, 2);
  v_is_passed := (v_score_pct >= v_session.passing_percentage);
  v_attempt_status := case when p_auto_submit then 'auto_submitted'::attempt_status else 'submitted'::attempt_status end;
  v_part_status := case when p_auto_submit then 'auto_submitted'::participant_status else 'completed'::participant_status end;

  update public.exam_attempts set
    status = v_attempt_status, submitted_at = v_submitted_at,
    score_correct = v_correct, score_wrong = v_wrong, score_unanswered = v_unanswered,
    answered_count = v_correct + v_wrong, score_percentage = v_score_pct, is_passed = v_is_passed
  where id = p_attempt_id;

  update public.session_participants set status = v_part_status where id = v_attempt.participant_id;

  insert into public.exam_results (
    attempt_id, employee_id, exam_id, session_id, score_percentage, is_passed,
    original_score_percentage, original_is_passed, computed_at
  )
  values (p_attempt_id, v_attempt.employee_id, v_session.exam_id, v_session.id, v_score_pct, v_is_passed, v_score_pct, v_is_passed, v_submitted_at)
  on conflict (attempt_id) do nothing;

  if v_is_passed then
    insert into public.exam_clearances (employee_id, exam_id, source_attempt_id, cleared_at)
    values (v_attempt.employee_id, v_session.exam_id, p_attempt_id, v_submitted_at)
    on conflict (employee_id, exam_id) do nothing;
  else
    v_cooldown_ends := v_submitted_at + make_interval(days => v_session.cooldown_days);
    insert into public.exam_cooldowns (employee_id, exam_id, source_attempt_id, cooldown_starts_at, cooldown_ends_at)
    values (v_attempt.employee_id, v_session.exam_id, p_attempt_id, v_submitted_at, v_cooldown_ends)
    on conflict (source_attempt_id) do nothing;
  end if;

  if p_check_session then perform public.complete_session_if_done(v_session.id); end if;

  return jsonb_build_object(
    'attempt_id', p_attempt_id, 'status', v_attempt_status, 'submitted_at', v_submitted_at,
    'score_correct', v_correct, 'score_wrong', v_wrong, 'score_unanswered', v_unanswered,
    'score_percentage', v_score_pct, 'is_passed', v_is_passed, 'cooldown_ends_at', v_cooldown_ends, 'already_finalized', false
  );
end;
$$;

-- 8h. Complete, Auto-Submit, Close & Cancel Session (Session locked first)
create or replace function complete_session_if_done(p_session_id uuid)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_remaining integer := 0;
  v_auto_submitted integer := 0;
  v_att record;
  v_time_expired boolean := false;
begin
  select s.* into v_session from public.exam_sessions s where s.id = p_session_id for update;
  if not found then return jsonb_build_object('found', false, 'completed', false); end if;
  if v_session.status <> 'in_progress' then
    return jsonb_build_object('found', true, 'completed', (v_session.status = 'completed'), 'status', v_session.status, 'auto_submitted_count', 0);
  end if;

  v_time_expired := (v_session.ends_at is not null and now() >= v_session.ends_at);
  if v_time_expired then
    for v_att in select id from public.exam_attempts where session_id = p_session_id and status = 'in_progress' order by id asc loop
      perform public.finalize_attempt(v_att.id, true, false);
      v_auto_submitted := v_auto_submitted + 1;
    end loop;
  end if;

  select count(*)::integer into v_remaining from public.exam_attempts where session_id = p_session_id and status = 'in_progress';
  if v_remaining = 0 or v_time_expired then
    update public.exam_sessions set status = 'completed', completed_at = now() where id = p_session_id;
    return jsonb_build_object('found', true, 'completed', true, 'status', 'completed', 'auto_submitted_count', v_auto_submitted);
  end if;

  return jsonb_build_object('found', true, 'completed', false, 'status', 'in_progress', 'remaining_in_progress', v_remaining, 'auto_submitted_count', 0);
end;
$$;

create or replace function auto_submit_expired_attempts(p_session_id uuid default null)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_sess record;
  v_res jsonb;
  v_total_auto_submitted integer := 0;
  v_completed_sessions uuid[] := array[]::uuid[];
begin
  for v_sess in
    select s.id from public.exam_sessions s
    where s.status = 'in_progress' and s.ends_at is not null and s.ends_at <= now()
      and (p_session_id is null or s.id = p_session_id)
    order by s.id asc
  loop
    v_res := public.complete_session_if_done(v_sess.id);
    v_total_auto_submitted := v_total_auto_submitted + coalesce((v_res->>'auto_submitted_count')::integer, 0);
    if coalesce((v_res->>'completed')::boolean, false) then
      v_completed_sessions := array_append(v_completed_sessions, v_sess.id);
    end if;
  end loop;
  return jsonb_build_object('auto_submitted_count', v_total_auto_submitted, 'completed_session_ids', to_jsonb(v_completed_sessions));
end;
$$;

create or replace function close_session(p_session_id uuid, p_admin_id uuid)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_att record;
  v_auto_submitted integer := 0;
begin
  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status <> 'in_progress' then raise exception 'Only in_progress sessions can be closed' using errcode = 'P0001'; end if;

  for v_att in select id from public.exam_attempts where session_id = p_session_id and status = 'in_progress' order by id asc loop
    perform public.finalize_attempt(v_att.id, true, false);
    v_auto_submitted := v_auto_submitted + 1;
  end loop;

  update public.exam_sessions set status = 'completed', completed_at = now(), closed_by = p_admin_id where id = p_session_id;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values ('admin', p_admin_id, 'session.close', 'exam_session', p_session_id::text, jsonb_build_object('auto_submitted_count', v_auto_submitted));

  return jsonb_build_object('session_id', p_session_id, 'status', 'completed', 'auto_submitted_count', v_auto_submitted);
end;
$$;

-- Cancel allowed in ready or in_progress; discards attempts and writes no clearances/cooldowns
create or replace function cancel_session(p_session_id uuid, p_admin_id uuid, p_reason text)
returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_discarded integer := 0;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Cancel reason is required' using errcode = 'P0001'; end if;

  select * into v_session from public.exam_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status not in ('ready', 'in_progress') then
    raise exception 'Cannot cancel session in status %', v_session.status using errcode = 'P0001';
  end if;

  if v_session.status = 'in_progress' then
    -- Discard any attempts/results/clearances/cooldowns created for this session
    delete from public.exam_clearances where source_attempt_id in (select id from public.exam_attempts where session_id = p_session_id);
    delete from public.exam_cooldowns where source_attempt_id in (select id from public.exam_attempts where session_id = p_session_id);
    delete from public.exam_results where session_id = p_session_id;
    delete from public.attempt_answers where attempt_id in (select id from public.exam_attempts where session_id = p_session_id);
    delete from public.attempt_questions where attempt_id in (select id from public.exam_attempts where session_id = p_session_id);
    delete from public.exam_attempts where session_id = p_session_id;
    get diagnostics v_discarded = row_count;
  end if;

  update public.exam_sessions
  set status = 'cancelled', cancelled_at = now(), cancel_reason = trim(p_reason), closed_by = p_admin_id
  where id = p_session_id;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values ('admin', p_admin_id, 'session.cancel', 'exam_session', p_session_id::text, trim(p_reason),
          jsonb_build_object('previous_status', v_session.status, 'discarded_attempts', v_discarded));

  return jsonb_build_object('session_id', p_session_id, 'status', 'cancelled', 'discarded_attempts', v_discarded);
end;
$$;

-- 8i. Manual Result Correction (reconciles clearance & cooldown)
create or replace function correct_result(
  p_attempt_id uuid, p_new_score_percentage numeric, p_new_is_passed boolean, p_reason text, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_res record;
  v_att record;
  v_session record;
  v_corr_id uuid;
  v_anchor timestamptz;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Correction reason is required' using errcode = 'P0001'; end if;
  if p_new_score_percentage < 0 or p_new_score_percentage > 100 then raise exception 'Score must be between 0 and 100' using errcode = 'P0001'; end if;

  select * into v_res from public.exam_results where attempt_id = p_attempt_id for update;
  if not found then raise exception 'Result not found for attempt' using errcode = 'P0002'; end if;

  select * into v_att from public.exam_attempts where id = p_attempt_id for update;
  select * into v_session from public.exam_sessions where id = v_res.session_id;

  insert into public.result_corrections (
    result_id, attempt_id, previous_score_percentage, new_score_percentage,
    previous_is_passed, new_is_passed, reason, corrected_by
  )
  values (v_res.id, p_attempt_id, v_res.score_percentage, p_new_score_percentage, v_res.is_passed, p_new_is_passed, trim(p_reason), p_admin_id)
  returning id into v_corr_id;

  update public.exam_results
  set score_percentage = p_new_score_percentage, is_passed = p_new_is_passed, is_corrected = true, corrected_at = now()
  where id = v_res.id;

  update public.exam_attempts set score_percentage = p_new_score_percentage, is_passed = p_new_is_passed where id = p_attempt_id;

  v_anchor := coalesce(v_att.submitted_at, v_res.computed_at);
  if p_new_is_passed then
    delete from public.exam_cooldowns where source_attempt_id = p_attempt_id;
    insert into public.exam_clearances (employee_id, exam_id, source_attempt_id, cleared_at)
    values (v_res.employee_id, v_res.exam_id, p_attempt_id, v_anchor)
    on conflict (employee_id, exam_id) do nothing;
  else
    delete from public.exam_clearances where source_attempt_id = p_attempt_id;
    insert into public.exam_cooldowns (employee_id, exam_id, source_attempt_id, cooldown_starts_at, cooldown_ends_at)
    values (v_res.employee_id, v_res.exam_id, p_attempt_id, v_anchor, v_anchor + make_interval(days => v_session.cooldown_days))
    on conflict (source_attempt_id) do nothing;
  end if;

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values ('admin', p_admin_id, 'result.correct', 'exam_result', v_res.id::text, trim(p_reason),
          jsonb_build_object('attempt_id', p_attempt_id, 'previous_score', v_res.score_percentage, 'new_score', p_new_score_percentage,
                             'previous_passed', v_res.is_passed, 'new_passed', p_new_is_passed));

  return jsonb_build_object('correction_id', v_corr_id, 'result_id', v_res.id, 'score_percentage', p_new_score_percentage, 'is_passed', p_new_is_passed);
end;
$$;

-- 8j. Top-20% (Max 10) Live Leaderboard & After-Exam Big Screen
create or replace function get_session_live_leaderboard(p_session_id uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_session record;
  v_approved_count integer := 0;
  v_answered_participants integer := 0;
  v_avg_score numeric(5,2);
  v_peak_score numeric(5,2);
  v_top_limit integer := 0;
  v_top_entries jsonb := '[]'::jsonb;
  v_revealed_count integer := 0;
begin
  select s.id, s.name, s.status, s.questions_per_attempt, s.duration_minutes, s.passing_percentage, s.started_at, s.ends_at
  into v_session from public.exam_sessions s where s.id = p_session_id;
  if not found then return null; end if;

  select count(*)::integer into v_approved_count from public.session_participants sp
  where sp.session_id = p_session_id and sp.status in ('approved', 'in_progress', 'completed', 'auto_submitted');

  with live_scores as (
    select a.id as attempt_id, a.answered_count,
           round((a.score_correct::numeric / greatest(v_session.questions_per_attempt, 1)) * 100, 2) as live_score_pct
    from public.exam_attempts a where a.session_id = p_session_id
  )
  select count(*)::integer, round(avg(live_score_pct), 2), max(live_score_pct)
  into v_answered_participants, v_avg_score, v_peak_score
  from live_scores where answered_count > 0;

  v_top_limit := case when v_approved_count <= 0 then 0 else least(10, ceil(v_approved_count * 0.2)::integer) end;

  with ranked as (
    select
      row_number() over (order by a.score_correct desc, a.answered_count desc, a.updated_at asc, a.id asc)::integer as rank_pos,
      md5(a.id::text || ':' || p_session_id::text) as display_key,
      e.full_name,
      round((a.score_correct::numeric / greatest(v_session.questions_per_attempt, 1)) * 100, 2) as score_percentage
    from public.exam_attempts a
    join public.employees e on e.id = a.employee_id
    where a.session_id = p_session_id and a.answered_count > 0
    order by rank_pos asc limit v_top_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'rank', rank_pos, 'display_key', display_key, 'full_name', full_name, 'score_percentage', score_percentage
  ) order by rank_pos asc), '[]'::jsonb), count(*)::integer
  into v_top_entries, v_revealed_count from ranked;

  return jsonb_build_object(
    'session_id', v_session.id, 'session_name', v_session.name, 'status', v_session.status,
    'server_now', now(), 'started_at', v_session.started_at, 'ends_at', v_session.ends_at,
    'duration_minutes', v_session.duration_minutes, 'questions_per_attempt', v_session.questions_per_attempt,
    'approved_count', v_approved_count, 'answered_participant_count', v_answered_participants,
    'average_score', v_avg_score, 'peak_score', v_peak_score, 'top_limit', v_top_limit,
    'top_participants', v_top_entries, 'unlabelled_bar_count', greatest(v_approved_count - v_revealed_count, 0)
  );
end;
$$;

-- All-time best includes score AND holder name(s) per Default #5
create or replace function get_session_after_exam_summary(p_session_id uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_session record;
  v_participant_count integer := 0;
  v_avg_score numeric(5,2);
  v_top_score numeric(5,2);
  v_top_scorers jsonb := '[]'::jsonb;
  v_all_time_best numeric(5,2);
  v_all_time_holders jsonb := '[]'::jsonb;
begin
  select s.id, s.exam_id, s.name, s.status, s.completed_at into v_session
  from public.exam_sessions s where s.id = p_session_id;
  if not found then return null; end if;

  select count(*)::integer, round(avg(r.score_percentage), 2), max(r.score_percentage)
  into v_participant_count, v_avg_score, v_top_score
  from public.exam_results r where r.session_id = p_session_id;

  select coalesce(jsonb_agg(jsonb_build_object('full_name', e.full_name, 'score_percentage', r.score_percentage) order by e.full_name asc), '[]'::jsonb)
  into v_top_scorers
  from public.exam_results r join public.employees e on e.id = r.employee_id
  where r.session_id = p_session_id and v_top_score is not null and r.score_percentage = v_top_score;

  select max(r.score_percentage) into v_all_time_best from public.exam_results r where r.exam_id = v_session.exam_id;

  select coalesce(jsonb_agg(distinct e.full_name order by e.full_name asc), '[]'::jsonb)
  into v_all_time_holders
  from public.exam_results r join public.employees e on e.id = r.employee_id
  where r.exam_id = v_session.exam_id and v_all_time_best is not null and r.score_percentage = v_all_time_best;

  return jsonb_build_object(
    'session_id', v_session.id, 'exam_id', v_session.exam_id, 'session_name', v_session.name,
    'status', v_session.status, 'completed_at', v_session.completed_at,
    'participant_count', v_participant_count, 'average_score', v_avg_score, 'top_scorers', v_top_scorers,
    'all_time_best', jsonb_build_object('score_percentage', v_all_time_best, 'holders', v_all_time_holders)
  );
end;
$$;

-- Revoke EXECUTE from public, anon, authenticated on ALL server-only & trigger functions; grant RPCs to service_role
revoke execute on function set_updated_at() from public, anon, authenticated;
revoke execute on function trg_purge_join_secret_on_status_change() from public, anon, authenticated;
revoke execute on function purge_expired_session_join_secrets() from public, anon, authenticated;
revoke execute on function check_passcode_lock(uuid) from public, anon, authenticated;
revoke execute on function record_passcode_failure(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function record_passcode_success(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function record_join_attempt(text, text, integer, integer, integer, integer) from public, anon, authenticated;
revoke execute on function purge_old_passcode_attempts(integer) from public, anon, authenticated;
revoke execute on function reset_passcode(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function issue_temp_passcode(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function set_new_passcode(uuid, text, text) from public, anon, authenticated;
revoke execute on function grant_override(uuid, uuid, eligibility_override_type, text, uuid, integer) from public, anon, authenticated;
revoke execute on function revoke_override(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) from public, anon, authenticated;
revoke execute on function approve_participant(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function reject_participant(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function approve_all_waiting(uuid, uuid) from public, anon, authenticated;
revoke execute on function add_latecomer(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function start_session(uuid, integer) from public, anon, authenticated;
revoke execute on function submit_attempt_answer(uuid, uuid, answer_option, boolean) from public, anon, authenticated;
revoke execute on function finalize_attempt(uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function complete_session_if_done(uuid) from public, anon, authenticated;
revoke execute on function auto_submit_expired_attempts(uuid) from public, anon, authenticated;
revoke execute on function close_session(uuid, uuid) from public, anon, authenticated;
revoke execute on function cancel_session(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function correct_result(uuid, numeric, boolean, text, uuid) from public, anon, authenticated;
revoke execute on function get_session_live_leaderboard(uuid) from public, anon, authenticated;
revoke execute on function get_session_after_exam_summary(uuid) from public, anon, authenticated;

grant execute on function purge_expired_session_join_secrets() to service_role;
grant execute on function check_passcode_lock(uuid) to service_role;
grant execute on function record_passcode_failure(uuid, text, text, text) to service_role;
grant execute on function record_passcode_success(uuid, text, text, text) to service_role;
grant execute on function record_join_attempt(text, text, integer, integer, integer, integer) to service_role;
grant execute on function purge_old_passcode_attempts(integer) to service_role;
grant execute on function reset_passcode(uuid, uuid, text) to service_role;
grant execute on function issue_temp_passcode(uuid, uuid, text) to service_role;
grant execute on function set_new_passcode(uuid, text, text) to service_role;
grant execute on function grant_override(uuid, uuid, eligibility_override_type, text, uuid, integer) to service_role;
grant execute on function revoke_override(uuid, uuid, text) to service_role;
grant execute on function register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) to service_role;
grant execute on function approve_participant(uuid, uuid, uuid) to service_role;
grant execute on function reject_participant(uuid, uuid, uuid, text) to service_role;
grant execute on function approve_all_waiting(uuid, uuid) to service_role;
grant execute on function add_latecomer(uuid, uuid, uuid) to service_role;
grant execute on function start_session(uuid, integer) to service_role;
grant execute on function submit_attempt_answer(uuid, uuid, answer_option, boolean) to service_role;
grant execute on function finalize_attempt(uuid, boolean, boolean) to service_role;
grant execute on function complete_session_if_done(uuid) to service_role;
grant execute on function auto_submit_expired_attempts(uuid) to service_role;
grant execute on function close_session(uuid, uuid) to service_role;
grant execute on function cancel_session(uuid, uuid, text) to service_role;
grant execute on function correct_result(uuid, numeric, boolean, text, uuid) to service_role;
grant execute on function get_session_live_leaderboard(uuid) to service_role;
grant execute on function get_session_after_exam_summary(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 9. Row Level Security & Server-Only Privilege Revocation
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'exams','exam_departments','question_import_batches','session_join_secrets',
    'participant_approval_decisions','result_corrections','employee_credentials',
    'employee_sessions','passcode_attempts','join_attempts','exam_clearances',
    'exam_cooldowns','exam_eligibility_overrides'
  ]
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end;
$$;

create policy admin_read_exams on exams for select to authenticated using ((select is_active_admin()));
create policy admin_read_exam_departments on exam_departments for select to authenticated using ((select is_active_admin()));
create policy admin_read_question_import_batches on question_import_batches for select to authenticated using ((select is_active_admin()));
create policy admin_read_approval_decisions on participant_approval_decisions for select to authenticated using ((select is_active_admin()));
create policy admin_read_result_corrections on result_corrections for select to authenticated using ((select is_active_admin()));
create policy admin_read_exam_clearances on exam_clearances for select to authenticated using ((select is_active_admin()));
create policy admin_read_exam_cooldowns on exam_cooldowns for select to authenticated using ((select is_active_admin()));
create policy admin_read_eligibility_overrides on exam_eligibility_overrides for select to authenticated using ((select is_active_admin()));

revoke all on employee_credentials, employee_sessions, passcode_attempts, join_attempts, session_join_secrets from anon, authenticated;

commit;
