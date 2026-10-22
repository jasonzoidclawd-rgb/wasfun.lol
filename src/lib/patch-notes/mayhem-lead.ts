import { patchLocaleChain } from "@/i18n/locales";
import type { PatchMayhemNotes } from "@/lib/types";

/**
 * Riot's opening words for the ARAM: Mayhem section, in the reader's language
 * when Riot's article exists in it (owner decision 2026-10-22: the first two
 * sentences, quoted with a link). The scraper keeps one passage per patch-notes
 * locale; the page asks for the first one in the reader's locale chain, which
 * ends in English.
 */
export interface MayhemLead {
  text: string;
  /** The patch-notes locale the passage is in ("en", "zh-tw", ...). */
  patchLocale: string;
  /** False when the reader's own language has no article and another is shown. */
  native: boolean;
}

export function pickMayhemLead(notes: PatchMayhemNotes | null | undefined, locale: string): MayhemLead | null {
  const lead = notes?.lead;
  if (!lead) return null;
  const chain = patchLocaleChain(locale);
  for (const [index, patchLocale] of chain.entries()) {
    const text = lead[patchLocale]?.trim();
    if (text) return { text, patchLocale, native: index === 0 };
  }
  return null;
}

/** The passage's language in the reader's language ("English", "繁體中文"), for the line that says which one is shown. */
export function leadLanguageName(patchLocale: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(patchLocale) ?? patchLocale;
  } catch {
    return patchLocale;
  }
}
