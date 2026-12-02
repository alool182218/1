import "server-only";
import { addDays } from "../../_lib/dates";
import { measure, nextOnCourse, planFromRecords, type Rec } from "../../_lib/plan";
import { TOTAL_AYAHS, toIndex } from "../../_lib/quran";
import type { ReviewPart } from "../../_lib/review";
import type { createClient } from "../../_lib/supabase";
import type { DayRangeValue, RangeMode } from "../../_components/plan-ui";
import type { StudentPlan } from "./board";

type Client = Awaited<ReturnType<typeof createClient>>;

type ReviewRow = {
  student_id: number;
  day: string;
  part: ReviewPart;
  from_ayah: number;
  to_ayah: number;
  entry: RangeMode;
  recorded_at: string;
};
type ManualRow = {
  student_id: number;
  fixed_from: number | null;
  fixed_to: number | null;
  move_from: number | null;
  move_to: number | null;
  move_start: number | null;
  daily_pages: number;
  daily_ayahs: number | null;
  study_days: number[];
  day_amounts: (number | null)[] | null;
  day_ranges: (DayRangeValue | null)[] | null;
  split_week: boolean;
  updated_at: string;
};
type HifzRow = { student_id: number; surah: number; from_ayah: number; to_ayah: number };

/**
 * Each student's review plan (fixed and moving): the teacher's manual plan if set,
 * else built from the recordings. `planOn`: the review plan switch.
 */
