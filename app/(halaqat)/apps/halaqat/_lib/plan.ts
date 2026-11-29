import { addDays } from "./dates";
import { SURAHS, TOTAL_AYAHS, TOTAL_PAGES, fromIndex, pageFirst, pageLast, pageOf } from "./quran";

/*
 * Weekly / monthly planning for memorization and moving review.
 *
 * Amounts are in mushaf pages and may be fractional (half a page). Each ayah weighs
 * 1 / (ayahs on its page), so a range's size is its share of pages: a whole page
 * counts 1 and a short surah that fills a third of a page counts about 0.3.
 */

const PREFIX = (() => {
  const w = new Float64Array(TOTAL_AYAHS + 1);
  for (let p = 1; p <= TOTAL_PAGES; p++) {
    const first = pageFirst(p);
    const last = pageLast(p);
    for (let i = first; i <= last; i++) w[i] = 1 / (last - first + 1);
  }
  for (let i = 1; i <= TOTAL_AYAHS; i++) w[i] += w[i - 1];
  return w;
})();

/** Size of an ayah range in pages. */
export const measure = (from: number, to: number) => PREFIX[to] - PREFIX[from - 1];

/** The order in which a plan walks the Quran. */
export type Course =
  | { kind: "cycle"; from: number; to: number } // moving review: round and round a range
  | { kind: "forward" } // memorization from الفاتحة towards الناس
  | { kind: "backward" }; // memorization from الناس towards الفاتحة, surah by surah

/** The ayah after `i` on a course, or null when the course is finished. */
export function nextOnCourse(course: Course, i: number): number | null {
  if (course.kind === "cycle") return i + 1 > course.to || i < course.from ? course.from : i + 1;
  if (course.kind === "forward") return i + 1 > TOTAL_AYAHS ? null : i + 1;
  const { info } = fromIndex(i);
  if (i < info.offset + info.ayahs) return i + 1;
  return info.id === 1 ? null : SURAHS[info.id - 2].offset + 1;
}

export type Range = { from: number; to: number };

/**
 * Take about `pages` pages along a course from `start`: the ranges, their size, and
 * where to go on. The cut is moved to a natural place when one is close: on to the end
 * of the surah or page, or back to the end of the previous surah rather than leaving
 * just the first ayahs of a new one.
 */
export function take(course: Course, start: number, pages: number) {
  const limit = course.kind === "cycle" ? course.to - course.from + 1 : TOTAL_AYAHS;
  const seq: number[] = [];
  let size = 0;
  let cur: number | null = start;
  while (cur !== null && seq.length < limit) {
    seq.push(cur);
    size += measure(cur, cur);
    cur = nextOnCourse(course, cur);
    if (size >= pages - 0.02) break;
  }

  const last = seq[seq.length - 1];
  const { info } = fromIndex(last);
  const surahEnd = info.offset + info.ayahs;
  let moved = false;

  // On to the nearest surah or page end, if it is close.
  if (cur === last + 1 && seq.length < limit) {
    const cap = course.kind === "cycle" ? course.to : TOTAL_AYAHS;
    const ends = [surahEnd, pageLast(pageOf(last))].filter((b) => b > last && b <= cap).sort((a, b) => a - b);
    for (const b of ends) {
      if (measure(last + 1, b) <= Math.max(0.35 * pages, 0.15)) {
        for (let i = last + 1; i <= b; i++) seq.push(i);
        cur = nextOnCourse(course, b);
        moved = true;
        break;
      }
    }
  }

  // Back to the end of the previous surah, rather than a small start of a new one.
  if (!moved && last !== surahEnd) {
    const k = seq.findLastIndex((i, j) => j > 0 && fromIndex(i).ayah === 1);
    if (k > 0 && measure(seq[k], last) < 0.25 * pages) {
      cur = seq[k];
      seq.length = k;
    }
  }

  const ranges: Range[] = [];
  for (const i of seq) {
    const r = ranges[ranges.length - 1];
    if (r && i === r.to + 1) r.to = i;
    else ranges.push({ from: i, to: i });
  }
  return { ranges, size: ranges.reduce((s, r) => s + measure(r.from, r.to), 0), next: cur };
}

/* ---------- calendar: study days, weeks, Hijri months ---------- */

/** Study days: Sunday (0) to Thursday (4). */
export const STUDY_DAYS = [0, 1, 2, 3, 4];
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const isStudyDay = (day: string) => STUDY_DAYS.includes(weekday(day));
export const weekStart = (day: string) => addDays(day, -weekday(day));

function studyDaysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (isStudyDay(d)) out.push(d);
  return out;
}

const hijriParts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  year: "numeric",
  month: "numeric",
  timeZone: "UTC",
});
const hijriKey = (day: string) =>
  hijriParts
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .filter((p) => p.type === "month" || p.type === "year")
    .map((p) => p.value)
    .join("-");

