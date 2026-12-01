-- Manual memorization plan "on the whole week": the week's portion (from - to, by page
-- or ayah), split over the chosen days into day_ranges. Kept to show the form again.
-- {"from": ayah index, "to": ayah index, "entry": "page" | "ayah"}

alter table public.hq_hifz_plans
  add column week_range jsonb check (week_range is null or jsonb_typeof(week_range) = 'object');