export async function reviewPlans(supabase: Client, ids: number[], day: string, planOn: boolean) {
  const plans: Record<number, StudentPlan> = {};
  if (ids.length === 0) return plans;

  const [{ data: history }, { data: hifz }, { data: manualRows }, { data: markRows }] = await Promise.all([
    supabase
      .from("hq_reviews")
      .select("student_id, day, part, from_ayah, to_ayah, entry, recorded_at")
      .in("student_id", ids)
      .lte("day", day)
      .order("day", { ascending: false })
      .order("id", { ascending: false })
      .limit(5000)
      .returns<ReviewRow[]>(),
    supabase
      .from("hq_recitations")
      .select("student_id, surah, from_ayah, to_ayah")
      .in("student_id", ids)
      .eq("kind", "hifz")
      .lte("day", day)
      .limit(5000)
      .returns<HifzRow[]>(),
    supabase
      .from("hq_review_plans")
      .select("student_id, fixed_from, fixed_to, move_from, move_to, move_start, daily_pages, daily_ayahs, study_days, day_amounts, day_ranges, split_week, updated_at")
      .in("student_id", ids)
      .returns<ManualRow[]>(),
    supabase
      .from("hq_day_marks")
      .select("student_id, day, track, achieved")
      .in("student_id", ids)
      .gte("day", addDays(day, -45))
      .lte("day", day)
      .returns<{ student_id: number; day: string; track: string; achieved: boolean }[]>(),
  ]);
  const manualBy = new Map((manualRows ?? []).map((m) => [m.student_id, m]));

  // Oldest first, per student and part.
  const recs = new Map<string, Rec[]>();
  for (const r of [...(history ?? [])].reverse()) {
    const k = `${r.student_id}-${r.part}`;
    const list = recs.get(k) ?? [];
    list.push({ day: r.day, from: r.from_ayah, to: r.to_ayah });
    recs.set(k, list);
  }
  // The moving review goes round from where it was started (its earliest recorded
  // start, e.g. السجدة page 2) to the end of what the student has memorized, or to
  // الناس when no memorization is recorded; then it starts again from that start.
  const movingStart = new Map<number, number>();
  const movingEnd = new Map<number, number>();
  for (const r of history ?? []) {
    if (r.part !== "moving") continue;
    movingStart.set(r.student_id, Math.min(movingStart.get(r.student_id) ?? Infinity, r.from_ayah));
    movingEnd.set(r.student_id, Math.max(movingEnd.get(r.student_id) ?? 0, r.to_ayah));
  }
  const hifzEnd = new Map<number, number>();
  for (const r of hifz ?? []) {
    const b = toIndex(r.surah, r.to_ayah);
    if (b) hifzEnd.set(r.student_id, Math.max(hifzEnd.get(r.student_id) ?? 0, b));
  }
  const extent = new Map<number, { from: number; to: number }>();
  for (const [id, from] of movingStart) {
    const end = movingEnd.get(id) ?? from;
    const memorized = hifzEnd.get(id);
    extent.set(id, { from, to: memorized && memorized >= end ? memorized : TOTAL_AYAHS });
  }

  // History is newest first: the first row per student and part is the last recording.
  const modes = new Map<string, RangeMode>();
  for (const r of history ?? []) if (!modes.has(`${r.student_id}-${r.part}`)) modes.set(`${r.student_id}-${r.part}`, r.entry);

  // The teacher's achieved / not achieved marks for the plan's weeks.
  const marks: Record<number, Record<string, boolean>> = {};
  for (const r of markRows ?? []) {
    if (r.track === "fixed" || r.track === "moving") (marks[r.student_id] ??= {})[`${r.track}:${r.day}`] = r.achieved;
  }
  const marksOf = (id: number, track: "fixed" | "moving") =>
    Object.fromEntries(
      Object.entries(marks[id] ?? {})
        .filter(([k]) => k.startsWith(`${track}:`))
        .map(([k, v]) => [k.slice(track.length + 1), v])
    );

  for (const id of ids) {
    const fixed = recs.get(`${id}-fixed`) ?? [];
    const moving = recs.get(`${id}-moving`) ?? [];
    const range = extent.get(id);
    const course = range ? ({ kind: "cycle", ...range } as const) : null;
    const lastMoving = moving[moving.length - 1];
    // Fixed review repeats the last fixed portion recorded before the day.
    const lastFixed = [...fixed].reverse().find((r) => r.day < day) ?? fixed[fixed.length - 1];
    const m = manualBy.get(id);
    if (m && planOn) {
      // Manual: the teacher's fixed portion, and the moving review round from its start.
      const perDay = m.day_amounts?.map((n) => (n == null ? null : Number(n))) ?? null;
      const dayRanges = m.day_ranges;
      const days = dayRanges
        ? dayRanges.flatMap((r, d) => (r ? [d] : []))
        : perDay
          ? perDay.flatMap((n, d) => (n ? [d] : []))
          : m.study_days;
      const since = m.updated_at.slice(0, 10);
      const fixedRange = m.fixed_from != null && m.fixed_to != null ? { from: m.fixed_from, to: m.fixed_to } : null;
      const movingCourse =
        m.move_start != null
          ? ({ kind: "cycle", from: m.move_from ?? m.move_start, to: m.move_to ?? TOTAL_AYAHS } as const)
          : null;
      // Moves on from the last moving review recorded after the plan was set.
      const lastRow = (history ?? []).find((r) => r.student_id === id && r.part === "moving");
      const moved = lastRow && Date.parse(lastRow.recorded_at) > Date.parse(m.updated_at);
      const moveFrom = movingCourse ? (moved ? nextOnCourse(movingCourse, lastRow.to_ayah) : m.move_start) : null;
      plans[id] = {
        modes: { fixed: modes.get(`${id}-fixed`) ?? "ayah", moving: modes.get(`${id}-moving`) ?? "ayah" },
        marks: { fixed: marksOf(id, "fixed"), moving: marksOf(id, "moving") },
        fixed: fixedRange,
        fixedPlan: fixedRange
          ? planFromRecords({ kind: "cycle", ...fixedRange }, fixedRange.from, day, fixed, {
              daily: measure(fixedRange.from, fixedRange.to),
              since,
              days,
            })
          : null,
        moving: movingCourse
          ? planFromRecords(movingCourse, moveFrom, day, moving, {
              daily: Number(m.daily_pages),
              ayahs: m.daily_ayahs,
              days,
              perDay,
              dayRanges,
              since,
            })
          : null,
        manual: {
          fixed: fixedRange,
          moving: m.move_from != null && m.move_to != null ? { from: m.move_from, to: m.move_to } : null,
          // Split from the week's portion: the form shows the week view, not each day.
          value: { ayahs: m.daily_ayahs, daily: Number(m.daily_pages), days: m.study_days, perDay, dayRanges: m.split_week ? null : dayRanges },
        },
      };
      continue;
    }
    plans[id] = {
      manual: null,
      modes: { fixed: modes.get(`${id}-fixed`) ?? "ayah", moving: modes.get(`${id}-moving`) ?? "ayah" },
      marks: { fixed: marksOf(id, "fixed"), moving: marksOf(id, "moving") },
      fixed: planOn && lastFixed ? { from: lastFixed.from, to: lastFixed.to } : null,
      // The fixed portion repeats: a loop over exactly that portion.
      fixedPlan:
        planOn && lastFixed
          ? planFromRecords({ kind: "cycle", from: lastFixed.from, to: lastFixed.to }, lastFixed.from, day, fixed)
          : null,
      moving: !planOn ? null : planFromRecords(course, course && lastMoving ? nextOnCourse(course, lastMoving.to) : null, day, moving),
    };
  }
  return plans;
}
