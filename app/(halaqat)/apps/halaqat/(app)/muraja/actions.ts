"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { readRange } from "../../_lib/plan-form";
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
