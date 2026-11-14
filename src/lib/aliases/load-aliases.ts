import { readFileSync } from "node:fs";
import path from "node:path";
import { augmentTitleAlias, EMPTY_ALIASES, shownAliasGroups, shownAliases, titleAlias, type AliasEntityKind, type AliasFile } from "@/lib/aliases/entity-aliases";

// One literal path per language: a computed path would make Vercel's file
// tracer bundle all of public/data into every route (see read-public-file.ts).
function aliasPath(locale: string): string | null {
  switch (locale) {
    case "en": return path.join(process.cwd(), "public", "data", "aliases", "en.json");
    case "zh-TW": return path.join(process.cwd(), "public", "data", "aliases", "zh-TW.json");
    case "zh-CN": return path.join(process.cwd(), "public", "data", "aliases", "zh-CN.json");
    case "ja": return path.join(process.cwd(), "public", "data", "aliases", "ja.json");
    case "ko": return path.join(process.cwd(), "public", "data", "aliases", "ko.json");
    case "es": return path.join(process.cwd(), "public", "data", "aliases", "es.json");
    case "pt-BR": return path.join(process.cwd(), "public", "data", "aliases", "pt-BR.json");
    case "de": return path.join(process.cwd(), "public", "data", "aliases", "de.json");
    case "fr": return path.join(process.cwd(), "public", "data", "aliases", "fr.json");
    case "ru": return path.join(process.cwd(), "public", "data", "aliases", "ru.json");
    case "vi": return path.join(process.cwd(), "public", "data", "aliases", "vi.json");
    case "tr": return path.join(process.cwd(), "public", "data", "aliases", "tr.json");
    case "pl": return path.join(process.cwd(), "public", "data", "aliases", "pl.json");
    default: return null;
  }
}

const cache = new Map<string, AliasFile>();

/** The page language's alias file; empty (never a throw) when it is missing. */
export function loadEntityAliases(locale: string): AliasFile {
  const hit = cache.get(locale);
  if (hit) return hit;
  const file = aliasPath(locale);
  let data = EMPTY_ALIASES;
  try {
    if (file) data = { ...EMPTY_ALIASES, ...(JSON.parse(readFileSync(file, "utf-8")) as AliasFile) };
  } catch {
    data = EMPTY_ALIASES;
  }
  cache.set(locale, data);
  return data;
}

/**
 * What a page's metadata may carry, capped so it never reads as keyword
 * stuffing: one alias for the title, three for the description, up to eight
 * for JSON-LD alternateName. Shown aliases only.
 */
export function aliasesForPage(kind: AliasEntityKind, key: string, locale: string) {
  const list = loadEntityAliases(locale)[kind][key];
  const title = kind === "augments" ? augmentTitleAlias(list, locale) : titleAlias(list);
  return { title, description: shownAliasGroups(list, 3), alternateNames: shownAliases(list, 8) };
}
