import Link from "next/link";
import { BookOpen, CalendarCheck, Check, ChevronRight, FileText, ListChecks, Repeat, X } from "lucide-react";
import { formatHijri, formatShort, formatWeekday } from "../../_lib/dates";
import { measure } from "../../_lib/plan";
import { ayahRangeLabel, toIndex } from "../../_lib/quran";
import { STATUS, STATUSES, attendanceRate, emptyCounts } from "../../_lib/status";
import type { createClient } from "../../_lib/supabase";
import { BASE } from "../../_lib/supabase";
import type { AttendanceStatus } from "../../_lib/types";
import { Badge, Card, Empty, Field, btn, inputCls } from "../../_components/ui";
import { PrintButton } from "./print-button";

type Client = Awaited<ReturnType<typeof createClient>>;
type Track = "hifz" | "fixed" | "moving";
type Day = {
  status?: AttendanceStatus;
  hifz: string[];
  fixed: string[];
  moving: string[];
  marks: Partial<Record<Track, boolean>>;
};

const pages = (n: number) => Math.round(n * 2) / 2;
const pct = (done: number, missed: number) => (done + missed === 0 ? null : Math.round((done / (done + missed)) * 100));
const rateClass = (rate: number | null) =>
  rate === null ? "text-muted" : rate >= 90 ? "text-present" : rate >= 75 ? "text-late" : "text-absent";

function Mark({ v }: { v?: boolean }) {
  if (v === undefined) return null;
  return v ? (
    <Badge className="bg-present/10 text-present">
      <Check size={11} strokeWidth={2.5} aria-hidden />
      أنجز
    </Badge>
  ) : (
    <Badge className="bg-absent/10 text-absent">
      <X size={11} strokeWidth={2.5} aria-hidden />
      لم ينجز
    </Badge>
  );
}

function Portions({ list, mark }: { list: string[]; mark?: boolean }) {
  if (list.length === 0 && mark === undefined) return <span className="text-muted/50">-</span>;
  return (
    <div className="space-y-1">
      {list.map((t, i) => (
        <p key={i} className="whitespace-nowrap font-bold">
          {t}
        </p>
      ))}
      <Mark v={mark} />
    </div>
  );
}

type Span = { from: number; to: number };

/** Portions joined: overlapping or touching ones become one span. */
function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const x of [...spans].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    if (last && x.from <= last.to + 1) last.to = Math.max(last.to, x.to);
    else out.push({ ...x });
  }
  return out;
}

/** A total cell: pages, then the joined portions, then the plan's achieved / not achieved days. */
function Total({ pages: p, spans, note, plan }: { pages: number; spans: Span[]; note?: string; plan?: { done: number; missed: number } }) {
  return (
    <div className="space-y-1">
      <p className="font-bold tabular-nums">
        {pages(p)} ص{note && <span className="font-normal text-muted"> - {note}</span>}
      </p>
      {merge(spans).map((x, i) => (
        <p key={i} className="whitespace-nowrap font-normal">
          {ayahRangeLabel(x.from, x.to)}
        </p>
      ))}
      {plan && plan.done + plan.missed > 0 && (
        <p className="flex gap-2 font-normal">
          <span className="text-present">أنجز {plan.done}</span>
          <span className="text-absent">لم ينجز {plan.missed}</span>
        </p>
      )}
    </div>
  );
}

