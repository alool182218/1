-- How a recording was entered: by ayah (beginners) or by page (advanced students).
-- The recording form opens in the mode the student's last recording used.
alter table public.hq_recitations
  add column entry text not null default 'ayah' check (entry in ('ayah', 'page'));
alter table public.hq_reviews
  add column entry text not null default 'ayah' check (entry in ('ayah', 'page'));
