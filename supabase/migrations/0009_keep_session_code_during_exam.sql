-- SkillGauge: Migration 0009 — Keep session_code available while session is in_progress
-- Allows approved participants who disconnect to see the Rejoin Code on the Live Dashboard
-- and reconnect. Non-approved/new participants remain blocked once status = 'in_progress'.
-- Secrets are still purged immediately when status transitions to 'completed' or 'cancelled'.

begin;

create or replace function public.trg_purge_join_secret_on_status_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status not in ('ready', 'in_progress') then
    delete from public.session_join_secrets where session_id = new.id;
  end if;
  return new;
end;
$$;

create or replace function public.purge_expired_session_join_secrets() returns integer
language plpgsql set search_path = public as $$
declare v_deleted integer := 0;
begin
  delete from public.session_join_secrets sjs
  where exists (
    select 1 from public.exam_sessions es
    where es.id = sjs.session_id
      and (
        es.status not in ('ready', 'in_progress')
        or (es.status = 'ready' and sjs.expires_at <= now())
      )
  );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

commit;
