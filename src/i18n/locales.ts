import registry from "./locales.json";
import { routing, type Locale } from "./routing";

/**
 * Per-language metadata from src/i18n/locales.json, the one list the web app
 * and the data pipeline (scripts/locale_registry.py) share. Adding a language
 * means a row there, its code in routing.ts, and a messages/<code>.json.
 */
export interface LocaleMeta {
  code: Locale;
  /** Native name, shown in the language menu. */
  label: string;
  /** Compact label for the navbar button. */
  short: string;
  /** Record field suffix: name_<suffix>, description_<suffix>. null = English. */
  suffix: string | null;
  /** Riot Data Dragon locale the pipeline reads names from. */
  ddragon: string;
  /** Patch-notes text locale. */
  patch: string;
  /** Patch-notes locales tried before English. */
  patchFallback: string[];
  /** Built at deploy time; other languages render on first visit, then stay cached. */
  prerender: boolean;
}

const BY_CODE = new Map<string, LocaleMeta>(
  (registry.locales as LocaleMeta[]).map((meta) => [meta.code, meta]),
);

export const LOCALE_META: Record<Locale, LocaleMeta> = Object.fromEntries(
  routing.locales.map((code) => [code, BY_CODE.get(code) as LocaleMeta]),
) as Record<Locale, LocaleMeta>;

/**
 * Languages whose pages are generated at build time. Building every page in
 * all 13 languages (~19,000 pages) runs past Vercel's build limit, so the rest
 * render on first request and are cached from then on (dynamicParams = true).
 */
export const PRERENDERED_LOCALES: Locale[] = routing.locales.filter((code) => LOCALE_META[code].prerender);

export function localeMeta(locale: string): LocaleMeta | undefined {
  return BY_CODE.get(locale);
}

/** Patch-notes text locales to try for a site locale, ending in English. */
export function patchLocaleChain(locale: string): string[] {
  const meta = localeMeta(locale);
  if (!meta) return ["en"];
  return [...new Set([meta.patch, ...meta.patchFallback, "en"])];
}

/** The site locale whose patch-notes text locale is `patchLocale`. */
export function siteLocaleFor(patchLocale: string): Locale | undefined {
  for (const meta of BY_CODE.values()) {
    if (meta.patch === patchLocale) return meta.code;
  }
  return undefined;
}
