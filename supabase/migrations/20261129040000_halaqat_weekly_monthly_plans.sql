-- Weekly and/or monthly plans.
-- Moving review: any ayah range (e.g. الملك - الناس, or whole juz), paced by a weekly
-- amount, a monthly amount, or both. Amounts are in mushaf pages and may be fractional.
-- Memorization: a new per-student plan with a direction, a start point and the same pacing.

alter table public.hq_review_plans drop constraint hq_review_plans_weekly;
alter table public.hq_review_plans drop constraint hq_review_plans_moving;

alter table public.hq_review_plans
  alter column weekly_pages type numeric(5, 1),
  add column monthly_pages numeric(5, 1);

alter table public.hq_review_plans
  add constraint hq_review_plans_amounts check (
    coalesce(weekly_pages, 1) between 0.5 and 604 and coalesce(monthly_pages, 1) between 0.5 and 604
  ),
  add constraint hq_review_plans_moving check (
    (move_from is null and move_to is null and move_start is null and weekly_pages is null and monthly_pages is null)
    or (move_from is not null and move_to >= move_from and move_start between move_from and move_to
        and (weekly_pages is not null or monthly_pages is not null))
  );

create table public.hq_hifz_plans (
  student_id bigint primary key references public.hq_students (id) on delete cascade,
  -- forward: الفاتحة towards الناس. backward: from الناس towards الفاتحة, surah by surah.
  direction text not null default 'forward' check (direction in ('forward', 'backward')),
  start_ayah smallint not null check (start_ayah between 1 and 6236),
  weekly_pages numeric(5, 1) check (weekly_pages between 0.5 and 604),
  monthly_pages numeric(5, 1) check (monthly_pages between 0.5 and 604),
  updated_by uuid default auth.uid() references public.hq_profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (weekly_pages is not null or monthly_pages is not null)
);

alter table public.hq_hifz_plans enable row level security;

create policy "Read hifz plans" on public.hq_hifz_plans
  for select to authenticated using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );
create policy "Write hifz plans" on public.hq_hifz_plans
  for all to authenticated
  using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  )
  with check (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );

revoke all on public.hq_hifz_plans from anon;
grant select, insert, update, delete on public.hq_hifz_plans to authenticated;