/** One student's report over the period: totals, then each day's attendance, memorization, review and plan marks. */
export async function StudentReport({
  supabase,
  id,
  from,
  to,
  max,
  back,
  halaqat,
}: {
  supabase: Client;
  id: number;
  from: string;
  to: string;
  max: string;
  back: string;
  halaqat: Map<number, string>;
}) {
  const [{ data: student }, { data: att }, { data: recs }, { data: reviews }, { data: marks }] = await Promise.all([
    supabase.from("hq_students").select("id, full_name, halaqa_id").eq("id", id).maybeSingle(),
    supabase
      .from("hq_attendance")
      .select("day, status")
      .eq("student_id", id)
      .gte("day", from)
      .lte("day", to)
      .returns<{ day: string; status: AttendanceStatus }[]>(),
    supabase
      .from("hq_recitations")
      .select("day, surah, from_ayah, to_ayah")
      .eq("student_id", id)
      .eq("kind", "hifz")
      .gte("day", from)
      .lte("day", to)
      .order("id")
      .returns<{ day: string; surah: number; from_ayah: number; to_ayah: number }[]>(),
    supabase
      .from("hq_reviews")
      .select("day, part, from_ayah, to_ayah")
      .eq("student_id", id)
      .gte("day", from)
      .lte("day", to)
      .order("id")
      .returns<{ day: string; part: "fixed" | "moving"; from_ayah: number; to_ayah: number }[]>(),
    supabase
      .from("hq_day_marks")
      .select("day, track, achieved")
      .eq("student_id", id)
      .gte("day", from)
      .lte("day", to)
      .returns<{ day: string; track: Track; achieved: boolean }[]>(),
  ]);

  if (!student) {
    return (
      <Card>
        <Empty icon={FileText} title="الطالب غير موجود" />
      </Card>
    );
  }
  const halaqa = (student.halaqa_id && halaqat.get(student.halaqa_id)) || "-";

  const days = new Map<string, Day>();
  const at = (d: string) => {
    let x = days.get(d);
    if (!x) days.set(d, (x = { hifz: [], fixed: [], moving: [], marks: {} }));
    return x;
  };
  const counts = emptyCounts();
  for (const a of att ?? []) {
    at(a.day).status = a.status;
    counts[a.status]++;
  }
  let hifzPages = 0;
  const spans: Record<"hifz" | "fixed" | "moving", Span[]> = { hifz: [], fixed: [], moving: [] };
  const trackPlan = { hifz: { done: 0, missed: 0 }, fixed: { done: 0, missed: 0 }, moving: { done: 0, missed: 0 } };
  for (const r of recs ?? []) {
    const a = toIndex(r.surah, r.from_ayah);
    const b = toIndex(r.surah, r.to_ayah);
    if (!a || !b) continue;
    hifzPages += measure(a, b);
    spans.hifz.push({ from: a, to: b });
    at(r.day).hifz.push(ayahRangeLabel(a, b));
  }
  const reviewPages = { fixed: 0, moving: 0 };
  for (const r of reviews ?? []) {
    reviewPages[r.part] += measure(r.from_ayah, r.to_ayah);
    spans[r.part].push({ from: r.from_ayah, to: r.to_ayah });
    at(r.day)[r.part].push(ayahRangeLabel(r.from_ayah, r.to_ayah));
  }
  const plan = { hifz: { done: 0, missed: 0 }, review: { done: 0, missed: 0 } };
  for (const m of marks ?? []) {
    at(m.day).marks[m.track] = m.achieved;
    trackPlan[m.track][m.achieved ? "done" : "missed"]++;
    const t = m.track === "hifz" ? plan.hifz : plan.review;
    if (m.achieved) t.done++;
    else t.missed++;
  }
  const list = [...days.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  const rate = attendanceRate(counts);
  const hifzRate = pct(plan.hifz.done, plan.hifz.missed);
  const reviewRate = pct(plan.review.done, plan.review.missed);

  const stat = (Icon: typeof Check, label: string, value: string, note?: string, cls = "") => (
    <Card className="p-3">
      <p className="flex items-center gap-1 text-xs text-muted">
        <Icon size={13} strokeWidth={2} aria-hidden />
        {label}
      </p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${cls}`}>{value}</p>
      {note && <p className="text-[11px] text-muted">{note}</p>}
    </Card>
  );

  return (
    <>
      <Link href={back} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ChevronRight size={14} aria-hidden />
        تقرير كل الطلاب
      </Link>

      <form className="no-print mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="s" value={id} />
        <Field label="من">
          <input type="date" name="from" defaultValue={from} max={max} className={`${inputCls} w-auto`} />
        </Field>
        <Field label="إلى">
          <input type="date" name="to" defaultValue={to} max={max} className={`${inputCls} w-auto`} />
        </Field>
        <button type="submit" className={btn.primary}>
          عرض التقرير
        </button>
        <span className="mr-auto">
          <PrintButton />
        </span>
      </form>

      <div className="mb-3">
        <h2 className="text-base font-bold">{student.full_name}</h2>
        <p className="text-xs text-muted">
          {halaqa} - من {formatShort(from)} إلى {formatShort(to)}
        </p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {stat(
          CalendarCheck,
          "نسبة الحضور",
          rate === null ? "-" : `${rate}%`,
          STATUSES.map((s) => `${STATUS[s].label} ${counts[s]}`).join(" - "),
          rateClass(rate)
        )}
        {stat(BookOpen, "الحفظ", `${pages(hifzPages)} ص`, `${recs?.length ?? 0} تسميع`)}
        {stat(Repeat, "المراجعة الثابتة", `${pages(reviewPages.fixed)} ص`)}
        {stat(Repeat, "المراجعة المتحركة", `${pages(reviewPages.moving)} ص`)}
        {stat(ListChecks, "خطة الحفظ", hifzRate === null ? "-" : `${hifzRate}%`, `أنجز ${plan.hifz.done} - لم ينجز ${plan.hifz.missed}`, rateClass(hifzRate))}
        {stat(
          ListChecks,
          "خطة المراجعة",
          reviewRate === null ? "-" : `${reviewRate}%`,
          `أنجز ${plan.review.done} - لم ينجز ${plan.review.missed}`,
          rateClass(reviewRate)
        )}
      </div>

      {list.length === 0 ? (
        <Card>
          <Empty icon={FileText} title="لا توجد سجلات لهذا الطالب في هذه الفترة" />
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b border-line text-muted">
              <tr>
                <th className="px-4 py-2 text-right font-bold">اليوم</th>
                <th className="px-3 py-2 text-right font-bold">الحضور</th>
                <th className="px-3 py-2 text-right font-bold">الحفظ</th>
                <th className="px-3 py-2 text-right font-bold">المراجعة الثابتة</th>
                <th className="px-3 py-2 text-right font-bold">المراجعة المتحركة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {list.map(([d, x]) => {
                const st = x.status ? STATUS[x.status] : null;
                return (
                  <tr key={d}>
                    <td className="whitespace-nowrap px-4 py-2">
                      <p className="font-bold">
                        {formatWeekday(d)} {formatShort(d)}
                      </p>
                      <p className="text-[11px] text-muted">{formatHijri(d)}</p>
                    </td>
                    <td className="px-3 py-2">
                      {st ? (
                        <Badge className={st.soft}>
                          <st.icon size={11} strokeWidth={2.5} aria-hidden />
                          {st.label}
                        </Badge>
                      ) : (
                        <span className="text-muted/50">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Portions list={x.hifz} mark={x.marks.hifz} />
                    </td>
                    <td className="px-3 py-2">
                      <Portions list={x.fixed} mark={x.marks.fixed} />
                    </td>
                    <td className="px-3 py-2">
                      <Portions list={x.moving} mark={x.marks.moving} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/60 align-top">
              <tr>
                <td className="whitespace-nowrap px-4 py-2.5">
                  <p className="font-bold">المجموع</p>
                  <p className="text-[11px] text-muted">{list.length} يوم</p>
                </td>
                <td className="px-3 py-2.5">
                  <div className="space-y-1">
                    {STATUSES.map((s) => (
                      <p key={s} className={`whitespace-nowrap ${STATUS[s].text}`}>
                        {STATUS[s].label} <span className="font-bold tabular-nums">{counts[s]}</span>
                      </p>
                    ))}
                    <p className={`font-bold ${rateClass(rate)}`}>{rate === null ? "-" : `${rate}%`}</p>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <Total pages={hifzPages} spans={spans.hifz} note={`${recs?.length ?? 0} تسميع`} plan={trackPlan.hifz} />
                </td>
                <td className="px-3 py-2.5">
                  <Total pages={reviewPages.fixed} spans={spans.fixed} plan={trackPlan.fixed} />
                </td>
                <td className="px-3 py-2.5">
                  <Total pages={reviewPages.moving} spans={spans.moving} plan={trackPlan.moving} />
                </td>
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
      <p className="mt-2 text-[11px] text-muted">
        <Link href={`${BASE}/students/${id}`} className="no-print hover:text-primary">
          بيانات الطالب التسجيلية
        </Link>
      </p>
    </>
  );
}
