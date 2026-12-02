import { toIndex } from "./quran";

export const num = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Read a "from surah/ayah - to surah/ayah" range submitted under `prefix`.
 * Returns null when it was left empty, or an error message.
 */
export function readRange(fd: FormData, prefix: string, name: string) {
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

export type DayRange = { from: number; to: number; entry: "page" | "ayah" };
const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/**
 * "By day" portions: a from - to range per weekday under `day0` .. `day6`, each entered
 * by page or by ayah (`dayN_entry`). Returns 7 entries (null = no study) or an error.
 */
export function readDayRanges(fd: FormData, required = true): (DayRange | null)[] | string {
  const out: (DayRange | null)[] = [];
  for (let d = 0; d < 7; d++) {
    const r = readRange(fd, `day${d}`, `يوم ${DAY_NAMES[d]}`);
    if (typeof r === "string") return r;
    out.push(r ? { ...r, entry: fd.get(`day${d}_entry`) === "page" ? "page" : "ayah" } : null);
  }
  if (required && out.every((r) => !r)) return "حدّد مقطع يوم واحد على الأقل.";
  return out;
}

