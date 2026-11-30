"use server";

import { randomInt } from "node:crypto";
import { refresh } from "next/cache";
import { requireAdmin, requireOwner } from "../../_lib/auth";
import { STAFF_ROLES, isRole, type FormState, type Role } from "../../_lib/types";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike characters

function inviteCode(length = 8) {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

/** Accounts a circle manager may add or change; the program manager handles all. */
const MANAGED_BY_SUPERVISOR: Role[] = ["teacher", "student", "guardian"];

export async function createInvite(_prev: FormState, fd: FormData): Promise<FormState> {
  const { supabase, profile, isOwner } = await requireAdmin();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const fullName = String(fd.get("full_name") ?? "").trim().slice(0, 120);
  const role = fd.get("role");
  const studentId = Number(fd.get("student_id"));

  if (fullName.length < 2) return { error: "اكتب الاسم الكامل." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "البريد الإلكتروني غير صحيح." };
  if (!isRole(role)) return { error: "اختر نوع الحساب." };
  if (!isOwner && !MANAGED_BY_SUPERVISOR.includes(role)) return { error: "حسابات المدراء يضيفها مدير البرنامج." };

  const forStudent = role === "student" || role === "guardian";
  if (forStudent) {
    if (!Number.isInteger(studentId) || studentId < 1) return { error: "اختر الطالب." };
    if (role === "student") {
      const { data: st } = await supabase.from("hq_students").select("user_id").eq("id", studentId).maybeSingle();
      if (!st) return { error: "الطالب غير موجود." };
      if (st.user_id) return { error: "لهذا الطالب حساب مسبقاً." };
    }
  }

  const { error } = await supabase.from("hq_invites").insert({
    email,
    full_name: fullName,
    role,
    student_id: forStudent ? studentId : null,
    code: inviteCode(),
    created_by: profile.id,
  });

  if (error) {
    return { error: error.code === "23505" ? "يوجد دعوة سابقة لهذا البريد." : "تعذّر إنشاء الدعوة." };
  }
  refresh();
  return { ok: "تم إنشاء الدعوة. أرسل الرمز للشخص مع رابط التطبيق." };
}

export async function deleteInvite(id: number) {
  const { supabase } = await requireAdmin();
  await supabase.from("hq_invites").delete().eq("id", id);
  refresh();
}

export async function setActive(id: string, active: boolean) {
  const { supabase, profile } = await requireAdmin();
  if (id === profile.id) return; // a manager cannot lock themselves out
  await supabase.from("hq_profiles").update({ active }).eq("id", id);
  refresh();
}

/** Change a staff account between program manager, circle manager and teacher. */
export async function setRole(id: string, fd: FormData) {
  const { supabase, profile } = await requireOwner();
  const role = fd.get("role");
  if (id === profile.id || !isRole(role) || !STAFF_ROLES.includes(role)) return;
  await supabase.from("hq_profiles").update({ role }).eq("id", id).in("role", STAFF_ROLES);
  refresh();
}

/** Link a guardian account to another of their children. */
export async function linkChild(guardianId: string, fd: FormData) {
  const { supabase } = await requireAdmin();
  const studentId = Number(fd.get("student_id"));
  if (!Number.isInteger(studentId) || studentId < 1) return;
  await supabase.from("hq_guardians").upsert({ guardian_id: guardianId, student_id: studentId }, { ignoreDuplicates: true });
  refresh();
}

export async function unlinkChild(guardianId: string, studentId: number) {
  const { supabase } = await requireAdmin();
  await supabase.from("hq_guardians").delete().eq("guardian_id", guardianId).eq("student_id", studentId);
  refresh();
}