/** First and last (Gregorian) day of the Hijri month containing `day`. */
export function hijriMonth(day: string) {
  const k = hijriKey(day);
  let start = day;
  while (hijriKey(addDays(start, -1)) === k) start = addDays(start, -1);
  let end = day;
  while (hijriKey(addDays(end, 1)) === k) end = addDays(end, 1);
  return { start, end };
}

const monthName = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { month: "long", year: "numeric", timeZone: "UTC" });
export const formatHijriMonth = (day: string) => monthName.format(new Date(`${day}T12:00:00Z`));

/* ---------- amounts ---------- */

export const AMOUNTS = [0.5, 1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 40, 60, 80, 100, 120, 160, 200, 300];

export function amountLabel(pages: number) {
  if (pages < 1) return "نصف صفحة";
  if (pages === 1) return "صفحة";
  if (pages === 2) return "صفحتان";
  if (pages === 10) return "نصف جزء";
  if (pages === 30) return "جزء ونصف";
  if (pages % 20 === 0) {
    const n = pages / 20;
    if (n === 1) return "جزء";
    if (n === 2) return "جزءان";
    return n <= 10 ? `${n} أجزاء` : `${n} جزءاً`;
  }
  return pages <= 10 ? `${pages} صفحات` : `${pages} صفحة`;
}

/** "4.5 ص" */
export const fmtPages = (pages: number) => `${Math.round(pages * 2) / 2} ص`;

/* ---------- the plan ---------- */

export type Pace = { weekly: number | null; monthly: number | null };
export type PlanDay = { day: string; ranges: Range[]; size: number };
export type PlanWeek = { start: string; done: number; planned: number; ranges: Range[] };

export type Plan = {
  days: PlanDay[]; // the rest of this week (and of this month when paced monthly)
  week: { done: number; target: number | null };
  month: { start: string; end: string; done: number; target: number | null; weeks: PlanWeek[] };
};

/**
 * Lay out the rest of the week and month from `day`.
 * Each day takes the larger of what the weekly and the monthly amount still need,
 * spread over the study days left, so missed days are made up automatically.
 * `done` lists what was already recorded before `day` this month (and this week).
 */
export function buildPlan(
  course: Course,
  start: number | null,
  pace: Pace,
  day: string,
  done: { day: string; size: number }[]
): Plan {
  const month = hijriMonth(day);
  const wk = weekStart(day);
  const doneWeek = done.filter((d) => d.day >= wk && d.day < day).reduce((s, d) => s + d.size, 0);
  const doneMonth = done.filter((d) => d.day >= month.start && d.day < day).reduce((s, d) => s + d.size, 0);

  const horizon = pace.monthly ? (month.end > addDays(wk, 6) ? month.end : addDays(wk, 6)) : addDays(wk, 6);
  const days: PlanDay[] = [];
  let dw = doneWeek;
  let dm = doneMonth;
  let curWeek = wk;
  let pos = start;

  for (const d of studyDaysBetween(day, horizon)) {
    if (weekStart(d) !== curWeek) {
      curWeek = weekStart(d);
      dw = 0;
    }
    if (d > month.end) dm = 0; // past this month: only the weekly pace applies
    const weekLeft = studyDaysBetween(d, addDays(curWeek, 6)).length;
    const monthLeft = d <= month.end ? studyDaysBetween(d, month.end).length : 0;
    const need = Math.max(
      pace.weekly ? (pace.weekly - dw) / weekLeft : 0,
      pace.monthly && monthLeft ? (pace.monthly - dm) / monthLeft : 0
    );
    if (pos === null || need < 0.1) {
      days.push({ day: d, ranges: [], size: 0 });
      continue;
    }
    const t = take(course, pos, need);
    days.push({ day: d, ranges: t.ranges, size: t.size });
    dw += t.size;
    dm += t.size;
    pos = t.next;
  }

  // Weeks of this month: what was done in each, and what is planned for it.
  const weeks: PlanWeek[] = [];
  for (let s = weekStart(month.start); s <= month.end; s = addDays(s, 7)) {
    const e = addDays(s, 6);
    const inWeek = (x: string) => x >= s && x <= e && x >= month.start && x <= month.end;
    const planned = days.filter((p) => inWeek(p.day));
    weeks.push({
      start: s < month.start ? month.start : s,
      done: done.filter((x) => inWeek(x.day) && x.day < day).reduce((a, x) => a + x.size, 0),
      planned: planned.reduce((a, p) => a + p.size, 0),
      ranges: planned.flatMap((p) => p.ranges),
    });
  }

  return {
    days: days.filter((p) => p.day <= addDays(wk, 6) || (pace.monthly != null && p.day <= month.end)),
    week: { done: doneWeek, target: pace.weekly },
    month: { ...month, done: doneMonth, target: pace.monthly, weeks },
  };
}

/** "الملك 1 - القلم 20، الناس كاملة" style label of a day's ranges. */
export function rangesSpan(ranges: Range[]): Range | null {
  if (ranges.length === 0) return null;
  return { from: ranges[0].from, to: ranges[ranges.length - 1].to };
}
