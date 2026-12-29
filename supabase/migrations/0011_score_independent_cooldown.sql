-- SkillGauge: Migration 0011 — Score-Independent Cooldown & Open Retakes
-- Employees can always reappear for any applicable exam after the cooldown period.
-- Cooldown is no longer tied to score or pass/fail; it uses the exam's cooldown_days
-- (or global default_cooldown_days when exam cooldown_days is null).
-- Permanent exam_clearances blocks are removed.

begin;

-- 1. finalize_attempt: always apply cooldown (when cooldown_days > 0), never lock via exam_clearances
create or replace function public.finalize_attempt(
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

  -- Score-independent cooldown: applies to every completed attempt when cooldown_days > 0
  if coalesce(v_session.cooldown_days, 0) > 0 then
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

-- 2. register_or_join_session: remove clearance block; keep cooldown check & active-session rejoin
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
  v_has_override boolean := false;
begin
  select s.* into v_session from public.exam_sessions s where s.id = p_session_id for share;
  if not found then raise exception 'Session not found' using errcode = 'P0002'; end if;
  if v_session.status not in ('ready', 'in_progress') then
    raise exception 'Session is not accepting participants' using errcode = 'P0001';
  end if;
  if v_session.status = 'ready' and v_session.join_expires_at is not null and v_session.join_expires_at <= now() then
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

  if (v_cred.employee_id is null or v_cred.passcode_hash is null) and p_passcode_hash is not null then
    insert into public.employee_credentials (employee_id, passcode_hash, passcode_set_at)
    values (v_emp.id, p_passcode_hash, now())
    on conflict (employee_id) do update
      set passcode_hash = excluded.passcode_hash,
          passcode_set_at = now(),
          must_change_passcode = false;
  end if;

  select * into v_part from public.session_participants
  where session_id = p_session_id and employee_id = v_emp.id for update;

  if found then
    if v_part.status = 'rejected' then
      raise exception 'You have been rejected from this session' using errcode = 'P0001';
    end if;
    if v_session.status = 'in_progress' and v_part.status not in ('approved', 'in_progress', 'completed', 'auto_submitted') then
      raise exception 'This exam has already started and you were not approved in time' using errcode = 'P0001';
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

  if v_session.status <> 'ready' then
    raise exception 'This exam has already started and is no longer accepting new participants' using errcode = 'P0001';
  end if;

  if not v_exam.all_departments and not exists (
    select 1 from public.exam_departments where exam_id = v_exam.id and department_id = v_emp.department_id
  ) then
    raise exception 'This exam is not applicable to your department' using errcode = 'P0001';
  end if;

  -- Cooldown check (score-independent; can be bypassed with an active cooldown override)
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

-- 3. add_latecomer: remove clearance block; keep cooldown check
create or replace function public.add_latecomer(
  p_session_id uuid, p_employee_id uuid, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session record;
  v_exam record;
  v_emp record;
  v_part record;
  v_cooldown_ends timestamptz;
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

-- 4. start_session: remove clearance block; keep cooldown check & last_seen_at refresh
create or replace function public.start_session(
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
  v_in_cooldown boolean;
  v_cooldown_ov_id uuid;
  v_skip_reason text;
begin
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

    if v_skip_reason is not null then
      v_skipped := v_skipped || jsonb_build_object('participant_id', v_part.participant_id, 'employee_id', v_part.employee_id, 'reason', v_skip_reason);
      continue;
    end if;

    if v_cooldown_ov_id is not null then
      update public.exam_eligibility_overrides set consumed_by_session_id = p_session_id, consumed_at = v_started_at where id = v_cooldown_ov_id;
    end if;

    update public.session_participants
    set status = 'in_progress', last_seen_at = v_started_at
    where id = v_part.participant_id;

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

-- 5. correct_result: do not mutate clearances or cooldowns on manual score correction
create or replace function public.correct_result(
  p_attempt_id uuid, p_new_score_percentage numeric, p_new_is_passed boolean, p_reason text, p_admin_id uuid
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_res record;
  v_corr_id uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'Correction reason is required' using errcode = 'P0001'; end if;
  if p_new_score_percentage < 0 or p_new_score_percentage > 100 then raise exception 'Score must be between 0 and 100' using errcode = 'P0001'; end if;

  select * into v_res from public.exam_results where attempt_id = p_attempt_id for update;
  if not found then raise exception 'Result not found for attempt' using errcode = 'P0002'; end if;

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

  insert into public.audit_logs (actor_type, actor_id, action, entity_type, entity_id, reason, details)
  values ('admin', p_admin_id, 'result.correct', 'exam_result', v_res.id::text, trim(p_reason),
          jsonb_build_object('attempt_id', p_attempt_id, 'previous_score', v_res.score_percentage, 'new_score', p_new_score_percentage,
                             'previous_passed', v_res.is_passed, 'new_passed', p_new_is_passed));

  return jsonb_build_object('correction_id', v_corr_id, 'result_id', v_res.id, 'score_percentage', p_new_score_percentage, 'is_passed', p_new_is_passed);
end;
$$;

revoke execute on function public.finalize_attempt(uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) from public, anon, authenticated;
revoke execute on function public.add_latecomer(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.start_session(uuid, integer) from public, anon, authenticated;
revoke execute on function public.correct_result(uuid, numeric, boolean, text, uuid) from public, anon, authenticated;

grant execute on function public.finalize_attempt(uuid, boolean, boolean) to service_role;
grant execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) to service_role;
grant execute on function public.add_latecomer(uuid, uuid, uuid) to service_role;
grant execute on function public.start_session(uuid, integer) to service_role;
grant execute on function public.correct_result(uuid, numeric, boolean, text, uuid) to service_role;

commit;
