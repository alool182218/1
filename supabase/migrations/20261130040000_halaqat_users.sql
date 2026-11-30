-- Users and roles: program manager, circle manager, teacher, student, guardian.
--
-- * hq_is_staff()  = admin, supervisor or teacher (students and guardians are not staff).
-- * hq_is_admin()  = admin or supervisor: manages circles, students, staff and records.
-- * hq_is_owner()  = admin only: the permissions page and manager accounts.
-- * Students and guardians get read-only access to their own student's records.
-- Functions are replaced in place, so existing policies keep using them.

-- Who is linked to which student ------------------------------------------------

alter table public.hq_students
  add column user_id uuid unique references public.hq_profiles (id) on delete set null;

create table public.hq_guardians (
  guardian_id uuid not null references public.hq_profiles (id) on delete cascade,
  student_id bigint not null references public.hq_students (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (guardian_id, student_id)
);
create index hq_guardians_student_idx on public.hq_guardians (student_id);

-- A student or guardian invite names the student it is for.
alter table public.hq_invites
  add column student_id bigint references public.hq_students (id) on delete cascade,
  add constraint hq_invites_student check ((role::text in ('student', 'guardian')) = (student_id is not null));

-- Access helpers --------------------------------------------------------------------

create or replace function hq_private.hq_is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hq_profiles
    where id = (select auth.uid()) and active and role::text in ('admin', 'supervisor', 'teacher')
  );
$$;

create or replace function hq_private.hq_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hq_profiles
    where id = (select auth.uid()) and active and role::text in ('admin', 'supervisor')
  );
$$;

create function hq_private.hq_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hq_profiles
    where id = (select auth.uid()) and active and role::text = 'admin'
  );
$$;

-- Any active account of this app.
create function hq_private.hq_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hq_profiles where id = (select auth.uid()) and active);
$$;

-- True when the signed-in student or guardian may see this student.
create function hq_private.hq_sees_student(student bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hq_profiles p where p.id = (select auth.uid()) and p.active)
    and (
      exists (select 1 from public.hq_students s where s.id = student and s.user_id = (select auth.uid()))
      or exists (select 1 from public.hq_guardians g where g.student_id = student and g.guardian_id = (select auth.uid()))
    );
$$;

-- True when the signed-in student or guardian has a student in this circle.
create function hq_private.hq_sees_halaqa(halaqa bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hq_students s
    where s.halaqa_id = halaqa
      and (
        s.user_id = (select auth.uid())
        or exists (select 1 from public.hq_guardians g where g.student_id = s.id and g.guardian_id = (select auth.uid()))
      )
  ) and exists (select 1 from public.hq_profiles p where p.id = (select auth.uid()) and p.active);
$$;

revoke all on function hq_private.hq_is_owner(), hq_private.hq_is_member(),
  hq_private.hq_sees_student(bigint), hq_private.hq_sees_halaqa(bigint) from public, anon;
grant execute on function hq_private.hq_is_owner(), hq_private.hq_is_member(),
  hq_private.hq_sees_student(bigint), hq_private.hq_sees_halaqa(bigint) to authenticated;

-- Accounts and invites: a circle manager handles teachers, students and guardians;
-- only the program manager handles manager accounts.

drop policy "Admins update profiles" on public.hq_profiles;
create policy "Managers update profiles" on public.hq_profiles
  for update to authenticated
  using (hq_private.hq_is_owner() or (hq_private.hq_is_admin() and role::text in ('teacher', 'student', 'guardian')))
  with check (hq_private.hq_is_owner() or (hq_private.hq_is_admin() and role::text in ('teacher', 'student', 'guardian')));

drop policy "Admins manage invites" on public.hq_invites;
create policy "Managers manage invites" on public.hq_invites
  for all to authenticated
  using (hq_private.hq_is_owner() or (hq_private.hq_is_admin() and role::text in ('teacher', 'student', 'guardian')))
  with check (hq_private.hq_is_owner() or (hq_private.hq_is_admin() and role::text in ('teacher', 'student', 'guardian')));

-- Permissions page: program manager only; every account reads the switches.
drop policy "Admins write settings" on public.hq_settings;
create policy "Owner writes settings" on public.hq_settings
  for all to authenticated using (hq_private.hq_is_owner()) with check (hq_private.hq_is_owner());
drop policy "Staff read settings" on public.hq_settings;
create policy "Members read settings" on public.hq_settings
  for select to authenticated using (hq_private.hq_is_member());

-- Guardians' links.
alter table public.hq_guardians enable row level security;
create policy "Read guardian links" on public.hq_guardians
  for select to authenticated using (hq_private.hq_is_staff() or guardian_id = (select auth.uid()));
create policy "Managers link guardians" on public.hq_guardians
  for all to authenticated using (hq_private.hq_is_admin()) with check (hq_private.hq_is_admin());
revoke all on public.hq_guardians from anon;
grant select, insert, update, delete on public.hq_guardians to authenticated;

-- Read-only access for students and guardians -------------------------------------

create policy "Members read their students" on public.hq_students
  for select to authenticated using (hq_private.hq_sees_student(id));
create policy "Members read their circles" on public.hq_halaqat
  for select to authenticated using (hq_private.hq_sees_halaqa(id));
create policy "Members read attendance" on public.hq_attendance
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read recitations" on public.hq_recitations
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read reviews" on public.hq_reviews
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read day marks" on public.hq_day_marks
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read hifz plans" on public.hq_hifz_plans
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read review plans" on public.hq_review_plans
  for select to authenticated using (hq_private.hq_sees_student(student_id));
create policy "Members read surahs" on public.hq_surahs
  for select to authenticated using (hq_private.hq_is_member());

-- Sign-up: link a student or guardian account to its student -----------------------

create or replace function hq_private.hq_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta_code text := upper(trim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  meta_name text := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  inv public.hq_invites;
begin
  if coalesce(new.raw_user_meta_data ->> 'app', '') <> 'halaqat' then
    return new;
  end if;

  if not exists (select 1 from public.hq_profiles) then
    if encode(extensions.digest(meta_code, 'sha256'), 'hex')
       <> '7436a3b9b991a1788cf13a4c6b3fd38ccc17e0eaef228d80fdaf4af1dc8371dc' then
      raise exception 'HQ_INVALID_INVITE';
    end if;
    insert into public.hq_profiles (id, full_name, role)
    values (new.id, case when char_length(meta_name) >= 2 then meta_name else 'المدير' end, 'admin');
    return new;
  end if;

  select * into inv from public.hq_invites
  where email = lower(new.email) and used_at is null;

  if inv.id is null or inv.code <> meta_code then
    raise exception 'HQ_INVALID_INVITE';
  end if;

  insert into public.hq_profiles (id, full_name, role) values (new.id, inv.full_name, inv.role);
  if inv.role::text = 'student' then
    update public.hq_students set user_id = new.id where id = inv.student_id;
  elsif inv.role::text = 'guardian' then
    insert into public.hq_guardians (guardian_id, student_id) values (new.id, inv.student_id)
    on conflict do nothing;
  end if;
  update public.hq_invites set used_at = now() where id = inv.id;
  return new;
end;
$$;
