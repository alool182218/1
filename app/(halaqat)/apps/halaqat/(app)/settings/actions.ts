"use server";

import { refresh } from "next/cache";
import { requireOwner } from "../../_lib/auth";
import { isSettingKey } from "../../_lib/settings";

/** Turn one switch on or off. */
export async function setSetting(key: string, enabled: boolean) {
  if (!isSettingKey(key) || typeof enabled !== "boolean") return;
  const { supabase } = await requireOwner();
  await supabase
    .from("hq_settings")
    .upsert({ key, enabled, updated_at: new Date().toISOString() }, { onConflict: "key" });
  refresh();
}
