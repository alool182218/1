import { AMOUNTS } from "./plan";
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

/** A single surah/ayah point under `prefix` (`_surah`, `_ayah`); an empty ayah means 1. */
export function readPoint(fd: FormData, prefix: string) {
  const s = num(fd, `${prefix}_surah`);
  if (s === null) return null;
  return toIndex(s, num(fd, `${prefix}_ayah`) ?? 1) ?? "رقم الآية غير موجود في السورة.";
}

/** Weekly and monthly amounts; at least one is required. */
export function readPace(fd: FormData) {
  const weekly = num(fd, "weekly_pages");
  const monthly = num(fd, "monthly_pages");
  const ok = (n: number | null) => n === null || AMOUNTS.includes(n);
  if (!ok(weekly) || !ok(monthly)) return "مقدار غير صالح.";
  if (weekly === null && monthly === null) return "اختر المقدار في الأسبوع أو في الشهر أو كليهما.";
  return { weekly_pages: weekly, monthly_pages: monthly };
}
