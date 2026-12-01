import { measure, take } from "./plan";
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
export function readDayRanges(fd: FormData): (DayRange | null)[] | string {
  const out: (DayRange | null)[] = [];
  for (let d = 0; d < 7; d++) {
    const r = readRange(fd, `day${d}`, `يوم ${DAY_NAMES[d]}`);
    if (typeof r === "string") return r;
    out.push(r ? { ...r, entry: fd.get(`day${d}_entry`) === "page" ? "page" : "ayah" } : null);
  }
  if (out.every((r) => !r)) return "حدّد مقطع يوم واحد على الأقل.";
  return out;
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
    const ranges = readDayRanges(fd);
    if (typeof ranges === "string") return ranges;
    const days = ranges.flatMap((r, d) => (r ? [d] : []));
    return { daily_pages: 1, daily_ayahs: null, study_days: days, day_amounts: null, day_ranges: ranges };
  }

  const days = [...new Set(fd.getAll("days").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (days.length === 0) return "اختر يوماً واحداً على الأقل.";
  const n = read("amount");
  if (n === null && !required) return { daily_pages: 1, daily_ayahs: null, study_days: days, day_amounts: null, day_ranges: null };
  if (n === null || !valid(n)) return `اكتب المقدار اليومي: ${bad}`;
  return {
    daily_pages: unit === "page" ? n : 1,
    daily_ayahs: unit === "ayah" ? n : null,
    study_days: days,
    day_amounts: null,
    day_ranges: null,
  };
}

/**
 * Split the week's portion over the chosen weekdays, in order, in about equal pages.
 * Returns 7 entries, Sunday first (null = no study that day).
 */
export function splitWeek(range: DayRange, days: number[]): (DayRange | null)[] {
  const out: (DayRange | null)[] = [null, null, null, null, null, null, null];
  const course = { kind: "cycle", from: range.from, to: range.to } as const;
  const each = measure(range.from, range.to) / days.length;
  let pos: number | null = range.from;
  days.forEach((d, i) => {
    if (pos === null || pos > range.to) return;
    if (i === days.length - 1) {
      out[d] = { from: pos, to: range.to, entry: range.entry };
      return;
    }
    const t = take(course, pos, each);
    // Stay inside the portion: a piece that runs past its end stops there.
    const to: number = t.ranges[0].from === pos && t.ranges.length === 1 ? t.ranges[0].to : range.to;
    out[d] = { from: pos, to, entry: range.entry };
    pos = to >= range.to ? null : to + 1;
  });
  return out;
}
