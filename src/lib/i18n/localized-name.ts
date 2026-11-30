import { localeMeta } from "@/i18n/locales";
import { shownWikiDescription } from "@/lib/augments/wiki-contradictions";

export interface LocalizedNameRecord {
  name: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
}

export interface LocalizedDescriptionRecord {
  /** an augment's slug: its wiki text is not shown while Riot's tooltip contradicts it */
  slug?: string | null;
  description?: string | null;
  wikiDescription?: string | null;
  description_zh_TW?: string | null;
  description_zh_CN?: string | null;
  description_ja?: string | null;
  description_ko?: string | null;
}

function localizedField(record: object, base: "name" | "description", locale: string): string | undefined {
  const suffix = localeMeta(locale)?.suffix;
  if (!suffix) return undefined;
  const value = (record as Record<string, unknown>)[`${base}_${suffix}`];
  return typeof value === "string" && value ? value : undefined;
}

/**
 * Pick the localized display name for a champion/item/augment record, falling
 * back to the English `name`. Localized fields (name_<suffix>, suffix from
 * src/i18n/locales.json) are populated by the augments pipeline and
 * enrich_locale_names.py (Data Dragon).
 */
export function localizedName(record: LocalizedNameRecord, locale: string): string {
  return localizedField(record, "name", locale) || record.name;
}

export function localizedDescription(record: LocalizedDescriptionRecord, locale: string): string {
  return nativeDescription(record, locale) || record.description || shownWikiDescription(record) || "";
}

/**
 * The description in the page's own language only: English pages get the
 * English text, every other locale gets its description_<suffix> field or "".
 * Use it where English prose must not stand in for a missing translation.
 */
export function nativeDescription(record: LocalizedDescriptionRecord, locale: string): string {
  if (!localeMeta(locale)?.suffix) return record.description || shownWikiDescription(record) || "";
  return localizedField(record, "description", locale) || "";
}
