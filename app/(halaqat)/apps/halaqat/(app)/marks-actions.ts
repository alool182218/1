"use server";

import { refresh } from "next/cache";
import { getStaff } from "../_lib/auth";
import { isIsoDate, today } from "../_lib/dates";

export type MarkTrack = "hifz" | "fixed" | "moving";
const TRACKS: MarkTrack[] = ["hifz", "fixed", "moving"];

/** Mark a day achieved (true) or not achieved (false), or clear the mark (null). */
export async function setDayMark(studentId: number, day: string, track: MarkTrack, achieved: boolean | null) {
  if (!Number.isInteger(studentId) || !isIsoDate(day) || day > today() || !TRACKS.includes(track)) return;
  const { supabase } = await getStaff();
  if (achieved === null) {
    await supabase.from("hq_day_marks").delete().match({ student_id: studentId, day, track });
  } else {
    await supabase
      .from("hq_day_marks")
      .upsert({ student_id: studentId, day, track, achieved, marked_at: new Date().toISOString() });
  }
  refresh();
}
