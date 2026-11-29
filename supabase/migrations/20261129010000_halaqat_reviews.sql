-- Page-based review (muraja) for the Quran circles app.
-- hq_review_plans: one plan per student: a fixed portion reviewed every day, and a
--   moving portion that walks through a juz range at a weekly pace (a juz is 20 pages).
-- hq_reviews: one row per review a teacher records (part fixed or moving, pages + grade).

create type public.hq_review_part as enum ('fixed', 'moving');

create table public.hq_review_plans (
  student_id bigint primary key references public.hq_students (id) on delete cascade,
  fixed_from smallint check (fixed_from between 1 and 604),
  fixed_to smallint check (fixed_to between 1 and 604),
  move_from smallint check (move_from between 1 and 604),
  move_to smallint check (move_to between 1 and 604),
  move_start smallint check (move_start between 1 and 604),
  weekly_pages smallint check (weekly_pages between 1 and 604),
  updated_by uuid default auth.uid() references public.hq_profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((fixed_from is null) = (fixed_to is null) and (fixed_from is null or fixed_to >= fixed_from)),
  check (
    (move_from is null and move_to is null and move_start is null and weekly_pages is null)
    or (move_from is not null and move_to >= move_from and move_start between move_from and move_to
        and weekly_pages is not null)
  )
);

create table public.hq_reviews (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.hq_students (id) on delete cascade,
  halaqa_id bigint not null references public.hq_halaqat (id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Riyadh')::date,
  part public.hq_review_part not null,
  from_page smallint not null check (from_page between 1 and 604),
  to_page smallint not null check (to_page between 1 and 604),
  grade public.hq_grade not null,
  note text check (note is null or char_length(note) <= 300),
  recorded_by uuid default auth.uid() references public.hq_profiles (id) on delete set null,
  recorded_at timestamptz not null default now(),
  check (to_page >= from_page)
);

create index hq_reviews_halaqa_day_idx on public.hq_reviews (halaqa_id, day);
create index hq_reviews_student_idx on public.hq_reviews (student_id, part, day desc, id desc);

alter table public.hq_review_plans enable row level security;
alter table public.hq_reviews enable row level security;

-- Plans: whoever can manage the student's circle.
create policy "Read review plans" on public.hq_review_plans
  for select to authenticated using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );
create policy "Write review plans" on public.hq_review_plans
  for all to authenticated
  using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  )
  with check (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );

-- Reviews: same scope as recitations.
create policy "Read reviews" on public.hq_reviews
  for select to authenticated using (hq_private.hq_is_admin() or hq_private.hq_teaches(halaqa_id));
create policy "Record reviews" on public.hq_reviews
  for insert to authenticated with check (
    (hq_private.hq_is_admin() or hq_private.hq_teaches(halaqa_id))
    and hq_private.hq_student_in(student_id, halaqa_id)
  );
create policy "Delete reviews" on public.hq_reviews
  for delete to authenticated using (hq_private.hq_is_admin() or hq_private.hq_teaches(halaqa_id));

revoke all on public.hq_review_plans, public.hq_reviews from anon;
grant select, insert, update, delete on public.hq_review_plans to authenticated;
grant select, insert, delete on public.hq_reviews to authenticated;
