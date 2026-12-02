import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { BookOpen, CalendarCheck, ChartColumn, Check, ListChecks, Repeat, X } from "lucide-react";
import { getStaff } from "../../_lib/auth";
import { can } from "../../_lib/settings";
import { BASE } from "../../_lib/supabase";
import { formatShort, isIsoDate, monthStart, today } from "../../_lib/dates";
import { measure } from "../../_lib/plan";
import { toIndex } from "../../_lib/quran";
import { nameStarts } from "../../_lib/text";
import { NameSearch } from "./name-search";
import { StudentReport } from "./student-report";
import { STATUS, STATUSES, attendanceRate, emptyCounts } from "../../_lib/status";
import type { AttendanceStatus } from "../../_lib/types";
import { Card, Empty, ErrorNote, Field, Loading, PageHeader, btn, inputCls } from "../../_components/ui";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "التقارير" };

type Search = { h?: string; from?: string; to?: string; q?: string; s?: string };
type Tally = { done: number; missed: number };
type Row = {
  id: number;
  name: string;
  halaqa: string;
  counts: Record<AttendanceStatus, number>;
  hifzTimes: number;
  hifzPages: number;
  fixedPages: number;
  movingPages: number;
  hifzPlan: Tally;
  reviewPlan: Tally;
};

const tally = (): Tally => ({ done: 0, missed: 0 });
const pct = (t: Tally) => (t.done + t.missed === 0 ? null : Math.round((t.done / (t.done + t.missed)) * 100));
const pages = (n: number) => (n === 0 ? 0 : Math.round(n * 2) / 2);

function rateClass(rate: number | null) {
  if (rate === null) return "text-muted";
  if (rate >= 90) return "text-present";
  if (rate >= 75) return "text-late";
  return "text-absent";
}

const Zero = () => <span className="text-muted/50">0</span>;

function PlanCell({ t }: { t: Tally }) {
  if (t.done + t.missed === 0) return <span className="text-muted/50">-</span>;
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span className="inline-flex items-center gap-0.5 text-present">
        <Check size={12} strokeWidth={2.5} aria-label="أنجز" />
        {t.done}
      </span>
      <span className="inline-flex items-center gap-0.5 text-absent">
        <X size={12} strokeWidth={2.5} aria-label="لم ينجز" />
        {t.missed}
      </span>
    </span>
  );
}

