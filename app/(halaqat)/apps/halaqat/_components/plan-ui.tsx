"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setDayMark, type MarkTrack } from "../(app)/marks-actions";
import { addDays, formatShort, formatWeekday } from "../_lib/dates";
import { fmtPages, measure, type Plan, type PlanDay, type PlanWeek, type Range } from "../_lib/plan";
import { SURAHS, TOTAL_PAGES, ayahRangeLabel, fromIndex, pageFirst, pageLast, pageOf, toIndex } from "../_lib/quran";
import { Field, inputCls } from "./ui";
import { SurahPicker } from "./surah-picker";

export const rangesLabel = (ranges: Range[]) => ranges.map((r) => ayahRangeLabel(r.from, r.to)).join("، ");

/** One end of a range: a searchable surah and an ayah number. */
export function AyahPoint({
  label,
  surah,
  ayah,
  onSurah,
  onAyah,
  names,
}: {
  label: string;
  surah: number;
  ayah: string;
  onSurah: (id: number) => void;
  onAyah: (v: string) => void;
  names: { surah: string; ayah: string };
}) {
  const max = SURAHS[surah - 1]?.ayahs;
  return (
    <div className="grid grid-cols-[1fr_5.5rem] gap-2">
      <Field label={`${label} سورة`}>
        <SurahPicker name={names.surah} surahs={SURAHS} value={surah} detail={(s) => `${s.ayahs} آية`} onChange={onSurah} />
      </Field>
      <Field label="آية">
        <input
          name={names.ayah}
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          value={ayah}
          onChange={(e) => onAyah(e.target.value)}
          className={inputCls}
          dir="ltr"
        />
      </Field>
    </div>
  );
}

/** How a range is typed: by ayah (beginners) or by page (advanced students). */
export type RangeMode = "ayah" | "page";

