-- New account kinds. Kept in their own migration: a new enum value cannot be used
-- in the same transaction that adds it.
--   admin       مدير البرنامج (everything, including the permissions page)
--   supervisor  مدير الحلقة   (circles, teachers, students, schedules, reports)
--   teacher     المعلم
--   student     الطالب        (read-only portal for their own record)
--   guardian    ولي الأمر     (read-only portal for their children)

alter type public.hq_role add value if not exists 'supervisor';
alter type public.hq_role add value if not exists 'student';
alter type public.hq_role add value if not exists 'guardian';