function Stat({ icon: Icon, label, value, note, className = "" }: { icon: typeof Check; label: string; value: string; note?: string; className?: string }) {
  return (
    <Card className="p-3">
      <p className="flex items-center gap-1 text-xs text-muted">
        <Icon size={13} strokeWidth={2} aria-hidden />
        {label}
      </p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${className}`}>{value}</p>
      {note && <p className="text-[11px] text-muted">{note}</p>}
    </Card>
  );
}

async function Report({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase } = await getStaff();
  if (!(await can("teacher_reports"))) {
    return <p className="text-sm text-muted">التقارير غير متاحة للمعلمين. تواصل مع الإدارة.</p>;
  }
  const sp = await searchParams;

  const now = today();
  let from = isIsoDate(sp.from) ? sp.from : monthStart(now);
  let to = isIsoDate(sp.to) ? sp.to : now;
  if (from > to) [from, to] = [to, from];

  const { data: halaqat } = await supabase.from("hq_halaqat").select("id, name").order("name");
  const halaqaName = new Map((halaqat ?? []).map((h) => [h.id, h.name]));
  const halaqaId = sp.h && halaqaName.has(Number(sp.h)) ? Number(sp.h) : null;
  const params = (extra: Record<string, string> = {}) =>
    new URLSearchParams({ ...(halaqaId ? { h: String(halaqaId) } : {}), from, to, ...extra }).toString();

  // One student: their own report over the period.
  const sid = Number(sp.s);
  if (Number.isInteger(sid) && sid > 0) {
    return (
      <StudentReport supabase={supabase} id={sid} from={from} to={to} max={now} back={`${BASE}/reports?${params()}`} halaqat={halaqaName} />
    );
  }

  let recQuery = supabase
    .from("hq_recitations")
    .select("student_id, surah, from_ayah, to_ayah")
    .eq("kind", "hifz")
    .gte("day", from)
    .lte("day", to)
    .limit(20000);
  let revQuery = supabase.from("hq_reviews").select("student_id, part, from_ayah, to_ayah").gte("day", from).lte("day", to).limit(20000);
  if (halaqaId) {
    recQuery = recQuery.eq("halaqa_id", halaqaId);
    revQuery = revQuery.eq("halaqa_id", halaqaId);
  }

  const [{ data: totals, error }, { data: students }, { data: recs }, { data: reviews }, { data: marks }] = await Promise.all([
    supabase.rpc("hq_attendance_report", { p_from: from, p_to: to, p_halaqa: halaqaId }),
    supabase.from("hq_students").select("id, full_name, halaqa_id, active"),
    recQuery.returns<{ student_id: number; surah: number; from_ayah: number; to_ayah: number }[]>(),
    revQuery.returns<{ student_id: number; part: "fixed" | "moving"; from_ayah: number; to_ayah: number }[]>(),
    supabase
      .from("hq_day_marks")
      .select("student_id, track, achieved")
      .gte("day", from)
      .lte("day", to)
      .limit(20000)
      .returns<{ student_id: number; track: "hifz" | "fixed" | "moving"; achieved: boolean }[]>(),
  ]);

  const studentById = new Map((students ?? []).map((s) => [s.id, s]));
  const rowById = new Map<number, Row>();
  const row = (id: number) => {
    let r = rowById.get(id);
    if (!r) {
      const s = studentById.get(id);
      r = {
        id,
        name: s?.full_name ?? "طالب منقول",
        halaqa: s?.halaqa_id ? (halaqaName.get(s.halaqa_id) ?? "-") : "-",
        counts: emptyCounts(),
        hifzTimes: 0,
        hifzPages: 0,
        fixedPages: 0,
        movingPages: 0,
        hifzPlan: tally(),
        reviewPlan: tally(),
      };
      rowById.set(id, r);
    }
    return r;
  };

  // Every active student in scope is listed, even with nothing recorded yet.
  for (const s of students ?? []) if (s.active && (!halaqaId || s.halaqa_id === halaqaId)) row(s.id);
  for (const t of (totals ?? []) as { student_id: number; present: number; late: number; excused: number; absent: number }[]) {
    row(t.student_id).counts = { present: t.present, late: t.late, excused: t.excused, absent: t.absent };
  }
  for (const r of recs ?? []) {
    const a = toIndex(r.surah, r.from_ayah);
    const b = toIndex(r.surah, r.to_ayah);
    const x = row(r.student_id);
    x.hifzTimes++;
    if (a && b) x.hifzPages += measure(a, b);
  }
  for (const r of reviews ?? []) {
    const x = row(r.student_id);
    if (r.part === "fixed") x.fixedPages += measure(r.from_ayah, r.to_ayah);
    else x.movingPages += measure(r.from_ayah, r.to_ayah);
  }
  for (const m of marks ?? []) {
    // Marks of students outside the chosen circle are left out.
    if (halaqaId && !rowById.has(m.student_id)) continue;
    const x = row(m.student_id);
    const t = m.track === "hifz" ? x.hifzPlan : x.reviewPlan;
    if (m.achieved) t.done++;
    else t.missed++;
  }

  // Search: students whose name starts with what was typed.
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const names = [...rowById.values()].map((r) => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const rows = [...rowById.values()]
    .filter((r) => !q || nameStarts(r.name, q))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));

  const sum = emptyCounts();
  const total = { hifzTimes: 0, hifzPages: 0, fixedPages: 0, movingPages: 0, hifzPlan: tally(), reviewPlan: tally() };
  for (const r of rows) {
    for (const s of STATUSES) sum[s] += r.counts[s];
    total.hifzTimes += r.hifzTimes;
    total.hifzPages += r.hifzPages;
    total.fixedPages += r.fixedPages;
    total.movingPages += r.movingPages;
    total.hifzPlan.done += r.hifzPlan.done;
    total.hifzPlan.missed += r.hifzPlan.missed;
    total.reviewPlan.done += r.reviewPlan.done;
    total.reviewPlan.missed += r.reviewPlan.missed;
  }
  const overall = attendanceRate(sum);
  const hifzRate = pct(total.hifzPlan);
  const reviewRate = pct(total.reviewPlan);

  const th = "px-3 py-2 text-center font-bold";
  const group = "border-x border-line px-3 py-1.5 text-center font-bold text-ink";

  return (
    <>
      <form className="no-print mb-4 flex flex-wrap items-end gap-3">
        <Field label="بحث">
          <NameSearch names={names} initial={q} />
        </Field>
        <Field label="الحلقة">
          <select name="h" defaultValue={halaqaId ?? ""} className={`${inputCls} w-auto min-w-40`}>
            <option value="">كل الحلقات</option>
            {(halaqat ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="من">
          <input type="date" name="from" defaultValue={from} max={now} className={`${inputCls} w-auto`} />
        </Field>
        <Field label="إلى">
          <input type="date" name="to" defaultValue={to} max={now} className={`${inputCls} w-auto`} />
        </Field>
        <button type="submit" className={btn.primary}>
          عرض التقرير
        </button>
        <span className="mr-auto">
          <PrintButton />
        </span>
      </form>

      <p className="mb-3 text-sm text-muted">
        {halaqaId ? halaqaName.get(halaqaId) : "كل الحلقات"} - من {formatShort(from)} إلى {formatShort(to)}
        {q && ` - بحث: ${q}`}
      </p>

      {error ? (
        <ErrorNote>تعذّر إنشاء التقرير.</ErrorNote>
      ) : rows.length === 0 ? (
        <Card>
          <Empty icon={ChartColumn} title={q ? "لا يوجد طالب بهذا الاسم" : "لا يوجد طلاب أو سجلات في هذه الفترة"} />
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat
              icon={CalendarCheck}
              label="نسبة الحضور"
              value={overall === null ? "-" : `${overall}%`}
              note={`غياب ${sum.absent} - تأخر ${sum.late}`}
              className={rateClass(overall)}
            />
            <Stat icon={BookOpen} label="الحفظ" value={`${pages(total.hifzPages)} ص`} note={`${total.hifzTimes} تسميع`} />
            <Stat icon={Repeat} label="المراجعة الثابتة" value={`${pages(total.fixedPages)} ص`} />
            <Stat icon={Repeat} label="المراجعة المتحركة" value={`${pages(total.movingPages)} ص`} />
            <Stat
              icon={ListChecks}
              label="خطة الحفظ"
              value={hifzRate === null ? "-" : `${hifzRate}%`}
              note={`أنجز ${total.hifzPlan.done} - لم ينجز ${total.hifzPlan.missed}`}
              className={rateClass(hifzRate)}
            />
            <Stat
              icon={ListChecks}
              label="خطة المراجعة"
              value={reviewRate === null ? "-" : `${reviewRate}%`}
              note={`أنجز ${total.reviewPlan.done} - لم ينجز ${total.reviewPlan.missed}`}
              className={rateClass(reviewRate)}
            />
          </div>

          <Card className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-line text-muted">
                <tr className="border-b border-line bg-canvas/60">
                  <th colSpan={halaqaId ? 1 : 2} />
                  <th colSpan={5} className={group}>
                    الحضور
                  </th>
                  <th colSpan={2} className={group}>
                    الحفظ
                  </th>
                  <th colSpan={2} className={group}>
                    المراجعة (صفحة)
                  </th>
                  <th colSpan={2} className={group}>
                    الخطة: أنجز / لم ينجز
                  </th>
                </tr>
                <tr>
                  <th className="px-4 py-2 text-right font-bold">الطالب</th>
                  {!halaqaId && <th className="px-3 py-2 text-right font-bold">الحلقة</th>}
                  {STATUSES.map((s) => (
                    <th key={s} className={`${th} ${STATUS[s].text}`}>
                      {STATUS[s].label}
                    </th>
                  ))}
                  <th className={th}>النسبة</th>
                  <th className={th}>تسميع</th>
                  <th className={th}>صفحات</th>
                  <th className={th}>ثابتة</th>
                  <th className={th}>متحركة</th>
                  <th className={th}>الحفظ</th>
                  <th className={th}>المراجعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const rate = attendanceRate(r.counts);
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap px-4 py-2">
                        <Link href={`${BASE}/reports?${params({ s: String(r.id) })}`} className="font-bold hover:text-primary">
                          {r.name}
                        </Link>
                      </td>
                      {!halaqaId && <td className="whitespace-nowrap px-3 py-2 text-muted">{r.halaqa}</td>}
                      {STATUSES.map((s) => (
                        <td key={s} className="px-3 py-2 text-center tabular-nums">
                          {r.counts[s] || <Zero />}
                        </td>
                      ))}
                      <td className={`px-3 py-2 text-center font-bold tabular-nums ${rateClass(rate)}`}>{rate === null ? "-" : `${rate}%`}</td>
                      <td className="px-3 py-2 text-center tabular-nums">{r.hifzTimes || <Zero />}</td>
                      <td className="px-3 py-2 text-center tabular-nums">{pages(r.hifzPages) || <Zero />}</td>
                      <td className="px-3 py-2 text-center tabular-nums">{pages(r.fixedPages) || <Zero />}</td>
                      <td className="px-3 py-2 text-center tabular-nums">{pages(r.movingPages) || <Zero />}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-center">
                        <PlanCell t={r.hifzPlan} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-center">
                        <PlanCell t={r.reviewPlan} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
                <tr>
                  <td className="px-4 py-2.5" colSpan={halaqaId ? 1 : 2}>
                    المجموع ({rows.length} طالب)
                  </td>
                  {STATUSES.map((s) => (
                    <td key={s} className="px-3 py-2.5 text-center tabular-nums">
                      {sum[s]}
                    </td>
                  ))}
                  <td className={`px-3 py-2.5 text-center tabular-nums ${rateClass(overall)}`}>{overall === null ? "-" : `${overall}%`}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{total.hifzTimes}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{pages(total.hifzPages)}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{pages(total.fixedPages)}</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{pages(total.movingPages)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-center">
                    <PlanCell t={total.hifzPlan} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-center">
                    <PlanCell t={total.reviewPlan} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </Card>
          <p className="mt-2 text-[11px] text-muted">
            نسبة الحضور = (حاضر + متأخر) من الأيام المسجلة. الخطة: أيام الخطة التي علّم عليها المعلم أنجز أو لم ينجز، والمراجعة تجمع الثابتة والمتحركة.
          </p>
        </>
      )}
    </>
  );
}

export default function ReportsPage({ searchParams }: PageProps<"/apps/halaqat/reports">) {
  return (
    <>
      <PageHeader title="تقرير الطلاب" subtitle="الحضور والحفظ والمراجعة وإنجاز الخطة لكل طالب" />
      <Suspense fallback={<Loading />}>
        <Report searchParams={searchParams as Promise<Search>} />
      </Suspense>
    </>
  );
}
