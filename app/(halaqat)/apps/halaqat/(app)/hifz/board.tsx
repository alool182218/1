"use client";

import { useActionState, useEffect, useState } from "react";
import { CalendarRange, Plus, X } from "lucide-react";
import { GRADE, rangeLabel, type Recitation, type RecitationKind, type Surah } from "../../_lib/hifz";
import { ErrorNote, Field, btn, inputCls } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ConfirmSubmit } from "../../_components/confirm";
import { SurahPicker } from "../../_components/surah-picker";
import { fmtPages, type Plan, type Range } from "../../_lib/plan";
import { SURAHS, fromIndex, toIndex } from "../../_lib/quran";
import type { HifzPlan } from "../../_lib/review";
import type { FormState } from "../../_lib/types";
import { AyahPoint, PaceFields, PlanTables, rangesLabel } from "../../_components/plan-ui";
import { addRecitation, deleteHifzPlan, deleteRecitation, saveHifzPlan } from "./actions";

type Row = { id: number; name: string };
/** Where a student's last recitation of this kind ended. */
export type LastPosition = { surah: number; to_ayah: number };
export type HifzStudentPlan = { plan: HifzPlan; next: number | null; schedule: Plan };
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
  const first = sp?.schedule.days[0];
  if (!first || first.day !== day) return null;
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
}: {
  kind: RecitationKind;
  halaqaId: number;
  day: string;
  students: Row[];
  surahs: Surah[];
  records: Recitation[];
  last: Record<number, LastPosition>;
  plans?: Record<number, HifzStudentPlan>;
}) {
  const [open, setOpen] = useState<{ id: number; mode: "record" | "plan" } | null>(null);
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

      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {students.map((st, i) => {
          const mine = records.filter((r) => r.student_id === st.id);
          const pos = last[st.id];
          const isOpen = open?.id === st.id ? open.mode : null;
          const sp = plans[st.id];
          const today = sp?.schedule.days[0]?.day === day ? sp.schedule.days[0] : null;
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
                        <span className="text-muted">لا شيء</span>
                      )}
                    </p>
                  )}
                </div>
                {!isOpen && (
                  <div className="flex shrink-0 gap-1.5">
                    {kind === "hifz" && (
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
                        <form action={deleteRecitation.bind(null, r.id)}>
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
                <RecitationForm
                  action={addRecitation.bind(null, kind, halaqaId, day, st.id)}
                  surahs={surahs}
                  start={plannedPrefill(sp, day, mine) ?? suggest(surahs, pos)}
                  onClose={() => setOpen(null)}
                />
              )}
              {isOpen === "plan" && (
                <HifzPlanPanel studentId={st.id} sp={sp} last={pos} day={day} onClose={() => setOpen(null)} />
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
  onClose,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  surahs: Surah[];
  start: Prefill;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [surahId, setSurahId] = useState<number>(start.surah);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  const surah = surahs.find((s) => s.id === surahId);
  const max = surah?.ayahs;

  return (
    <form action={formAction} className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">

      <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem_auto] sm:items-end">
        <Field label="السورة">
          <SurahPicker
            name="surah"
            required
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
        <Field label="من آية">
          <input
            name="from_ayah"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={max}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={inputCls}
            dir="ltr"
          />
        </Field>
        <Field label="إلى آية">
          <input
            name="to_ayah"
            type="number"
            inputMode="numeric"
            required
            min={Number(from) || 1}
            max={max}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={inputCls}
            dir="ltr"
          />
        </Field>
        <button
          type="button"
          disabled={!surah}
          onClick={() => {
            if (!surah) return;
            setFrom("1");
            setTo(String(surah.ayahs));
          }}
          className={`${btn.ghost} h-9 disabled:opacity-40`}
        >
          السورة كاملة
        </button>
      </div>

      <Field label="ملاحظة (اختياري)">
        <input name="note" maxLength={300} className={inputCls} />
      </Field>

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

function HifzPlanPanel({
  studentId,
  sp,
  last,
  day,
  onClose,
}: {
  studentId: number;
  sp?: HifzStudentPlan;
  last?: LastPosition;
  day: string;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(saveHifzPlan.bind(null, studentId), undefined);
  const p = sp?.plan;
  const [direction, setDirection] = useState<HifzPlan["direction"]>(p?.direction ?? "forward");
  // Start where the plan has got to, else right after the last memorized ayah.
  const lastIdx = last ? toIndex(last.surah, last.to_ayah) : null;
  const guess = sp?.next ?? (lastIdx && lastIdx < 6236 ? lastIdx + 1 : null);
  const start = guess ? fromIndex(guess) : null;
  const [startSurah, setStartSurah] = useState(start?.surah ?? 0);
  const [startAyah, setStartAyah] = useState(start ? String(start.ayah) : "");

  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line bg-canvas p-3 sm:mr-9">
      {sp && <PlanTables plan={sp.schedule} today={day} />}

      <form action={formAction} className="space-y-3">
        <input type="hidden" name="direction" value={direction} />
        <div>
          <span className="mb-1 block text-xs font-bold text-muted">اتجاه الحفظ</span>
          <div role="radiogroup" aria-label="اتجاه الحفظ" className="grid grid-cols-2 gap-1 sm:w-96">
            {(
              [
                ["forward", "من الفاتحة نزولاً"],
                ["backward", "من الناس صعوداً"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={direction === v}
                onClick={() => {
                  setDirection(v);
                  if (!startSurah) {
                    setStartSurah(v === "forward" ? 1 : 114);
                    setStartAyah("1");
                  }
                }}
                className={`h-8 rounded-md border px-2 text-xs transition-colors ${
                  direction === v ? "border-transparent bg-primary text-white" : "border-line bg-surface hover:bg-canvas"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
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
          {startSurah > 0 && (
            <p className="mt-1 text-xs text-muted">
              {SURAHS[startSurah - 1].name}: {SURAHS[startSurah - 1].ayahs} آية
            </p>
          )}
        </div>

        <PaceFields weekly={p?.weekly_pages} monthly={p?.monthly_pages} />

        {state?.error && <ErrorNote>{state.error}</ErrorNote>}

        <div className="flex flex-wrap gap-2">
          <Submit className={btn.primary}>حفظ الخطة</Submit>
          <button type="button" onClick={onClose} className={btn.ghost}>
            إلغاء
          </button>
          {p && (
            <ConfirmSubmit
              formAction={deleteHifzPlan.bind(null, studentId)}
              formNoValidate
              message="حذف خطة الحفظ لهذا الطالب؟"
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
