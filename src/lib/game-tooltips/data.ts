import { readFileSync } from "node:fs";
import path from "node:path";
import { percentSignBeside } from "./markup";

/**
 * Riot's in-game tooltip text with the ARAM: Mayhem numbers filled in, one
 * file per language (public/data/game-tooltips/<locale>.json, written by
 * scripts/game_tooltips.py from CommunityDragon on every data refresh).
 *
 * An entry's text is a list of Riot markup strings and value objects; the
 * page formats each number in its own language and draws the stat icons
 * (src/components/game/GameTooltip.tsx).
 */
export type TooltipRatio = {
  /** The stat read: "ap", "bonus_ad", "target_health", "stacks.<buff>"… */
  s: string;
  /** Coefficient per point of the stat (per 1.0 for fraction stats), one per rank or one for all. */
  c?: number[];
  /** Coefficient at champion level 1 and 18, when it scales with level instead of rank. */
  lv?: number[];
  /** "pct": shown as a percent of the stat; "per": a flat amount per stack. */
  u: "pct" | "per";
};

export type TooltipValue = {
  /** Slot name in Riot's template. */
  n?: string;
  /** Flat part per rank (one entry when equal at every rank). */
  b?: number[];
  /** Flat part at champion level 1 and 18. */
  lv?: number[];
  /** Added on top of `b` by champion level: [at level 1 (always 0), at level 18]. */
  lva?: number[];
  /** Flat part that jumps at a few levels: [level, value] from level 1 on. */
  st?: [number, number][];
  /** Shown as a percent (numbers already ×100; a formula `x` keeps fractions and prints them as percents). */
  pct?: boolean;
  /** The percent sign is Riot's text after a melee / ranged pair, not mDisplayAsPercent (same display). */
  sign?: boolean;
  r?: TooltipRatio[];
  /** Melee and ranged numbers differ: [melee, ranged]. */
  split?: TooltipValue[];
  /**
   * Riot's English template prints its own "%" beside this slot (`@TotalHealthDamage@%`), so the
   * value is a percent. Set when the file loads (annotatePercentSigns), from English for every
   * language: a translation can carry a stray "%" (Russian Biscuit) or drop one.
   */
  ps?: boolean;
  /** Riot's formula when its inputs multiply each other: read through `treeText` (./tree.ts). */
  x?: TooltipTree;
  /** Why the number cannot be computed from the data. */
  gap?: string;
  /** Filled in by the game itself (the ability an upgrade augment picked, a key binding). */
  live?: "spellName" | "spellKey" | "resource";
  /** Page-only, never in the data file: the value before a patch changed it (patch notes print was → now). */
  was?: TooltipValue;
};

/** A product or a sum of values (Sivir Q: a damage sum × a crit multiplier); a leaf is a plain value. */
export type TooltipTree = { mul: TooltipTree[] } | { add: TooltipTree[] } | TooltipValue;

export type TooltipPart = string | TooltipValue;

export type TooltipEntry = {
  text: TooltipPart[];
  below?: TooltipPart[];
  levelUp?: { label: string; value: TooltipValue }[];
  gaps?: number;
};

/** An item: its stat lines (with Riot's stat icons) and its passives and actives. */
export type ItemTooltip = {
  stats?: TooltipPart[];
  text?: TooltipPart[];
  gaps?: number;
};

type TooltipFile = {
  augments?: Record<string, TooltipEntry>;
  spells?: Record<string, Record<string, TooltipEntry>>;
  items?: Record<string, ItemTooltip>;
};

const cache = new Map<string, TooltipFile>();

type PartLists = Record<string, TooltipPart[]>;

/** Every list of tooltip parts in a file, by a key that is the same in every language. */
function partLists(file: TooltipFile): PartLists {
  const out: PartLists = {};
  const add = (key: string, owner: { text?: TooltipPart[]; below?: TooltipPart[]; stats?: TooltipPart[] }) => {
    for (const field of ["text", "below", "stats"] as const) {
      const parts = owner[field];
      if (Array.isArray(parts)) out[`${key} ${field}`] = parts;
    }
  };
  for (const [id, entry] of Object.entries(file.augments ?? {})) add(`augment ${id}`, entry);
  for (const [champion, slots] of Object.entries(file.spells ?? {}))
    for (const [slot, entry] of Object.entries(slots)) add(`spell ${champion} ${slot}`, entry);
  for (const [id, item] of Object.entries(file.items ?? {})) add(`item ${id}`, item);
  return out;
}

/** Each value's place among the values of its list: its slot name and how many came before. */
const slotKeys = (parts: TooltipPart[]) => {
  const seen = new Map<string, number>();
  return parts.map((part) => {
    if (typeof part === "string") return null;
    const name = part.n ?? "";
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return `${name}#${count}`;
  });
};

/** Mark every value of `file` with `ps`: does English print a "%" beside the same slot? */
export function annotatePercentSigns(file: TooltipFile, english: TooltipFile): TooltipFile {
  const englishLists = partLists(english);
  for (const [key, parts] of Object.entries(partLists(file))) {
    const reference = englishLists[key];
    if (!reference) continue;
    const signs = new Map<string, boolean>();
    slotKeys(reference).forEach((slot, i) => slot && signs.set(slot, percentSignBeside(reference, i)));
    slotKeys(parts).forEach((slot, i) => {
      const part = parts[i];
      if (slot && typeof part !== "string" && signs.has(slot)) part.ps = signs.get(slot);
    });
  }
  return file;
}

function readFile(locale: string): TooltipFile {
  try {
    // literal directory for the file tracer
    return JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "game-tooltips", `${locale}.json`), "utf-8"));
  } catch {
    return {};
  }
}

function load(locale: string): TooltipFile {
  const production = process.env.NODE_ENV === "production";
  const hit = production ? cache.get(locale) : undefined;
  if (hit) return hit;
  const file = readFile(locale);
  annotatePercentSigns(file, locale === "en" ? file : readFile("en"));
  if (production) cache.set(locale, file);
  return file;
}

/** An augment's tooltip by its Riot id (`ARAM_TankEngine`), or null. */
export function augmentTooltip(augmentId: string, locale: string): TooltipEntry | null {
  return load(locale).augments?.[augmentId] ?? null;
}

/** A champion's skill tooltips by slot (P, Q, W, E, R), keyed by CommunityDragon bin name (`twistedfate`). */
export function championTooltips(binKey: string, locale: string): Record<string, TooltipEntry> {
  return load(locale).spells?.[binKey] ?? {};
}

/** An item's tooltip by its numeric id, with Mayhem's own numbers (the Kiwi override), or null. */
export function itemTooltip(itemId: number | null | undefined, locale: string): ItemTooltip | null {
  return itemId == null ? null : load(locale).items?.[String(itemId)] ?? null;
}

/** CommunityDragon's bin key for a champion id or alias: lower case, letters and digits only. */
export const championBinKey = (alias: string) => alias.toLowerCase().replace(/[^a-z0-9]/g, "");
