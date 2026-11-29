import { addDays } from "./dates";
import { pageLast, pageOf, pagesIn } from "./quran";

export type ReviewPart = "fixed" | "moving";
export const PARTS: ReviewPart[] = ["fixed", "moving"];
export const PART: Record<ReviewPart, { label: string; hint: string }> = {
  fixed: { label: "ثابت", hint: "يُراجع كل يوم" },
  moving: { label: "متحرك", hint: "يتقدّم كل يوم حسب الخطة" },
};

/** All positions are global ayah indexes (1 - 6236); see _lib/quran. */
export type ReviewPlan = {
  student_id: number;
  fixed_from: number | null;
  fixed_to: number | null;
  move_from: number | null;
  move_to: number | null;
  move_start: number | null;
  weekly_pages: number | null;
  updated_at: string;
};

export type Review = {
  id: number;
  student_id: number;
  day: string;
  part: ReviewPart;
  from_ayah: number;
  to_ayah: number;
};

/** The moving review's weekly pace is set in pages; a juz is 20 pages. */
export const JUZ_PAGES = 20;
export const WEEKLY_OPTIONS = [10, 20, 40, 60, 80, 100, 120, 140, 160, 200];

export function amountLabel(pages: number) {
  if (pages === 10) return "نصف جزء";
  if (pages % JUZ_PAGES !== 0) return `${pages} صفحة`;
  const n = pages / JUZ_PAGES;
  if (n === 1) return "جزء";
  if (n === 2) return "جزءان";
  return n <= 10 ? `${n} أجزاء` : `${n} جزءاً`;
}

/** Study days: Sunday (0) to Thursday (4). */
export const STUDY_DAYS = [0, 1, 2, 3, 4];
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const weekStart = (day: string) => addDays(day, -weekday(day));

/** Study days from `day` (included) to the end of its week. */
export function studyDaysLeft(day: string) {
  const out: string[] = [];
  for (let w = weekday(day); w <= 6; w++) {
    if (STUDY_DAYS.includes(w)) out.push(addDays(day, w - weekday(day)));
  }
  return out;
}

export type PlanDay = { day: string; from: number; to: number; pages: number } | { day: string; from: null };

/** Where the moving review continues: right after the last one, wrapping inside the range. */
export function nextAyah(plan: ReviewPlan, last?: { to_ayah: number; recorded_at: string }) {
  const { move_from, move_to, move_start } = plan;
  if (move_from == null || move_to == null || move_start == null) return null;
  const fresh = last && Date.parse(last.recorded_at) > Date.parse(plan.updated_at);
  const p = fresh && last ? last.to_ayah + 1 : move_start;
  return p < move_from || p > move_to ? move_from : p;
}

/**
 * Split what is left of this week's moving review (in pages) over the remaining
 * study days. Each day ends at the end of a page; missed or short days are
 * spread over the days after them automatically.
 */
export function planWeek(plan: ReviewPlan, next: number, doneThisWeek: number, day: string): PlanDay[] {
  const { move_from, move_to, weekly_pages } = plan;
  if (move_from == null || move_to == null || weekly_pages == null) return [];
  const days = studyDaysLeft(day);
  let remaining = Math.max(0, weekly_pages - doneThisWeek);
  let p = next;
  return days.map((d, i): PlanDay => {
    const n = Math.ceil(remaining / (days.length - i));
    if (n <= 0) return { day: d, from: null };
    if (p < move_from || p > move_to) p = move_from;
    const from = p;
    const to = Math.min(pageLast(pageOf(from) + n - 1), move_to);
    const pages = pagesIn(from, to);
    remaining -= pages;
    p = to + 1;
    return { day: d, from, to, pages };
  });
}
