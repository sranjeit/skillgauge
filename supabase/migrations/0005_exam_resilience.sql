-- SkillGauge: Migration 0005 — Exam Screen Resilience, Mark for Review, Clear Response & Answer Idempotency
begin;

alter table public.attempt_answers
  add column if not exists is_marked_for_review boolean not null default false,
  add column if not exists client_version bigint not null default 0,
  add column if not exists last_request_id text;

-- Replace 4-arg function with 8-arg function (all new params have defaults for backward compatibility)
drop function if exists public.submit_attempt_answer(uuid, uuid, answer_option, boolean);

create or replace function public.submit_attempt_answer(
  p_attempt_id uuid,
  p_attempt_question_id uuid,
  p_selected_option answer_option,
  p_is_skipped boolean default false,
  p_is_marked_for_review boolean default null,
  p_clear_response boolean default false,
  p_client_version bigint default null,
  p_request_id text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_session_id uuid;
  v_session record;
  v_attempt record;
  v_aq record;
  v_existing record;
  v_final_option answer_option;
  v_final_skipped boolean;
  v_final_marked boolean;
  v_is_correct boolean;
  v_new_version bigint;
  v_correct integer := 0;
  v_wrong integer := 0;
  v_skipped integer := 0;
  v_marked integer := 0;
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

  select aq.id, aq.display_order, aq.correct_option_shuffled into v_aq
  from public.attempt_questions aq where aq.id = p_attempt_question_id and aq.attempt_id = p_attempt_id;
  if not found then raise exception 'Question does not belong to this attempt' using errcode = 'P0002'; end if;

  select * into v_existing
  from public.attempt_answers
  where attempt_question_id = p_attempt_question_id;

  -- Idempotent deduplication by request_id
  if found and p_request_id is not null and v_existing.last_request_id = p_request_id then
    return jsonb_build_object(
      'attempt_id', p_attempt_id,
      'recorded_order', v_aq.display_order,
      'next_question_order', least(v_aq.display_order + 1, v_session.questions_per_attempt),
      'answered_count', v_attempt.answered_count,
      'is_last_question', (v_aq.display_order >= v_session.questions_per_attempt),
      'deduplicated', true,
      'stale', false,
      'client_version', v_existing.client_version,
      'selected_option', v_existing.selected_option,
      'is_marked_for_review', v_existing.is_marked_for_review
    );
  end if;

  -- Reject stale client updates so older queued responses never overwrite newer confirmed answers
  if found and p_client_version is not null and v_existing.client_version > p_client_version then
    return jsonb_build_object(
      'attempt_id', p_attempt_id,
      'recorded_order', v_aq.display_order,
      'next_question_order', least(v_aq.display_order + 1, v_session.questions_per_attempt),
      'answered_count', v_attempt.answered_count,
      'is_last_question', (v_aq.display_order >= v_session.questions_per_attempt),
      'deduplicated', false,
      'stale', true,
      'client_version', v_existing.client_version,
      'selected_option', v_existing.selected_option,
      'is_marked_for_review', v_existing.is_marked_for_review
    );
  end if;

  -- Compute resulting fields
  if p_clear_response then
    v_final_option := null;
    v_final_skipped := false;
    v_final_marked := coalesce(p_is_marked_for_review, coalesce(v_existing.is_marked_for_review, false));
  elsif p_is_skipped then
    v_final_option := null;
    v_final_skipped := true;
    v_final_marked := coalesce(p_is_marked_for_review, coalesce(v_existing.is_marked_for_review, false));
  elsif p_selected_option is not null then
    v_final_option := p_selected_option;
    v_final_skipped := false;
    v_final_marked := coalesce(p_is_marked_for_review, coalesce(v_existing.is_marked_for_review, false));
  elsif p_is_marked_for_review is not null then
    -- Mark-for-review toggle only: keep existing option & skipped state
    v_final_option := v_existing.selected_option;
    v_final_skipped := coalesce(v_existing.is_skipped, false);
    v_final_marked := p_is_marked_for_review;
  else
    raise exception 'An answer option or action is required' using errcode = 'P0001';
  end if;

  v_is_correct := case when v_final_option is null then false else (v_final_option = v_aq.correct_option_shuffled) end;
  v_new_version := coalesce(p_client_version, coalesce(v_existing.client_version, 0) + 1);

  insert into public.attempt_answers (
    attempt_id, attempt_question_id, selected_option, is_correct, is_skipped,
    is_marked_for_review, client_version, last_request_id, answered_at
  )
  values (
    p_attempt_id,
    p_attempt_question_id,
    v_final_option,
    v_is_correct,
    v_final_skipped,
    v_final_marked,
    v_new_version,
    p_request_id,
    now()
  )
  on conflict (attempt_question_id) do update set
    selected_option = excluded.selected_option,
    is_correct = excluded.is_correct,
    is_skipped = excluded.is_skipped,
    is_marked_for_review = excluded.is_marked_for_review,
    client_version = excluded.client_version,
    last_request_id = excluded.last_request_id,
    answered_at = now();

  -- Recompute totals from attempt_answers so revisions never drift
  select
    count(*) filter (where selected_option is not null and is_correct = true)::integer,
    count(*) filter (where selected_option is not null and is_correct = false)::integer,
    count(*) filter (where selected_option is null and is_skipped = true)::integer,
    count(*) filter (where is_marked_for_review = true)::integer
  into v_correct, v_wrong, v_skipped, v_marked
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
    'marked_count', v_marked,
    'is_last_question', (v_aq.display_order >= v_session.questions_per_attempt),
    'deduplicated', false,
    'stale', false,
    'client_version', v_new_version,
    'selected_option', v_final_option,
    'is_marked_for_review', v_final_marked
  );
end;
$$;

revoke execute on function public.submit_attempt_answer(uuid, uuid, answer_option, boolean, boolean, boolean, bigint, text) from public, anon, authenticated;
grant execute on function public.submit_attempt_answer(uuid, uuid, answer_option, boolean, boolean, boolean, bigint, text) to service_role;

commit;
