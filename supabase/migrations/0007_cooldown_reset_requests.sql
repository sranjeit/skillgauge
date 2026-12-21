-- SkillGauge: Migration 0007 — Employee Cooldown Reset Requests
alter type public.employee_request_type add value if not exists 'cooldown_reset';

alter table public.employee_account_requests
  add column if not exists exam_id uuid references public.exams(id) on delete set null;

create index if not exists employee_account_requests_exam_idx
  on public.employee_account_requests (exam_id)
  where exam_id is not null;
