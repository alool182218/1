-- Manual memorization plan: the teacher sets direction, start and a daily amount.
-- A student with a row here follows it; without one, the plan is built from records.
-- (weekly_pages / monthly_pages from the earlier design are no longer required.)

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.hq_hifz_plans'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%weekly_pages IS NOT NULL%monthly_pages IS NOT NULL%' loop
    execute format('alter table public.hq_hifz_plans drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.hq_hifz_plans
  add column daily_pages numeric(4, 1) not null default 1 check (daily_pages between 0.5 and 40);
