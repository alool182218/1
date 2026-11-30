"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Pencil, Plus, X } from "lucide-react";
import { GRADE, rangeLabel, type Recitation, type RecitationKind, type Surah } from "../../_lib/hifz";
import { ErrorNote, Field, btn, inputCls } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import { SurahPicker } from "../../_components/surah-picker";
import { fmtPages, type Plan, type Range } from "../../_lib/plan";
import { ayahRangeLabel, fromIndex, pageFirst, pageLast, pageOf, toIndex } from "../../_lib/quran";
import type { FormState } from "../../_lib/types";
import { ModeToggle, PlanTables, pagesToRange, rangesLabel, type RangeMode } from "../../_components/plan-ui";
import { addRecitation, deleteHifzPlan, deleteRecitation, saveHifzPlan, updateRecitation } from "./actions";

type Row = { id: number; name: string };
/** Where a student's last recitation of this kind ended. */
export type LastPosition = { surah: number; to_ayah: number };
/** Built from the records: the latest day's amount, every study day, from where it stopped. */
export type HifzStudentPlan = {
  schedule: Plan;
  direction: "forward" | "backward";
  /** Set when the teacher made a manual plan for this student. */
  manual: {
    direction: "forward" | "backward";
    start: number;
    daily: number;
    ayahs: number | null;
    days: number[];
    perDay: (number | null)[] | null;
  } | null;
};
type Prefill = { surah: number; from: string; to: string };

/** Split ranges at surah boundaries (a recitation is recorded per surah). */
function bySurah(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of ranges) {
    for (let a = r.from; a <= r.to; ) {
      const { info } = fromIndex(a);
      const end = Math.min(r.to, info.offset + info.ayahs);
      out.push({ from: a, to: end });
      a = end + 1;
    }
  }
  return out;
}

/** Today's planned piece not yet recorded, to fill the form with. */
function plannedPrefill(sp: HifzStudentPlan | undefined, day: string, mine: Recitation[]): Prefill | null {
  const first = sp?.schedule.days.find((d) => d.day === day && d.status === "planned");
  if (!first) return null;
  const done = mine.flatMap((r) => {
    const a = toIndex(r.surah, r.from_ayah);
    const b = toIndex(r.surah, r.to_ayah);
    return a && b ? [{ from: a, to: b }] : [];
  });
  const piece = bySurah(first.ranges).find((p) => !done.some((d) => d.from <= p.to && d.to >= p.to));
  if (!piece) return null;
  const a = fromIndex(piece.from);
  return { surah: a.surah, from: String(a.ayah), to: String(fromIndex(piece.to).ayah) };
}

