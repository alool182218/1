export type ReviewPart = "fixed" | "moving";
export const PARTS: ReviewPart[] = ["fixed", "moving"];
export const PART: Record<ReviewPart, { label: string; hint: string }> = {
  fixed: { label: "ثابت", hint: "يتكرر كل يوم كما سُجّل آخر مرة" },
  moving: { label: "متحرك", hint: "يكمل من حيث وقف بنفس المقدار" },
};

/** Positions are global ayah indexes (1 - 6236); see _lib/quran. */
export type Review = {
  id: number;
  student_id: number;
  day: string;
  part: ReviewPart;
  from_ayah: number;
  to_ayah: number;
  /** How it was typed: by ayah or by page. */
  entry: "ayah" | "page";
};
