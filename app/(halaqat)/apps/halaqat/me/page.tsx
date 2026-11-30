import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, BookOpenCheck, CalendarCheck, ClipboardList, LogOut, MessageSquareText, Repeat, UserRound } from "lucide-react";
import { InstallButton } from "@/components/install-button";
import { getMember } from "../_lib/auth";
import { getSettings } from "../_lib/settings";
import { BASE } from "../_lib/supabase";
import { addDays, formatDay, formatHijri, formatShort, formatWeekday, today } from "../_lib/dates";
import { fmtPages, measure, weekStart, type Plan } from "../_lib/plan";
import { ayahRangeLabel, toIndex } from "../_lib/quran";
import { PART, type ReviewPart } from "../_lib/review";
import { STATUS, STATUSES, attendanceRate, emptyCounts } from "../_lib/status";
import { ROLE_LABEL, type AttendanceStatus } from "../_lib/types";
import { Badge, Card, Empty, Loading, btn } from "../_components/ui";
import { PlanTables, type PlanTrack } from "../_components/plan-ui";
import { hifzPlans } from "../(app)/hifz/view";
import { reviewPlans } from "../(app)/muraja/plans";
import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "صفحة الطالب" };

type Rec = { day: string; surah: number; from_ayah: number; to_ayah: number; note: string | null };
type Rev = { day: string; part: ReviewPart; from_ayah: number; to_ayah: number };
type Att = { day: string; status: AttendanceStatus; note: string | null };
type Mark = { day: string; track: "hifz" | "fixed" | "moving"; achieved: boolean };

const TRACK_LABEL = { hifz: "الحفظ", fixed: "المراجعة الثابتة", moving: "المراجعة المتحركة" } as const;

function Section({ icon: Icon, title, children }: { icon: typeof Bell; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-bold">
        <Icon size={16} strokeWidth={1.75} className="text-primary" aria-hidden />
        {title}
      </h2>
      <div className="p-4">{children}</div>
    </Card>
  );
}

