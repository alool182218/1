"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Check, Plus, X } from "lucide-react";
import { formatShort, formatWeekday } from "../../_lib/dates";
import { SURAHS, ayahRangeLabel, fromIndex, juzOf, pagesIn, toIndex } from "../../_lib/quran";
import { PART, PARTS, WEEKLY_OPTIONS, amountLabel, type PlanDay, type Review, type ReviewPart, type ReviewPlan } from "../../_lib/review";
import type { FormState } from "../../_lib/types";
import { ErrorNote, Field, btn, inputCls } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import { SurahPicker } from "../../_components/surah-picker";
import { addReviews, deleteReview, deleteReviewPlan, saveReviewPlan } from "./actions";

type Row = { id: number; name: string };
export type StudentPlan = { plan: ReviewPlan; next: number | null; doneThisWeek: number; week: PlanDay[] };
type Range = { from: number; to: number } | null;
type Panel = { id: number; mode: "record" | "plan" } | null;

/** What the plan asks of a student on the selected day. */
function todayPortion(sp: StudentPlan | undefined, day: string): Record<ReviewPart, Range> {
  const p = sp?.plan;
  const fixed = p?.fixed_from != null && p.fixed_to != null ? { from: p.fixed_from, to: p.fixed_to } : null;
  const first = sp?.week[0];
  const moving = first && first.day === day && first.from != null ? { from: first.from, to: first.to } : null;
  return { fixed, moving };
}

