"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { juzFirst, juzLast, toIndex } from "../../_lib/quran";
import { PARTS, WEEKLY_OPTIONS } from "../../_lib/review";
import type { FormState } from "../../_lib/types";

const num = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
};

/**
 * Read a "from surah/ayah - to surah/ayah" range submitted under `prefix`.
 * Returns null when it was left empty, or an error message.
 */
function readRange(fd: FormData, prefix: string, name: string) {
  const fs = num(fd, `${prefix}_from_surah`);
  const fa = num(fd, `${prefix}_from_ayah`);
  const ts = num(fd, `${prefix}_to_surah`);
  const ta = num(fd, `${prefix}_to_ayah`);
  if (fs === null && fa === null && ts === null && ta === null) return null;
  if (!fs || !ts) return `اختر سورتي البداية والنهاية في ${name}.`;
  const from = toIndex(fs, fa ?? NaN);
  const to = toIndex(ts, ta ?? NaN);
  if (from === null || to === null) return `رقم الآية في ${name} غير موجود في السورة.`;
  if (to < from) return `نهاية ${name} يجب أن تكون بعد بدايته.`;
  return { from, to };
}

/** Create or replace a student's review plan. */
export async function saveReviewPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };

  const fixed = readRange(fd, "fixed", "الثابت");
  if (typeof fixed === "string") return { error: fixed };

  const juzFrom = num(fd, "juz_from");
  const juzTo = num(fd, "juz_to");
  const hasMoving = juzFrom !== null || juzTo !== null;
  if (!fixed && !hasMoving) return { error: "حدّد المراجعة الثابتة أو المتحركة على الأقل." };

  let moving = { move_from: null as number | null, move_to: null as number | null, move_start: null as number | null, weekly_pages: null as number | null };
  if (hasMoving) {
    if (!(juzFrom! >= 1 && juzFrom! <= 30) || !(juzTo! >= 1 && juzTo! <= 30)) return { error: "اختر أجزاء المراجعة المتحركة." };
    if (juzTo! < juzFrom!) return { error: "الجزء الأخير يجب أن يكون بعد الأول." };
    const weekly = num(fd, "weekly_pages");
    if (weekly === null || !WEEKLY_OPTIONS.includes(weekly)) return { error: "اختر مقدار المراجعة في الأسبوع." };
    const from = juzFirst(juzFrom!);
    const to = juzLast(juzTo!);

    const ss = num(fd, "start_surah");
    const sa = num(fd, "start_ayah");
    let start = from;
    if (ss !== null) {
      const i = toIndex(ss, sa ?? 1);
      if (i === null) return { error: "رقم آية البداية غير موجود في السورة." };
      // A start outside the chosen juz range (e.g. left over after changing it) means its beginning.
      if (i >= from && i <= to) start = i;
    }
    moving = { move_from: from, move_to: to, move_start: start, weekly_pages: weekly };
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
    const range = readRange(fd, part, part === "fixed" ? "الثابت" : "المتحرك");
    if (typeof range === "string") return { error: range };
    if (!range) return { error: `حدّد مقطع ${part === "fixed" ? "الثابت" : "المتحرك"}.` };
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
