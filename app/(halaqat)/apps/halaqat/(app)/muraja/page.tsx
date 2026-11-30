import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookMarked, Users } from "lucide-react";
import { getStaff } from "../../_lib/auth";
import { BASE } from "../../_lib/supabase";
import { addDays, formatDay, formatHijri, isIsoDate, today } from "../../_lib/dates";
import { measure, nextOnCourse, planFromRecords, type Rec } from "../../_lib/plan";
import { TOTAL_AYAHS, toIndex } from "../../_lib/quran";
import type { Review, ReviewPart } from "../../_lib/review";
import type { RangeMode } from "../../_components/plan-ui";
import { can, getSettings } from "../../_lib/settings";
import { Card, Empty, ErrorNote, Loading, PageHeader, btn } from "../../_components/ui";
import { DayPicker } from "../day-picker";
import { ReviewBoard, type StudentPlan } from "./board";

export const metadata: Metadata = { title: "المراجعة" };

type Search = { h?: string; d?: string };
const PATH = `${BASE}/muraja`;

type ReviewRow = {
  student_id: number;
  day: string;
  part: ReviewPart;
  from_ayah: number;
  to_ayah: number;
  entry: RangeMode;
  recorded_at: string;
};
type ManualRow = {
  student_id: number;
  fixed_from: number | null;
  fixed_to: number | null;
  move_start: number | null;
  daily_pages: number;
  daily_ayahs: number | null;
  study_days: number[];
  day_amounts: (number | null)[] | null;
  updated_at: string;
};
type HifzRow = { student_id: number; surah: number; from_ayah: number; to_ayah: number };

