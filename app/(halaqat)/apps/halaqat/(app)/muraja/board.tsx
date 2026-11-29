"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Check, Plus, X } from "lucide-react";
import { GRADE, GRADES, type Grade } from "../../_lib/hifz";
import { formatShort, formatWeekday } from "../../_lib/dates";
import {
  PART,
  PARTS,
  WEEKLY_OPTIONS,
  amountLabel,
  juzOf,
  pagesLabel,
  type PlanDay,
  type Review,
  type ReviewPart,
  type ReviewPlan,
} from "../../_lib/review";
import type { FormState } from "../../_lib/types";
import { ErrorNote, Field, btn, inputCls } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import { SurahPicker } from "../../_components/surah-picker";
import { SURAH_PAGES, surahsOnPages } from "../../_lib/quran";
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
                  {mine.map((r) => {
                    const g = GRADE[r.grade];
                    return (
                      <li
                        key={r.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line py-0.5 pl-0.5 pr-2 text-xs"
                      >
                        <span className="text-muted">{PART[r.part].label}</span>
                        <span>{pagesLabel(r.from_page, r.to_page)}</span>
                        <span className={`rounded px-1.5 py-0.5 ${g.soft}`}>{g.label}</span>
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
                    );
                  })}
                </ul>
              )}

              {isOpen === "record" && (
                <RecordForm
                  action={addReviews.bind(null, halaqaId, day, st.id)}
                  portion={portion}
                  skip={new Set(mine.map((r) => r.part))}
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
        {range ? pagesLabel(range.from, range.to) : part === "moving" ? "لا شيء اليوم" : "-"}
      </span>
      {done && <Check size={13} strokeWidth={2} className="text-present" aria-label="تمت" />}
    </p>
  );
}

function GradePicker({ value, onChange }: { value: Grade | null; onChange: (g: Grade | null) => void }) {
  return (
    <div role="radiogroup" aria-label="التقدير" className="grid grid-cols-5 gap-1">
      {GRADES.map((g) => {
        const { label, solid } = GRADE[g];
        const on = value === g;
        return (
          <button
            key={g}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on ? null : g)}
            className={`h-8 rounded-md border px-1 text-xs transition-colors ${
              on ? `${solid} border-transparent` : "border-line bg-surface hover:bg-canvas"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function useCloseOnOk(state: FormState, onClose: () => void) {
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
}

function RecordForm({
  action,
  portion,
  skip,
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  portion: Record<ReviewPart, Range>;
  skip: Set<ReviewPart>;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [grades, setGrades] = useState<Record<ReviewPart, Grade | null>>({ fixed: null, moving: null });
  useCloseOnOk(state, onClose);

  // Parts already recorded today go last, so the one still due is on top.
  const order = [...PARTS].sort((a, b) => Number(skip.has(a)) - Number(skip.has(b)));

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {order.map((part) => (
        <fieldset key={part} className="space-y-2">
          <input type="hidden" name={`${part}_grade`} value={grades[part] ?? ""} />
          <legend className="text-xs font-bold">
            {PART[part].label}
            <span className="font-normal text-muted"> - {skip.has(part) ? "سُجّل اليوم" : PART[part].hint}</span>
          </legend>
          <PageRange prefix={part} initial={portion[part]} />
          <GradePicker value={grades[part]} onChange={(g) => setGrades((s) => ({ ...s, [part]: g }))} />
        </fieldset>
      ))}

      <p className="text-xs text-muted">يُحفظ فقط الجزء الذي اخترت له تقديراً.</p>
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

/**
 * From/to pages, filled in by picking surahs (searchable) or typed directly.
 * Submits `${prefix}_from` and `${prefix}_to`.
 */
function PageRange({ prefix, initial }: { prefix: string; initial?: Range }) {
  const [from, setFrom] = useState(initial ? String(initial.from) : "");
  const [to, setTo] = useState(initial ? String(initial.to) : "");
  const [sFrom, setSFrom] = useState(0);
  const [sTo, setSTo] = useState(0);
  const f = Number(from);
  const t = Number(to);
  const covers = f >= 1 && t >= f && t <= 604 ? surahsOnPages(f, t) : "";

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="من سورة">
          <SurahPicker
            surahs={SURAH_PAGES}
            value={sFrom}
            detail={(s) => `ص ${s.start}`}
            onChange={(id) => {
              const s = SURAH_PAGES[id - 1];
              setSFrom(id);
              setFrom(String(s.start));
              if (!sTo || sTo < id) {
                setSTo(id);
                setTo(String(s.end));
              }
            }}
          />
        </Field>
        <Field label="إلى سورة">
          <SurahPicker
            surahs={SURAH_PAGES}
            value={sTo}
            detail={(s) => `ص ${s.end}`}
            onChange={(id) => {
              const s = SURAH_PAGES[id - 1];
              setSTo(id);
              setTo(String(s.end));
              if (!sFrom || sFrom > id) {
                setSFrom(id);
                setFrom(String(s.start));
              }
            }}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:w-64">
        <Field label="من صفحة">
          <input
            name={`${prefix}_from`}
            type="number"
            inputMode="numeric"
            min={1}
            max={604}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setSFrom(0);
            }}
            className={inputCls}
            dir="ltr"
          />
        </Field>
        <Field label="إلى صفحة">
          <input
            name={`${prefix}_to`}
            type="number"
            inputMode="numeric"
            min={1}
            max={604}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setSTo(0);
            }}
            className={inputCls}
            dir="ltr"
          />
        </Field>
      </div>
      {covers && <p className="text-xs text-muted">{covers}</p>}
    </div>
  );
}

const JUZ = Array.from({ length: 30 }, (_, i) => i + 1);

function PlanPanel({ studentId, sp, onClose }: { studentId: number; sp?: StudentPlan; onClose: () => void }) {
  const [state, formAction] = useActionState(saveReviewPlan.bind(null, studentId), undefined);
  const p = sp?.plan;
  const [hasMoving, setHasMoving] = useState(p ? p.move_from != null : true);
  useCloseOnOk(state, onClose);

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {sp && sp.week.length > 0 && <WeekTable sp={sp} />}

      <form action={formAction} className="space-y-3">
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold">
            المراجعة الثابتة <span className="font-normal text-muted">- نفس الصفحات كل يوم، اتركها فارغة إن لم توجد</span>
          </legend>
          <PageRange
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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              <Field label="المقدار في الأسبوع">
                <select name="weekly_pages" required defaultValue={p?.weekly_pages ?? 20} className={inputCls}>
                  {WEEKLY_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {amountLabel(n)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="يبدأ من صفحة" hint="فارغ = أول النطاق">
                <input name="move_start" type="number" inputMode="numeric" min={1} max={604} defaultValue={sp?.next ?? ""} className={inputCls} dir="ltr" />
              </Field>
            </div>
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
                <span className="flex-1">{pagesLabel(d.from, d.to)}</span>
                <span className="tabular-nums text-muted">{d.to - d.from + 1} ص</span>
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
