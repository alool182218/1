import { Suspense } from "react";
import Link from "next/link";
import { BookMarked, Users } from "lucide-react";
import { getStaff } from "../../_lib/auth";
import { BASE } from "../../_lib/supabase";
import { addDays, formatDay, formatHijri, isIsoDate, today } from "../../_lib/dates";
import type { Recitation, RecitationKind, Surah } from "../../_lib/hifz";
import { Card, Empty, ErrorNote, Loading, PageHeader, btn } from "../../_components/ui";
import { DayPicker } from "../day-picker";
import { RecitationBoard, type HifzStudentPlan, type LastPosition } from "./board";
import type { DayRangeValue, RangeMode } from "../../_components/plan-ui";
import { can, getSettings } from "../../_lib/settings";
import { hifzDirection, nextOnCourse, planFromRecords, type Rec } from "../../_lib/plan";
import { toIndex } from "../../_lib/quran";

export type Search = { h?: string; d?: string };

const PAGE: Record<RecitationKind, { title: string; path: string }> = {
  hifz: { title: "الحفظ", path: `${BASE}/hifz` },
  muraja: { title: "المراجعة", path: `${BASE}/muraja` },
};

async function Recitations({ kind, searchParams }: { kind: RecitationKind; searchParams: Promise<Search> }) {
  const { title, path } = PAGE[kind];
  const { supabase, isAdmin } = await getStaff();
  const sp = await searchParams;

  const [{ data: halaqat, error }, { data: surahs }] = await Promise.all([
    supabase.from("hq_halaqat").select("id, name").eq("active", true).order("name"),
    supabase.from("hq_surahs").select("id, name, ayahs").order("id").returns<Surah[]>(),
  ]);

  if (error || !surahs) return <ErrorNote>تعذّر تحميل البيانات.</ErrorNote>;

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

  const [{ data: records }, { data: history }] = await Promise.all([
    supabase
      .from("hq_recitations")
      .select("id, student_id, day, kind, surah, from_ayah, to_ayah, grade, note, entry")
      .eq("halaqa_id", halaqaId)
      .eq("day", day)
      .eq("kind", kind)
      .order("id")
      .returns<Recitation[]>(),
    ids.length
      ? supabase
          .from("hq_recitations")
          .select("student_id, surah, to_ayah")
          .in("student_id", ids)
          .eq("kind", kind)
          .lte("day", day)
          .order("day", { ascending: false })
          .order("id", { ascending: false })
          .limit(2000)
      : Promise.resolve({ data: [] as { student_id: number; surah: number; to_ayah: number }[] }),
  ]);

  // Latest position of each student for this kind, up to the selected day.
  const last: Record<number, LastPosition> = {};
  for (const r of history ?? []) last[r.student_id] ??= { surah: r.surah, to_ayah: r.to_ayah };

  const [settings, canDelete, canEdit] = await Promise.all([
    getSettings(),
    can("teacher_delete_records"),
    can("teacher_edit_records"),
  ]);
  const built = kind === "hifz" && ids.length ? await hifzPlans(supabase, ids, day) : { plans: {}, modes: {} };
  // With the plan turned off, no portion or plan is shown (the entry mode still applies).
  const plans = settings.hifz_plan ? built.plans : {};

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
      if (r.track === "hifz") (marks[r.student_id] ??= {})[r.day] = r.achieved;
    }
  }

  const modes = built.modes;

  return (
    <>
      <PageHeader title={title} subtitle={`${formatDay(day)} - ${formatHijri(day)}`}>
        <DayPicker
          base={path}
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
        <RecitationBoard
          key={`${halaqaId}-${day}`}
          kind={kind}
          halaqaId={halaqaId}
          day={day}
          students={students.map((s) => ({ id: s.id, name: s.full_name }))}
          surahs={surahs}
          records={records ?? []}
          last={last}
          plans={plans}
          modes={modes}
          canDelete={canDelete}
          canEdit={canEdit}
          planView={{ week: settings.hifz_week, month: settings.hifz_month }}
          planOn={kind === "hifz" && settings.hifz_plan}
          marks={marks}
        />
      )}
    </>
  );
}

