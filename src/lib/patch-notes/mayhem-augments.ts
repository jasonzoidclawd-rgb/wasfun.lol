import type { PatchMayhemNotes } from "@/lib/types";

/**
 * Riot's ARAM: Mayhem lists (names and rarities, scripts/scrape_patch_notes.py)
 * matched to our augment roster by English name. Riot names the 35 new and the
 * 13 removed augments before the game files do, so a name with no roster row
 * stays a plain name; nothing here invents a page, a count or a description.
 */

export type AugmentRarity = "silver" | "gold" | "prismatic";

export interface RosterAugmentRef {
  slug: string;
  name: string;
  availability?: { status?: string };
}

export interface ResolvedAugmentName {
  /** Riot's English name, as the article prints it. */
  name: string;
  /** The roster row it matches, or null while our data does not know the augment. */
  slug: string | null;
  rarity: AugmentRarity | null;
}

export interface MayhemAugmentCounts {
  removed: number;
  removedResolved: number;
  added: number;
  addedResolved: number;
  byRarity: Partial<Record<AugmentRarity, number>>;
}

export interface MayhemAugmentModule {
  removed: ResolvedAugmentName[];
  added: ResolvedAugmentName[];
  addedByRarity: { rarity: AugmentRarity | null; augments: ResolvedAugmentName[] }[];
  counts: MayhemAugmentCounts;
}

const RARITY_ORDER: AugmentRarity[] = ["silver", "gold", "prismatic"];

/** Case, curly apostrophes, punctuation and spacing do not tell two names apart. */
export function normalizeAugmentName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const isLive = (row: RosterAugmentRef) => row.availability?.status === "confirmed_live";

function rosterIndex(roster: RosterAugmentRef[]): Map<string, RosterAugmentRef[]> {
  const index = new Map<string, RosterAugmentRef[]>();
  for (const row of roster) {
    const key = normalizeAugmentName(row.name);
    if (!key) continue;
    index.set(key, [...(index.get(key) ?? []), row]);
  }
  return index;
}

/** A removal means the retired row when a name is shared; a new augment, the live one. */
function slugFor(
  index: Map<string, RosterAugmentRef[]>,
  name: string,
  prefer: "retired" | "live",
): string | null {
  const rows = index.get(normalizeAugmentName(name));
  if (!rows?.length) return null;
  const wanted = rows.find((row) => (prefer === "live" ? isLive(row) : !isLive(row)));
  return (wanted ?? rows[0]).slug;
}

/**
 * The module's three facts: names Riot removed, names Riot added by rarity,
 * and how many of each our roster already carries. Null when Riot's article
 * lists neither, so the page shows no module instead of an empty one.
 */
export function resolveMayhemAugments(
  notes: PatchMayhemNotes | null | undefined,
  roster: RosterAugmentRef[],
): MayhemAugmentModule | null {
  if (!notes) return null;
  const removedNames = notes.removedAugments ?? [];
  const addedNames = notes.newAugments ?? [];
  if (!removedNames.length && !addedNames.length) return null;

  const index = rosterIndex(roster);
  const removed = removedNames.map((name) => ({
    name,
    slug: slugFor(index, name, "retired"),
    rarity: null,
  }));
  const added = addedNames.map((augment) => ({
    name: augment.name,
    slug: slugFor(index, augment.name, "live"),
    rarity: augment.rarity,
  }));

  const addedByRarity = [...RARITY_ORDER, null]
    .map((rarity) => ({ rarity, augments: added.filter((augment) => augment.rarity === rarity) }))
    .filter((group) => group.augments.length > 0);

  const byRarity: Partial<Record<AugmentRarity, number>> = {};
  for (const rarity of RARITY_ORDER) {
    const count = added.filter((augment) => augment.rarity === rarity).length;
    if (count) byRarity[rarity] = count;
  }

  return {
    removed,
    added,
    addedByRarity,
    counts: {
      removed: removed.length,
      removedResolved: removed.filter((augment) => augment.slug).length,
      added: added.length,
      addedResolved: added.filter((augment) => augment.slug).length,
      byRarity,
    },
  };
}

/**
 * How the new-augments card words our side of the count. A zero is never
 * printed as a figure: with none resolved the card says the names are pending.
 */
export function newAugmentsStatus(counts: MayhemAugmentCounts): "empty" | "none" | "partial" | "all" {
  if (!counts.added) return "empty";
  if (!counts.addedResolved) return "none";
  return counts.addedResolved < counts.added ? "partial" : "all";
}
