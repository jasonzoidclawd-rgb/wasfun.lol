import { readFileSync } from "node:fs";
import path from "node:path";
import { localeMeta } from "@/i18n/locales";
import { shownWikiDescription } from "./wiki-contradictions";

interface WikiTextFile {
  augments?: Record<string, Record<string, string>>;
}

let cached: WikiTextFile | null = null;

/**
 * public/data/augment-wiki-text.json (about 1.4 MB): the LoL Wiki augment text
 * in each site language, slug → record suffix → text. The export writes a
 * translation only while it matches the current English wiki text and carries
 * all of its numbers (scripts/augment_wiki_translations.py). It is a file of
 * its own so augments.json, which the browser's search fetches, does not grow.
 *
 * Parsed once per production process, like build-feed.ts: the file cannot
 * change inside one build, and only the augment detail page reads it. Keep the
 * literal path for Vercel's file tracer.
 */
function loadWikiText(): WikiTextFile {
  const production = process.env.NODE_ENV === "production";
  if (production && cached) return cached;
  let file: WikiTextFile;
  try {
    file = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "augment-wiki-text.json"), "utf-8"));
  } catch {
    return {};
  }
  if (production) cached = file;
  return file;
}

/** The wiki text translated into `locale`, or "" (English pages use wikiDescription itself). */
export function translatedWikiText(slug: string, locale: string): string {
  const suffix = localeMeta(locale)?.suffix;
  if (!suffix) return "";
  return loadWikiText().augments?.[slug]?.[suffix] ?? "";
}

/**
 * The wiki text a page in `locale` shows: the English text on English pages,
 * else its translation; "" while Riot's tooltip contradicts the English text,
 * since every translation is made from it (src/lib/augments/wiki-contradictions.json).
 */
export function shownWikiText(record: { slug: string; wikiDescription?: string | null }, locale: string): string {
  const english = shownWikiDescription(record);
  if (!english) return "";
  return localeMeta(locale)?.suffix ? translatedWikiText(record.slug, locale) : english;
}
