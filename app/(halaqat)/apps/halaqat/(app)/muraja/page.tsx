import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookMarked, Users } from "lucide-react";
import { getStaff } from "../../_lib/auth";
import { BASE } from "../../_lib/supabase";
import { addDays, formatDay, formatHijri, isIsoDate, today } from "../../_lib/dates";
import { pagesIn } from "../../_lib/quran";
import { nextAyah, planWeek, weekStart, type Review, type ReviewPlan } from "../../_lib/review";
import { Card, Empty, ErrorNote, Loading, PageHeader, btn } from "../../_components/ui";
import { DayPicker } from "../day-picker";
import { ReviewBoard, type StudentPlan } from "./board";

export const metadata: Metadata = { title: "المراجعة" };

type Search = { h?: string; d?: string };
const PATH = `${BASE}/muraja`;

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
  const week = weekStart(day);

  const { data: students } = await supabase
    .from("hq_students")
    .select("id, full_name")
    .eq("halaqa_id", halaqaId)
    .eq("active", true)
    .order("full_name");
  const ids = (students ?? []).map((s) => s.id);

  type Moving = { student_id: number; day: string; from_ayah: number; to_ayah: number; recorded_at: string };
  const [{ data: records }, { data: plans }, { data: moving }] = await Promise.all([
    supabase
      .from("hq_reviews")
      .select("id, student_id, day, part, from_ayah, to_ayah")
      .eq("halaqa_id", halaqaId)
      .eq("day", day)
      .order("id")
      .returns<Review[]>(),
    ids.length
      ? supabase
          .from("hq_review_plans")
          .select("student_id, fixed_from, fixed_to, move_from, move_to, move_start, weekly_pages, updated_at")
          .in("student_id", ids)
          .returns<ReviewPlan[]>()
      : Promise.resolve({ data: [] as ReviewPlan[] }),
    ids.length
      ? supabase
          .from("hq_reviews")
          .select("student_id, day, from_ayah, to_ayah, recorded_at")
          .in("student_id", ids)
          .eq("part", "moving")
          .lt("day", day)
          .order("day", { ascending: false })
          .order("id", { ascending: false })
          .limit(3000)
          .returns<Moving[]>()
      : Promise.resolve({ data: [] as Moving[] }),
  ]);

  // Before the selected day: where each student stopped, and how much they did this week.
  const last = new Map<number, Moving>();
  const doneThisWeek = new Map<number, number>();
  for (const r of moving ?? []) {
    if (!last.has(r.student_id)) last.set(r.student_id, r);
    if (r.day >= week) doneThisWeek.set(r.student_id, (doneThisWeek.get(r.student_id) ?? 0) + pagesIn(r.from_ayah, r.to_ayah));
  }

  const byStudent: Record<number, StudentPlan> = {};
  for (const p of plans ?? []) {
    const next = nextAyah(p, last.get(p.student_id));
    const done = doneThisWeek.get(p.student_id) ?? 0;
    byStudent[p.student_id] = {
      plan: p,
      next,
      doneThisWeek: done,
      week: next == null ? [] : planWeek(p, next, done, day),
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
          plans={byStudent}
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
