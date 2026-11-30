import { Suspense } from "react";
import type { Metadata } from "next";
import { requireOwner } from "../../_lib/auth";
import { SETTING_GROUPS, getSettings } from "../../_lib/settings";
import { Card, Loading, PageHeader } from "../../_components/ui";
import { ROLE_LABEL, ROLES, type Role } from "../../_lib/types";
import { setSetting } from "./actions";

/** What each kind of account does. */
const ROLE_DUTIES: Record<Role, string> = {
  admin: "ينشئ الحلقات، ويضيف المعلمين والطلاب، ويحدد الجداول والصلاحيات، ويتابع التقارير العامة.",
  supervisor: "ينشئ الحلقات، ويضيف المعلمين والطلاب، ويحدد الجداول، ويتابع التقارير العامة.",
  teacher: "يسجل الحضور، ويحدد مقدار الحفظ والمراجعة، ويقيّم أداء الطالب، ويتواصل مع ولي الأمر عند الحاجة.",
  student: "يرى جدوله، ومقدار الحفظ المطلوب، ومراجعته، وحضوره، وملاحظات المعلم.",
  guardian: "اختياري: يتابع حضور الطالب وإنجازه والتنبيهات والتقارير الأسبوعية.",
};
import { Switch } from "./switch";

export const metadata: Metadata = { title: "الصلاحيات" };

async function Settings() {
  await requireOwner();
  const settings = await getSettings();

  return (
    <>
      <PageHeader title="الصلاحيات" subtitle="شغّل أو أوقف الميزات وما يستطيعه المعلمون والطلاب. مدير البرنامج ومدير الحلقة يملكان كل الصلاحيات دائماً." />
      <Card className="mb-4">
        <h2 className="border-b border-line px-4 py-3 text-sm font-bold">المستخدمون</h2>
        <dl className="divide-y divide-line">
          {ROLES.map((r) => (
            <div key={r} className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:gap-3">
              <dt className="w-28 shrink-0 text-sm font-bold">{ROLE_LABEL[r]}</dt>
              <dd className="text-xs text-muted sm:pt-0.5">{ROLE_DUTIES[r]}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {SETTING_GROUPS.map((g) => (
          <Card key={g.title}>
            <h2 className="border-b border-line px-4 py-3 text-sm font-bold">{g.title}</h2>
            <ul className="divide-y divide-line">
              {g.items.map((item) => (
                <li key={item.key} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{item.label}</p>
                    <p className="text-xs text-muted">{item.hint}</p>
                  </div>
                  <Switch on={settings[item.key]} label={item.label} action={setSetting.bind(null, item.key, !settings[item.key])} />
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Settings />
    </Suspense>
  );
}
