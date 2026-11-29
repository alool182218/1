import type { Course } from "./plan";

export type ReviewPart = "fixed" | "moving";
export const PARTS: ReviewPart[] = ["fixed", "moving"];
export const PART: Record<ReviewPart, { label: string; hint: string }> = {
  fixed: { label: "ثابت", hint: "يُراجع كل يوم" },
  moving: { label: "متحرك", hint: "يتقدّم حسب الخطة الأسبوعية والشهرية" },
};

/** All positions are global ayah indexes (1 - 6236); see _lib/quran. Amounts are in pages. */
export type ReviewPlan = {
  student_id: number;
  fixed_from: number | null;
  fixed_to: number | null;
  move_from: number | null;
  move_to: number | null;
  move_start: number | null;
  weekly_pages: number | null;
  monthly_pages: number | null;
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

export const movingCourse = (p: ReviewPlan): Course | null =>
  p.move_from != null && p.move_to != null ? { kind: "cycle", from: p.move_from, to: p.move_to } : null;

/** Memorization plan; see hq_hifz_plans. */
export type HifzPlan = {
  student_id: number;
  direction: "forward" | "backward";
  start_ayah: number;
  weekly_pages: number | null;
  monthly_pages: number | null;
  updated_at: string;
};

/** True when a record was made after the plan was last saved (so it moves the plan on). */
export const after = (recordedAt: string, updatedAt: string) => Date.parse(recordedAt) > Date.parse(updatedAt);
