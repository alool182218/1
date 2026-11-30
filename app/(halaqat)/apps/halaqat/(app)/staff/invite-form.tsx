"use client";

import { useActionState, useState } from "react";
import { Check, Copy, UserPlus } from "lucide-react";
import { createInvite } from "./actions";
import { ErrorNote, Field, btn, inputCls } from "../../_components/ui";
import { Submit } from "../../_components/submit";
import { ROLE_LABEL, type Role } from "../../_lib/types";

export type StudentOption = { id: number; name: string; group: string; hasAccount: boolean };

/** `roles`: the kinds of account this manager may invite. */
export function InviteForm({ roles, students }: { roles: Role[]; students: StudentOption[] }) {
  const [state, action] = useActionState(createInvite, undefined);
  const [role, setRole] = useState<Role>("teacher");
  const forStudent = role === "student" || role === "guardian";
  // A student has one account; a guardian can be linked to any student.
  const options = role === "student" ? students.filter((s) => !s.hasAccount) : students;

  return (
    <form action={action} className="space-y-3">
      {state?.error && <ErrorNote>{state.error}</ErrorNote>}
      {state?.ok && <p className="rounded-md bg-present/10 px-3 py-2 text-sm text-present">{state.ok}</p>}

      <Field label="نوع الحساب">
        <select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={inputCls}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </Field>
      {forStudent && (
        <Field label={role === "student" ? "الطالب" : "ولي أمر الطالب"}>
          <select name="student_id" required defaultValue="" className={inputCls}>
            <option value="" disabled>
              اختر الطالب
            </option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} - {s.group}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="الاسم الكامل">
        <input name="full_name" required minLength={2} maxLength={120} className={inputCls} />
      </Field>
      <Field label="البريد الإلكتروني">
        <input name="email" type="email" required dir="ltr" className={inputCls} />
      </Field>
      <Submit className={`${btn.primary} w-full`}>
        <UserPlus size={16} strokeWidth={1.75} aria-hidden />
        إنشاء دعوة
      </Submit>
    </form>
  );
}

export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title="نسخ الرمز"
      onClick={async () => {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1.5 rounded bg-gold-soft px-2 py-1 font-mono text-xs tracking-widest text-gold"
    >
      {code}
      {copied ? <Check size={13} strokeWidth={2} aria-label="تم النسخ" /> : <Copy size={13} strokeWidth={1.75} aria-hidden />}
    </button>
  );
}
