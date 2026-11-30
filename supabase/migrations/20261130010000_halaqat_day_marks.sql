-- Achieved / not achieved, marked by the teacher per student, day and plan track
-- (memorization, fixed review, moving review). Nothing is marked automatically.

create table public.hq_day_marks (
  student_id bigint not null references public.hq_students (id) on delete cascade,
  day date not null,
  track text not null check (track in ('hifz', 'fixed', 'moving')),
  achieved boolean not null,
  marked_by uuid default auth.uid() references public.hq_profiles (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (student_id, day, track)
);

alter table public.hq_day_marks enable row level security;

create policy "Read day marks" on public.hq_day_marks
  for select to authenticated using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );
create policy "Write day marks" on public.hq_day_marks
  for all to authenticated
  using (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  )
  with check (
    hq_private.hq_is_admin()
    or exists (select 1 from public.hq_students s where s.id = student_id and hq_private.hq_teaches(s.halaqa_id))
  );

revoke all on public.hq_day_marks from anon;
grant select, insert, update, delete on public.hq_day_marks to authenticated;