function MarkBadge({ value }: { value: boolean | undefined }) {
  if (value === undefined) return null;
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] text-white ${value ? "bg-present" : "bg-absent"}`}>{value ? "أنجز" : "لم ينجز"}</span>
  );
}

/** Today's portion of a plan, e.g. "الملك 1-15 (1 ص)". */
function todayPortion(plan: Plan | null | undefined, day: string) {
  const d = plan?.days.find((x) => x.day === day);
  if (!d || d.ranges.length === 0 || d.status === "missed") return null;
  return `${d.ranges.map((r) => ayahRangeLabel(r.from, r.to)).join("، ")} (${fmtPages(d.size)})`;
}

async function StudentPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { supabase, profile } = await getMember();
  if (profile.role !== "student" && profile.role !== "guardian") redirect(BASE);
  const settings = await getSettings();
  const isGuardian = profile.role === "guardian";

  if (!(isGuardian ? settings.portal_guardian : settings.portal_student)) {
    return (
      <Card>
        <Empty icon={UserRound} title="الدخول غير متاح حالياً">
          أوقفت الإدارة صفحة {ROLE_LABEL[profile.role]}. تواصل مع إدارة الحلقات.
        </Empty>
      </Card>
    );
  }

  // Row level security returns only this account's student(s).
  const { data: students } = await supabase
    .from("hq_students")
    .select("id, full_name, halaqa_id")
    .eq("active", true)
    .order("full_name");
  if (!students || students.length === 0) {
    return (
      <Card>
        <Empty icon={UserRound} title="لم يُربط حسابك بطالب بعد">
          تواصل مع إدارة الحلقات.
        </Empty>
      </Card>
    );
  }

  const { s } = await searchParams;
  const student = students.find((x) => String(x.id) === s) ?? students[0];
  const id = student.id;
  const day = today();
  const ws = weekStart(day);

  const [{ data: halaqa }, { data: hifz }, { data: reviews }, { data: attendance }, { data: markRows }, hifzBuilt, reviewBuilt] =
    await Promise.all([
      student.halaqa_id
        ? supabase.from("hq_halaqat").select("name, schedule, location").eq("id", student.halaqa_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("hq_recitations")
        .select("day, surah, from_ayah, to_ayah, note")
        .eq("student_id", id)
        .eq("kind", "hifz")
        .order("day", { ascending: false })
        .order("id", { ascending: false })
        .limit(60)
        .returns<Rec[]>(),
      supabase
        .from("hq_reviews")
        .select("day, part, from_ayah, to_ayah")
        .eq("student_id", id)
        .order("day", { ascending: false })
        .order("id", { ascending: false })
        .limit(60)
        .returns<Rev[]>(),
      supabase
        .from("hq_attendance")
        .select("day, status, note")
        .eq("student_id", id)
        .order("day", { ascending: false })
        .limit(120)
        .returns<Att[]>(),
      supabase
        .from("hq_day_marks")
        .select("day, track, achieved")
        .eq("student_id", id)
        .gte("day", addDays(day, -45))
        .returns<Mark[]>(),
      settings.hifz_plan ? hifzPlans(supabase, [id], day) : Promise.resolve(null),
      reviewPlans(supabase, [id], day, settings.review_plan),
    ]);

  const hifzPlan = hifzBuilt?.plans[id]?.schedule ?? null;
  const rp = reviewBuilt[id];
  const marks = { hifz: {}, fixed: {}, moving: {} } as Record<Mark["track"], Record<string, boolean>>;
  for (const m of markRows ?? []) marks[m.track][m.day] = m.achieved;

  // Today's portion.
  const portions = [
    { icon: BookOpenCheck, label: "الحفظ", text: todayPortion(hifzPlan, day) },
    { icon: Repeat, label: "المراجعة الثابتة", text: todayPortion(rp?.fixedPlan, day) },
    { icon: Repeat, label: "المراجعة المتحركة", text: todayPortion(rp?.moving, day) },
  ].filter((p) => p.text);

  // This week, Sunday to Thursday.
  const week = [0, 1, 2, 3, 4].map((n) => addDays(ws, n));
  const attBy = new Map((attendance ?? []).map((a) => [a.day, a]));
  const hifzPages = (d: string) =>
    (hifz ?? [])
      .filter((r) => r.day === d)
      .reduce((sum, r) => {
        const a = toIndex(r.surah, r.from_ayah);
        const b = toIndex(r.surah, r.to_ayah);
        return a && b ? sum + measure(a, b) : sum;
      }, 0);
  const reviewPages = (d: string) =>
    (reviews ?? []).filter((r) => r.day === d).reduce((sum, r) => sum + measure(r.from_ayah, r.to_ayah), 0);
  const reviewMark = (d: string) => {
    const v = [marks.fixed[d], marks.moving[d]].filter((x) => x !== undefined);
    return v.length === 0 ? undefined : v.every(Boolean);
  };
  const weekHifz = week.reduce((s, d) => s + hifzPages(d), 0);
  const weekReview = week.reduce((s, d) => s + reviewPages(d), 0);

  // Alerts: the last two weeks.
  const since = addDays(day, -14);
  const alerts = [
    ...(attendance ?? [])
      .filter((a) => a.day >= since && (a.status === "absent" || a.status === "late"))
      .map((a) => ({ day: a.day, text: a.status === "absent" ? "غياب" : "تأخر", tone: STATUS[a.status].soft })),
    ...(markRows ?? [])
      .filter((m) => m.day >= since && !m.achieved)
      .map((m) => ({ day: m.day, text: `لم ينجز ${TRACK_LABEL[m.track]}`, tone: "bg-absent/10 text-absent" })),
  ].sort((a, b) => b.day.localeCompare(a.day));

  // Attendance in the last 30 days.
  const counts = emptyCounts();
  for (const a of attendance ?? []) if (a.day >= addDays(day, -30)) counts[a.status]++;
  const rate = attendanceRate(counts);

  // Teacher's notes.
  const notes = [
    ...(hifz ?? []).filter((r) => r.note).map((r) => ({ day: r.day, about: `الحفظ: ${ayahRangeLabel(toIndex(r.surah, r.from_ayah) ?? 1, toIndex(r.surah, r.to_ayah) ?? 1)}`, note: r.note! })),
    ...(attendance ?? []).filter((a) => a.note).map((a) => ({ day: a.day, about: `الحضور: ${STATUS[a.status].label}`, note: a.note! })),
  ]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, 10);

  const tracks = (list: (PlanTrack | null)[]) => list.filter((t): t is PlanTrack => t !== null);
  const hifzTracks = tracks([
    hifzPlan ? { plan: hifzPlan, mark: { studentId: id, track: "hifz", marks: marks.hifz, readOnly: true } } : null,
  ]);
  const reviewTracks = tracks([
    rp?.fixedPlan ? { label: "ثابت", plan: rp.fixedPlan, mark: { studentId: id, track: "fixed", marks: marks.fixed, readOnly: true } } : null,
    rp?.moving ? { label: "متحرك", plan: rp.moving, mark: { studentId: id, track: "moving", marks: marks.moving, readOnly: true } } : null,
  ]);
  const showPlans = settings.portal_plan && (settings.hifz_week || settings.hifz_month || settings.review_week || settings.review_month);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h1 className="text-lg font-bold">{student.full_name}</h1>
        <p className="text-xs text-muted">
          {formatDay(day)} - {formatHijri(day)}
        </p>
        {students.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {students.map((x) => (
              <Link
                key={x.id}
                href={`${BASE}/me?s=${x.id}`}
                className={`h-7 rounded-md px-2.5 text-xs leading-7 ${x.id === id ? "bg-primary-soft font-bold text-primary" : "bg-surface text-muted"}`}
              >
                {x.full_name}
              </Link>
            ))}
          </div>
        )}
      </div>

      <Section icon={CalendarCheck} title="الجدول">
        {halaqa ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">الحلقة</dt>
              <dd>{halaqa.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">المواعيد</dt>
              <dd>{halaqa.schedule || "-"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">المكان</dt>
              <dd>{halaqa.location || "-"}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted">لم يُسجّل في حلقة بعد.</p>
        )}
      </Section>

      <Section icon={BookOpenCheck} title="ورد اليوم">
        {portions.length === 0 ? (
          <p className="text-sm text-muted">لا يوجد ورد محدد لليوم.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {portions.map((p) => (
              <li key={p.label} className="flex flex-wrap gap-x-2">
                <span className="w-32 shrink-0 text-muted">{p.label}</span>
                <span>{p.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={Bell} title="التنبيهات">
        {alerts.length === 0 ? (
          <p className="text-sm text-muted">لا توجد تنبيهات في آخر أسبوعين.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {alerts.map((a, i) => (
              <li key={i}>
                <Badge className={a.tone}>
                  {a.text} - {formatWeekday(a.day)} {formatShort(a.day)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={ClipboardList} title="التقرير الأسبوعي">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-muted">
              <tr className="border-b border-line text-right">
                <th className="py-1.5 font-normal">اليوم</th>
                <th className="py-1.5 font-normal">الحضور</th>
                <th className="py-1.5 font-normal">الحفظ</th>
                <th className="py-1.5 font-normal">المراجعة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {week.map((d) => {
                const a = attBy.get(d);
                const h = hifzPages(d);
                const r = reviewPages(d);
                return (
                  <tr key={d} className={d === day ? "bg-primary-soft/40" : ""}>
                    <td className="py-1.5">
                      {formatWeekday(d)} <span className="text-muted">{formatShort(d)}</span>
                    </td>
                    <td className="py-1.5">{a ? <span className={STATUS[a.status].text}>{STATUS[a.status].label}</span> : <span className="text-muted">-</span>}</td>
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        {h > 0 ? fmtPages(h) : "-"}
                        <MarkBadge value={marks.hifz[d]} />
                      </span>
                    </td>
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        {r > 0 ? fmtPages(r) : "-"}
                        <MarkBadge value={reviewMark(d)} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-bold">
                <td className="py-1.5">المجموع</td>
                <td className="py-1.5">
                  {week.filter((d) => ["present", "late"].includes(attBy.get(d)?.status ?? "")).length} أيام حضور
                </td>
                <td className="py-1.5">{fmtPages(weekHifz)}</td>
                <td className="py-1.5">{fmtPages(weekReview)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Section>

      {showPlans && hifzTracks.length > 0 && (settings.hifz_week || settings.hifz_month) && (
        <Section icon={BookOpenCheck} title="خطة الحفظ">
          <PlanTables tracks={hifzTracks} today={day} show={{ week: settings.hifz_week, month: settings.hifz_month }} />
        </Section>
      )}
      {showPlans && reviewTracks.length > 0 && (settings.review_week || settings.review_month) && (
        <Section icon={Repeat} title="خطة المراجعة">
          <PlanTables tracks={reviewTracks} today={day} show={{ week: settings.review_week, month: settings.review_month }} />
        </Section>
      )}

      <Section icon={CalendarCheck} title="الحضور - آخر 30 يوماً">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {STATUSES.map((st) => (
            <Badge key={st} className={STATUS[st].soft}>
              {STATUS[st].label} {counts[st]}
            </Badge>
          ))}
          {rate !== null && <span className="mr-auto font-bold">نسبة الحضور {rate}%</span>}
        </div>
      </Section>

      <Section icon={Repeat} title="آخر التسجيلات">
        {(hifz ?? []).length + (reviews ?? []).length === 0 ? (
          <p className="text-sm text-muted">لا توجد تسجيلات بعد.</p>
        ) : (
          <ul className="divide-y divide-line text-xs">
            {[
              ...(hifz ?? []).map((r) => {
                const a = toIndex(r.surah, r.from_ayah) ?? 1;
                const b = toIndex(r.surah, r.to_ayah) ?? a;
                return { day: r.day, kind: "حفظ", label: ayahRangeLabel(a, b), size: measure(a, b) };
              }),
              ...(reviews ?? []).map((r) => ({
                day: r.day,
                kind: `مراجعة ${PART[r.part].label}`,
                label: ayahRangeLabel(r.from_ayah, r.to_ayah),
                size: measure(r.from_ayah, r.to_ayah),
              })),
            ]
              .sort((x, y) => y.day.localeCompare(x.day))
              .slice(0, 15)
              .map((r, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                  <span className="w-24 shrink-0 text-muted">
                    {formatWeekday(r.day)} {formatShort(r.day)}
                  </span>
                  <span className="w-28 shrink-0">{r.kind}</span>
                  <span className="min-w-0 flex-1">{r.label}</span>
                  <span className="shrink-0 tabular-nums text-muted">{fmtPages(r.size)}</span>
                </li>
              ))}
          </ul>
        )}
      </Section>

      {settings.portal_notes && (
        <Section icon={MessageSquareText} title="ملاحظات المعلم">
          {notes.length === 0 ? (
            <p className="text-sm text-muted">لا توجد ملاحظات.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {notes.map((n, i) => (
                <li key={i} className="space-y-0.5 py-2">
                  <p className="text-xs text-muted">
                    {formatWeekday(n.day)} {formatShort(n.day)} - {n.about}
                  </p>
                  <p>{n.note}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}

async function Account() {
  const { profile } = await getMember();
  return (
    <div className="flex items-center gap-2">
      <div className="text-left">
        <p className="text-xs font-bold">{profile.full_name}</p>
        <p className="text-[11px] text-muted">{ROLE_LABEL[profile.role]}</p>
      </div>
      <form action={signOut}>
        <button type="submit" aria-label="تسجيل الخروج" title="تسجيل الخروج" className={btn.ghost}>
          <LogOut size={16} strokeWidth={1.75} />
        </button>
      </form>
    </div>
  );
}

export default function MePage({ searchParams }: PageProps<"/apps/halaqat/me">) {
  return (
    <div className="min-h-dvh">
      <header className="no-print sticky top-0 z-10 flex h-12 items-center justify-between border-b border-line bg-surface px-4">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pwa/halaqat/icon/192" alt="" width={28} height={28} className="size-7 rounded-lg" />
          <span className="text-sm font-bold">حلقات القرآن</span>
        </div>
        <div className="flex items-center gap-1">
          <InstallButton className={btn.ghost} label="تثبيت" />
          <Suspense>
            <Account />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-5">
        <Suspense fallback={<Loading />}>
          <StudentPage searchParams={searchParams as Promise<{ s?: string }>} />
        </Suspense>
      </main>
    </div>
  );
}