export function ReviewBoard({
  halaqaId,
  day,
  students,
  records,
  plans,
}: {
  halaqaId: number;
  day: string;
  students: Row[];
  records: Review[];
  plans: Record<number, StudentPlan>;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const done = new Set(records.map((r) => r.student_id));
  const close = () => setPanel(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-present/10 px-2 text-present">
          راجع اليوم <b className="tabular-nums">{done.size}</b>
        </span>
        <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-line/50 px-2 text-muted">
          لم يراجع <b className="tabular-nums">{students.length - done.size}</b>
        </span>
        <span className="text-muted">الجزء 20 صفحة - أيام الدراسة من الأحد إلى الخميس</span>
      </div>

      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {students.map((st, i) => {
          const sp = plans[st.id];
          const mine = records.filter((r) => r.student_id === st.id);
          const portion = todayPortion(sp, day);
          const isOpen = panel?.id === st.id ? panel.mode : null;
          return (
            <li key={st.id} className="px-3 py-2.5">
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{st.name}</p>
                  {sp ? (
                    <div className="mt-1 space-y-0.5">
                      {PARTS.map((part) => (
                        <PortionLine
                          key={part}
                          part={part}
                          range={portion[part]}
                          planned={part === "fixed" ? sp.plan.fixed_from != null : sp.plan.move_from != null}
                          done={mine.some((r) => r.part === part)}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">لا توجد خطة مراجعة</p>
                  )}
                </div>
                {!isOpen && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPanel({ id: st.id, mode: "plan" })}
                      className={btn.ghost}
                      aria-label="الخطة"
                      title="الخطة"
                    >
                      <CalendarRange size={15} strokeWidth={1.75} aria-hidden />
                      <span className="hidden sm:inline">الخطة</span>
                    </button>
                    <button type="button" onClick={() => setPanel({ id: st.id, mode: "record" })} className={btn.secondary}>
                      <Plus size={15} strokeWidth={1.75} aria-hidden />
                      تسجيل
                    </button>
                  </div>
                )}
              </div>

              {mine.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5 pr-9">
                  {mine.map((r) => (
                    <li
                      key={r.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-line py-0.5 pl-0.5 pr-2 text-xs"
                    >
                      <Check size={12} strokeWidth={2} className="text-present" aria-hidden />
                      <span className="text-muted">{PART[r.part].label}</span>
                      <span>{ayahRangeLabel(r.from_ayah, r.to_ayah)}</span>
                      <form action={deleteReview.bind(null, r.id)}>
                        <ConfirmSubmit
                          message="حذف هذا التسجيل؟"
                          aria-label="حذف"
                          className="flex size-5 items-center justify-center rounded text-muted hover:bg-absent/10 hover:text-absent"
                        >
                          <X size={12} strokeWidth={2} />
                        </ConfirmSubmit>
                      </form>
                    </li>
                  ))}
                </ul>
              )}

              {isOpen === "record" && (
                <RecordForm
                  action={addReviews.bind(null, halaqaId, day, st.id)}
                  portion={portion}
                  recorded={new Set(mine.map((r) => r.part))}
                  onClose={close}
                />
              )}
              {isOpen === "plan" && <PlanPanel studentId={st.id} sp={sp} onClose={close} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PortionLine({ part, range, planned, done }: { part: ReviewPart; range: Range; planned: boolean; done: boolean }) {
  if (!planned) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs">
      <span className="w-10 shrink-0 text-muted">{PART[part].label}</span>
      <span className={done ? "text-muted line-through" : ""}>
        {range ? ayahRangeLabel(range.from, range.to) : part === "moving" ? "لا شيء اليوم" : "-"}
      </span>
      {range && part === "moving" && <span className="text-muted">({pagesIn(range.from, range.to)} ص)</span>}
      {done && <Check size={13} strokeWidth={2} className="text-present" aria-label="تمت" />}
    </p>
  );
}

function useCloseOnOk(state: FormState, onClose: () => void) {
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
}

/** One end of a range: a searchable surah and an ayah number. */
function AyahPoint({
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
        <SurahPicker
          name={names.surah}
          surahs={SURAHS}
          value={surah}
          detail={(s) => `${s.ayahs} آية`}
          onChange={onSurah}
        />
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

/**
 * "From surah/ayah - to surah/ayah", e.g. العنكبوت 12 to الأحزاب 55.
 * Submits `${prefix}_from_surah`, `_from_ayah`, `_to_surah`, `_to_ayah`.
 */
function AyahRange({ prefix, initial }: { prefix: string; initial?: Range }) {
  const a = initial ? fromIndex(initial.from) : null;
  const b = initial ? fromIndex(initial.to) : null;
  const [fs, setFs] = useState(a?.surah ?? 0);
  const [fa, setFa] = useState(a ? String(a.ayah) : "");
  const [ts, setTs] = useState(b?.surah ?? 0);
  const [ta, setTa] = useState(b ? String(b.ayah) : "");

  const from = fs ? toIndex(fs, Number(fa)) : null;
  const to = ts ? toIndex(ts, Number(ta)) : null;
  const summary = from && to && to >= from ? `${ayahRangeLabel(from, to)} - ${pagesIn(from, to)} ص تقريباً` : "";

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <AyahPoint
          label="من"
          surah={fs}
          ayah={fa}
          names={{ surah: `${prefix}_from_surah`, ayah: `${prefix}_from_ayah` }}
          onSurah={(id) => {
            setFs(id);
            setFa("1");
            if (!ts || ts < id) {
              setTs(id);
              setTa(String(SURAHS[id - 1].ayahs));
            }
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
            if (!fs || fs > id) {
              setFs(id);
              setFa("1");
            }
          }}
          onAyah={setTa}
        />
      </div>
      {summary && <p className="text-xs text-muted">{summary}</p>}
    </div>
  );
}

function RecordForm({
  action,
  portion,
  recorded,
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  portion: Record<ReviewPart, Range>;
  recorded: Set<ReviewPart>;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // Tick what the plan asks for today and is not recorded yet.
  const [on, setOn] = useState<Record<ReviewPart, boolean>>({
    fixed: !!portion.fixed && !recorded.has("fixed"),
    moving: !!portion.moving && !recorded.has("moving"),
  });
  useCloseOnOk(state, onClose);

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {PARTS.map((part) => (
        <fieldset key={part} className="space-y-2">
          <legend className="text-xs font-bold">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                name={`${part}_on`}
                checked={on[part]}
                onChange={(e) => setOn((s) => ({ ...s, [part]: e.target.checked }))}
                className="accent-primary"
              />
              {PART[part].label}
            </label>
            <span className="font-normal text-muted"> - {recorded.has(part) ? "سُجّل اليوم" : PART[part].hint}</span>
          </legend>
          {on[part] && <AyahRange prefix={part} initial={portion[part]} />}
        </fieldset>
      ))}

      {state?.error && <ErrorNote>{state.error}</ErrorNote>}

      <div className="flex gap-2">
        <Submit className={btn.primary}>حفظ التسجيل</Submit>
        <button type="button" onClick={onClose} className={btn.ghost}>
          إلغاء
        </button>
      </div>
    </form>
  );
}

const JUZ = Array.from({ length: 30 }, (_, i) => i + 1);

function PlanPanel({ studentId, sp, onClose }: { studentId: number; sp?: StudentPlan; onClose: () => void }) {
  const [state, formAction] = useActionState(saveReviewPlan.bind(null, studentId), undefined);
  const p = sp?.plan;
  const [hasMoving, setHasMoving] = useState(p ? p.move_from != null : true);
  const start = sp?.next ? fromIndex(sp.next) : null;
  const [startSurah, setStartSurah] = useState(start?.surah ?? 0);
  const [startAyah, setStartAyah] = useState(start ? String(start.ayah) : "");
  useCloseOnOk(state, onClose);

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {sp && sp.week.length > 0 && <WeekTable sp={sp} />}

      <form action={formAction} className="space-y-3">
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold">
            المراجعة الثابتة <span className="font-normal text-muted">- نفس المقطع كل يوم، اتركه فارغاً إن لم يوجد</span>
          </legend>
          <AyahRange
            prefix="fixed"
            initial={p?.fixed_from != null && p.fixed_to != null ? { from: p.fixed_from, to: p.fixed_to } : null}
          />
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="flex items-center gap-2 text-xs font-bold">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={hasMoving} onChange={(e) => setHasMoving(e.target.checked)} className="accent-primary" />
              المراجعة المتحركة
            </label>
            <span className="font-normal text-muted">- تدور على المحفوظ وتتوزع على أيام الأسبوع</span>
          </legend>
          {hasMoving && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Field label="من الجزء">
                  <select name="juz_from" required defaultValue={p?.move_from != null ? juzOf(p.move_from) : 1} className={inputCls}>
                    {JUZ.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="إلى الجزء">
                  <select name="juz_to" required defaultValue={p?.move_to != null ? juzOf(p.move_to) : 1} className={inputCls}>
                    {JUZ.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="في الأسبوع">
                  <select name="weekly_pages" required defaultValue={p?.weekly_pages ?? 20} className={inputCls}>
                    {WEEKLY_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {amountLabel(n)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:w-1/2">
                <AyahPoint
                  label="يبدأ من"
                  surah={startSurah}
                  ayah={startAyah}
                  names={{ surah: "start_surah", ayah: "start_ayah" }}
                  onSurah={(id) => {
                    setStartSurah(id);
                    setStartAyah("1");
                  }}
                  onAyah={setStartAyah}
                />
                <p className="mt-1 text-xs text-muted">فارغ = من أول الأجزاء المختارة</p>
              </div>
            </>
          )}
        </fieldset>

        {state?.error && <ErrorNote>{state.error}</ErrorNote>}

        <div className="flex flex-wrap gap-2">
          <Submit className={btn.primary}>حفظ الخطة</Submit>
          <button type="button" onClick={onClose} className={btn.ghost}>
            إلغاء
          </button>
          {p && (
            <ConfirmSubmit
              formAction={deleteReviewPlan.bind(null, studentId)}
              formNoValidate
              message="حذف خطة المراجعة لهذا الطالب؟"
              className={`${btn.ghost} mr-auto hover:text-absent`}
            >
              حذف الخطة
            </ConfirmSubmit>
          )}
        </div>
      </form>
    </div>
  );
}

function WeekTable({ sp }: { sp: StudentPlan }) {
  const { plan, doneThisWeek } = sp;
  const weekly = plan.weekly_pages ?? 0;
  return (
    <div>
      <p className="mb-1.5 text-xs">
        <b>خطة المتحرك لباقي الأسبوع</b>
        <span className="text-muted">
          {" "}
          - المقرر {amountLabel(weekly)} ({weekly} صفحة)، تمت مراجعة {Math.min(doneThisWeek, weekly)} صفحة
        </span>
      </p>
      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface text-xs">
        {sp.week.map((d) => (
          <li key={d.day} className="flex items-center gap-3 px-2.5 py-1.5">
            <span className="w-24 shrink-0">
              {formatWeekday(d.day)} <span className="text-muted">{formatShort(d.day)}</span>
            </span>
            {d.from != null ? (
              <>
                <span className="flex-1">{ayahRangeLabel(d.from, d.to)}</span>
                <span className="tabular-nums text-muted">{d.pages} ص</span>
              </>
            ) : (
              <span className="text-muted">اكتمل المقرر</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
