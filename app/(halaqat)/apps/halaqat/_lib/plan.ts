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

/** The ayah before `i` on a course, or null at its very start. */
export function prevOnCourse(course: Course, i: number): number | null {
  if (course.kind === "cycle") return i - 1 < course.from || i > course.to ? course.to : i - 1;
  if (course.kind === "forward") return i - 1 < 1 ? null : i - 1;
  const { info } = fromIndex(i);
  if (i > info.offset + 1) return i - 1;
  return info.id === 114 ? null : SURAHS[info.id].offset + SURAHS[info.id].ayahs;
}

export type Range = { from: number; to: number };

/** Walk back along a course from `end` (included) for about `pages` pages, or exactly `ayahs` ayahs. */
function takeBack(course: Course, end: number, amount: { pages?: number; ayahs?: number }) {
  const seq: number[] = [];
  let size = 0;
  let cur: number | null = end;
  const limit = course.kind === "cycle" ? course.to - course.from + 1 : TOTAL_AYAHS;
  while (cur !== null && seq.length < limit) {
    seq.unshift(cur);
    size += measure(cur, cur);
    if (amount.ayahs ? seq.length >= amount.ayahs : size >= (amount.pages ?? 1) - 0.02) break;
    cur = prevOnCourse(course, cur);
  }
  // Back to the start of the surah when it is close, rather than leaving its first ayahs out.
  if (!amount.ayahs && seq.length) {
    const { info } = fromIndex(seq[0]);
    const surahStart = info.offset + 1;
    const floor = course.kind === "cycle" ? Math.max(surahStart, course.from) : surahStart;
    if (seq[0] > floor && measure(floor, seq[0] - 1) <= Math.max(0.35 * (amount.pages ?? 1), 0.15)) {
      for (let i = seq[0] - 1; i >= floor; i--) seq.unshift(i);
      size = measure(seq[0], seq[seq.length - 1]);
    }
  }
  const ranges: Range[] = [];
  for (const i of seq) {
    const r = ranges[ranges.length - 1];
    if (r && i === r.to + 1) r.to = i;
    else ranges.push({ from: i, to: i });
  }
  return { ranges, size, first: seq[0] ?? end };
}

/**
 * Take about `pages` pages along a course from `start`: the ranges, their size, and
 * where to go on. The cut is moved to a natural place when one is close: on to the end
 * of the surah or page, or back to the end of the previous surah rather than leaving
 * just the first ayahs of a new one.
 */
/** Take exactly `n` ayahs along a course from `start`. */
export function takeAyahs(course: Course, start: number, n: number) {
  const ranges: Range[] = [];
  let cur: number | null = start;
  for (let k = 0; cur !== null && k < n; k++) {
    const r = ranges[ranges.length - 1];
    if (r && cur === r.to + 1) r.to = cur;
    else ranges.push({ from: cur, to: cur });
    cur = nextOnCourse(course, cur);
  }
  return { ranges, size: ranges.reduce((a, r) => a + measure(r.from, r.to), 0), next: cur };
}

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
  // A whole loop (e.g. the fixed review) is taken as it is, without moving the cut.
  const whole = seq.length >= limit;
  let moved = whole;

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

/** "4.5 ص" */
export const fmtPages = (pages: number) => `${Math.round(pages * 2) / 2} ص`;

/* ---------- the plan, built from what was recorded ---------- */

/** A recorded range on a day (global ayah indexes). */
export type Rec = { day: string; from: number; to: number };

export type PlanDay = { day: string; ranges: Range[]; size: number; status: "done" | "missed" | "planned" };
export type PlanWeek = { start: string; done: number; planned: number; ranges: Range[] };

export type Plan = {
  daily: number; // pages per study day, from the latest recorded day
  /** Set when a manual plan counts its daily amount in ayahs. */
  dailyAyahs?: number;
  /** A manual plan with a different amount on each weekday. */
  perDay?: boolean;
  days: PlanDay[]; // this week and this month, day by day
  week: { start: string; done: number; target: number };
  month: { name: string; start: string; end: string; done: number; target: number; weeks: PlanWeek[] };
};

