-- Manual plans "by day": each weekday has its own portion (from - to), entered by
-- page or by ayah like a recording. 7 entries, Sunday first; each is null (no study
-- that day) or {"from": ayah index, "to": ayah index, "entry": "page" | "ayah"}.

alter table public.hq_hifz_plans
  add column day_ranges jsonb check (day_ranges is null or (jsonb_typeof(day_ranges) = 'array' and jsonb_array_length(day_ranges) = 7));

alter table public.hq_review_plans
  add column day_ranges jsonb check (day_ranges is null or (jsonb_typeof(day_ranges) = 'array' and jsonb_array_length(day_ranges) = 7));
