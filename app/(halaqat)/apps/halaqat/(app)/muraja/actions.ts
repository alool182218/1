"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { readPace, readPoint, readRange } from "../../_lib/plan-form";
import { PARTS } from "../../_lib/review";
import type { FormState } from "../../_lib/types";

/** Create or replace a student's review plan. */
export async function saveReviewPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };

  const fixed = readRange(fd, "fixed", "الثابت");
  if (typeof fixed === "string") return { error: fixed };

  const hasMoving = fd.get("moving_on") === "on";
  if (!fixed && !hasMoving) return { error: "حدّد المراجعة الثابتة أو المتحركة على الأقل." };

  let moving = {
    move_from: null as number | null,
    move_to: null as number | null,
    move_start: null as number | null,
    weekly_pages: null as number | null,
    monthly_pages: null as number | null,
  };
  if (hasMoving) {
    const range = readRange(fd, "moving", "المتحرك");
    if (typeof range === "string") return { error: range };
    if (!range) return { error: "حدّد مقطع المراجعة المتحركة (من سورة إلى سورة، أو بالأجزاء)." };
    const pace = readPace(fd);
    if (typeof pace === "string") return { error: pace };
    const start = readPoint(fd, "start");
    if (typeof start === "string") return { error: start };
    // A start outside the range (e.g. left over after changing it) means its beginning.
    const s = start !== null && start >= range.from && start <= range.to ? start : range.from;
    moving = { move_from: range.from, move_to: range.to, move_start: s, ...pace };
  }

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_review_plans").upsert(
    {
      student_id: studentId,
      fixed_from: fixed?.from ?? null,
      fixed_to: fixed?.to ?? null,
      ...moving,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id" }
  );
  if (error) return { error: "لم تُحفظ الخطة. تأكد من صلاحيتك على هذا الطالب." };

  refresh();
  return { ok: "تم حفظ الخطة." };
}

export async function deleteReviewPlan(studentId: number) {
  if (!Number.isInteger(studentId)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_review_plans").delete().eq("student_id", studentId);
  refresh();
}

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
    rows.push({ student_id: studentId, halaqa_id: halaqaId, day, part, from_ayah: range.from, to_ayah: range.to });
  }
  if (rows.length === 0) return { error: "اختر الثابت أو المتحرك." };

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_reviews").insert(rows);
  if (error) return { error: "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة." };

  refresh();
  return { ok: "تم التسجيل." };
}

export async function deleteReview(id: number) {
  if (!Number.isInteger(id)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_reviews").delete().eq("id", id);
  refresh();
}