/**
 * The school month of a week: the school weeks (Sunday to Thursday) whose Sunday falls
 * in the same Hijri month, usually 4. Runs from its first Sunday to its last Thursday.
 */
function schoolMonth(sunday: string) {
  const m = hijriMonth(sunday);
  const sundays: string[] = [];
  for (let s = weekStart(addDays(m.start, 6)); s <= m.end; s = addDays(s, 7)) sundays.push(s);
  return { name: formatHijriMonth(sunday), sundays, start: sundays[0], end: addDays(sundays[sundays.length - 1], 4) };
}

function groupByDay(recs: Rec[]) {
  const by = new Map<string, { ranges: Range[]; size: number }>();
  for (const r of recs) {
    const g = by.get(r.day) ?? { ranges: [], size: 0 };
    g.ranges.push({ from: r.from, to: r.to });
    g.size += measure(r.from, r.to);
    by.set(r.day, g);
  }
  return by;
}

/**
 * The plan for the week and the (Hijri) month around `day`, built only from records:
 * the amount of the latest recorded day is kept every study day, continuing along
 * `course` from `start`. Past days show what was recorded.
 * `recs` are this student's records up to and including `day`, oldest first.
 */
/**
 * The student's current run: the latest records that follow on from each other along
 * the course. A jump elsewhere (e.g. البقرة 5, then النور 11) starts a new run, and
 * records before it are not part of the plan.
 */
export function currentRun(course: Course | null, recs: Rec[]) {
  if (!course || recs.length < 2) return recs;
  const follows = (prev: Rec, next: Rec) =>
    // straight on, overlapping / repeating part of it, or anywhere in the same surah
    next.from === nextOnCourse(course, prev.to) ||
    (next.from >= prev.from && next.from <= prev.to + 1) ||
    fromIndex(next.from).surah === fromIndex(prev.to).surah;
  let i = recs.length - 1;
  while (i > 0 && follows(recs[i - 1], recs[i])) i--;
  return recs.slice(i);
}

