/** The 114 surahs with the Madinah mushaf (604 pages) page each one starts on. */
const DATA: [string, number][] = [
  ["الفاتحة", 1], ["البقرة", 2], ["آل عمران", 50], ["النساء", 77], ["المائدة", 106], ["الأنعام", 128],
  ["الأعراف", 151], ["الأنفال", 177], ["التوبة", 187], ["يونس", 208], ["هود", 221], ["يوسف", 235],
  ["الرعد", 249], ["إبراهيم", 255], ["الحجر", 262], ["النحل", 267], ["الإسراء", 282], ["الكهف", 293],
  ["مريم", 305], ["طه", 312], ["الأنبياء", 322], ["الحج", 332], ["المؤمنون", 342], ["النور", 350],
  ["الفرقان", 359], ["الشعراء", 367], ["النمل", 377], ["القصص", 385], ["العنكبوت", 396], ["الروم", 404],
  ["لقمان", 411], ["السجدة", 415], ["الأحزاب", 418], ["سبأ", 428], ["فاطر", 434], ["يس", 440],
  ["الصافات", 446], ["ص", 453], ["الزمر", 458], ["غافر", 467], ["فصلت", 477], ["الشورى", 483],
  ["الزخرف", 489], ["الدخان", 496], ["الجاثية", 499], ["الأحقاف", 502], ["محمد", 507], ["الفتح", 511],
  ["الحجرات", 515], ["ق", 518], ["الذاريات", 520], ["الطور", 523], ["النجم", 526], ["القمر", 528],
  ["الرحمن", 531], ["الواقعة", 534], ["الحديد", 537], ["المجادلة", 542], ["الحشر", 545], ["الممتحنة", 549],
  ["الصف", 551], ["الجمعة", 553], ["المنافقون", 554], ["التغابن", 556], ["الطلاق", 558], ["التحريم", 560],
  ["الملك", 562], ["القلم", 564], ["الحاقة", 566], ["المعارج", 568], ["نوح", 570], ["الجن", 572],
  ["المزمل", 574], ["المدثر", 575], ["القيامة", 577], ["الإنسان", 578], ["المرسلات", 580], ["النبأ", 582],
  ["النازعات", 583], ["عبس", 585], ["التكوير", 586], ["الانفطار", 587], ["المطففين", 587], ["الانشقاق", 589],
  ["البروج", 590], ["الطارق", 591], ["الأعلى", 591], ["الغاشية", 592], ["الفجر", 593], ["البلد", 594],
  ["الشمس", 595], ["الليل", 595], ["الضحى", 596], ["الشرح", 596], ["التين", 597], ["العلق", 597],
  ["القدر", 598], ["البينة", 598], ["الزلزلة", 599], ["العاديات", 599], ["القارعة", 600], ["التكاثر", 600],
  ["العصر", 601], ["الهمزة", 601], ["الفيل", 601], ["قريش", 602], ["الماعون", 602], ["الكوثر", 602],
  ["الكافرون", 603], ["النصر", 603], ["المسد", 603], ["الإخلاص", 604], ["الفلق", 604], ["الناس", 604],
];

export type SurahPages = { id: number; name: string; start: number; end: number };

/**
 * Page span of each surah. A long surah ends on the page before the next one
 * (those start at the top of a page); a short one may share its last page with the next.
 */
export const SURAH_PAGES: SurahPages[] = DATA.map(([name, start], i) => {
  const next = DATA[i + 1]?.[1];
  const end = next === undefined ? 604 : next - start >= 10 ? next - 1 : Math.max(start, next);
  return { id: i + 1, name, start, end };
});

/** "الملك - الناس" for the surahs a page range covers. */
export function surahsOnPages(from: number, to: number) {
  // Start with the surah that begins on the first page, else the one running into it.
  const first = SURAH_PAGES.find((s) => s.start === from) ?? SURAH_PAGES.findLast((s) => s.start < from);
  const last = SURAH_PAGES.findLast((s) => s.start <= to);
  if (!first || !last) return "";
  return first.id >= last.id ? first.name : `${first.name} - ${last.name}`;
}

const norm = (s: string) =>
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
