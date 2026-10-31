import { patchLocaleChain } from "@/i18n/locales";
import type { PatchEntityIndex, PatchEntityInfo, PatchEntityKind } from "@/lib/patch-notes/entity-index";
import type { PatchMidPatchUpdates } from "@/lib/types";

/**
 * Riot's Mid-Patch Updates as the page shows them: only the changes that touch
 * ARAM: Mayhem (a champion, item or augment we list, or a block Riot titles for
 * the mode), each in the reader's language when Riot's lines in it carry the
 * same numbers as English, otherwise in the nearest language.
 */

export interface MidPatchEntity {
  type: PatchEntityKind;
  /** Champion or augment slug, or item id. */
  key: string;
  info: PatchEntityInfo;
}

export interface MidPatchChange {
  name: string;
  entity: MidPatchEntity | null;
  lines: string[];
  /** The patch-notes locale the lines are in ("en", "de-de", ...). */
  patchLocale: string;
  /** False when the reader's own language has no matching lines and another is shown. */
  native: boolean;
}

export interface MidPatchEntry {
  id: string;
  date: string;
  changes: MidPatchChange[];
}

const MODE_TITLE = /\baram\b|mayhem/i;

const sameName = (a: string | undefined, b: string) =>
  (a ?? "").trim().toLocaleLowerCase("en") === b.trim().toLocaleLowerCase("en");

/** The catalog entity Riot's English title names, if we list one. */
export function findMidPatchEntity(index: PatchEntityIndex | null | undefined, name: string): MidPatchEntity | null {
  if (!index) return null;
  for (const [slug, info] of index.champion) {
    if (sameName(info.name, name)) return { type: "champion", key: slug, info };
  }
  for (const [key, info] of index.item) {
    if (key.startsWith("id:") && sameName(info.name, name)) return { type: "item", key: key.slice(3), info };
  }
  for (const [slug, info] of index.augment) {
    if (sameName(info.name, name)) return { type: "augment", key: slug, info };
  }
  return null;
}

export function midPatchEntityHref(entity: MidPatchEntity): string {
  if (entity.type === "champion") return `/champions/${entity.key}`;
  if (entity.type === "augment") return `/augments/${entity.key}`;
  return `/items/${entity.key}`;
}

type RiotChange = PatchMidPatchUpdates["entries"][number]["changes"][number];

/** Riot's lines in the first language of the reader's chain that has them. */
function inReaderLanguage(change: RiotChange, entity: MidPatchEntity | null, chain: readonly string[]): MidPatchChange[] {
  for (const [position, patchLocale] of chain.entries()) {
    const lines = change.lines[patchLocale];
    if (lines?.length) return [{ name: change.name, entity, lines, patchLocale, native: position === 0 }];
  }
  return [];
}

export function pickMidPatchEntries(
  updates: PatchMidPatchUpdates | null | undefined,
  index: PatchEntityIndex | null | undefined,
  locale: string,
): MidPatchEntry[] {
  const chain = patchLocaleChain(locale);
  return (updates?.entries ?? [])
    .map((entry) => ({
      id: entry.id,
      date: entry.date,
      changes: entry.changes.flatMap((change): MidPatchChange[] => {
        const entity = findMidPatchEntity(index, change.name);
        if (!entity && !MODE_TITLE.test(change.name)) return [];
        return inReaderLanguage(change, entity, chain);
      }),
    }))
    .filter((entry) => entry.changes.length > 0);
}

/**
 * The hotfix entries that name one champion, item or augment, by its English
 * name (the name Riot's English section uses), for that entity's own page.
 */
export function midPatchEntriesFor(
  updates: PatchMidPatchUpdates | null | undefined,
  englishName: string,
  locale: string,
): MidPatchEntry[] {
  const chain = patchLocaleChain(locale);
  return (updates?.entries ?? [])
    .map((entry) => ({
      id: entry.id,
      date: entry.date,
      changes: entry.changes.flatMap((change) =>
        sameName(englishName, change.name) ? inReaderLanguage(change, null, chain) : [],
      ),
    }))
    .filter((entry) => entry.changes.length > 0);
}
