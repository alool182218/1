import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "../../_lib/auth";
import { SETTING_GROUPS, getSettings } from "../../_lib/settings";
import { Card, Loading, PageHeader } from "../../_components/ui";
import { setSetting } from "./actions";
import { Switch } from "./switch";

export const metadata: Metadata = { title: "الصلاحيات" };

async function Settings() {
  await requireAdmin();
  const settings = await getSettings();

  return (
    <>
      <PageHeader title="الصلاحيات" subtitle="شغّل أو أوقف الميزات وما يستطيعه المعلمون. المدير يملك كل الصلاحيات دائماً." />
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
