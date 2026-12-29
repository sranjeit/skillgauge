-- SkillGauge: Migration 0012 — Include Department Name in Brackets for All-Time Best Holders

begin;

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

  select coalesce(
    jsonb_agg(distinct holder_label order by holder_label asc),
    '[]'::jsonb
  )
  into v_all_time_holders
  from (
    select
      e.full_name || case when d.name is not null and length(trim(d.name)) > 0 then ' (' || d.name || ')' else '' end as holder_label
    from public.exam_results r
    join public.employees e on e.id = r.employee_id
    left join public.departments d on d.id = e.department_id
    where r.exam_id = v_session.exam_id
      and v_all_time_best is not null
      and r.score_percentage = v_all_time_best
  ) h;

  return jsonb_build_object(
    'session_id', v_session.id, 'exam_id', v_session.exam_id, 'session_name', v_session.name,
    'status', v_session.status, 'completed_at', v_session.completed_at,
    'participant_count', v_participant_count, 'average_score', v_avg_score, 'top_scorers', v_top_scorers,
    'all_time_best', jsonb_build_object('score_percentage', v_all_time_best, 'holders', v_all_time_holders)
  );
end;
$$;

revoke execute on function public.get_session_after_exam_summary(uuid) from public, anon, authenticated;
grant execute on function public.get_session_after_exam_summary(uuid) to service_role;

commit;
