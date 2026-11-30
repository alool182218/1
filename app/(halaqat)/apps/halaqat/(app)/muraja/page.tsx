import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookMarked, Users } from "lucide-react";
import { getStaff } from "../../_lib/auth";
import { BASE } from "../../_lib/supabase";
import { addDays, formatDay, formatHijri, isIsoDate, today } from "../../_lib/dates";
import type { Review } from "../../_lib/review";
import { can, getSettings } from "../../_lib/settings";
import { Card, Empty, ErrorNote, Loading, PageHeader, btn } from "../../_components/ui";
import { DayPicker } from "../day-picker";
import { ReviewBoard } from "./board";
import { reviewPlans } from "./plans";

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

  const { data: students } = await supabase
    .from("hq_students")
    .select("id, full_name")
    .eq("halaqa_id", halaqaId)
    .eq("active", true)
    .order("full_name");
  const ids = (students ?? []).map((s) => s.id);

  const [{ data: records }, settings, canDelete, canEdit] = await Promise.all([
    supabase
      .from("hq_reviews")
      .select("id, student_id, day, part, from_ayah, to_ayah, entry")
      .eq("halaqa_id", halaqaId)
      .eq("day", day)
      .order("id")
      .returns<Review[]>(),
    getSettings(),
    can("teacher_delete_records"),
    can("teacher_edit_records"),
  ]);
  const plans = await reviewPlans(supabase, ids, day, settings.review_plan);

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
