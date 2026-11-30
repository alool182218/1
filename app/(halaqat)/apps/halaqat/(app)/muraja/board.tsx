"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Check, Pencil, Plus, X } from "lucide-react";
import { fmtPages, type Plan, type Range } from "../../_lib/plan";
import { ayahRangeLabel, fromIndex } from "../../_lib/quran";
import { PART, PARTS, type Review, type ReviewPart } from "../../_lib/review";
import type { FormState } from "../../_lib/types";
import { ErrorNote, btn } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import {
  AyahPoint,
  AyahRange,
  DailyAmountFields,
  PlanTables,
  rangesLabel,
  type DailyPlanValue,
  type PlanTrack,
  type RangeMode,
} from "../../_components/plan-ui";
import { addReviews, deleteReview, deleteReviewPlan, saveReviewPlan, updateReview } from "./actions";

type Row = { id: number; name: string };
/** Built from the records: the fixed portion repeats, the moving one goes on. */
export type StudentPlan = {
  fixed: Range | null;
  /** The fixed portion as a plan (repeats every study day), for the plan tables. */
  fixedPlan: Plan | null;
  moving: Plan | null;
  modes: Record<ReviewPart, RangeMode>;
  /** Set when the teacher made a manual review plan for this student. */
  manual: { fixed: Range | null; start: number | null; value: DailyPlanValue } | null;
  /** The teacher's achieved / not achieved marks, by day. */
  marks: Record<ReviewPart, Record<string, boolean>>;
};
type Panel = { id: number; mode: "record" | "plan" | "edit"; rec?: number } | null;
type Portion = { fixed: Range | null; moving: { ranges: Range[]; size: number } | null };

/** What the plan asks of a student on the selected day. */
function todayPortion(sp: StudentPlan | undefined, day: string): Portion {
  const d = sp?.moving?.days.find((x) => x.day === day && x.status === "planned" && x.ranges.length);
  return { fixed: sp?.fixed ?? null, moving: d ? { ranges: d.ranges, size: d.size } : null };
}

