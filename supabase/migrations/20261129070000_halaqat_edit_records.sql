-- Editing memorization and review records, under the "teacher_edit_records" switch.

drop policy "Change recitations" on public.hq_recitations;
create policy "Change recitations" on public.hq_recitations
  for update to authenticated
  using (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_records'))
  )
  with check (
    (hq_private.hq_is_admin()
      or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_records')))
    and hq_private.hq_student_in(student_id, halaqa_id)
  );

create policy "Change reviews" on public.hq_reviews
  for update to authenticated
  using (
    hq_private.hq_is_admin()
    or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_records'))
  )
  with check (
    (hq_private.hq_is_admin()
      or (hq_private.hq_teaches(halaqa_id) and hq_private.hq_allowed('teacher_edit_records')))
    and hq_private.hq_student_in(student_id, halaqa_id)
  );

grant update on public.hq_reviews to authenticated;
