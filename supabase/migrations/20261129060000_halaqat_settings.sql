-- Permissions page: on/off switches the admin controls. A missing key means on.
-- Teacher switches are enforced here in row level security, not only in the UI.

create table public.hq_settings (
  key text primary key check (key ~ '^[a-z_]+$'),
  enabled boolean not null,
  updated_by uuid default auth.uid() references public.hq_profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.hq_settings enable row level security;

create policy "Staff read settings" on public.hq_settings
  for select to authenticated using (hq_private.hq_is_staff());
create policy "Admins write settings" on public.hq_settings
  for all to authenticated using (hq_private.hq_is_admin()) with check (hq_private.hq_is_admin());

revoke all on public.hq_settings from anon;
grant select, insert, update, delete on public.hq_settings to authenticated;

-- Whether a switch is on (missing = on).
create function hq_private.hq_allowed(k text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.enabled from public.hq_settings s where s.key = k), true)
$$;
revoke all on function hq_private.hq_allowed(text) from public, anon;
grant execute on function hq_private.hq_allowed(text) to authenticated;

-- Teachers: adding and editing students.
drop policy "Add students" on public.hq_students;
create policy "Add students" on public.hq_students
  for insert to authenticated with check (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_add_students'))
  );

drop policy "Update students" on public.hq_students;
create policy "Update students" on public.hq_students
  for update to authenticated
  using (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_students'))
  )
  with check (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_students'))
  );

-- Teachers: deleting memorization and review records.
drop policy "Delete recitations" on public.hq_recitations;
create policy "Delete recitations" on public.hq_recitations
  for delete to authenticated using (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_delete_records'))
  );

drop policy "Delete reviews" on public.hq_reviews;
create policy "Delete reviews" on public.hq_reviews
  for delete to authenticated using (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_delete_records'))
  );