async function Reviews({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, isAdmin } = await getStaff();
  const sp = await searchParams;

  const { data: halaqat, error } = await supabase.from("hq_halaqat").select("id, name").eq("active", true).order("name");
  if (error) return <ErrorNote>تعذّر تحميل البيانات.</ErrorNote>;

  if (!halaqat || halaqat.length === 0) {
    return (
      <Card>
        <Empty icon={BookMarked} title="لا توجد حلقات بعد">
          {isAdmin ? (
            <Link href={`${BASE}/groups`} className={`${btn.primary} mt-3`}>
              إنشاء حلقة
            </Link>
          ) : (
            "لم تُسند إليك حلقة بعد. تواصل مع الإدارة."
          )}
        </Empty>
      </Card>
    );
  }

  const now = today();
  const day = isIsoDate(sp.d) && sp.d <= now ? sp.d : now;
  const halaqaId = halaqat.some((h) => String(h.id) === sp.h) ? Number(sp.h) : halaqat[0].id;
  const nextDay = addDays(day, 1);

  const { data: students } = await supabase
    .from("hq_students")
    .select("id, full_name")
    .eq("halaqa_id", halaqaId)
    .eq("active", true)
    .order("full_name");
  const ids = (students ?? []).map((s) => s.id);

  const [{ data: records }, { data: history }, { data: hifz }, { data: manualRows }] = await Promise.all([
    supabase
      .from("hq_reviews")
      .select("id, student_id, day, part, from_ayah, to_ayah, entry")
      .eq("halaqa_id", halaqaId)
      .eq("day", day)
      .order("id")
      .returns<Review[]>(),
    ids.length
      ? supabase
          .from("hq_reviews")
          .select("student_id, day, part, from_ayah, to_ayah, entry, recorded_at")
          .in("student_id", ids)
          .lte("day", day)
          .order("day", { ascending: false })
          .order("id", { ascending: false })
          .limit(5000)
          .returns<ReviewRow[]>()
      : Promise.resolve({ data: [] as ReviewRow[] }),
    ids.length
      ? supabase
          .from("hq_recitations")
          .select("student_id, surah, from_ayah, to_ayah")
          .in("student_id", ids)
          .eq("kind", "hifz")
          .lte("day", day)
          .limit(5000)
          .returns<HifzRow[]>()
      : Promise.resolve({ data: [] as HifzRow[] }),
    ids.length
      ? supabase
          .from("hq_review_plans")
          .select("student_id, fixed_from, fixed_to, move_start, daily_pages, daily_ayahs, study_days, day_amounts, updated_at")
          .in("student_id", ids)
          .returns<ManualRow[]>()
      : Promise.resolve({ data: [] as ManualRow[] }),
  ]);
  const manualBy = new Map((manualRows ?? []).map((m) => [m.student_id, m]));

  // Oldest first, per student and part.
  const recs = new Map<string, Rec[]>();
  for (const r of [...(history ?? [])].reverse()) {
    const k = `${r.student_id}-${r.part}`;
    const list = recs.get(k) ?? [];
    list.push({ day: r.day, from: r.from_ayah, to: r.to_ayah });
    recs.set(k, list);
  }
  // The moving review goes round from where it was started (its earliest recorded
  // start, e.g. السجدة page 2) to the end of what the student has memorized, or to
  // الناس when no memorization is recorded; then it starts again from that start.
  const movingStart = new Map<number, number>();
  const movingEnd = new Map<number, number>();
  for (const r of history ?? []) {
    if (r.part !== "moving") continue;
    movingStart.set(r.student_id, Math.min(movingStart.get(r.student_id) ?? Infinity, r.from_ayah));
    movingEnd.set(r.student_id, Math.max(movingEnd.get(r.student_id) ?? 0, r.to_ayah));
  }
  const hifzEnd = new Map<number, number>();
  for (const r of hifz ?? []) {
    const b = toIndex(r.surah, r.to_ayah);
    if (b) hifzEnd.set(r.student_id, Math.max(hifzEnd.get(r.student_id) ?? 0, b));
  }
  const extent = new Map<number, { from: number; to: number }>();
  for (const [id, from] of movingStart) {
    const end = movingEnd.get(id) ?? from;
    const memorized = hifzEnd.get(id);
    extent.set(id, { from, to: memorized && memorized >= end ? memorized : TOTAL_AYAHS });
  }

  // History is newest first: the first row per student and part is the last recording.
  const modes = new Map<string, RangeMode>();
  for (const r of history ?? []) if (!modes.has(`${r.student_id}-${r.part}`)) modes.set(`${r.student_id}-${r.part}`, r.entry);

  const [settings, canDelete, canEdit] = await Promise.all([
    getSettings(),
    can("teacher_delete_records"),
    can("teacher_edit_records"),
  ]);

  // The teacher's achieved / not achieved marks for the plan's weeks.
  const marks: Record<number, Record<string, boolean>> = {};
  if (ids.length) {
    const { data: markRows } = await supabase
      .from("hq_day_marks")
      .select("student_id, day, track, achieved")
      .in("student_id", ids)
      .gte("day", addDays(day, -45))
      .lte("day", day)
      .returns<{ student_id: number; day: string; track: string; achieved: boolean }[]>();
    for (const r of markRows ?? []) {
      if (r.track === "fixed" || r.track === "moving") ((marks[r.student_id] ??= {})[`${r.track}:${r.day}`] = r.achieved);
    }
  }

  const marksOf = (id: number, track: "fixed" | "moving") =>
    Object.fromEntries(
      Object.entries(marks[id] ?? {})
        .filter(([k]) => k.startsWith(`${track}:`))
        .map(([k, v]) => [k.slice(track.length + 1), v])
    );

  const plans: Record<number, StudentPlan> = {};
  for (const id of ids) {
    const fixed = recs.get(`${id}-fixed`) ?? [];
    const moving = recs.get(`${id}-moving`) ?? [];
    const range = extent.get(id);
    const course = range ? ({ kind: "cycle", ...range } as const) : null;
    const lastMoving = moving[moving.length - 1];
    // Fixed review repeats the last fixed portion recorded before the day.
    const lastFixed = [...fixed].reverse().find((r) => r.day < day) ?? fixed[fixed.length - 1];
    const m = manualBy.get(id);
    if (m && settings.review_plan) {
      // Manual: the teacher's fixed portion, and the moving review round from its start.
      const perDay = m.day_amounts?.map((n) => (n == null ? null : Number(n))) ?? null;
      const days = perDay ? perDay.flatMap((n, d) => (n ? [d] : [])) : m.study_days;
      const since = m.updated_at.slice(0, 10);
      const fixedRange = m.fixed_from != null && m.fixed_to != null ? { from: m.fixed_from, to: m.fixed_to } : null;
      const movingCourse =
        m.move_start != null
          ? ({ kind: "cycle", from: m.move_start, to: Math.max(hifzEnd.get(id) ?? 0, TOTAL_AYAHS) } as const)
          : null;
      // Moves on from the last moving review recorded after the plan was set.
      const lastRow = (history ?? []).find((r) => r.student_id === id && r.part === "moving");
      const moved = lastRow && Date.parse(lastRow.recorded_at) > Date.parse(m.updated_at);
      const moveFrom = movingCourse ? (moved ? nextOnCourse(movingCourse, lastRow.to_ayah) : m.move_start) : null;
      plans[id] = {
        modes: { fixed: modes.get(`${id}-fixed`) ?? "ayah", moving: modes.get(`${id}-moving`) ?? "ayah" },
        marks: { fixed: marksOf(id, "fixed"), moving: marksOf(id, "moving") },
        fixed: fixedRange,
        fixedPlan: fixedRange
          ? planFromRecords({ kind: "cycle", ...fixedRange }, fixedRange.from, day, fixed, {
              daily: measure(fixedRange.from, fixedRange.to),
              since,
              days,
            })
          : null,
        moving: movingCourse
          ? planFromRecords(movingCourse, moveFrom, day, moving, {
              daily: Number(m.daily_pages),
              ayahs: m.daily_ayahs,
              days,
              perDay,
              since,
            })
          : null,
        manual: {
          fixed: fixedRange,
          start: m.move_start,
          value: { ayahs: m.daily_ayahs, daily: Number(m.daily_pages), days: m.study_days, perDay },
        },
      };
      continue;
    }
    plans[id] = {
      manual: null,
      modes: { fixed: modes.get(`${id}-fixed`) ?? "ayah", moving: modes.get(`${id}-moving`) ?? "ayah" },
      marks: { fixed: marksOf(id, "fixed"), moving: marksOf(id, "moving") },
      fixed: settings.review_plan && lastFixed ? { from: lastFixed.from, to: lastFixed.to } : null,
      // The fixed portion repeats: a loop over exactly that portion.
      fixedPlan:
        settings.review_plan && lastFixed
          ? planFromRecords({ kind: "cycle", from: lastFixed.from, to: lastFixed.to }, lastFixed.from, day, fixed)
          : null,
      moving: !settings.review_plan ? null : planFromRecords(course, course && lastMoving ? nextOnCourse(course, lastMoving.to) : null, day, moving),
    };
  }

  return (
    <>
      <PageHeader title="المراجعة" subtitle={`${formatDay(day)} - ${formatHijri(day)}`}>
        <DayPicker
          base={PATH}
          halaqat={halaqat}
          halaqaId={halaqaId}
          day={day}
          prev={addDays(day, -1)}
          next={nextDay <= now ? nextDay : null}
          max={now}
        />
      </PageHeader>

      {!students || students.length === 0 ? (
        <Card>
          <Empty icon={Users} title="لا يوجد طلاب في هذه الحلقة">
            <Link href={`${BASE}/students/new?h=${halaqaId}`} className={`${btn.primary} mt-3`}>
              تسجيل طالب
            </Link>
          </Empty>
        </Card>
      ) : (
        <ReviewBoard
          key={`${halaqaId}-${day}`}
          halaqaId={halaqaId}
          day={day}
          students={students.map((s) => ({ id: s.id, name: s.full_name }))}
          records={records ?? []}
          plans={plans}
          canDelete={canDelete}
          canEdit={canEdit}
          planView={{ on: settings.review_plan, week: settings.review_week, month: settings.review_month }}
        />
      )}
    </>
  );
}

export default function MurajaPage({ searchParams }: PageProps<"/apps/halaqat/muraja">) {
  return (
    <Suspense fallback={<Loading />}>
      <Reviews searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
