-- SkillGauge: Migration 0010 — Super Admin Atomic Employee Cascade Delete
-- Deletes an employee and ALL related records in leaf-to-root foreign-key order,
-- recording a permanent admin audit log entry.

begin;

create or replace function public.delete_employee_cascade(
  p_employee_id uuid,
  p_admin_id uuid
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_emp record;
  v_attempts_deleted integer := 0;
  v_results_deleted integer := 0;
  v_participants_deleted integer := 0;
  v_requests_deleted integer := 0;
begin
  -- Verify actor is an active super_admin
  if not exists (
    select 1 from public.admin_profiles
    where id = p_admin_id and is_active = true and role = 'super_admin'
  ) then
    raise exception 'Forbidden: Super Admin only' using errcode = '42501';
  end if;

  select * into v_emp from public.employees where id = p_employee_id for update;
  if not found then
    raise exception 'Employee not found' using errcode = 'P0002';
  end if;

  -- 1. Result corrections (references exam_results & exam_attempts)
  delete from public.result_corrections
  where result_id in (select id from public.exam_results where employee_id = p_employee_id)
     or attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);

  -- 2. Clearances, cooldowns & eligibility overrides
  delete from public.exam_clearances
  where employee_id = p_employee_id
     or source_attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);

  delete from public.exam_cooldowns
  where employee_id = p_employee_id
     or source_attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);

  delete from public.exam_eligibility_overrides
  where employee_id = p_employee_id;

  -- 3. Exam results
  delete from public.exam_results
  where employee_id = p_employee_id
     or attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);
  get diagnostics v_results_deleted = row_count;

  -- 4. Attempt answers & attempt questions
  delete from public.attempt_answers
  where attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);

  delete from public.attempt_questions
  where attempt_id in (select id from public.exam_attempts where employee_id = p_employee_id);

  -- 5. Exam attempts
  delete from public.exam_attempts
  where employee_id = p_employee_id
     or participant_id in (select id from public.session_participants where employee_id = p_employee_id);
  get diagnostics v_attempts_deleted = row_count;

  -- 6. Participant approval decisions & session participants
  delete from public.participant_approval_decisions
  where employee_id = p_employee_id
     or participant_id in (select id from public.session_participants where employee_id = p_employee_id);

  delete from public.session_participants
  where employee_id = p_employee_id;
  get diagnostics v_participants_deleted = row_count;

  -- 7. Account requests, passcode telemetry, sessions, credentials
  delete from public.employee_account_requests
  where employee_id = p_employee_id;
  get diagnostics v_requests_deleted = row_count;

  delete from public.passcode_attempts
  where employee_id = p_employee_id;

  delete from public.employee_sessions
  where employee_id = p_employee_id;

  delete from public.employee_credentials
  where employee_id = p_employee_id;

  -- 8. Finally delete employee row (audit_logs.actor_employee_id is ON DELETE SET NULL)
  delete from public.employees
  where id = p_employee_id;

  -- 9. Record audit trail for permanent deletion
  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, details)
  values (
    'admin',
    p_admin_id,
    'employee.delete',
    'employee',
    p_employee_id::text,
    jsonb_build_object(
      'employee_code', v_emp.employee_code,
      'full_name', v_emp.full_name,
      'department_id', v_emp.department_id,
      'attempts_deleted', v_attempts_deleted,
      'results_deleted', v_results_deleted,
      'participants_deleted', v_participants_deleted,
      'requests_deleted', v_requests_deleted
    )
  );

  return jsonb_build_object(
    'deleted', true,
    'employee_id', p_employee_id,
    'employee_code', v_emp.employee_code,
    'full_name', v_emp.full_name,
    'attempts_deleted', v_attempts_deleted,
    'results_deleted', v_results_deleted,
    'participants_deleted', v_participants_deleted,
    'requests_deleted', v_requests_deleted
  );
end;
$$;

revoke execute on function public.delete_employee_cascade(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_employee_cascade(uuid, uuid) to service_role;

commit;
