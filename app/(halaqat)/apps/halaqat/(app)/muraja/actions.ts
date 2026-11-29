"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { isGrade } from "../../_lib/hifz";
import { PAGES, PARTS, juzEnd, juzStart } from "../../_lib/review";
import type { FormState } from "../../_lib/types";

const num = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
};
const isPage = (n: number | null): n is number => n !== null && n >= 1 && n <= PAGES;

/** Create or replace a student's review plan. */
export async function saveReviewPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };

  const fixedFrom = num(fd, "fixed_from");
  const fixedTo = num(fd, "fixed_to");
  const juzFrom = num(fd, "juz_from");
  const juzTo = num(fd, "juz_to");
  const start = num(fd, "move_start");
  const weekly = num(fd, "weekly_pages");

  const hasFixed = fixedFrom !== null || fixedTo !== null;
  const hasMoving = juzFrom !== null || juzTo !== null;
  if (!hasFixed && !hasMoving) return { error: "حدّد المراجعة الثابتة أو المتحركة على الأقل." };

  if (hasFixed) {
    if (!isPage(fixedFrom) || !isPage(fixedTo)) return { error: "اكتب صفحات المراجعة الثابتة (1 - 604)." };
    if (fixedTo < fixedFrom) return { error: "صفحة النهاية في الثابت يجب أن تكون بعد البداية." };
  }

  let moving = { move_from: null as number | null, move_to: null as number | null, move_start: null as number | null, weekly_pages: null as number | null };
  if (hasMoving) {
    if (!(juzFrom! >= 1 && juzFrom! <= 30) || !(juzTo! >= 1 && juzTo! <= 30)) return { error: "اختر أجزاء المراجعة المتحركة." };
    if (juzTo! < juzFrom!) return { error: "الجزء الأخير يجب أن يكون بعد الأول." };
    if (!isPage(weekly)) return { error: "اختر مقدار المراجعة في الأسبوع." };
    const from = juzStart(juzFrom!);
    const to = juzEnd(juzTo!);
    const s = start ?? from;
    if (!Number.isInteger(s) || s < from || s > to) return { error: `صفحة البداية يجب أن تكون بين ${from} و ${to}.` };
    moving = { move_from: from, move_to: to, move_start: s, weekly_pages: weekly };
  }

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_review_plans").upsert(
    {
      student_id: studentId,
      fixed_from: hasFixed ? fixedFrom : null,
      fixed_to: hasFixed ? fixedTo : null,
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

/** Record today's fixed and/or moving review for a student (only parts that got a grade). */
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
    const grade = fd.get(`${part}_grade`);
    if (!grade) continue;
    const from = num(fd, `${part}_from`);
    const to = num(fd, `${part}_to`);
    const name = part === "fixed" ? "الثابت" : "المتحرك";
    if (!isGrade(grade)) return { error: "تقدير غير صالح." };
    if (!isPage(from) || !isPage(to)) return { error: `اكتب صفحات ${name} (1 - 604).` };
    if (to < from) return { error: `صفحة النهاية في ${name} يجب أن تكون بعد البداية.` };
    rows.push({ student_id: studentId, halaqa_id: halaqaId, day, part, from_page: from, to_page: to, grade });
  }
  if (rows.length === 0) return { error: "اختر تقدير الثابت أو المتحرك." };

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
