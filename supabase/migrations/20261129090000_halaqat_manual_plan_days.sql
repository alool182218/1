-- Manual memorization plan: a daily amount in ayahs (instead of pages), and the
-- weekdays the student memorizes on (0 = Sunday ... 6 = Saturday).
alter table public.hq_hifz_plans
  add column daily_ayahs smallint check (daily_ayahs between 1 and 300),
  add column study_days smallint[] not null default '{0,1,2,3,4}'
    check (array_length(study_days, 1) between 1 and 7 and study_days <@ '{0,1,2,3,4,5,6}');
