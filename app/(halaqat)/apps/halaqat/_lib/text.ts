/** Arabic text for matching: alef and taa marbuta forms unified, diacritics dropped, spaces collapsed. */
export const norm = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْ]/g, "");

/** A name matches when it starts with what was typed (so "ز" finds every name starting with ز). */
export const nameStarts = (name: string, query: string) => norm(name).startsWith(norm(query));
