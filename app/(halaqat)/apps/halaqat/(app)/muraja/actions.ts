"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { readDailyPlan, readRange, splitWeek } from "../../_lib/plan-form";
import { TOTAL_AYAHS } from "../../_lib/quran";
import { PARTS } from "../../_lib/review";
import type { FormState } from "../../_lib/types";

/** Record today's fixed and/or moving review for a student (the parts that are ticked). */
export async function addReviews(
  halaqaId: number,
  day: string,
  studentId: number,
  _prev: FormState,
  fd: FormData
): Promise<FormState> {
  if (!Number.isInteger(halaqaId) || !Number.isInteger(studentId) || !isIsoDate(day) || day > today()) {
    return { error: "بيانات غير صالحة." };
  }

  const rows = [];
  for (const part of PARTS) {
    if (fd.get(`${part}_on`) !== "on") continue;
    const name = part === "fixed" ? "الثابت" : "المتحرك";
    const range = readRange(fd, part, name);
    if (typeof range === "string") return { error: range };
    if (!range) return { error: `حدّد مقطع ${name}.` };
    const entry = fd.get(`${part}_entry`) === "page" ? "page" : "ayah";
    rows.push({ student_id: studentId, halaqa_id: halaqaId, day, part, from_ayah: range.from, to_ayah: range.to, entry });
  }
  if (rows.length === 0) return { error: "اختر الثابت أو المتحرك." };

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_reviews").insert(rows);
  if (error) return { error: "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة." };

  refresh();
  return { ok: "تم التسجيل." };
}

/** Change a recorded review (its range). */
export async function updateReview(id: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(id)) return { error: "بيانات غير صالحة." };
  const range = readRange(fd, "edit", "المقطع");
  if (typeof range === "string") return { error: range };
  if (!range) return { error: "حدّد المقطع." };
  const entry = fd.get("edit_entry") === "page" ? "page" : "ayah";

  const { supabase } = await getStaff();
  const { error, count } = await supabase
    .from("hq_reviews")
    .update({ from_ayah: range.from, to_ayah: range.to, entry }, { count: "exact" })
    .eq("id", id);
  if (error) return { error: "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة." };
  if (count === 0) return { error: "لا تملك صلاحية تعديل هذا التسجيل." };

  refresh();
  return { ok: "تم التعديل." };
}

export async function deleteReview(id: number) {
  if (!Number.isInteger(id)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_reviews").delete().eq("id", id);
  refresh();
}

/**
 * Set a manual review plan: a fixed portion (optional), the moving review's portion
 * from - to (optional; it goes round within it), and the daily amount and days.
 */
export async function saveReviewPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };

  const fixed = readRange(fd, "fixed", "الثابت");
  if (typeof fixed === "string") return { error: fixed };

  const move = readRange(fd, "move", "المتحرك");
  if (typeof move === "string") return { error: move };
  const byDay = fd.get("schedule") === "day";
  if (!fixed && !move && !byDay) return { error: "حدّد الثابت أو مقطع المتحرك على الأقل." };

  const daily = readDailyPlan(fd, byDay);
  if (typeof daily === "string") return { error: daily };
  // On the whole week: the moving portion is split over the chosen days.
  const splitWeekly = !byDay && !!move;
  if (splitWeekly) daily.day_ranges = splitWeek({ ...move, entry: fd.get("move_entry") === "page" ? "page" : "ayah" }, daily.study_days);
  // By day without a moving portion: it starts at the first day's portion.
  const firstDay = daily.day_ranges?.find((r) => r);
  const moving = move ?? (firstDay ? { from: firstDay.from, to: TOTAL_AYAHS } : null);

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_review_plans").upsert(
    {
      student_id: studentId,
      fixed_from: fixed?.from ?? null,
      fixed_to: fixed?.to ?? null,
      move_from: moving?.from ?? null,
      move_to: moving?.to ?? null,
      move_start: moving?.from ?? null,
      weekly_pages: null,
      monthly_pages: null,
      ...daily,
      split_week: splitWeekly,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id" }
  );
  if (error) return { error: "لم تُحفظ الخطة. تأكد من صلاحيتك على هذا الطالب." };

  refresh();
  return { ok: "تم حفظ الخطة." };
}

/** Back to the automatic review plan (built from the recordings). */
export async function deleteReviewPlan(studentId: number) {
  if (!Number.isInteger(studentId)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_review_plans").delete().eq("student_id", studentId);
  refresh();
}