export function planFromRecords(
  course: Course | null,
  start: number | null,
  day: string,
  recs: Rec[],
  /** A manual plan: its daily amount, and the day it was set (days before it are not "missed"). */
  manual?: {
    daily: number;
    since: string;
    ayahs?: number | null;
    days?: number[];
    /** "By day": an amount per weekday (0 = Sunday), in pages or (with `ayahs`) ayahs. */
    perDay?: (number | null)[] | null;
    /** "By day" with a set portion per weekday (0 = Sunday); null = no study that day. */
    dayRanges?: (Range | null)[] | null;
  }
): Plan | null {
  recs = currentRun(course, recs);
  if (recs.length === 0 && !manual) return null;
  const lastDay = recs[recs.length - 1]?.day;
  const daily = manual?.daily ?? recs.filter((r) => r.day === lastDay).reduce((s, r) => s + measure(r.from, r.to), 0);
  const startedOn = [recs[0]?.day, manual?.since].filter(Boolean).sort()[0] as string;
  // A manual plan may use its own weekdays; otherwise Sunday to Thursday.
  const perDay = manual?.perDay;
  const dayRanges = manual?.dayRanges;
  const study = (d: string) =>
    dayRanges ? !!dayRanges[weekday(d)] : perDay ? (perDay[weekday(d)] ?? 0) > 0 : manual?.days ? manual.days.includes(weekday(d)) : isStudyDay(d);
  /** This day's amount: per weekday, or the same every day. */
  const amountOn = (d: string) => (perDay ? Number(perDay[weekday(d)] ?? 0) : manual?.ayahs ?? daily);

  // School weeks run Sunday to Thursday and belong to the Hijri month their Sunday is
  // in, even when they run into the next month.
  const wk = weekStart(day);
  const month = schoolMonth(wk);
  const first = month.start;
  const last = addDays(wk, 6) > month.end ? addDays(wk, 6) : month.end;
  const by = groupByDay(recs.filter((r) => r.day >= first));

  const days: PlanDay[] = [];
  let pos = start;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const g = by.get(d);
    if (d < day || (d === day && g)) {
      if (g) days.push({ day: d, ...g, status: "done" });
      else if (study(d) && d > startedOn) days.push({ day: d, ranges: [], size: 0, status: "missed" });
    } else if (dayRanges) {
      const r = dayRanges[weekday(d)];
      if (r) days.push({ day: d, ranges: [r], size: measure(r.from, r.to), status: "planned" });
    } else if (study(d)) {
      const t =
        course && pos !== null
          ? manual?.ayahs
            ? takeAyahs(course, pos, Math.round(amountOn(d)))
            : take(course, pos, perDay ? amountOn(d) : daily)
          : null;
      days.push({ day: d, ranges: t?.ranges ?? [], size: t?.size ?? 0, status: "planned" });
      pos = t?.next ?? null;
    }
  }

  // Study days of this week before the run began show the portions leading up to it,
  // at the same amount, so the week reads on (Sunday page 1, Monday page 2, ...).
  const runStart = recs[0]?.day ?? day;
  const firstFrom = recs[0]?.from ?? start;
  if (dayRanges) {
    for (let d = wk; d < runStart; d = addDays(d, 1)) {
      const r = dayRanges[weekday(d)];
      if (r && !days.some((p) => p.day === d)) days.push({ day: d, ranges: [r], size: measure(r.from, r.to), status: "planned" });
    }
    days.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  } else if (course && firstFrom != null) {
    let pos: number | null = prevOnCourse(course, firstFrom);
    for (let d = addDays(runStart, -1); d >= wk && pos !== null; d = addDays(d, -1)) {
      if (!study(d) || days.some((p) => p.day === d)) continue;
      const amt = amountOn(d);
      if (amt <= 0) continue;
      const t = takeBack(course, pos, manual?.ayahs ? { ayahs: Math.round(amt) } : { pages: amt });
      days.push({ day: d, ranges: t.ranges, size: t.size, status: "planned" });
      pos = prevOnCourse(course, t.first);
    }
    days.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  }

  const sum = (list: PlanDay[], status: PlanDay["status"]) =>
    list.filter((p) => p.status === status).reduce((a, p) => a + p.size, 0);
  const inWeek = days.filter((p) => p.day >= wk && p.day <= addDays(wk, 6));
  const inMonth = days.filter((p) => p.day >= month.start && p.day <= month.end);

  const weeks: PlanWeek[] = [];
  for (const s of month.sundays) {
    const e = addDays(s, 4);
    const list = inMonth.filter((p) => p.day >= s && p.day <= e);
    weeks.push({
      start: s,
      done: sum(list, "done"),
      planned: sum(list, "planned"),
      ranges: list.filter((p) => p.status === "planned").flatMap((p) => p.ranges),
    });
  }

  return {
    daily,
    dailyAyahs: manual?.ayahs ?? undefined,
    perDay: !!perDay || !!dayRanges,
    days,
    week: { start: wk, done: sum(inWeek, "done"), target: sum(inWeek, "done") + sum(inWeek, "planned") },
    month: {
      name: month.name,
      start: month.start,
      end: month.end,
      done: sum(inMonth, "done"),
      target: sum(inMonth, "done") + sum(inMonth, "planned"),
      weeks,
    },
  };
}

/**
 * Memorization direction from the records: moving to an earlier surah means
 * backward (from الناس towards الفاتحة). With nothing to go by, juz عمّ is
 * taken as backward and the rest forward.
 */
export function hifzDirection(recs: Rec[]): "forward" | "backward" {
  for (let i = recs.length - 1; i > 0; i--) {
    const a = fromIndex(recs[i - 1].from).surah;
    const b = fromIndex(recs[i].from).surah;
    if (a !== b) return b < a ? "backward" : "forward";
  }
  return recs.length && fromIndex(recs[recs.length - 1].from).surah >= 78 ? "backward" : "forward";
}
