-- SkillGauge: Migration 0008 — Active-Session Rejoin, Top-50% (Max 10) Live Leaderboard & Time Tie-Breaker
-- Safe to apply on populated databases.

begin;

-- ----------------------------------------------------------------------------
-- 1. Allow already-approved participants to reconnect when session is in_progress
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

  -- New participants cannot join once the exam has already started
  if v_session.status <> 'ready' then
    raise exception 'This exam has already started and is no longer accepting new participants' using errcode = 'P0001';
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
-- 2. Refresh last_seen_at on start_session so approved participants get a
--    clean heartbeat window when transitioning to in_progress
-- ----------------------------------------------------------------------------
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

    if v_clearance_ov_id is not null then
      update public.exam_eligibility_overrides set consumed_by_session_id = p_session_id, consumed_at = v_started_at where id = v_clearance_ov_id;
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

-- ----------------------------------------------------------------------------
-- 3. Top-50% (Max 10) Live Leaderboard with less-time tie-breaker
-- ----------------------------------------------------------------------------
create or replace function public.get_session_live_leaderboard(p_session_id uuid)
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

  -- Top 50% of approved participants, capped at max 10
  v_top_limit := case when v_approved_count <= 0 then 0 else least(10, ceil(v_approved_count * 0.5)::integer) end;

  with ranked as (
    select
      row_number() over (
        order by
          a.score_correct desc,
          extract(epoch from (coalesce(a.submitted_at, a.updated_at) - a.started_at)) asc,
          a.answered_count desc,
          a.id asc
      )::integer as rank_pos,
      md5(a.id::text || ':' || p_session_id::text) as display_key,
      e.full_name,
      round((a.score_correct::numeric / greatest(v_session.questions_per_attempt, 1)) * 100, 2) as score_percentage,
      greatest(0, round(extract(epoch from (coalesce(a.submitted_at, a.updated_at) - a.started_at)))::integer) as time_taken_seconds
    from public.exam_attempts a
    join public.employees e on e.id = a.employee_id
    where a.session_id = p_session_id and a.answered_count > 0
    order by rank_pos asc limit v_top_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'rank', rank_pos,
    'display_key', display_key,
    'full_name', full_name,
    'score_percentage', score_percentage,
    'time_taken_seconds', time_taken_seconds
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

-- ----------------------------------------------------------------------------
-- 4. After-Exam Summary: break equal-score ties by less time taken first
-- ----------------------------------------------------------------------------
create or replace function public.get_session_after_exam_summary(p_session_id uuid)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_session record;
  v_participant_count integer := 0;
  v_avg_score numeric(5,2);
  v_top_scorers jsonb := '[]'::jsonb;
  v_all_time_best numeric(5,2);
  v_all_time_holders jsonb := '[]'::jsonb;
begin
  select s.id, s.exam_id, s.name, s.status, s.completed_at into v_session
  from public.exam_sessions s where s.id = p_session_id;
  if not found then return null; end if;

  select count(*)::integer, round(avg(r.score_percentage), 2)
  into v_participant_count, v_avg_score
  from public.exam_results r where r.session_id = p_session_id;

  with scored as (
    select
      e.full_name,
      r.score_percentage,
      greatest(0, round(extract(epoch from (coalesce(a.submitted_at, r.computed_at) - a.started_at)))::integer) as time_taken_seconds,
      dense_rank() over (
        order by
          r.score_percentage desc,
          extract(epoch from (coalesce(a.submitted_at, r.computed_at) - a.started_at)) asc
      ) as rnk
    from public.exam_results r
    join public.exam_attempts a on a.id = r.attempt_id
    join public.employees e on e.id = r.employee_id
    where r.session_id = p_session_id
      and a.answered_count > 0
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'full_name', full_name,
        'score_percentage', score_percentage,
        'time_taken_seconds', time_taken_seconds
      )
      order by time_taken_seconds asc, full_name asc
    ),
    '[]'::jsonb
  )
  into v_top_scorers
  from scored
  where rnk = 1;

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

revoke execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) from public, anon, authenticated;
revoke execute on function public.start_session(uuid, integer) from public, anon, authenticated;
revoke execute on function public.get_session_live_leaderboard(uuid) from public, anon, authenticated;
revoke execute on function public.get_session_after_exam_summary(uuid) from public, anon, authenticated;

grant execute on function public.register_or_join_session(uuid, text, text, uuid, text, participant_join_source, text) to service_role;
grant execute on function public.start_session(uuid, integer) to service_role;
grant execute on function public.get_session_live_leaderboard(uuid) to service_role;
grant execute on function public.get_session_after_exam_summary(uuid) to service_role;

commit;
