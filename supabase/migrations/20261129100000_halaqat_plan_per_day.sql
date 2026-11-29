-- Manual memorization plan "by day": an amount for each weekday (index 0 = Sunday ...
-- 6 = Saturday; null or 0 = no memorization that day). In pages, or in ayahs when
-- daily_ayahs is set. When day_amounts is null the plan uses one amount on study_days.
alter table public.hq_hifz_plans
  add column day_amounts numeric(5, 1)[] check (day_amounts is null or array_length(day_amounts, 1) = 7);
