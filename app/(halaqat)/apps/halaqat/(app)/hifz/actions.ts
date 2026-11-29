"use server";

import { refresh } from "next/cache";
import { getStaff } from "../../_lib/auth";
import { isIsoDate, today } from "../../_lib/dates";
import { isKind, type RecitationKind } from "../../_lib/hifz";
import { TOTAL_PAGES, fromIndex, pageFirst, pageLast } from "../../_lib/quran";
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

  if (!isKind(kind)) return { error: "بيانات غير صالحة." };
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  const entry = fd.get("entry") === "page" ? "page" : "ayah";

  // By page: whole pages, saved as one recitation per surah they cover.
  let pieces: { surah: number; from_ayah: number; to_ayah: number }[];
  if (fd.has("from_page")) {
    const fp = int(fd, "from_page");
    const tp = String(fd.get("to_page") ?? "").trim() ? int(fd, "to_page") : fp;
    if (!(fp >= 1 && fp <= TOTAL_PAGES) || !(tp >= 1 && tp <= TOTAL_PAGES)) return { error: "اكتب رقم الصفحة (1 - 604)." };
    if (tp < fp) return { error: "صفحة النهاية يجب أن تكون بعد صفحة البداية." };
    pieces = [];
    for (let i = pageFirst(fp); i <= pageLast(tp); ) {
      const { info, ayah } = fromIndex(i);
      const end = Math.min(pageLast(tp), info.offset + info.ayahs);
      pieces.push({ surah: info.id, from_ayah: ayah, to_ayah: end - info.offset });
      i = end + 1;
    }
  } else {
    const surah = int(fd, "surah");
    const from = int(fd, "from_ayah");
    const to = int(fd, "to_ayah");
    if (!(surah >= 1 && surah <= 114)) return { error: "اختر السورة." };
    if (!(from >= 1) || !(to >= 1)) return { error: "اكتب رقم آية البداية والنهاية." };
    if (to < from) return { error: "آية النهاية يجب أن تكون بعد آية البداية." };
    pieces = [{ surah, from_ayah: from, to_ayah: to }];
  }

  const { supabase } = await getStaff();
  const { error } = await supabase
    .from("hq_recitations")
    .insert(pieces.map((p) => ({ student_id: studentId, halaqa_id: halaqaId, day, kind, ...p, note, entry })));

  if (error) {
    if (error.message.includes("HQ_AYAH_OUT_OF_RANGE")) return { error: "رقم الآية أكبر من عدد آيات السورة." };
    return { error: "لم يتم الحفظ. تأكد من صلاحيتك على هذه الحلقة." };
  }

  refresh();
  return { ok: "تم التسجيل." };
}

export async function deleteRecitation(id: number) {
  if (!Number.isInteger(id)) return;
  const { supabase } = await getStaff();
  await supabase.from("hq_recitations").delete().eq("id", id);
  refresh();
}