export function RecitationBoard({
  kind,
  halaqaId,
  day,
  students,
  surahs,
  records,
  last,
  plans = {},
  modes = {},
  canDelete = true,
  canEdit = true,
  planView = { week: true, month: true },
  planOn = false,
  marks = {},
}: {
  kind: RecitationKind;
  halaqaId: number;
  day: string;
  students: Row[];
  surahs: Surah[];
  records: Recitation[];
  last: Record<number, LastPosition>;
  plans?: Record<number, HifzStudentPlan>;
  /** How each student's last recording was typed; the form opens that way. */
  modes?: Record<number, RangeMode>;
  canDelete?: boolean;
  canEdit?: boolean;
  /** Which plan views are turned on; with neither, only today's portion shows. */
  planView?: { week: boolean; month: boolean };
  /** The plan feature is on: every student gets the plan button (to set a manual plan too). */
  planOn?: boolean;
  /** The teacher's achieved / not achieved marks: student → day → achieved. */
  marks?: Record<number, Record<string, boolean>>;
}) {
  const [open, setOpen] = useState<{ id: number; mode: "record" | "plan" | "edit"; rec?: number } | null>(null);
  const byId = new Map(surahs.map((s) => [s.id, s]));
  const done = new Set(records.map((r) => r.student_id));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-present/10 px-2 text-present">
          سمّع اليوم <b className="tabular-nums">{done.size}</b>
        </span>
        <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-line/50 px-2 text-muted">
          لم يسمّع <b className="tabular-nums">{students.length - done.size}</b>
        </span>
      </div>

      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {students.map((st, i) => {
          const mine = records.filter((r) => r.student_id === st.id);
          const pos = last[st.id];
          const isOpen = open?.id === st.id ? open.mode : null;
          const editing = isOpen === "edit" ? mine.find((r) => r.id === open?.rec) : undefined;
          const sp = plans[st.id];
          const today = sp?.schedule.days.find((d) => d.day === day && d.status === "planned") ?? null;
          return (
            <li key={st.id} className="px-3 py-2.5">
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{st.name}</p>
                  <p className="truncate text-xs text-muted">
                    {pos
                      ? `${kind === "hifz" ? "آخر حفظ" : "آخر مراجعة"}: ${positionLabel(byId.get(pos.surah), pos.to_ayah)}`
                      : kind === "hifz"
                        ? "لا يوجد حفظ مسجّل"
                        : "لا توجد مراجعة مسجّلة"}
                  </p>
                  {sp && (
                    <p className="text-xs">
                      <span className="text-muted">ورد اليوم: </span>
                      {today && today.ranges.length ? (
                        <>
                          {rangesLabel(today.ranges)} <span className="text-muted">({fmtPages(today.size)})</span>
                        </>
                      ) : (
                        <span className="text-muted">{mine.length ? "سُجّل اليوم" : "لا شيء"}</span>
                      )}
                    </p>
                  )}
                </div>
                {!isOpen && (
                  <div className="flex shrink-0 gap-1.5">
                    {planOn && (planView.week || planView.month) && (
                      <button
                        type="button"
                        onClick={() => setOpen({ id: st.id, mode: "plan" })}
                        className={btn.ghost}
                        aria-label="الخطة"
                        title="الخطة"
                      >
                        <CalendarRange size={15} strokeWidth={1.75} aria-hidden />
                        <span className="hidden sm:inline">الخطة</span>
                      </button>
                    )}
                    <button type="button" onClick={() => setOpen({ id: st.id, mode: "record" })} className={btn.secondary}>
                      <Plus size={15} strokeWidth={1.75} aria-hidden />
                      تسجيل
                    </button>
                  </div>
                )}
              </div>

              {mine.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5 pr-9">
                  {mine.map((r) => {
                    const g = r.grade ? GRADE[r.grade] : null;
                    return (
                      <li
                        key={r.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line py-0.5 pl-0.5 pr-2 text-xs"
                        title={r.note ?? undefined}
                      >
                        <span>{rangeLabel(byId.get(r.surah), r.from_ayah, r.to_ayah)}</span>
                        {g && <span className={`rounded px-1.5 py-0.5 ${g.soft}`}>{g.label}</span>}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setOpen({ id: st.id, mode: "edit", rec: r.id })}
                            aria-label="تعديل"
                            title="تعديل"
                            className="flex size-5 items-center justify-center rounded text-muted hover:bg-primary-soft hover:text-primary"
                          >
                            <Pencil size={11} strokeWidth={2} />
                          </button>
                        )}
                        {canDelete && (
                          <form action={deleteRecitation.bind(null, r.id)}>
                            <ConfirmSubmit
                              message="حذف هذا التسجيل؟"
                              aria-label="حذف"
                              className="flex size-5 items-center justify-center rounded text-muted hover:bg-absent/10 hover:text-absent"
                            >
                              <X size={12} strokeWidth={2} />
                            </ConfirmSubmit>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {editing && (
                <RecitationForm
                  key={editing.id}
                  action={updateRecitation.bind(null, editing.id)}
                  surahs={surahs}
                  start={{ surah: editing.surah, from: String(editing.from_ayah), to: String(editing.to_ayah) }}
                  initialMode={editing.entry}
                  initialNote={editing.note ?? ""}
                  submitLabel="حفظ التعديل"
                  onClose={() => setOpen(null)}
                />
              )}
              {isOpen === "record" && (
                <RecitationForm
                  action={addRecitation.bind(null, kind, halaqaId, day, st.id)}
                  surahs={surahs}
                  start={plannedPrefill(sp, day, mine) ?? suggest(surahs, pos)}
                  initialMode={modes[st.id] ?? "ayah"}
                  onClose={() => setOpen(null)}
                />
              )}
              {isOpen === "plan" && (
                <HifzPlanPanel
                  marks={marks[st.id] ?? {}}
                  studentId={st.id}
                  sp={sp}
                  surahs={surahs}
                  day={day}
                  show={planView}
                  onClose={() => setOpen(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function positionLabel(surah: Surah | undefined, toAyah: number) {
  if (!surah) return `آية ${toAyah}`;
  return toAyah >= surah.ayahs ? `أتمّ سورة ${surah.name}` : `${surah.name} حتى آية ${toAyah}`;
}

/** Suggest continuing right after the last memorized ayah, in the same surah. */
function suggest(surahs: Surah[], last?: LastPosition): Prefill {
  if (!last) return { surah: 0, from: "", to: "" };
  const s = surahs.find((x) => x.id === last.surah);
  if (!s || last.to_ayah >= s.ayahs) return { surah: 0, from: "", to: "" };
  return { surah: s.id, from: String(last.to_ayah + 1), to: "" };
}

function RecitationForm({
  action,
  surahs,
  start,
  initialMode,
  initialNote = "",
  submitLabel = "حفظ التسجيل",
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  surahs: Surah[];
  start: Prefill;
  initialMode: RangeMode;
  initialNote?: string;
  submitLabel?: string;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [mode, setMode] = useState<RangeMode>(initialMode);
  const [surahId, setSurahId] = useState<number>(start.surah);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  // By page, numbers count within the chosen surah (البقرة page 1 = its first page),
  // and the recording stays inside the surah. With no surah, they are mushaf pages.
  const span = (id: number) => {
    const info = surahs.find((x) => x.id === id);
    const first = info ? toIndex(id, 1) : null;
    const last = info ? toIndex(id, info.ayahs) : null;
    return first && last ? { first, last, page: pageOf(first), count: pageOf(last) - pageOf(first) + 1 } : null;
  };
  const pageAt = (ayah: string) => {
    const sp = span(start.surah);
    const i = sp && ayah ? toIndex(start.surah, Number(ayah)) : null;
    return sp && i ? String(pageOf(i) - sp.page + 1) : "";
  };
  const [fromPage, setFromPage] = useState(pageAt(start.from));
  const [toPage, setToPage] = useState(pageAt(start.to));
  const sp = span(surahId);
  const pages = (() => {
    if (!sp) return pagesToRange(fromPage, toPage);
    const a = Number(fromPage);
    const b = Number(toPage || fromPage);
    if (!fromPage || !Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > sp.count) return null;
    return {
      from: Math.max(pageFirst(sp.page + a - 1), sp.first),
      to: Math.min(pageLast(sp.page + b - 1), sp.last),
    };
  })();
  /** Within a surah the range is sent as ayahs of that surah. */
  const surahAyahs = sp && pages ? { from: fromIndex(pages.from).ayah, to: fromIndex(pages.to).ayah } : null;

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  const surah = surahs.find((s) => s.id === surahId);
  const max = surah?.ayahs;

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      <input type="hidden" name="entry" value={mode} />
      {mode === "page" && surahAyahs && (
        <>
          <input type="hidden" name="from_ayah" value={surahAyahs.from} />
          <input type="hidden" name="to_ayah" value={surahAyahs.to} />
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
        <Field label="السورة">
            <SurahPicker
              name="surah"
              required={mode === "ayah"}
              surahs={surahs}
              value={surahId}
              detail={(s) => `${s.ayahs} آية`}
              onChange={(id) => {
                setSurahId(id);
                setFrom("");
                setTo("");
              }}
            />
          </Field>

        {/* The page / ayah choice sits on the from-to fields it changes. */}
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs font-bold text-muted">من - إلى</span>
            <ModeToggle mode={mode} onChange={setMode} />
          </div>
          {mode === "ayah" ? (
            <div className="grid grid-cols-2 gap-2">
              <input
                name="from_ayah"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={max}
                placeholder="من آية"
                aria-label="من آية"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className={`${inputCls} px-2 text-center`}
              />
              <input
                name="to_ayah"
                type="number"
                inputMode="numeric"
                required
                min={Number(from) || 1}
                max={max}
                placeholder="إلى آية"
                aria-label="إلى آية"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className={`${inputCls} px-2 text-center`}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <input
                name={sp ? undefined : "from_page"}
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={sp?.count ?? 604}
                placeholder="من صفحة"
                aria-label="من صفحة"
                value={fromPage}
                onChange={(e) => setFromPage(e.target.value)}
                className={`${inputCls} px-2 text-center`}
              />
              <input
                name={sp ? undefined : "to_page"}
                type="number"
                inputMode="numeric"
                min={Number(fromPage) || 1}
                max={sp?.count ?? 604}
                placeholder="إلى صفحة"
                aria-label="إلى صفحة"
                value={toPage}
                onChange={(e) => setToPage(e.target.value)}
                className={`${inputCls} px-2 text-center`}
              />
            </div>
          )}
        </div>

        {/* Shown in both modes: by ayah it fills 1 to the last ayah, by page the surah's pages. */}
        <button
          type="button"
          disabled={!surah}
          onClick={() => {
            if (!surah) return;
            setFrom("1");
            setTo(String(surah.ayahs));
            const first = toIndex(surah.id, 1);
            const last = toIndex(surah.id, surah.ayahs);
            if (first && last) {
              setFromPage("1");
              setToPage(String(pageOf(last) - pageOf(first) + 1));
            }
          }}
          className={`${btn.ghost} h-9 disabled:opacity-40`}
        >
          السورة كاملة
        </button>
      </div>
      {mode === "page" && pages && (
        <p className="text-xs text-muted">
          {sp && surah && <>صفحات سورة {surah.name}: <b className="tabular-nums text-ink">{sp.count}</b> - </>}
          الصفحات تغطي: <b className="text-ink">{ayahRangeLabel(pages.from, pages.to)}</b>
        </p>
      )}
      {mode === "ayah" && surah && (
        <p className="text-xs text-muted">
          عدد آيات سورة {surah.name}: <b className="tabular-nums text-ink">{surah.ayahs}</b>
          {Number(from) >= 1 && Number(to) >= Number(from) && Number(to) <= surah.ayahs && (
            <>
              {" "}- المسجّل: <b className="tabular-nums text-ink">{Number(to) - Number(from) + 1}</b> آية
            </>
          )}
        </p>
      )}

      <Field label="ملاحظة (اختياري)">
        <input name="note" maxLength={300} defaultValue={initialNote} className={inputCls} />
      </Field>

      {state?.error && <ErrorNote>{state.error}</ErrorNote>}

      <div className="flex gap-2">
        <Submit className={btn.primary}>{submitLabel}</Submit>
        <button type="button" onClick={onClose} className={btn.ghost}>
          إلغاء
        </button>
      </div>
    </form>
  );
}


const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** The plan view: automatic (from the recordings) or manual (set by the teacher). */
function HifzPlanPanel({
  studentId,
  sp,
  surahs,
  day,
  show,
  marks,
  onClose,
}: {
  studentId: number;
  sp?: HifzStudentPlan;
  surahs: Surah[];
  day: string;
  show: { week: boolean; month: boolean };
  marks: Record<string, boolean>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<"auto" | "manual">(sp?.manual ? "manual" : "auto");
  const [state, formAction] = useActionState(saveHifzPlan.bind(null, studentId), undefined);
  const m = sp?.manual;
  // A new manual plan starts empty (من الناس, Sunday to Thursday); an existing one shows its values.
  const start = m ? fromIndex(m.start) : null;
  const direction = m?.direction ?? sp?.direction ?? "backward";
  const [startSurah, setStartSurah] = useState(start?.surah ?? 0);
  const [startAyah, setStartAyah] = useState(start ? String(start.ayah) : "");
  const [unit, setUnit] = useState<"page" | "ayah">(m?.ayahs ? "ayah" : "page");
  const [days, setDays] = useState<number[]>(m?.days ?? [0, 1, 2, 3, 4]);
  const [schedule, setSchedule] = useState<"week" | "day">(m?.perDay ? "day" : "week");

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold">
          خطة الحفظ{" "}
          {sp && (
            <span className="font-normal text-muted">
              - {sp.direction === "forward" ? "من الفاتحة نزولاً" : "من الناس صعوداً"}
            </span>
          )}
        </p>
        <div role="radiogroup" aria-label="نوع الخطة" className="mr-auto inline-flex rounded-md border border-line bg-surface p-0.5 text-xs">
          {(
            [
              ["auto", "تلقائية"],
              ["manual", "يدوية"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`h-7 rounded px-3 transition-colors ${kind === k ? "bg-primary text-white" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {kind === "auto" ? (
        m ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>الطالب على خطة يدوية. التلقائية تُبنى من آخر تسجيل بنفس مقداره.</span>
            <form action={deleteHifzPlan.bind(null, studentId)}>
              <Submit className={btn.secondary}>رجوع للتلقائية</Submit>
            </form>
          </div>
        ) : !sp ? (
          <p className="text-xs text-muted">سجّل أول حفظ وتُبنى الخطة تلقائياً، أو اختر «يدوية» وحدد الخطة.</p>
        ) : null
      ) : (
        <form action={formAction} className="space-y-3 rounded-md border border-line bg-surface p-3">
          <input type="hidden" name="direction" value={direction} />
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
            <Field label="يبدأ من سورة">
              <SurahPicker
                name="start_surah"
                required
                surahs={surahs}
                value={startSurah}
                detail={(s) => `${s.ayahs} آية`}
                onChange={setStartSurah}
              />
            </Field>
            <Field label="آية">
              <input
                name="start_ayah"
                type="number"
                inputMode="numeric"
                min={1}
                max={surahs.find((s) => s.id === startSurah)?.ayahs}
                value={startAyah}
                onChange={(e) => setStartAyah(e.target.value)}
                className={`${inputCls} px-2 text-center`}
              />
            </Field>
            <Field label="المقدار بـ">
              <div>
                <input type="hidden" name="unit" value={unit} />
                <ModeToggle mode={unit} onChange={setUnit} />
              </div>
            </Field>
          </div>

          <input type="hidden" name="schedule" value={schedule} />
          <div className="flex flex-wrap items-center gap-2">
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
            <div>
              <span className="mb-1 block text-xs text-muted">
                مقدار كل يوم ({unit === "page" ? "صفحات" : "آيات"}). اترك اليوم فارغاً إن لم يكن فيه حفظ.
              </span>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {WEEKDAYS.map((label, d) => (
                  <Field key={d} label={label}>
                    <input
                      name={`amount_${d}`}
                      type="number"
                      inputMode="decimal"
                      min={unit === "page" ? 0.5 : 1}
                      step={unit === "page" ? 0.5 : 1}
                      defaultValue={m?.perDay?.[d] ?? ""}
                      className={`${inputCls} px-1 text-center`}
                    />
                  </Field>
                ))}
              </div>
            </div>
          ) : (
          <div className="space-y-2">
            <Field label={`المقدار اليومي (${unit === "page" ? "صفحات" : "آيات"})`}>
              <input
                name="amount"
                type="number"
                inputMode="decimal"
                min={unit === "page" ? 0.5 : 1}
                step={unit === "page" ? 0.5 : 1}
                defaultValue={m && !m.perDay ? (m.ayahs ?? m.daily) : ""}
                className={`${inputCls} w-28 px-2 text-center`}
              />
            </Field>
            <span className="mb-1 block text-xs font-bold text-muted">أيام الحفظ</span>
            <div className="flex flex-wrap gap-1">
              {WEEKDAYS.map((label, d) => {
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
          {state?.error && <ErrorNote>{state.error}</ErrorNote>}
          {state?.ok && <p className="text-xs text-present">{state.ok}</p>}
          <Submit className={btn.primary}>{m ? "حفظ التعديل" : "حفظ الخطة"}</Submit>
        </form>
      )}

      {sp && (kind === "manual" ? !!m : !m) && <PlanTables tracks={[{ plan: sp.schedule, mark: { studentId, track: "hifz", marks } }]} today={day} show={show} />}

      <button type="button" onClick={onClose} className={btn.ghost}>
        إغلاق
      </button>
    </div>
  );
}
