import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { BASE, createClient } from "./supabase";
import type { Profile } from "./types";

/** The signed-in account of any kind, or a redirect to the login page. Cached per request. */
export const getMember = cache(async () => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`${BASE}/login`);

  const { data: profile } = await supabase
    .from("hq_profiles")
    .select("id, full_name, role, phone, active")
    .eq("id", auth.user.id)
    .maybeSingle<Profile>();

  if (!profile || !profile.active) redirect(`${BASE}/login?e=inactive`);
  return { supabase, profile };
});

/**
 * The signed-in staff member (program manager, circle manager or teacher).
 * Students and guardians go to their own page instead.
 * `isAdmin`: a manager (program or circle), who manages circles, students and staff.
 * `isOwner`: the program manager, who also sets the permissions.
 */
export const getStaff = cache(async () => {
  const { supabase, profile } = await getMember();
  if (profile.role === "student" || profile.role === "guardian") redirect(`${BASE}/me`);
  return {
    supabase,
    profile,
    isAdmin: profile.role === "admin" || profile.role === "supervisor",
    isOwner: profile.role === "admin",
  };
});

/** Program or circle manager. */
export async function requireAdmin() {
  const staff = await getStaff();
  if (!staff.isAdmin) redirect(BASE);
  return staff;
}

/** Program manager only. */
export async function requireOwner() {
  const staff = await getStaff();
  if (!staff.isOwner) redirect(BASE);
  return staff;
}
