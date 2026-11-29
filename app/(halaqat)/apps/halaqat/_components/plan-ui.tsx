"use client";

import { useState } from "react";
import { addDays, formatShort, formatWeekday } from "../_lib/dates";
import { fmtPages, formatHijriMonth, measure, type Plan, type Range } from "../_lib/plan";
import { SURAHS, TOTAL_PAGES, ayahRangeLabel, fromIndex, juzFirst, juzLast, pageFirst, pageLast, pageOf, toIndex } from "../_lib/quran";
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

const JUZ = Array.from({ length: 30 }, (_, i) => i + 1);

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
 * A range typed either by page or by ayah ("من سورة/آية - إلى سورة/آية"), with the
 * choice on top. With `juz`, two quick selects fill it with whole juz. Submits
 * `${prefix}_from_surah`, `_from_ayah`, `_to_surah`, `_to_ayah` and `${prefix}_entry`.
 */
export function AyahRange({
  prefix,
  initial,
  juz,
  initialMode = "ayah",
}: {
  prefix: string;
  initial?: Range | null;
  juz?: boolean;
  initialMode?: RangeMode;
}) {
  const [mode, setMode] = useState<RangeMode>(initialMode);
  const a = initial ? fromIndex(initial.from) : null;
  const b = initial ? fromIndex(initial.to) : null;
  const [fs, setFs] = useState(a?.surah ?? 0);
  const [fa, setFa] = useState(a ? String(a.ayah) : "");
  const [ts, setTs] = useState(b?.surah ?? 0);
  const [ta, setTa] = useState(b ? String(b.ayah) : "");
  const [fp, setFp] = useState(initial ? String(pageOf(initial.from)) : "");
  const [tp, setTp] = useState(initial ? String(pageOf(initial.to)) : "");

  const from = fs ? toIndex(fs, Number(fa)) : null;
  const to = ts ? toIndex(ts, Number(ta)) : null;
  const byPage = mode === "page" ? pagesToRange(fp, tp) : null;
  const pf = byPage ? fromIndex(byPage.from) : null;
  const pt = byPage ? fromIndex(byPage.to) : null;
  const shown = mode === "page" ? byPage : from && to && to >= from ? { from, to } : null;

  const pickJuz = (n: number, end: "from" | "to") => {
    const i = end === "from" ? juzFirst(n) : juzLast(n);
    const p = fromIndex(i);
    if (end === "from") {
      setFs(p.surah);
      setFa(String(p.ayah));
      setFp(String(pageOf(i)));
    } else {
      setTs(p.surah);
      setTa(String(p.ayah));
      setTp(String(pageOf(i)));
    }
  };

  return (
    <div className="space-y-2">
      <input type="hidden" name={`${prefix}_entry`} value={mode} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <ModeToggle mode={mode} onChange={setMode} />
        {juz && (
          <>
            <span>اختيار سريع بالأجزاء:</span>
            {(
              [
                ["from", "من الجزء"],
                ["to", "إلى الجزء"],
              ] as const
            ).map(([end, label]) => (
              <select
                key={end}
                aria-label={label}
                defaultValue=""
                onChange={(e) => e.target.value && pickJuz(Number(e.target.value), end)}
                className="h-8 w-24 rounded-md border border-line bg-surface px-2 text-xs outline-none focus:border-primary"
              >
                <option value="">{label}</option>
                {JUZ.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            ))}
          </>
        )}
      </div>

      {mode === "page" ? (
        <>
          <PageInputs from={fp} to={tp} onFrom={setFp} onTo={setTp} />
          {pf && pt && (
            <>
              <input type="hidden" name={`${prefix}_from_surah`} value={pf.surah} />
              <input type="hidden" name={`${prefix}_from_ayah`} value={pf.ayah} />
              <input type="hidden" name={`${prefix}_to_surah`} value={pt.surah} />
              <input type="hidden" name={`${prefix}_to_ayah`} value={pt.ayah} />
            </>
          )}
        </>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <AyahPoint
            label="من"
            surah={fs}
            ayah={fa}
            names={{ surah: `${prefix}_from_surah`, ayah: `${prefix}_from_ayah` }}
            onSurah={(id) => {
              setFs(id);
              setFa("1");
            }}
            onAyah={setFa}
          />
          <AyahPoint
            label="إلى"
            surah={ts}
            ayah={ta}
            names={{ surah: `${prefix}_to_surah`, ayah: `${prefix}_to_ayah` }}
            onSurah={(id) => {
              setTs(id);
              setTa(String(SURAHS[id - 1].ayahs));
            }}
            onAyah={setTa}
          />
        </div>
      )}
      {shown && (
        <p className="text-xs text-muted">
          {ayahRangeLabel(shown.from, shown.to)} - {shown.to - shown.from + 1} آية، {fmtPages(measure(shown.from, shown.to))} تقريباً
        </p>
      )}
    </div>
  );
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

/** "البقرة ص 3 آية 13": the surah name is left out when it repeats the previous point. */
function point(i: number, prev?: number) {
  const { info, ayah } = fromIndex(i);
  const same = prev !== undefined && fromIndex(prev).surah === info.id;
  // Page numbers count within the surah, as when recording (البقرة ص 1 = its first page).
  const page = pageOf(i) - pageOf(info.offset + 1) + 1;
  return `${same ? "" : `${info.name} `}ص ${page} آية ${ayah}`;
}

/** Plan labels by page (within the surah) and ayah: "البقرة ص 2 آية 13 ← ص 9 آية 69". */
const pagedRange = (from: number, to: number) => (from === to ? point(from) : `${point(from)} ← ${point(to, from)}`);
const pagedRanges = (ranges: Range[]) => ranges.map((r) => pagedRange(r.from, r.to)).join("، ");
const span = (ranges: Range[]) => (ranges.length ? pagedRange(ranges[0].from, ranges[ranges.length - 1].to) : "");

/**
 * The plan built from the records: this week day by day and this (Hijri) month
 * week by week, with what was done and what is planned next.
 */
export function PlanTables({
  plan,
  today,
  show = { week: true, month: true },
}: {
  plan: Plan;
  today: string;
  /** Which of the weekly and monthly plans are turned on. */
  show?: { week: boolean; month: boolean };
}) {
  const [tab, setTab] = useState<"week" | "month">(show.week ? "week" : "month");
  const weekEnd = addDays(plan.week.start, 7);
  const week = plan.days.filter((d) => d.day >= plan.week.start && d.day < weekEnd);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        مبنية تلقائياً من التسجيل: {fmtPages(plan.daily)} كل يوم دراسة، تكمل من حيث وقف.
      </p>
      <div className="flex flex-wrap gap-3">
        {show.week && <Progress label="الأسبوع" done={plan.week.done} target={plan.week.target} />}
        {show.month && <Progress label={formatHijriMonth(today)} done={plan.month.done} target={plan.month.target} />}
      </div>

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
          ? week.map((d) => (
              <li key={d.day} className={`flex items-center gap-3 px-2.5 py-1.5 ${d.day === today ? "bg-primary-soft/40" : ""}`}>
                <span className="w-24 shrink-0">
                  {formatWeekday(d.day)} <span className="text-muted">{formatShort(d.day)}</span>
                </span>
                <span className={`flex-1 ${d.status === "done" ? "text-present" : ""}`}>
                  {d.status === "missed" ? <span className="text-absent">لم يُسجّل</span> : pagedRanges(d.ranges) || "-"}
                </span>
                {d.size > 0 && (
                  <span className={`tabular-nums ${d.status === "done" ? "text-present" : "text-muted"}`}>
                    {d.status === "done" && "تم "}
                    {fmtPages(d.size)}
                  </span>
                )}
              </li>
            ))
          : plan.month.weeks.map((w, i) => (
              <li key={w.start} className="flex items-center gap-3 px-2.5 py-1.5">
                <span className="w-24 shrink-0">
                  الأسبوع {i + 1} <span className="text-muted">{formatShort(w.start)}</span>
                </span>
                <span className="flex-1">{span(w.ranges)}</span>
                <span className="tabular-nums text-muted">
                  {w.done > 0 && <span className="text-present">تم {fmtPages(w.done)}</span>}
                  {w.done > 0 && w.planned > 0 && " + "}
                  {w.planned > 0 && fmtPages(w.planned)}
                  {w.done === 0 && w.planned === 0 && "-"}
                </span>
              </li>
            ))}
      </ul>
    </div>
  );
}

