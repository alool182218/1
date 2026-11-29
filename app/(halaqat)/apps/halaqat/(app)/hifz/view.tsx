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
import { buildPlan, hijriMonth, measure, nextOnCourse, weekStart } from "../../_lib/plan";
import { toIndex } from "../../_lib/quran";
import { after, type HifzPlan } from "../../_lib/review";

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
      .select("id, student_id, day, kind, surah, from_ayah, to_ayah, grade, note")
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

  const plans = kind === "hifz" && ids.length ? await hifzPlans(supabase, ids, day) : {};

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
        />
      )}
    </>
  );
}

type Done = { student_id: number; day: string; surah: number; from_ayah: number; to_ayah: number; recorded_at: string };
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

/** Each student's memorization plan laid out for the week and month from `day`. */
async function hifzPlans(supabase: Awaited<ReturnType<typeof getStaff>>["supabase"], ids: number[], day: string) {
  const since = [weekStart(day), hijriMonth(day).start].sort()[0];
  const [{ data: rows }, { data: before }] = await Promise.all([
    supabase
      .from("hq_hifz_plans")
      .select("student_id, direction, start_ayah, weekly_pages, monthly_pages, updated_at")
      .in("student_id", ids)
      .returns<HifzPlan[]>(),
    supabase
      .from("hq_recitations")
      .select("student_id, day, surah, from_ayah, to_ayah, recorded_at")
      .in("student_id", ids)
      .eq("kind", "hifz")
      .lt("day", day)
      .order("day", { ascending: false })
      .order("id", { ascending: false })
      .limit(3000)
      .returns<Done[]>(),
  ]);

  const last = new Map<number, Done>();
  const done = new Map<number, { day: string; size: number }[]>();
  for (const r of before ?? []) {
    if (!last.has(r.student_id)) last.set(r.student_id, r);
    const from = toIndex(r.surah, r.from_ayah);
    const to = toIndex(r.surah, r.to_ayah);
    if (r.day >= since && from && to) {
      const list = done.get(r.student_id) ?? [];
      list.push({ day: r.day, size: measure(from, to) });
      done.set(r.student_id, list);
    }
  }

  const out: Record<number, HifzStudentPlan> = {};
  for (const raw of rows ?? []) {
    const p = { ...raw, weekly_pages: numOrNull(raw.weekly_pages), monthly_pages: numOrNull(raw.monthly_pages) };
    const course = { kind: p.direction } as const;
    const l = last.get(p.student_id);
    const lastIdx = l ? toIndex(l.surah, l.to_ayah) : null;
    const next = l && lastIdx && after(l.recorded_at, p.updated_at) ? nextOnCourse(course, lastIdx) : p.start_ayah;
    out[p.student_id] = {
      plan: p,
      next,
      schedule: buildPlan(course, next, { weekly: p.weekly_pages, monthly: p.monthly_pages }, day, done.get(p.student_id) ?? []),
    };
  }
  return out;
}

/** Shared page body for the memorization and review sections. */
export function RecitationView({ kind, searchParams }: { kind: RecitationKind; searchParams: Promise<Search> }) {
  return (
    <Suspense fallback={<Loading />}>
      <Recitations kind={kind} searchParams={searchParams} />
    </Suspense>
  );
}
