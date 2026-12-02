-- Manual review plan "on the whole week" with no daily amount: the moving portion is
-- split over the chosen days into day_ranges. This marks that, so the form shows the
-- week view again (rather than "by day").

alter table public.hq_review_plans
  add column split_week boolean not null default false;
