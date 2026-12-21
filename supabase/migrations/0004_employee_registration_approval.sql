-- SkillGauge: Migration 0004 — Employee Registration, Sequential Employee ID & Account Approval
-- Safe on both empty and populated databases.
-- Keeps 4-state session lifecycle and 10-digit Indian mobile format intact.

begin;

-- ----------------------------------------------------------------------------
-- 1. Employee Account Status Enum & Sequential Employee ID (SG-000001)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'employee_account_status') then
    create type employee_account_status as enum ('pending_approval', 'active', 'rejected');
  end if;
end;
$$;

create sequence if not exists public.employee_code_seq
  as bigint
  start with 1
  increment by 1
  no minvalue
  no maxvalue
  cache 1;

create or replace function public.next_employee_code()
returns text
language sql
volatile
set search_path = public
as $$
  select 'SG-' || lpad(nextval('public.employee_code_seq')::text, 6, '0');
$$;

-- Add new columns to employees (nullable first for safe backfill)
alter table public.employees
  add column if not exists employee_code text,
  add column if not exists account_status employee_account_status not null default 'active',
  add column if not exists registered_session_id uuid references public.exam_sessions(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.admin_profiles(id) on delete set null,
  add column if not exists rejected_at timestamptz,
  add column if not exists rejected_by uuid references public.admin_profiles(id) on delete set null,
  add column if not exists rejection_reason text;

-- Backfill employee_code deterministically for any existing rows
do $$
declare
  r record;
begin
  for r in
    select id from public.employees
    where employee_code is null
    order by registered_at asc, id asc
  loop
    update public.employees
    set employee_code = public.next_employee_code()
    where id = r.id;
  end loop;
end;
$$;

-- Enforce NOT NULL, default, and uniqueness on employee_code
alter table public.employees
  alter column employee_code set default public.next_employee_code(),
  alter column employee_code set not null;

create unique index if not exists employees_code_unique on public.employees (employee_code);
create index if not exists employees_account_status_idx on public.employees (account_status, registered_at desc);
create index if not exists employees_registered_session_idx
  on public.employees (registered_session_id)
  where registered_session_id is not null;

-- ----------------------------------------------------------------------------
-- 2. RPC: First-Time Employee Self-Registration (Pending Approval)
--    - Only allowed when an examination session is open ('ready' & not expired).
--    - Atomically generates sequential SG-000001 ID via sequence.
--    - Idempotent on repeated submit/refresh for same mobile + session.
--    - Does NOT add employee to session_participants (separate approval process).
-- ----------------------------------------------------------------------------
create or replace function public.register_employee_for_approval(
  p_session_id uuid,
  p_mobile_number text,
  p_full_name text,
  p_department_id uuid,
  p_ip_hmac text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_session record;
  v_exam record;
  v_emp record;
begin
  select s.* into v_session
  from public.exam_sessions s
  where s.id = p_session_id
  for share;

  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if v_session.status <> 'ready' then
    raise exception 'Registration is only open when an examination session is ready' using errcode = 'P0001';
  end if;
  if v_session.join_expires_at is not null and v_session.join_expires_at <= now() then
    raise exception 'Session registration window has expired' using errcode = 'P0001';
  end if;

  select e.* into v_exam from public.exams e where e.id = v_session.exam_id;
  if not v_exam.is_active then
    raise exception 'This examination is currently inactive' using errcode = 'P0001';
  end if;

  if p_full_name is null or length(trim(p_full_name)) = 0 then
    raise exception 'Full name is required' using errcode = 'P0001';
  end if;
  if p_department_id is null or not exists (
    select 1 from public.departments where id = p_department_id and is_active = true
  ) then
    raise exception 'Please select an active department' using errcode = 'P0001';
  end if;

  -- Check if mobile already exists (lock row if found)
  select * into v_emp
  from public.employees
  where mobile_number = p_mobile_number
  for update;

  if found then
    -- Idempotent return if user double-clicked or refreshed while still pending for this session
    if v_emp.account_status = 'pending_approval' and v_emp.registered_session_id = p_session_id then
      return jsonb_build_object(
        'employee_id', v_emp.id,
        'employee_code', v_emp.employee_code,
        'full_name', v_emp.full_name,
        'department_id', v_emp.department_id,
        'account_status', v_emp.account_status,
        'registered_at', v_emp.registered_at,
        'already_submitted', true
      );
    end if;

    if v_emp.account_status = 'pending_approval' then
      raise exception 'A registration with this mobile number is already pending approval' using errcode = 'P0001';
    elsif v_emp.account_status = 'rejected' then
      raise exception 'This registration was previously rejected. Please contact your Coordinator.' using errcode = 'P0001';
    else
      raise exception 'This mobile number is already registered. Please sign in instead.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.employees (
    full_name,
    mobile_number,
    department_id,
    is_active,
    account_status,
    registered_session_id
  )
  values (
    trim(p_full_name),
    p_mobile_number,
    p_department_id,
    false,
    'pending_approval',
    p_session_id
  )
  returning * into v_emp;

  insert into public.employee_credentials (employee_id)
  values (v_emp.id)
  on conflict (employee_id) do nothing;

  insert into public.audit_logs (
    actor_type, actor_employee_id, ip_hmac, action, entity_type, entity_id, details
  )
  values (
    'employee',
    v_emp.id,
    p_ip_hmac,
    'employee.register_pending',
    'employee',
    v_emp.id::text,
    jsonb_build_object(
      'employee_code', v_emp.employee_code,
      'session_id', p_session_id,
      'department_id', p_department_id
    )
  );

  return jsonb_build_object(
    'employee_id', v_emp.id,
    'employee_code', v_emp.employee_code,
    'full_name', v_emp.full_name,
    'department_id', v_emp.department_id,
    'account_status', v_emp.account_status,
    'registered_at', v_emp.registered_at,
    'already_submitted', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. RPC: Approve / Reject Employee Account Registration
--    Separate from session participant approval.
-- ----------------------------------------------------------------------------
create or replace function public.approve_employee_registration(
  p_employee_id uuid,
  p_admin_id uuid
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_emp record;
begin
  select * into v_emp
  from public.employees
  where id = p_employee_id
  for update;

  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  if v_emp.account_status = 'active' then
    return jsonb_build_object(
      'id', v_emp.id,
      'employee_code', v_emp.employee_code,
      'full_name', v_emp.full_name,
      'account_status', v_emp.account_status,
      'approved_at', v_emp.approved_at,
      'already_approved', true
    );
  end if;

  if v_emp.account_status <> 'pending_approval' then
    raise exception 'Only pending registrations can be approved' using errcode = 'P0001';
  end if;

  update public.employees
  set
    account_status = 'active',
    is_active = true,
    approved_at = now(),
    approved_by = p_admin_id,
    rejected_at = null,
    rejected_by = null,
    rejection_reason = null
  where id = p_employee_id
  returning * into v_emp;

  insert into public.employee_credentials (employee_id)
  values (v_emp.id)
  on conflict (employee_id) do nothing;

  insert into public.audit_logs (
    actor_type, actor_id, action, entity_type, entity_id, details
  )
  values (
    'admin',
    p_admin_id,
    'employee.approve_registration',
    'employee',
    v_emp.id::text,
    jsonb_build_object(
      'employee_code', v_emp.employee_code,
      'registered_session_id', v_emp.registered_session_id
    )
  );

  return jsonb_build_object(
    'id', v_emp.id,
    'employee_code', v_emp.employee_code,
    'full_name', v_emp.full_name,
    'account_status', v_emp.account_status,
    'approved_at', v_emp.approved_at,
    'already_approved', false
  );
end;
$$;

create or replace function public.reject_employee_registration(
  p_employee_id uuid,
  p_admin_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_emp record;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_emp
  from public.employees
  where id = p_employee_id
  for update;

  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  if v_emp.account_status <> 'pending_approval' then
    raise exception 'Only pending registrations can be rejected' using errcode = 'P0001';
  end if;

  update public.employees
  set
    account_status = 'rejected',
    is_active = false,
    rejected_at = now(),
    rejected_by = p_admin_id,
    rejection_reason = v_reason
  where id = p_employee_id
  returning * into v_emp;

  insert into public.audit_logs (
    actor_type, actor_id, action, entity_type, entity_id, reason, details
  )
  values (
    'admin',
    p_admin_id,
    'employee.reject_registration',
    'employee',
    v_emp.id::text,
    v_reason,
    jsonb_build_object(
      'employee_code', v_emp.employee_code,
      'registered_session_id', v_emp.registered_session_id
    )
  );

  return jsonb_build_object(
    'id', v_emp.id,
    'employee_code', v_emp.employee_code,
    'full_name', v_emp.full_name,
    'account_status', v_emp.account_status,
    'rejected_at', v_emp.rejected_at,
    'rejection_reason', v_emp.rejection_reason
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Update register_or_join_session to enforce account_status = 'active'
--    and return employee_code.
-- ----------------------------------------------------------------------------
create or replace function public.register_or_join_session(
  p_session_id uuid,
  p_mobile_number text,
  p_full_name text default null,
  p_department_id uuid default null,
  p_passcode_hash text default null,
  p_join_source participant_join_source default 'qr',
  p_ip_hmac text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_session record;
  v_exam record;
  v_emp record;
  v_cred record;
  v_part record;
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
    raise exception 'Please submit employee registration first and wait for approval' using errcode = 'P0001';
  end if;

  if v_emp.account_status = 'pending_approval' then
    raise exception 'Your registration is awaiting Coordinator verification' using errcode = 'P0001';
  end if;
  if v_emp.account_status = 'rejected' then
    raise exception 'Your registration was rejected. Contact your Coordinator.' using errcode = 'P0001';
  end if;
  if not v_emp.is_active then
    raise exception 'Employee account is inactive' using errcode = 'P0001';
  end if;

  select * into v_cred from public.employee_credentials where employee_id = v_emp.id for update;
  if v_cred.locked_until is not null and v_cred.locked_until > now() then
    raise exception 'Account is locked due to failed passcode attempts' using errcode = 'P0001';
  end if;

  -- Approved employee or admin-imported employee setting initial PIN
  if (v_cred.employee_id is null or v_cred.passcode_hash is null) and p_passcode_hash is not null then
    insert into public.employee_credentials (employee_id, passcode_hash, passcode_set_at)
    values (v_emp.id, p_passcode_hash, now())
    on conflict (employee_id) do update
      set passcode_hash = excluded.passcode_hash,
          passcode_set_at = now(),
          must_change_passcode = false;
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
      'participant_id', v_part.id,
      'employee_id', v_emp.id,
      'employee_code', v_emp.employee_code,
      'full_name', v_emp.full_name,
      'department_id', v_emp.department_id,
      'status', v_part.status,
      'is_new_employee', false,
      'reconnected', true
    );
  end if;

  -- Department applicability (hard block)
  if not v_exam.all_departments and not exists (
    select 1 from public.exam_departments where exam_id = v_exam.id and department_id = v_emp.department_id
  ) then
    raise exception 'This exam is not applicable to your department' using errcode = 'P0001';
  end if;

  -- Clearance check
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

  return jsonb_build_object(
    'participant_id', v_part.id,
    'employee_id', v_emp.id,
    'employee_code', v_emp.employee_code,
    'full_name', v_emp.full_name,
    'department_id', v_emp.department_id,
    'status', v_part.status,
    'is_new_employee', false,
    'reconnected', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Lock down function execute privileges
-- ----------------------------------------------------------------------------
revoke execute on function public.next_employee_code() from public, anon, authenticated;
revoke execute on function public.register_employee_for_approval(uuid, text, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.approve_employee_registration(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.reject_employee_registration(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) from public, anon, authenticated;

grant execute on function public.next_employee_code() to service_role;
grant execute on function public.register_employee_for_approval(uuid, text, text, uuid, text) to service_role;
grant execute on function public.approve_employee_registration(uuid, uuid) to service_role;
grant execute on function public.reject_employee_registration(uuid, uuid, text) to service_role;
grant execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) to service_role;

commit;
