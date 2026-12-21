-- SkillGauge: Migration 0006 — Employee Mobile Change & PIN Reset Requests + Audit Actor Role
begin;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'employee_request_type') then
    create type employee_request_type as enum ('mobile_change', 'pin_reset');
  end if;
  if not exists (select 1 from pg_type where typname = 'employee_request_status') then
    create type employee_request_status as enum ('pending', 'approved', 'rejected');
  end if;
end;
$$;

create table if not exists public.employee_account_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  request_type employee_request_type not null,
  requested_mobile_number text check (
    requested_mobile_number is null or requested_mobile_number ~ '^[6-9][0-9]{9}$'
  ),
  status employee_request_status not null default 'pending',
  note text,
  reviewed_by uuid references public.admin_profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint employee_account_requests_mobile_check check (
    request_type <> 'mobile_change' or requested_mobile_number is not null
  )
);

create index if not exists employee_account_requests_status_idx
  on public.employee_account_requests (status, created_at desc);
create index if not exists employee_account_requests_employee_idx
  on public.employee_account_requests (employee_id, created_at desc);
create unique index if not exists employee_account_requests_one_pending_idx
  on public.employee_account_requests (employee_id, request_type)
  where status = 'pending';

alter table public.employee_account_requests enable row level security;
revoke all on public.employee_account_requests from anon, authenticated;

-- Optional actor_role column on audit_logs for richer role auditing
alter table public.audit_logs
  add column if not exists actor_role text;

-- Atomic approval of a mobile number change request (preserves employee_code and all history)
create or replace function public.approve_mobile_change_request(
  p_request_id uuid,
  p_admin_id uuid,
  p_review_note text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_req record;
  v_emp record;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
begin
  select * into v_req
  from public.employee_account_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.request_type <> 'mobile_change' then
    raise exception 'Not a mobile change request' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'Request has already been processed' using errcode = 'P0001';
  end if;

  select * into v_emp
  from public.employees
  where id = v_req.employee_id
  for update;

  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.employees
    where mobile_number = v_req.requested_mobile_number
      and id <> v_emp.id
  ) then
    raise exception 'Requested mobile number is already in use by another employee' using errcode = 'P0001';
  end if;

  update public.employees
  set mobile_number = v_req.requested_mobile_number
  where id = v_emp.id;

  update public.employee_account_requests
  set
    status = 'approved',
    reviewed_by = p_admin_id,
    reviewed_at = now(),
    review_note = v_note
  where id = p_request_id;

  insert into public.audit_logs (
    actor_type, actor_id, action, entity_type, entity_id, reason, details
  )
  values (
    'admin',
    p_admin_id,
    'employee.mobile_change_approved',
    'employee',
    v_emp.id::text,
    v_note,
    jsonb_build_object(
      'employee_code', v_emp.employee_code,
      'request_id', p_request_id,
      'new_mobile_last4', right(v_req.requested_mobile_number, 4)
    )
  );

  return jsonb_build_object(
    'request_id', p_request_id,
    'employee_id', v_emp.id,
    'employee_code', v_emp.employee_code,
    'status', 'approved'
  );
end;
$$;

revoke execute on function public.approve_mobile_change_request(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.approve_mobile_change_request(uuid, uuid, text) to service_role;

commit;
