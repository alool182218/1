-- Memorization is no longer graded: new recitations are saved without a grade.
-- Grades already recorded are kept.
alter table public.hq_recitations alter column grade drop not null;
