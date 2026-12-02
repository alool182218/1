import { JUZ_STARTS, PAGE_STARTS, SURAH_DATA } from "./quran-data";

/**
 * Ayahs are addressed by their position in the whole Quran (1 - 6236), which makes
 * ranges that cross surahs simple to compare, count and store.
 */
export const TOTAL_AYAHS = 6236;
export const TOTAL_PAGES = 604;

export type SurahInfo = { id: number; name: string; ayahs: number; offset: number };

let offset = 0;
export const SURAHS: SurahInfo[] = SURAH_DATA.map(([name, ayahs], i) => {
  const s = { id: i + 1, name, ayahs, offset };
  offset += ayahs;
  return s;
});

export const isAyah = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= TOTAL_AYAHS;

/** Global index of an ayah, or null if the surah has no such ayah. */
export function toIndex(surah: number, ayah: number) {
  const s = SURAHS[surah - 1];
  if (!s || !Number.isInteger(ayah) || ayah < 1 || ayah > s.ayahs) return null;
  return s.offset + ayah;
}

/** Last item whose value is <= n, in an ascending list (binary search). */
function floorIndex(list: number[], n: number) {
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid] <= n) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const OFFSETS = SURAHS.map((s) => s.offset + 1);
export function fromIndex(i: number) {
  const s = SURAHS[floorIndex(OFFSETS, i)];
  return { surah: s.id, ayah: i - s.offset, info: s };
}

export const pageOf = (i: number) => floorIndex(PAGE_STARTS, i) + 1;
export const pageFirst = (page: number) => PAGE_STARTS[page - 1];
export const pageLast = (page: number) => (PAGE_STARTS[page] ?? TOTAL_AYAHS + 1) - 1;
/** Pages a range touches. */
export const pagesIn = (from: number, to: number) => pageOf(to) - pageOf(from) + 1;

export const juzFirst = (n: number) => JUZ_STARTS[n - 1];
export const juzLast = (n: number) => (JUZ_STARTS[n] ?? TOTAL_AYAHS + 1) - 1;
export const juzOf = (i: number) => floorIndex(JUZ_STARTS, i) + 1;

/** "البقرة 5" */
export function ayahLabel(i: number) {
  const { info, ayah } = fromIndex(i);
  return `${info.name} ${ayah}`;
}

/** "البقرة 1-25", "البقرة كاملة", "العنكبوت 12 - الأحزاب 55", "النبأ - الناس كاملة". */
export function ayahRangeLabel(from: number, to: number) {
  const a = fromIndex(from);
  const b = fromIndex(to);
  const whole = a.ayah === 1 && b.ayah === b.info.ayahs;
  if (a.surah === b.surah) {
    if (whole) return `${a.info.name} كاملة`;
    return a.ayah === b.ayah ? `${a.info.name} ${a.ayah}` : `${a.info.name} ${a.ayah}-${b.ayah}`;
  }
  if (whole) return `${a.info.name} - ${b.info.name} كاملة`;
  return `${a.info.name} ${a.ayah} - ${b.info.name} ${b.ayah}`;
}

/** Arabic text for matching: alef and taa marbuta forms unified, diacritics dropped. */
export const norm = (s: string) =>
  s.trim().replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ً-ْ]/g, "");

/**
 * Surahs matching what was typed: a number matches the surah number; letters match
 * the start of the name, with or without "ال" (so "ب" finds البقرة and البروج),
 * then (for two letters or more) names that contain it.
 */
export function searchSurahs<T extends { id: number; name: string }>(list: T[], query: string): T[] {
  const q = norm(query);
  if (!q) return list;
  if (/^\d+$/.test(q)) return list.filter((s) => String(s.id).startsWith(q));
  const starts: T[] = [];
  const contains: T[] = [];
  for (const s of list) {
    const n = norm(s.name);
    const bare = n.startsWith("ال") ? n.slice(2).trim() : n;
    if (n.startsWith(q) || bare.startsWith(q)) starts.push(s);
    else if (q.length > 1 && n.includes(q)) contains.push(s);
  }
  return [...starts, ...contains];
}
