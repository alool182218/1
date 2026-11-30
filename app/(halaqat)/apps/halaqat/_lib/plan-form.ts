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

/**
 * The daily amount of a manual plan: in pages or ayahs ("unit"), either one amount on
 * chosen weekdays ("days") or an amount per weekday ("amount_0" .. "amount_6").
 * `required`: whether an amount must be given (a plan with only a fixed review needs days only).
 */
export function readDailyPlan(fd: FormData, required = true) {
  const unit = fd.get("unit") === "ayah" ? "ayah" : "page";
  const valid = (n: number) =>
    unit === "ayah" ? Number.isInteger(n) && n >= 1 && n <= 300 : n >= 0.5 && n <= 40 && Number.isInteger(n * 2);
  const bad = unit === "ayah" ? "عدد الآيات من 1 إلى 300." : "عدد الصفحات من نصف صفحة إلى 40.";
  const read = (k: string) => {
    const v = String(fd.get(k) ?? "").trim();
    return v ? Number(v) : null;
  };

  if (fd.get("schedule") === "day") {
    const dayAmounts = [0, 1, 2, 3, 4, 5, 6].map((d) => read(`amount_${d}`));
    if (dayAmounts.some((n) => n !== null && !valid(n))) return bad;
    const days = dayAmounts.flatMap((n, d) => (n ? [d] : []));
    if (days.length === 0) return "اكتب المقدار ليوم واحد على الأقل.";
    return { daily_pages: 1, daily_ayahs: unit === "ayah" ? 1 : null, study_days: days, day_amounts: dayAmounts };
  }

  const days = [...new Set(fd.getAll("days").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (days.length === 0) return "اختر يوماً واحداً على الأقل.";
  const n = read("amount");
  if (n === null && !required) return { daily_pages: 1, daily_ayahs: null, study_days: days, day_amounts: null };
  if (n === null || !valid(n)) return `اكتب المقدار اليومي: ${bad}`;
  return {
    daily_pages: unit === "page" ? n : 1,
    daily_ayahs: unit === "ayah" ? n : null,
    study_days: days,
    day_amounts: null,
  };
}
