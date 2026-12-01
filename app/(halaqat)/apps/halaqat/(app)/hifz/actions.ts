"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { isKind, type RecitationKind } from "../../_lib/hifz";
import { TOTAL_PAGES, fromIndex, pageFirst, pageLast, toIndex } from "../../_lib/quran";
import { readDayRanges } from "../../_lib/plan-form";
import type { FormState } from "../../_lib/types";

const int = (fd: FormData, k: string) => {
  const n = Number(fd.get(k));
  return Number.isInteger(n) ? n : NaN;
};

type Piece = { surah: number; from_ayah: number; to_ayah: number };

/** Read the recitation form: one piece per surah it covers, or an error message. */
function readRecitation(fd: FormData) {
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  const entry = fd.get("entry") === "page" ? "page" : "ayah";

  // Mushaf pages (no surah chosen): whole pages, one piece per surah they cover.
  if (fd.has("from_page")) {
    const fp = int(fd, "from_page");
    const tp = String(fd.get("to_page") ?? "").trim() ? int(fd, "to_page") : fp;
    if (!(fp >= 1 && fp <= TOTAL_PAGES) || !(tp >= 1 && tp <= TOTAL_PAGES)) return "اكتب رقم الصفحة (1 - 604).";
    if (tp < fp) return "صفحة النهاية يجب أن تكون بعد صفحة البداية.";
    const pieces: Piece[] = [];
    for (let i = pageFirst(fp); i <= pageLast(tp); ) {
      const { info, ayah } = fromIndex(i);
      const end = Math.min(pageLast(tp), info.offset + info.ayahs);
      pieces.push({ surah: info.id, from_ayah: ayah, to_ayah: end - info.offset });
      i = end + 1;
    }
    return { pieces, note, entry };
  }

  const surah = int(fd, "surah");
  const from = int(fd, "from_ayah");
  const to = int(fd, "to_ayah");
  if (!(surah >= 1 && surah <= 114)) return "اختر السورة.";
  if (!(from >= 1) || !(to >= 1)) return entry === "page" ? "اكتب رقم الصفحة." : "اكتب رقم آية البداية والنهاية.";
  if (to < from) return "آية النهاية يجب أن تكون بعد آية البداية.";
  return { pieces: [{ surah, from_ayah: from, to_ayah: to }], note, entry };
}

const saveError = (message: string) =>
  message.includes("HQ_AYAH_OUT_OF_RANGE") ? "رقم الآية أكبر من عدد آيات السورة." : "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة.";

/** Record one recitation (new memorization or review) for a student. */
export async function addRecitation(
  kind: RecitationKind,
  halaqaId: number,
  day: string,
  studentId: number,
  _prev: FormState,
  fd: FormData
): Promise<FormState> {
  if (!Number.isInteger(halaqaId) || !Number.isInteger(studentId) || !isIsoDate(day) || day > today() || !isKind(kind)) {
    return { error: "بيانات غير صالحة." };
  }
  const r = readRecitation(fd);
  if (typeof r === "string") return { error: r };

  const { supabase } = await getStaff();
  const { error } = await supabase
    .from("hq_recitations")
    .insert(r.pieces.map((p) => ({ student_id: studentId, halaqa_id: halaqaId, day, kind, ...p, note: r.note, entry: r.entry })));
  if (error) return { error: saveError(error.message) };

  refresh();
  return { ok: "تم التسجيل." };
}

/** Change a recorded recitation. */
export async function updateRecitation(id: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(id)) return { error: "بيانات غير صالحة." };
  const r = readRecitation(fd);
  if (typeof r === "string") return { error: r };
  if (r.pieces.length !== 1) return { error: "التسجيل يكون لسورة واحدة: اختر السورة ثم الصفحات." };

  const { supabase } = await getStaff();
  const { error, count } = await supabase
    .from("hq_recitations")
    .update({ ...r.pieces[0], note: r.note, entry: r.entry }, { count: "exact" })
    .eq("id", id);
  if (error) return { error: saveError(error.message) };
  if (count === 0) return { error: "لا تملك صلاحية تعديل هذا التسجيل." };

  refresh();
  return { ok: "تم التعديل." };
}

export async function deleteRecitation(id: number) {
  if (!Number.isInteger(id)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_recitations").delete().eq("id", id);
  refresh();
}

/** Set a manual memorization plan: direction, start, daily amount and weekdays. */
export async function saveHifzPlan(studentId: number, _prev: FormState, fd: FormData): Promise<FormState> {
  if (!Number.isInteger(studentId)) return { error: "بيانات غير صالحة." };
  const direction = fd.get("direction");
  if (direction !== "forward" && direction !== "backward") return { error: "اختر اتجاه الحفظ." };

  // By day, each weekday has its own portion, so a start is not needed.
  const byDay = fd.get("schedule") === "day";
  const dayRanges = byDay ? readDayRanges(fd) : null;
  if (typeof dayRanges === "string") return { error: dayRanges };

  const surah = int(fd, "start_surah");
  let start = surah >= 1 && surah <= 114 ? toIndex(surah, int(fd, "start_ayah")) : null;
  if (!dayRanges) {
    if (!(surah >= 1 && surah <= 114)) return { error: "اختر السورة التي يبدأ منها." };
    if (!start) return { error: "اكتب رقم الآية التي يبدأ منها (موجودة في السورة)." };
  }
  start ??= dayRanges?.find((r) => r)?.from ?? null;
  if (!start) return { error: "اختر السورة التي يبدأ منها." };

  const unit = fd.get("unit") === "ayah" ? "ayah" : "page";
  const valid = (n: number) =>
    unit === "ayah" ? Number.isInteger(n) && n >= 1 && n <= 300 : n >= 0.5 && n <= 40 && Number.isInteger(n * 2);
  const badAmount = unit === "ayah" ? "عدد الآيات من 1 إلى 300." : "عدد الصفحات من نصف صفحة إلى 40.";
  const read = (k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    return v ? Number(v) : null;
  };

  // On the whole week: one amount on the chosen days. By day: a portion per weekday.
  let amount = 1;
  let days: number[] = [];
  if (dayRanges) {
    days = dayRanges.flatMap((r, d) => (r ? [d] : []));
  } else {
    const n = read("amount");
    if (n === null || !valid(n)) return { error: `اكتب المقدار اليومي: ${badAmount}` };
    amount = n;
    days = [...new Set(fd.getAll("days").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (days.length === 0) return { error: "اختر يوماً واحداً على الأقل." };
  }

  const { supabase } = await getStaff();
  const { error } = await supabase.from("hq_hifz_plans").upsert(
    {
      student_id: studentId,
      direction,
      start_ayah: start,
      daily_pages: unit === "page" ? amount : 1,
      daily_ayahs: unit === "ayah" && !byDay ? amount : null,
      study_days: days,
      day_amounts: null,
      day_ranges: dayRanges,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id" }
  );
  if (error) return { error: "لم تُحفظ الخطة. تأكد من صلاحيتك على هذا الطالب." };

  refresh();
  return { ok: "تم حفظ الخطة." };
}

/** Back to the automatic plan (built from the recordings). */
export async function deleteHifzPlan(studentId: number) {
  if (!Number.isInteger(studentId)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_hifz_plans").delete().eq("student_id", studentId);
  refresh();
}
