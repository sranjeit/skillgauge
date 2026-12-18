-- SkillGauge: Migration 0003 — Free Question Navigation & Answer Revision Before Final Submit
-- Allows employees to revisit any question, change their option, or answer skipped questions
-- while the attempt is in_progress and before session ends_at.
-- Keeps lock order: exam_sessions FOR SHARE first, then exam_attempts FOR UPDATE.

create or replace function submit_attempt_answer(
  p_attempt_id uuid,
  p_attempt_question_id uuid,
  p_selected_option answer_option,
  p_is_skipped boolean default false
) returns jsonb language plpgsql set search_path = public as $$
declare
  v_session_id uuid;
  v_session record;
  v_attempt record;
  v_aq record;
  v_is_correct boolean;
  v_correct integer := 0;
  v_wrong integer := 0;
  v_skipped integer := 0;
  v_next_order integer;
begin
  select session_id into v_session_id from public.exam_attempts where id = p_attempt_id;
  if not found then raise exception 'Attempt not found' using errcode = 'P0002'; end if;

  -- Lock session FIRST (FOR SHARE), then attempt SECOND (FOR UPDATE)
  select s.status, s.ends_at, s.allow_skip, s.questions_per_attempt into v_session
  from public.exam_sessions s where s.id = v_session_id for share;

  select a.* into v_attempt from public.exam_attempts a where a.id = p_attempt_id for update;
  if v_attempt.status <> 'in_progress' then raise exception 'Attempt is no longer in progress' using errcode = 'P0001'; end if;
  if v_session.status <> 'in_progress' or now() > v_session.ends_at then raise exception 'Session time has expired' using errcode = 'P0001'; end if;
  if not p_is_skipped and p_selected_option is null then raise exception 'An answer option is required' using errcode = 'P0001'; end if;

  select aq.id, aq.display_order, aq.correct_option_shuffled into v_aq
  from public.attempt_questions aq where aq.id = p_attempt_question_id and aq.attempt_id = p_attempt_id;
  if not found then raise exception 'Question does not belong to this attempt' using errcode = 'P0002'; end if;

  v_is_correct := case when p_is_skipped then false else (p_selected_option = v_aq.correct_option_shuffled) end;

  insert into public.attempt_answers (attempt_id, attempt_question_id, selected_option, is_correct, is_skipped, answered_at)
  values (
    p_attempt_id,
    p_attempt_question_id,
    case when p_is_skipped then null else p_selected_option end,
    v_is_correct,
    p_is_skipped,
    now()
  )
  on conflict (attempt_question_id) do update set
    selected_option = excluded.selected_option,
    is_correct = excluded.is_correct,
    is_skipped = excluded.is_skipped,
    answered_at = now();

  -- Recompute totals from attempt_answers so revisions never drift
  select
    count(*) filter (where is_skipped = false and is_correct = true)::integer,
    count(*) filter (where is_skipped = false and is_correct = false)::integer,
    count(*) filter (where is_skipped = true)::integer
  into v_correct, v_wrong, v_skipped
  from public.attempt_answers
  where attempt_id = p_attempt_id;

  v_next_order := least(v_aq.display_order + 1, v_session.questions_per_attempt);

  update public.exam_attempts set
    score_correct = v_correct,
    score_wrong = v_wrong,
    score_unanswered = v_skipped,
    answered_count = v_correct + v_wrong,
    current_question_order = greatest(current_question_order, v_aq.display_order)
  where id = p_attempt_id;

  return jsonb_build_object(
    'attempt_id', p_attempt_id,
    'recorded_order', v_aq.display_order,
    'next_question_order', v_next_order,
    'answered_count', v_correct + v_wrong,
    'is_last_question', (v_aq.display_order >= v_session.questions_per_attempt)
  );
end;
$$;

revoke execute on function submit_attempt_answer(uuid, uuid, answer_option, boolean) from public, anon, authenticated;
grant execute on function submit_attempt_answer(uuid, uuid, answer_option, boolean) to service_role;
