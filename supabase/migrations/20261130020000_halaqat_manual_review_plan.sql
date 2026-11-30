-- Manual review plan (reuses hq_review_plans): fixed portion (fixed_from/fixed_to),
-- moving review from move_start round to the end, a daily amount in pages or ayahs,
-- and the weekdays (or an amount per weekday), like the manual memorization plan.

alter table public.hq_review_plans drop constraint if exists hq_review_plans_moving;
alter table public.hq_review_plans drop constraint if exists hq_review_plans_amounts;

alter table public.hq_review_plans
  add column daily_pages numeric(4, 1) not null default 1 check (daily_pages between 0.5 and 40),
  add column daily_ayahs smallint check (daily_ayahs between 1 and 300),
  add column study_days smallint[] not null default '{0,1,2,3,4}'
    check (array_length(study_days, 1) between 1 and 7 and study_days <@ '{0,1,2,3,4,5,6}'),
  add column day_amounts numeric(5, 1)[] check (day_amounts is null or array_length(day_amounts, 1) = 7),
  add constraint hq_review_plans_moving check (
    move_start is null or (move_from is not null and move_to >= move_from and move_start between move_from and move_to)
  );
