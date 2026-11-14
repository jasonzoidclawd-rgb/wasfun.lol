import { readFileSync } from "node:fs";
import path from "node:path";
import { localeMeta } from "@/i18n/locales";

export interface ItemText {
  stats: string[];
  effects: { name: string; text: string }[];
}

interface ItemTextFile {
  items?: Record<string, Record<string, ItemText>>;
}

let cached: ItemTextFile | null = null;

/**
 * public/data/item-text.json: Riot's item stats and effects in each site
 * language, item id → record suffix → text (scripts/item_text_locales.py). The
 * export keeps a language only when its numbers match the English text and the
 * English description has not changed since it was read. A file of its own so
 * items.json does not grow 13-fold. Parsed once per production process; keep
 * the literal path for Vercel's file tracer.
 */
function loadItemText(): ItemTextFile {
  const production = process.env.NODE_ENV === "production";
  if (production && cached) return cached;
  let file: ItemTextFile;
  try {
    file = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "item-text.json"), "utf-8"));
  } catch {
    return {};
  }
  if (production) cached = file;
  return file;
}

/** The item's stats and effects in `locale`, or null (English pages, or no checked text: show English). */
export function localizedItemText(id: number | undefined, locale: string): ItemText | null {
  const suffix = localeMeta(locale)?.suffix;
  if (!suffix || id == null) return null;
  const text = loadItemText().items?.[String(id)]?.[suffix];
  return text && (text.stats?.length || text.effects?.length) ? text : null;
}
