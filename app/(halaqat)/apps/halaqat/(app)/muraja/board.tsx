"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Check, Plus, X } from "lucide-react";
import { fmtPages, type Plan, type Range } from "../../_lib/plan";
import { ayahRangeLabel, fromIndex } from "../../_lib/quran";
import { PART, PARTS, type Review, type ReviewPart, type ReviewPlan } from "../../_lib/review";
import type { FormState } from "../../_lib/types";
import { ErrorNote, btn } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import { AyahPoint, AyahRange, PaceFields, PlanTables, rangesLabel } from "../../_components/plan-ui";
import { addReviews, deleteReview, deleteReviewPlan, saveReviewPlan } from "./actions";

type Row = { id: number; name: string };
export type StudentPlan = { plan: ReviewPlan; next: number | null; schedule: Plan | null };
type Panel = { id: number; mode: "record" | "plan" } | null;
type Portion = { fixed: Range | null; moving: { ranges: Range[]; size: number } | null };

/** What the plan asks of a student on the selected day. */
function todayPortion(sp: StudentPlan | undefined, day: string): Portion {
  const p = sp?.plan;
  const fixed = p?.fixed_from != null && p.fixed_to != null ? { from: p.fixed_from, to: p.fixed_to } : null;
  const first = sp?.schedule?.days[0];
  const moving = first && first.day === day && first.ranges.length ? { ranges: first.ranges, size: first.size } : null;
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
        <span className="text-muted">الجزء 20 صفحة - أيام الدراسة من الأحد إلى الخميس - الشهر هجري</span>
      </div>

      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {students.map((st, i) => {
          const sp = plans[st.id];
          const mine = records.filter((r) => r.student_id === st.id);
          const portion = todayPortion(sp, day);
          const isOpen = panel?.id === st.id ? panel.mode : null;
          const doneParts = new Set(mine.map((r) => r.part));
          return (
            <li key={st.id} className="px-3 py-2.5">
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{st.name}</p>
                  {sp ? (
                    <div className="mt-1 space-y-0.5 text-xs">
                      {sp.plan.fixed_from != null && (
                        <PortionLine part="fixed" done={doneParts.has("fixed")}>
                          {portion.fixed ? ayahRangeLabel(portion.fixed.from, portion.fixed.to) : "-"}
                        </PortionLine>
                      )}
                      {sp.plan.move_from != null && (
                        <PortionLine part="moving" done={doneParts.has("moving")}>
                          {portion.moving ? (
                            <>
                              {rangesLabel(portion.moving.ranges)} <span className="text-muted">({fmtPages(portion.moving.size)})</span>
                            </>
                          ) : (
                            "لا شيء اليوم"
                          )}
                        </PortionLine>
                      )}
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
                  recorded={doneParts}
                  onClose={close}
                />
              )}
              {isOpen === "plan" && <PlanPanel studentId={st.id} sp={sp} day={day} onClose={close} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PortionLine({ part, done, children }: { part: ReviewPart; done: boolean; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5">
      <span className="w-10 shrink-0 text-muted">{PART[part].label}</span>
      <span className={done ? "text-muted line-through" : ""}>{children}</span>
      {done && <Check size={13} strokeWidth={2} className="text-present" aria-label="تمت" />}
    </p>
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
  recorded,
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  portion: Portion;
  recorded: Set<ReviewPart>;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const initial: Record<ReviewPart, Range | null> = {
    fixed: portion.fixed,
    // A portion that wraps around the range has two pieces; the form starts with the first.
    moving: portion.moving?.ranges[0] ?? null,
  };
  // Tick what the plan asks for today and is not recorded yet.
  const [on, setOn] = useState<Record<ReviewPart, boolean>>({
    fixed: !!initial.fixed && !recorded.has("fixed"),
    moving: !!initial.moving && !recorded.has("moving"),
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
          {on[part] && <AyahRange prefix={part} initial={initial[part]} />}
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

function PlanPanel({ studentId, sp, day, onClose }: { studentId: number; sp?: StudentPlan; day: string; onClose: () => void }) {
  const [state, formAction] = useActionState(saveReviewPlan.bind(null, studentId), undefined);
  const p = sp?.plan;
  const [hasMoving, setHasMoving] = useState(p ? p.move_from != null : true);
  const start = sp?.next ? fromIndex(sp.next) : null;
  const [startSurah, setStartSurah] = useState(start?.surah ?? 0);
  const [startAyah, setStartAyah] = useState(start ? String(start.ayah) : "");
  useCloseOnOk(state, onClose);

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {sp?.schedule && <PlanTables plan={sp.schedule} today={day} />}

      <form action={formAction} className="space-y-4">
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
          <legend className="text-xs font-bold">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                name="moving_on"
                checked={hasMoving}
                onChange={(e) => setHasMoving(e.target.checked)}
                className="accent-primary"
              />
              المراجعة المتحركة
            </label>
            <span className="font-normal text-muted"> - تدور على المقطع وتتوزع حسب المقدار الأسبوعي والشهري</span>
          </legend>
          {hasMoving && (
            <>
              <AyahRange
                prefix="moving"
                juz
                initial={p?.move_from != null && p.move_to != null ? { from: p.move_from, to: p.move_to } : null}
              />
              <PaceFields weekly={p?.weekly_pages} monthly={p?.monthly_pages} />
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
                <p className="mt-1 text-xs text-muted">فارغ = من أول المقطع</p>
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
