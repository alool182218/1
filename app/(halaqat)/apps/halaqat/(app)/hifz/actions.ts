"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { isKind, type RecitationKind } from "../../_lib/hifz";
import { readPace, readPoint } from "../../_lib/plan-form";
import type { FormState } from "../../_lib/types";

const int = (fd: FormData, k: string) => {
  const n = Number(fd.get(k));
  return Number.isInteger(n) ? n : NaN;
};

/** Record one recitation (new memorization or review) for a student. */
export async function addRecitation(
  kind: RecitationKind,
  halaqaId: number,
  day: string,
  studentId: number,
  _prev: FormState,
  fd: FormData
): Promise<FormState> {
  if (!Number.isInteger(halaqaId) || !Number.isInteger(studentId) || !isIsoDate(day) || day > today()) {
    return { error: "بيانات غير صالحة." };
  }

  const surah = int(fd, "surah");
  const from = int(fd, "from_ayah");
  const to = int(fd, "to_ayah");
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;

  if (!isKind(kind)) return { error: "بيانات غير صالحة." };
  if (!(surah >= 1 && surah <= 114)) return { error: "اختر السورة." };
  if (!(from >= 1) || !(to >= 1)) return { error: "اكتب رقم آية البداية والنهاية." };
  if (to < from) return { error: "آية النهاية يجب أن تكون بعد آية البداية." };

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_recitations").insert({
    student_id: studentId,
    halaqa_id: halaqaId,
    day,
    kind,
    surah,
    from_ayah: from,
    to_ayah: to,
    note,
  });

  if (error) {
    if (error.message.includes("HQ_AYAH_OUT_OF_RANGE")) return { error: "رقم الآية أكبر من عدد آيات السورة." };
    return { error: "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة." };
  }

  refresh();
  return { ok: "تم التسجيل." };
}

/** Create or replace a student's memorization plan. */
export async function saveHifzPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };
  const direction = fd.get("direction");
  if (direction !== "forward" && direction !== "backward") return { error: "اختر اتجاه الحفظ." };
  const start = readPoint(fd, "start");
  if (typeof start === "string") return { error: start };
  if (start === null) return { error: "اختر من أين يبدأ الحفظ." };
  const pace = readPace(fd);
  if (typeof pace === "string") return { error: pace };

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_hifz_plans").upsert(
    { student_id: studentId, direction, start_ayah: start, ...pace, updated_at: new Date().toISOString() },
    { onConflict: "student_id" }
  );
  if (error) return { error: "لم تُحفظ الخطة. تأكد من صلاحيتك على هذا الطالب." };

  refresh();
  return { ok: "تم حفظ الخطة." };
}

export async function deleteHifzPlan(studentId: number) {
  if (!Number.isInteger(studentId)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_hifz_plans").delete().eq("student_id", studentId);
  refresh();
}

export async function deleteRecitation(id: number) {
  if (!Number.isInteger(id)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_recitations").delete().eq("id", id);
  refresh();
}