/** The page / ayah choice at the top of a recording form. */
export function ModeToggle({ mode, onChange }: { mode: RangeMode; onChange: (m: RangeMode) => void }) {
  return (
    <div role="radiogroup" aria-label="التسجيل" className="inline-flex rounded-md border border-line bg-surface p-0.5 text-xs">
      {(
        [
          ["page", "صفحة"],
          ["ayah", "آية"],
        ] as const
      ).map(([m, label]) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={`h-7 rounded px-4 transition-colors ${mode === m ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A page range (1 - 604) as whole pages of ayahs, or null if not valid yet. */
export function pagesToRange(fromPage: string, toPage: string): Range | null {
  const a = Number(fromPage);
  const b = Number(toPage || fromPage);
  if (!fromPage || !Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > TOTAL_PAGES || b < a) return null;
  return { from: pageFirst(a), to: pageLast(b) };
}

/** "من صفحة / إلى صفحة" (إلى صفحة may stay empty for a single page). */
export function PageInputs({
  from,
  to,
  onFrom,
  onTo,
  names,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  names?: { from: string; to: string };
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:w-64">
      {(
        [
          ["من صفحة", from, onFrom, names?.from],
          ["إلى صفحة", to, onTo, names?.to],
        ] as const
      ).map(([label, value, set, name]) => (
        <Field key={label} label={label}>
          <input
            name={name}
            type="number"
            inputMode="numeric"
            min={1}
            max={TOTAL_PAGES}
            value={value}
            onChange={(e) => set(e.target.value)}
            className={inputCls}
            dir="ltr"
          />
        </Field>
      ))}
    </div>
  );
}

/**
 * A range from one surah to another (e.g. الملك to الناس), each end typed as an ayah or
 * as a page within that surah (البقرة page 1 = its first page). The surahs stay in both
 * modes; the page / ayah choice sits on the from-to fields. Submits
 * `${prefix}_from_surah`, `_from_ayah`, `_to_surah`, `_to_ayah` and `${prefix}_entry`.
 */
export function AyahRange({
  prefix,
  initial,
  initialMode = "ayah",
}: {
  prefix: string;
  initial?: Range | null;
  initialMode?: RangeMode;
}) {
  const [mode, setMode] = useState<RangeMode>(initialMode);
  const a = initial ? fromIndex(initial.from) : null;
  const b = initial ? fromIndex(initial.to) : null;
  const [fs, setFs] = useState(a?.surah ?? 0);
  const [ts, setTs] = useState(b?.surah ?? 0);
  const [fa, setFa] = useState(a ? String(a.ayah) : "");
  const [ta, setTa] = useState(b ? String(b.ayah) : "");
  const [fp, setFp] = useState(initial && a ? String(surahPage(a.surah, initial.from)) : "");
  const [tp, setTp] = useState(initial && b ? String(surahPage(b.surah, initial.to)) : "");

  // By page: each end's page counts within its surah, and stays inside it.
  const fromSurah = fs || ts;
  const toSurah = ts || fs;
  const byPage = (() => {
    if (mode !== "page" || !fromSurah || !toSurah) return null;
    const f = pageInSurah(fromSurah, Number(fp));
    const t = pageInSurah(toSurah, Number(tp || fp));
    return f && t && t.to >= f.from ? { from: f.from, to: t.to } : null;
  })();
  const byAyah = mode === "ayah" && fs && ts ? { from: toIndex(fs, Number(fa)), to: toIndex(ts, Number(ta)) } : null;
  const range = byPage ?? (byAyah?.from && byAyah.to && byAyah.to >= byAyah.from ? { from: byAyah.from, to: byAyah.to } : null);
  const pf = range ? fromIndex(range.from) : null;
  const pt = range ? fromIndex(range.to) : null;

  const ends = [
    { label: "من", surah: fs, setSurah: setFs, ayah: fa, setAyah: setFa, page: fp, setPage: setFp, first: true },
    { label: "إلى", surah: ts, setSurah: setTs, ayah: ta, setAyah: setTa, page: tp, setPage: setTp, first: false },
  ];

  return (
    <div className="space-y-2">
      <input type="hidden" name={`${prefix}_entry`} value={mode} />
      {pf && pt && (
        <>
          <input type="hidden" name={`${prefix}_from_surah`} value={pf.surah} />
          <input type="hidden" name={`${prefix}_from_ayah`} value={pf.ayah} />
          <input type="hidden" name={`${prefix}_to_surah`} value={pt.surah} />
          <input type="hidden" name={`${prefix}_to_ayah`} value={pt.ayah} />
        </>
      )}

      <div className="flex items-center justify-end gap-2">
        <span className="text-xs font-bold text-muted">من - إلى</span>
        <ModeToggle mode={mode} onChange={setMode} />
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {ends.map((end) => {
          const info = SURAHS[end.surah - 1];
          const pages = info ? surahPageCount(info.id) : undefined;
          return (
            <div key={end.label} className="grid grid-cols-[1fr_6.5rem] gap-2">
              <Field label={`${end.label} سورة`}>
                <SurahPicker
                  surahs={SURAHS}
                  value={end.surah}
                  detail={(s) => `${s.ayahs} آية`}
                  onChange={(id) => {
                    end.setSurah(id);
                    end.setAyah(end.first ? "1" : String(SURAHS[id - 1].ayahs));
                    end.setPage(end.first ? "1" : String(surahPageCount(id)));
                  }}
                />
              </Field>
              <Field label={`${end.label} ${mode === "page" ? "صفحة" : "آية"}`}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={mode === "page" ? pages : info?.ayahs}
                  value={mode === "page" ? end.page : end.ayah}
                  onChange={(e) => (mode === "page" ? end.setPage : end.setAyah)(e.target.value)}
                  className={`${inputCls} px-2 text-center`}
                />
              </Field>
            </div>
          );
        })}
      </div>

      {range && (
        <p className="text-xs text-muted">
          {ayahRangeLabel(range.from, range.to)} - {range.to - range.from + 1} آية، {fmtPages(measure(range.from, range.to))} تقريباً
        </p>
      )}
    </div>
  );
}

/** Pages a surah spans in the mushaf. */
function surahPageCount(surah: number) {
  const s = SURAHS[surah - 1];
  return pageOf(s.offset + s.ayahs) - pageOf(s.offset + 1) + 1;
}

/** Which page of its surah an ayah is on (1 = the surah's first page). */
function surahPage(surah: number, i: number) {
  return pageOf(i) - pageOf(SURAHS[surah - 1].offset + 1) + 1;
}

/** The ayahs of page `n` of a surah, kept inside the surah, or null if out of range. */
function pageInSurah(surah: number, n: number): Range | null {
  const s = SURAHS[surah - 1];
  if (!s || !Number.isInteger(n) || n < 1 || n > surahPageCount(surah)) return null;
  const p = pageOf(s.offset + 1) + n - 1;
  return { from: Math.max(pageFirst(p), s.offset + 1), to: Math.min(pageLast(p), s.offset + s.ayahs) };
}

const pct = (done: number, target: number) => (target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0);

function Progress({ label, done, target }: { label: string; done: number; target: number }) {
  if (target <= 0) return null;
  return (
    <div className="min-w-40 flex-1">
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-bold">{label}</span>
        <span className="tabular-nums text-muted">
          {fmtPages(done)} من {fmtPages(target)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct(done, target)}%` }} />
      </div>
    </div>
  );
}

/** "البقرة صفحة 3 آية 13": the page counts within the surah; the name is left out when it repeats. */
function point(i: number, prev?: number) {
  const { info, ayah } = fromIndex(i);
  const same = prev !== undefined && fromIndex(prev).surah === info.id;
  // Page numbers count within the surah, as when recording (البقرة صفحة 1 = its first page).
  const page = pageOf(i) - pageOf(info.offset + 1) + 1;
  return `${same ? "" : `${info.name} `}صفحة ${page} آية ${ayah}`;
}

/** Plan labels by page and ayah: "البقرة صفحة 2 آية 13 ← صفحة 9 آية 69". */
const pagedRange = (from: number, to: number) => (from === to ? point(from) : `${point(from)} ← ${point(to, from)}`);
/** A day or week as one span from where it starts to where it ends, even when it goes back to the start of the loop. */
const span = (ranges: Range[]) => (ranges.length ? pagedRange(ranges[0].from, ranges[ranges.length - 1].to) : "");

/** One plan shown in the tables, e.g. the fixed and the moving review side by side. */
/** One plan shown in the tables; with `mark`, each past day can be marked achieved or not. */
export type PlanTrack = {
  label?: string;
  plan: Plan;
  /** `readOnly`: shows the teacher's marks without buttons (the student's and guardian's page). */
  mark?: { studentId: number; track: MarkTrack; marks: Record<string, boolean>; readOnly?: boolean };
};

/** "أنجز" / "لم ينجز", chosen by the teacher; pressing the chosen one again clears it. */
function MarkButtons({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean | null) => void }) {
  const [shown, setShown] = useOptimistic(value);
  const [, start] = useTransition();
  const pick = (v: boolean) =>
    start(async () => {
      const next = shown === v ? null : v;
      setShown(next ?? undefined);
      onChange(next);
    });
  return (
    <span className="inline-flex shrink-0 gap-1">
      {(
        [
          [true, "أنجز", "bg-present text-white", "hover:text-present"],
          [false, "لم ينجز", "bg-absent text-white", "hover:text-absent"],
        ] as const
      ).map(([v, label, on, hover]) => (
        <button
          key={label}
          type="button"
          aria-pressed={shown === v}
          onClick={() => pick(v)}
          className={`h-6 rounded border px-1.5 text-[11px] transition-colors ${
            shown === v ? `${on} border-transparent` : `border-line bg-surface text-muted ${hover}`
          }`}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

function DayLine({
  label,
  day,
  mark,
}: {
  label?: string;
  day?: PlanDay;
  /** Past and today's days: the teacher's mark and how to change it. */
  mark?: { value: boolean | undefined; onChange?: (v: boolean | null) => void };
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 sm:px-2 sm:first:pr-0">
      {label && <span className="w-10 shrink-0 text-muted">{label}</span>}
      <span className="min-w-0 flex-1">{!day || day.status === "missed" ? "-" : span(day.ranges) || "-"}</span>
      {day && day.size > 0 && <span className="shrink-0 tabular-nums text-muted">{fmtPages(day.size)}</span>}
      {mark?.onChange && <MarkButtons value={mark.value} onChange={mark.onChange} />}
      {mark && !mark.onChange && mark.value !== undefined && (
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] text-white ${mark.value ? "bg-present" : "bg-absent"}`}>
          {mark.value ? "أنجز" : "لم ينجز"}
        </span>
      )}
    </div>
  );
}

function WeekLine({ label, week }: { label?: string; week?: PlanWeek }) {
  return (
    <div className="flex items-start gap-2">
      {label && <span className="w-10 shrink-0 text-muted">{label}</span>}
      <span className="flex-1">{week ? span(week.ranges) : ""}</span>
      <span className="shrink-0 tabular-nums text-muted">
        {!week || (week.done === 0 && week.planned === 0) ? (
          "-"
        ) : (
          <>
            {week.done > 0 && <span className="text-present">سُجّل {fmtPages(week.done)}</span>}
            {week.done > 0 && week.planned > 0 && " + "}
            {week.planned > 0 && fmtPages(week.planned)}
          </>
        )}
      </span>
    </div>
  );
}

/**
 * Plans built from the records: this week day by day and this (Hijri) month week by
 * week, with what was done and what is planned next. Several tracks (fixed and
 * moving review) show as labelled lines in the same rows.
 */
export function PlanTables({
  tracks,
  today,
  show = { week: true, month: true },
}: {
  tracks: PlanTrack[];
  today: string;
  /** Which of the weekly and monthly plans are turned on. */
  show?: { week: boolean; month: boolean };
}) {
  const [tab, setTab] = useState<"week" | "month">(show.week ? "week" : "month");
  const main = tracks[0].plan;
  const weekEnd = addDays(main.week.start, 7);
  const days = [...new Set(tracks.flatMap((t) => t.plan.days.map((d) => d.day)))]
    .filter((d) => d >= main.week.start && d < weekEnd)
    .sort();

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        مبنية تلقائياً من التسجيل، تكمل من حيث وقف:{" "}
        {tracks.map((t, i) => (
          <span key={i}>
            {i > 0 && "، "}
            {t.label && `${t.label} `}
            {t.plan.perDay
              ? "مقدار حسب اليوم"
              : `${t.plan.dailyAyahs ? `${t.plan.dailyAyahs} آية` : fmtPages(t.plan.daily)} كل يوم دراسة`}
          </span>
        ))}
      </p>
      {tracks.map((t, i) => (
        <div key={i} className="flex flex-wrap gap-3">
          {show.week && <Progress label={`${t.label ? `${t.label} - ` : ""}الأسبوع`} done={t.plan.week.done} target={t.plan.week.target} />}
          {show.month && (
            <Progress label={`${t.label ? `${t.label} - ` : ""}${t.plan.month.name}`} done={t.plan.month.done} target={t.plan.month.target} />
          )}
        </div>
      ))}

      <div className="flex gap-1 text-xs" role="tablist">
        {(
          [
            ["week", "خطة الأسبوع"],
            ["month", "خطة الشهر"],
          ] as const
        )
          .filter(([k]) => show[k])
          .map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`h-7 rounded-md px-2.5 ${tab === k ? "bg-primary-soft font-bold text-primary" : "text-muted hover:bg-canvas"}`}
            >
              {label}
            </button>
          ))}
      </div>

      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface text-xs">
        {tab === "week"
          ? days.map((d) => (
              <li key={d} className={`flex items-start gap-3 px-2.5 py-1.5 ${d === today ? "bg-primary-soft/40" : ""}`}>
                <span className="w-24 shrink-0">
                  {formatWeekday(d)} <span className="text-muted">{formatShort(d)}</span>
                </span>
                <div className={`grid min-w-0 flex-1 gap-x-4 gap-y-1 ${tracks.length > 1 ? "sm:grid-cols-2 sm:divide-x sm:divide-x-reverse sm:divide-line" : ""}`}>
                  {tracks.map((t, i) => (
                    <DayLine
                      key={i}
                      label={t.label}
                      day={t.plan.days.find((x) => x.day === d)}
                      mark={
                        t.mark && d <= today
                          ? {
                              value: t.mark.marks[d],
                              onChange: t.mark.readOnly ? undefined : (v) => setDayMark(t.mark!.studentId, d, t.mark!.track, v),
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </li>
            ))
          : main.month.weeks.map((w, n) => (
              <li key={w.start} className="flex items-start gap-3 px-2.5 py-1.5">
                <span className="w-24 shrink-0">
                  الأسبوع {n + 1} <span className="text-muted">{formatShort(w.start)}</span>
                </span>
                <div className={`grid min-w-0 flex-1 gap-x-4 gap-y-1 ${tracks.length > 1 ? "sm:grid-cols-2 sm:divide-x sm:divide-x-reverse sm:divide-line" : ""}`}>
                  {tracks.map((t, i) => (
                    <WeekLine key={i} label={t.label} week={t.plan.month.weeks.find((x) => x.start === w.start)} />
                  ))}
                </div>
              </li>
            ))}
      </ul>
    </div>
  );
}

const WEEKDAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** What a manual plan's daily amount fields start with. */
export type DailyPlanValue = {
  ayahs: number | null;
  daily: number;
  days: number[];
  perDay: (number | null)[] | null;
  /** "By day" portions, Sunday first. */
  dayRanges?: (DayRangeValue | null)[] | null;
};
export type DayRangeValue = { from: number; to: number; entry: RangeMode };

/**
 * "By day": the same from - to fields as a recording for every weekday, each with its
 * own page / ayah choice. A day left empty has no study.
 */
export function DayRangeFields({ initial, hint }: { initial?: (DayRangeValue | null)[] | null; hint: string }) {
  // One day open at a time; the other days stay in the form (hidden) so all are saved.
  const [open, setOpen] = useState(() => Math.max(0, initial?.findIndex((r) => r) ?? 0));
  // Days with a portion filled in, marked on their button.
  const [filled, setFilled] = useState<boolean[]>(() => WEEKDAY_NAMES.map((_, d) => !!initial?.[d]));
  const check = (d: number, el: HTMLElement) =>
    setTimeout(() => {
      const has = [...el.querySelectorAll("input")].some((i) => !i.name.endsWith("_entry") && i.type !== "button" && i.value.trim() !== "");
      setFilled((f) => (f[d] === has ? f : f.map((v, i) => (i === d ? has : v))));
    });

  return (
    <div className="space-y-2">
      <span className="block text-xs text-muted">{hint}</span>
      <div role="tablist" aria-label="أيام الأسبوع" className="flex flex-wrap gap-1">
        {WEEKDAY_NAMES.map((label, d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={open === d}
            onClick={() => setOpen(d)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs transition-colors ${
              open === d ? "border-transparent bg-primary text-white" : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            {label}
            {filled[d] && (
              <span aria-label="فيه خطة" className={`size-1.5 rounded-full ${open === d ? "bg-white" : "bg-present"}`} />
            )}
          </button>
        ))}
      </div>
      {WEEKDAY_NAMES.map((label, d) => {
        const r = initial?.[d] ?? null;
        return (
          <fieldset
            key={d}
            hidden={open !== d}
            onInput={(e) => check(d, e.currentTarget)}
            onClick={(e) => check(d, e.currentTarget)}
            className="space-y-1 rounded-md border border-line p-2"
          >
            <legend className="px-1 text-xs font-bold">خطة {label}</legend>
            <AyahRange prefix={`day${d}`} initial={r} initialMode={r?.entry ?? "ayah"} />
          </fieldset>
        );
      })}
    </div>
  );
}

/**
 * The daily amount of a manual plan: unit (page / ayah), then either one amount on
 * chosen weekdays ("على مدار الأسبوع") or an amount per weekday ("حسب اليوم").
 * Submits unit, schedule, amount, days, amount_0 .. amount_6.
 */
export function DailyAmountFields({
  initial,
  amountLabel = "المقدار اليومي",
  noAmount = false,
}: {
  initial?: DailyPlanValue | null;
  amountLabel?: string;
  /** No daily amount field "on the whole week" (the portion is split over the days). */
  noAmount?: boolean;
}) {
  const [unit, setUnit] = useState<RangeMode>(initial?.ayahs ? "ayah" : "page");
  const [schedule, setSchedule] = useState<"week" | "day">(initial?.perDay || initial?.dayRanges ? "day" : "week");
  const [days, setDays] = useState<number[]>(initial?.days ?? [0, 1, 2, 3, 4]);
  const unitWord = unit === "page" ? "صفحات" : "آيات";
  const numberProps = {
    type: "number",
    inputMode: "decimal" as const,
    min: unit === "page" ? 0.5 : 1,
    step: unit === "page" ? 0.5 : 1,
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name="unit" value={unit} />
      <input type="hidden" name="schedule" value={schedule} />
      <div className="flex flex-wrap items-center gap-3">
        {schedule === "week" && (
          <>
            <span className="text-xs font-bold text-muted">المقدار بـ</span>
            <ModeToggle mode={unit} onChange={setUnit} />
          </>
        )}
        <span className="text-xs font-bold text-muted">التوزيع</span>
        <div role="radiogroup" aria-label="التوزيع" className="inline-flex rounded-md border border-line bg-surface p-0.5 text-xs">
          {(
            [
              ["week", "على مدار الأسبوع"],
              ["day", "حسب اليوم"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={schedule === k}
              onClick={() => setSchedule(k)}
              className={`h-7 rounded px-3 transition-colors ${schedule === k ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {schedule === "day" ? (
        <DayRangeFields initial={initial?.dayRanges} hint="مقطع كل يوم من - إلى، بالصفحة أو بالآية. اترك اليوم فارغاً إن لم يكن فيه شيء." />
      ) : (
        <div className="space-y-2">
          {!noAmount && (
            <Field label={`${amountLabel} (${unitWord})`}>
              <input
                name="amount"
                {...numberProps}
                defaultValue={initial && !initial.perDay ? (initial.ayahs ?? initial.daily) : ""}
                className={`${inputCls} w-28 px-2 text-center`}
              />
            </Field>
          )}
          <span className="block text-xs font-bold text-muted">الأيام</span>
          <div className="flex flex-wrap gap-1">
            {WEEKDAY_NAMES.map((label, d) => {
              const on = days.includes(d);
              return (
                <label
                  key={d}
                  className={`inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-xs transition-colors ${
                    on ? "border-transparent bg-primary text-white" : "border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="days"
                    value={d}
                    checked={on}
                    onChange={() => setDays((x) => (on ? x.filter((y) => y !== d) : [...x, d]))}
                    className="sr-only"
                  />
                  {label}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