export function ReviewBoard({
  halaqaId,
  day,
  students,
  records,
  plans,
  canDelete = true,
  canEdit = true,
  planView = { on: true, week: true, month: true },
}: {
  halaqaId: number;
  day: string;
  students: Row[];
  records: Review[];
  plans: Record<number, StudentPlan>;
  canDelete?: boolean;
  canEdit?: boolean;
  /** Plan switches from the permissions page. */
  planView?: { on: boolean; week: boolean; month: boolean };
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
        <span className="text-muted">الخطة تُبنى تلقائياً من التسجيل - أيام الدراسة من الأحد إلى الخميس - الشهر هجري</span>
      </div>

      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {students.map((st, i) => {
          const sp = plans[st.id];
          const mine = records.filter((r) => r.student_id === st.id);
          const portion = todayPortion(sp, day);
          const isOpen = panel?.id === st.id ? panel.mode : null;
          const editing = isOpen === "edit" ? mine.find((r) => r.id === panel?.rec) : undefined;
          const doneParts = new Set(mine.map((r) => r.part));
          const hasPlan = !!sp?.fixed || !!sp?.moving;
          return (
            <li key={st.id} className="px-3 py-2.5">
              <div className="flex items-start gap-3">
                <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{st.name}</p>
                  {!planView.on ? null : hasPlan ? (
                    <div className="mt-1 space-y-0.5 text-xs">
                      {sp.fixed && (
                        <PortionLine part="fixed" done={doneParts.has("fixed")}>
                          {ayahRangeLabel(sp.fixed.from, sp.fixed.to)}
                        </PortionLine>
                      )}
                      {sp.moving && (
                        <PortionLine part="moving" done={doneParts.has("moving")}>
                          {portion.moving ? (
                            <>
                              {rangesLabel(portion.moving.ranges)} <span className="text-muted">({fmtPages(portion.moving.size)})</span>
                            </>
                          ) : doneParts.has("moving") ? (
                            "سُجّل اليوم"
                          ) : (
                            "لا شيء اليوم"
                          )}
                        </PortionLine>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">سجّل أول مراجعة وتُبنى الخطة تلقائياً</p>
                  )}
                </div>
                {!isOpen && (
                  <div className="flex shrink-0 gap-1.5">
                    {planView.on && (planView.week || planView.month) && (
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
                    )}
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
                      {canEdit && (
                        <button
                            type="button"
                            onClick={() => setPanel({ id: st.id, mode: "edit", rec: r.id })}
                            aria-label="تعديل"
                            title="تعديل"
                            className="flex size-5 items-center justify-center rounded text-muted hover:bg-primary-soft hover:text-primary"
                          >
                            <Pencil size={11} strokeWidth={2} />
                          </button>
                      )}
                      {canDelete && (
                        <form action={deleteReview.bind(null, r.id)}>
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
                  ))}
                </ul>
              )}

              {editing && <EditReviewForm key={editing.id} review={editing} onClose={close} />}
              {isOpen === "record" && (
                <RecordForm
                  action={addReviews.bind(null, halaqaId, day, st.id)}
                  portion={portion}
                  modes={sp?.modes}
                  recorded={doneParts}
                  onClose={close}
                />
              )}
              {isOpen === "plan" && (
                <ReviewPlanPanel studentId={st.id} sp={sp} day={day} show={planView} onClose={close} />
              )}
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

function RecordForm({
  action,
  portion,
  modes,
  recorded,
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  portion: Portion;
  modes?: Record<ReviewPart, RangeMode>;
  recorded: Set<ReviewPart>;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const initial: Record<ReviewPart, Range | null> = {
    fixed: portion.fixed,
    // A portion that wraps around has two pieces; the form starts with the first.
    moving: portion.moving?.ranges[0] ?? null,
  };
  // Tick what the plan asks for today and is not recorded yet; with no plan yet, both.
  const fresh = !initial.fixed && !initial.moving;
  const [on, setOn] = useState<Record<ReviewPart, boolean>>({
    fixed: fresh || (!!initial.fixed && !recorded.has("fixed")),
    moving: fresh || (!!initial.moving && !recorded.has("moving")),
  });

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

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
          {on[part] && <AyahRange prefix={part} initial={initial[part]} initialMode={modes?.[part]} />}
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

/** Change one recorded review. */
function EditReviewForm({ review, onClose }: { review: Review; onClose: () => void }) {
  const [state, formAction] = useActionState(updateReview.bind(null, review.id), undefined);

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      <p className="text-xs font-bold">تعديل {PART[review.part].label}</p>
      <AyahRange prefix="edit" initial={{ from: review.from_ayah, to: review.to_ayah }} initialMode={review.entry} />

      {state?.error && <ErrorNote>{state.error}</ErrorNote>}

      <div className="flex gap-2">
        <Submit className={btn.primary}>حفظ التعديل</Submit>
        <button type="button" onClick={onClose} className={btn.ghost}>
          إلغاء
        </button>
      </div>
    </form>
  );
}

/** The review plan view: automatic (from the recordings) or manual (set by the teacher). */
function ReviewPlanPanel({
  studentId,
  sp,
  day,
  show,
  onClose,
}: {
  studentId: number;
  sp?: StudentPlan;
  day: string;
  show: { week: boolean; month: boolean };
  onClose: () => void;
}) {
  const m = sp?.manual;
  const [kind, setKind] = useState<"auto" | "manual">(m ? "manual" : "auto");
  const [state, formAction] = useActionState(saveReviewPlan.bind(null, studentId), undefined);
  const start = m?.start ? fromIndex(m.start) : null;
  const [moveSurah, setMoveSurah] = useState(start?.surah ?? 0);
  const [moveAyah, setMoveAyah] = useState(start ? String(start.ayah) : "");

  const tracks: PlanTrack[] = sp
    ? [
        ...(sp.fixedPlan
          ? [{ label: "ثابت", plan: sp.fixedPlan, mark: { studentId, track: "fixed" as const, marks: sp.marks.fixed } }]
          : []),
        ...(sp.moving
          ? [{ label: "متحرك", plan: sp.moving, mark: { studentId, track: "moving" as const, marks: sp.marks.moving } }]
          : []),
      ]
    : [];
  // Tables show the plan of the kind in use: manual if one is set, else automatic.
  const showTables = tracks.length > 0 && (kind === "manual" ? !!m : !m);

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold">خطة المراجعة</p>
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
            <form action={deleteReviewPlan.bind(null, studentId)}>
              <Submit className={btn.secondary}>رجوع للتلقائية</Submit>
            </form>
          </div>
        ) : tracks.length === 0 ? (
          <p className="text-xs text-muted">سجّل أول مراجعة وتُبنى الخطة تلقائياً، أو اختر «يدوية» وحدد الخطة.</p>
        ) : null
      ) : (
        <form action={formAction} className="space-y-4 rounded-md border border-line bg-surface p-3">
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold">
              المراجعة الثابتة <span className="font-normal text-muted">- نفس المقطع كل يوم، اتركه فارغاً إن لم يوجد</span>
            </legend>
            <AyahRange prefix="fixed" initial={m?.fixed ?? null} />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold">
              المراجعة المتحركة <span className="font-normal text-muted">- تبدأ من هنا وتدور إلى الناس ثم ترجع</span>
            </legend>
            <div className="sm:w-1/2">
              <AyahPoint
                label="يبدأ من"
                surah={moveSurah}
                ayah={moveAyah}
                names={{ surah: "move_surah", ayah: "move_ayah" }}
                onSurah={setMoveSurah}
                onAyah={setMoveAyah}
              />
            </div>
            <DailyAmountFields initial={m?.value} amountLabel="مقدار المتحرك اليومي" />
          </fieldset>

          {state?.error && <ErrorNote>{state.error}</ErrorNote>}
          {state?.ok && <p className="text-xs text-present">{state.ok}</p>}
          <Submit className={btn.primary}>{m ? "حفظ التعديل" : "حفظ الخطة"}</Submit>
        </form>
      )}

      {showTables && <PlanTables tracks={tracks} today={day} show={show} />}

      <button type="button" onClick={onClose} className={btn.ghost}>
        إغلاق
      </button>
    </div>
  );
}
