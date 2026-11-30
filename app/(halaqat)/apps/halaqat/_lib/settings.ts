import "server-only";
import { cache } from "react";
import { getMember, getStaff } from "./auth";

/** The switches on the permissions page, in groups. Every switch is on unless turned off. */
export const SETTING_GROUPS = [
  {
    title: "الحفظ",
    items: [
      { key: "hifz_plan", label: "الخطة", hint: "ورد اليوم تحت اسم الطالب وزر الخطة" },
      { key: "hifz_week", label: "خطة الأسبوع", hint: "يوم بيوم مع نسبة الإنجاز" },
      { key: "hifz_month", label: "خطة الشهر", hint: "أسبوع بأسبوع مع نسبة الإنجاز" },
    ],
  },
  {
    title: "المراجعة",
    items: [
      { key: "review_plan", label: "الخطة", hint: "ورد المتحرك اليوم وزر الخطة" },
      { key: "review_week", label: "خطة الأسبوع", hint: "يوم بيوم مع نسبة الإنجاز" },
      { key: "review_month", label: "خطة الشهر", hint: "أسبوع بأسبوع مع نسبة الإنجاز" },
    ],
  },
  {
    title: "المعلمون",
    items: [
      { key: "teacher_add_students", label: "تسجيل طلاب جدد", hint: "في حلقاتهم" },
      { key: "teacher_edit_students", label: "تعديل بيانات الطلاب", hint: "الاسم وولي الأمر والحلقة" },
      { key: "teacher_edit_records", label: "تعديل تسجيلات الحفظ والمراجعة", hint: "زر التعديل بجانب التسجيل" },
      { key: "teacher_delete_records", label: "حذف تسجيلات الحفظ والمراجعة", hint: "زر الحذف بجانب التسجيل" },
      { key: "teacher_reports", label: "عرض التقارير", hint: "قسم التقارير في القائمة" },
    ],
  },
  {
    title: "الطلاب",
    items: [
      { key: "student_guardian_phone", label: "رقم ولي الأمر", hint: "يظهر للمعلمين في قائمة الطلاب وملف الطالب" },
      { key: "student_history", label: "سجل الحفظ والمراجعة", hint: "يظهر للمعلمين في ملف الطالب" },
    ],
  },
  {
    title: "حسابات الطلاب وأولياء الأمور",
    items: [
      { key: "portal_student", label: "دخول الطالب", hint: "جدوله وخطة الحفظ والمراجعة وحضوره وملاحظات المعلم" },
      { key: "portal_guardian", label: "دخول ولي الأمر", hint: "حضور الطالب وإنجازه والتنبيهات والتقرير الأسبوعي" },
      { key: "portal_plan", label: "الخطة الأسبوعية والشهرية", hint: "تظهر لهم في صفحتهم" },
      { key: "portal_notes", label: "ملاحظات المعلم", hint: "ملاحظات تسجيل الحفظ والحضور" },
    ],
  },
] as const;

export type SettingKey = (typeof SETTING_GROUPS)[number]["items"][number]["key"];
export type Settings = Record<SettingKey, boolean>;

const KEYS = SETTING_GROUPS.flatMap((g) => g.items.map((i) => i.key)) as SettingKey[];
export const isSettingKey = (k: unknown): k is SettingKey => typeof k === "string" && (KEYS as string[]).includes(k);

/** All switches, cached per request. */
export const getSettings = cache(async (): Promise<Settings> => {
  const { supabase } = await getMember();
  const { data } = await supabase.from("hq_settings").select("key, enabled");
  const out = Object.fromEntries(KEYS.map((k) => [k, true])) as Settings;
  for (const row of data ?? []) if (isSettingKey(row.key)) out[row.key] = row.enabled;
  return out;
});

/** What the signed-in staff member may do: admins can always; teachers per the switches. */
export async function can(key: SettingKey) {
  const [{ isAdmin }, s] = await Promise.all([getStaff(), getSettings()]);
  return isAdmin || s[key];
}
