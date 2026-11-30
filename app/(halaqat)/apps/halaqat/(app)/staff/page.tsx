import { Suspense } from "react";
import type { Metadata } from "next";
import { Link2, Trash2, UserCog, X } from "lucide-react";
import { requireAdmin } from "../../_lib/auth";
import { ROLE_LABEL, ROLES, STAFF_ROLES, type Role } from "../../_lib/types";
import { Badge, Card, Empty, Loading, PageHeader, btn, inputCls } from "../../_components/ui";
import { ConfirmSubmit } from "../../_components/confirm";
import { CopyCode, InviteForm, type StudentOption } from "./invite-form";
import { deleteInvite, linkChild, setActive, setRole, unlinkChild } from "./actions";

export const metadata: Metadata = { title: "المستخدمون" };

const ROLE_BADGE: Record<Role, string> = {
  admin: "bg-gold-soft text-gold",
  supervisor: "bg-gold-soft text-gold",
  teacher: "bg-primary-soft text-primary",
  student: "bg-present/10 text-present",
  guardian: "bg-line/60 text-muted",
};

type ProfileRow = { id: string; full_name: string; role: Role; active: boolean };

async function Users() {
  const { supabase, profile: me, isOwner } = await requireAdmin();

  const [{ data: people }, { data: invites }, { data: groups }, { data: students }, { data: links }] = await Promise.all([
    supabase.from("hq_profiles").select("id, full_name, role, active").order("full_name").returns<ProfileRow[]>(),
    supabase
      .from("hq_invites")
      .select("id, email, full_name, role, code, used_at, student_id")
      .order("created_at", { ascending: false })
      .returns<{ id: number; email: string; full_name: string; role: Role; code: string; used_at: string | null; student_id: number | null }[]>(),
    supabase.from("hq_halaqat").select("id, name, teacher_id, active"),
    supabase.from("hq_students").select("id, full_name, halaqa_id, user_id, active").order("full_name"),
    supabase.from("hq_guardians").select("guardian_id, student_id"),
  ]);

  const groupCount = new Map<string, number>();
  for (const g of groups ?? []) if (g.active && g.teacher_id) groupCount.set(g.teacher_id, (groupCount.get(g.teacher_id) ?? 0) + 1);
  const groupName = new Map((groups ?? []).map((g) => [g.id, g.name]));
  const studentName = new Map((students ?? []).map((s) => [s.id, s.full_name]));
  const studentOf = new Map((students ?? []).filter((s) => s.user_id).map((s) => [s.user_id as string, s.full_name]));
  const children = new Map<string, number[]>();
  for (const l of links ?? []) children.set(l.guardian_id, [...(children.get(l.guardian_id) ?? []), l.student_id]);
  const pending = (invites ?? []).filter((i) => !i.used_at);

  const studentOptions: StudentOption[] = (students ?? [])
    .filter((s) => s.active)
    .map((s) => ({
      id: s.id,
      name: s.full_name,
      group: (s.halaqa_id && groupName.get(s.halaqa_id)) || "بدون حلقة",
      hasAccount: !!s.user_id,
    }));
  // A circle manager adds teachers, students and guardians; manager accounts are the program manager's.
  const inviteRoles: Role[] = isOwner ? ROLES : ["teacher", "student", "guardian"];
  const mayChange = (p: ProfileRow) => p.id !== me.id && (isOwner || !["admin", "supervisor"].includes(p.role));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-5">
        {ROLES.map((role) => {
          const list = (people ?? []).filter((p) => p.role === role);
          if (list.length === 0 && (role === "admin" || role === "supervisor")) return null;
          return (
            <Card key={role}>
              <h2 className="border-b border-line px-4 py-3 text-sm font-bold">
                {ROLE_LABEL[role]} <span className="font-normal text-muted">({list.length})</span>
              </h2>
              {list.length === 0 ? (
                <Empty icon={UserCog} title="لا يوجد أحد بعد" />
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((p) => {
                    const self = p.id === me.id;
                    const kids = children.get(p.id) ?? [];
                    return (
                      <li key={p.id} className="space-y-2 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold">
                              {p.full_name}
                              {self && <span className="mr-1 text-xs font-normal text-muted">(أنت)</span>}
                            </p>
                            <p className="text-xs text-muted">
                              {STAFF_ROLES.includes(p.role) && `${groupCount.get(p.id) ?? 0} حلقة`}
                              {p.role === "student" && (studentOf.get(p.id) ? `ملف: ${studentOf.get(p.id)}` : "غير مربوط بطالب")}
                              {p.role === "guardian" && kids.length === 0 && "غير مربوط بطالب"}
                            </p>
                          </div>
                          <Badge className={ROLE_BADGE[p.role]}>{ROLE_LABEL[p.role]}</Badge>
                          {!p.active && <Badge className="bg-absent/10 text-absent">موقوف</Badge>}
                          {mayChange(p) && (
                            <div className="flex items-center gap-1">
                              {isOwner && STAFF_ROLES.includes(p.role) && (
                                <form action={setRole.bind(null, p.id)} className="flex items-center gap-1">
                                  <select name="role" defaultValue={p.role} aria-label="نوع الحساب" className={`${inputCls} h-8 w-auto py-0 text-xs`}>
                                    {STAFF_ROLES.map((r) => (
                                      <option key={r} value={r}>
                                        {ROLE_LABEL[r]}
                                      </option>
                                    ))}
                                  </select>
                                  <button type="submit" className={btn.ghost}>
                                    تغيير
                                  </button>
                                </form>
                              )}
                              <form action={setActive.bind(null, p.id, !p.active)}>
                                <ConfirmSubmit
                                  message={p.active ? `إيقاف حساب ${p.full_name}؟ لن يستطيع الدخول.` : `إعادة تفعيل حساب ${p.full_name}؟`}
                                  className={btn.ghost}
                                >
                                  {p.active ? "إيقاف" : "تفعيل"}
                                </ConfirmSubmit>
                              </form>
                            </div>
                          )}
                        </div>

                        {p.role === "guardian" && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {kids.map((sid) => (
                              <span key={sid} className="inline-flex items-center gap-1 rounded bg-canvas px-2 py-0.5 text-xs">
                                {studentName.get(sid) ?? "طالب"}
                                <form action={unlinkChild.bind(null, p.id, sid)} className="inline-flex">
                                  <ConfirmSubmit message="إلغاء ربط ولي الأمر بهذا الطالب؟" aria-label="إلغاء الربط" className="text-muted hover:text-absent">
                                    <X size={12} strokeWidth={2} />
                                  </ConfirmSubmit>
                                </form>
                              </span>
                            ))}
                            <form action={linkChild.bind(null, p.id)} className="inline-flex items-center gap-1">
                              <select name="student_id" required defaultValue="" aria-label="ربط طالب" className={`${inputCls} h-7 w-auto py-0 text-xs`}>
                                <option value="" disabled>
                                  ربط طالب آخر
                                </option>
                                {studentOptions
                                  .filter((s) => !kids.includes(s.id))
                                  .map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name} - {s.group}
                                    </option>
                                  ))}
                              </select>
                              <button type="submit" aria-label="ربط" title="ربط" className={btn.ghost}>
                                <Link2 size={14} strokeWidth={1.75} />
                              </button>
                            </form>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })}

        <Card>
          <h2 className="border-b border-line px-4 py-3 text-sm font-bold">
            دعوات بانتظار التفعيل <span className="font-normal text-muted">({pending.length})</span>
          </h2>
          {pending.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">لا توجد دعوات معلقة.</p>
          ) : (
            <ul className="divide-y divide-line">
              {pending.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">
                      {i.full_name}
                      <span className="mr-2 text-xs font-normal text-muted">
                        {ROLE_LABEL[i.role]}
                        {i.student_id && ` - ${studentName.get(i.student_id) ?? ""}`}
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted" dir="ltr">
                      <span className="block text-right">{i.email}</span>
                    </p>
                  </div>
                  <CopyCode code={i.code} />
                  {(isOwner || !["admin", "supervisor"].includes(i.role)) && (
                    <form action={deleteInvite.bind(null, i.id)}>
                      <ConfirmSubmit message="إلغاء هذه الدعوة؟" aria-label="إلغاء الدعوة" className={btn.ghost}>
                        <Trash2 size={15} strokeWidth={1.75} />
                      </ConfirmSubmit>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="h-fit p-4">
        <h2 className="mb-1 text-sm font-bold">إضافة مستخدم</h2>
        <p className="mb-4 text-xs text-muted">
          يفتح الشخص التطبيق ويختار &quot;تفعيل حساب جديد&quot;، ثم يدخل بريده ورمز الدعوة ويختار كلمة مروره. الطالب وولي الأمر
          يرون صفحة الطالب فقط.
        </p>
        <InviteForm roles={inviteRoles} students={studentOptions} />
      </Card>
    </div>
  );
}

export default function UsersPage() {
  return (
    <>
      <PageHeader title="المستخدمون" subtitle="الحسابات وأنواعها والدعوات" />
      <Suspense fallback={<Loading />}>
        <Users />
      </Suspense>
    </>
  );
}