type Done = {
  student_id: number;
  day: string;
  surah: number;
  from_ayah: number;
  to_ayah: number;
  entry: RangeMode;
  recorded_at: string;
};
type ManualRow = {
  student_id: number;
  direction: "forward" | "backward";
  start_ayah: number;
  daily_pages: number;
  daily_ayahs: number | null;
  study_days: number[];
  day_amounts: (number | null)[] | null;
  day_ranges: (DayRangeValue | null)[] | null;
  week_range: DayRangeValue | null;
  updated_at: string;
};

/** Each student's memorization plan: their manual plan if set, else built from their records. */
export async function hifzPlans(supabase: Awaited<ReturnType<typeof getStaff>>["supabase"], ids: number[], day: string) {
  const [{ data: rows }, { data: manualRows }] = await Promise.all([
    supabase
      .from("hq_recitations")
      .select("student_id, day, surah, from_ayah, to_ayah, entry, recorded_at")
      .in("student_id", ids)
      .eq("kind", "hifz")
      .lte("day", day)
      .order("day", { ascending: false })
      .order("id", { ascending: false })
      .limit(5000)
      .returns<Done[]>(),
    supabase
      .from("hq_hifz_plans")
      .select("student_id, direction, start_ayah, daily_pages, daily_ayahs, study_days, day_amounts, day_ranges, week_range, updated_at")
      .in("student_id", ids)
      .returns<ManualRow[]>(),
  ]);

  // Oldest first, per student.
  const recs = new Map<number, Rec[]>();
  for (const r of [...(rows ?? [])].reverse()) {
    const from = toIndex(r.surah, r.from_ayah);
    const to = toIndex(r.surah, r.to_ayah);
    if (!from || !to) continue;
    const list = recs.get(r.student_id) ?? [];
    list.push({ day: r.day, from, to });
    recs.set(r.student_id, list);
  }

  // Rows come newest first: the first one per student is their last recording.
  const modes: Record<number, RangeMode> = {};
  const latest = new Map<number, Done>();
  for (const r of rows ?? []) {
    modes[r.student_id] ??= r.entry;
    if (!latest.has(r.student_id)) latest.set(r.student_id, r);
  }

  const out: Record<number, HifzStudentPlan> = {};
  const manualBy = new Map((manualRows ?? []).map((m) => [m.student_id, m]));

  for (const id of ids) {
    const list = recs.get(id) ?? [];
    const m = manualBy.get(id);
    if (m) {
      // Manual: from the set start, or on from the last recording made after it was set.
      const course = { kind: m.direction } as const;
      const last = latest.get(id);
      const lastTo = last ? toIndex(last.surah, last.to_ayah) : null;
      const moved = last && lastTo && Date.parse(last.recorded_at) > Date.parse(m.updated_at);
      const start = moved ? nextOnCourse(course, lastTo) : m.start_ayah;
      const daily = Number(m.daily_pages);
      const perDay = m.day_amounts?.map((n) => (n == null ? null : Number(n))) ?? null;
      const manual = { daily, ayahs: m.daily_ayahs, days: m.study_days, perDay, dayRanges: m.day_ranges };
      const schedule = planFromRecords(course, start, day, list, { ...manual, since: m.updated_at.slice(0, 10) });
      if (schedule)
        out[id] = { schedule, direction: m.direction, manual: { direction: m.direction, start: m.start_ayah, ...manual, weekRange: m.week_range } };
      continue;
    }
    if (list.length === 0) continue;
    const course = { kind: hifzDirection(list) } as const;
    const schedule = planFromRecords(course, nextOnCourse(course, list[list.length - 1].to), day, list);
    if (schedule) out[id] = { schedule, direction: course.kind, manual: null };
  }
  return { plans: out, modes };
}

/** Shared page body for the memorization and review sections. */
export function RecitationView({ kind, searchParams }: { kind: RecitationKind; searchParams: Promise<Search> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Recitations kind={kind} searchParams={searchParams} />
    </Suspense>
  );
}
