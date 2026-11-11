import type { ChampionTag } from "../scoring/types";
import type { OverlayBuilds } from "./builds";
import { nameLocale } from "./itemSet";

/**
 * Items an augment pays off, among the items this champion's players really
 * build (`builds.pool`, from ARAMKit's slots 2-6). No provider publishes which
 * items players build after a given augment (ARAMKit's per-augment item rows
 * are empty, 2026-11-07), so this goes by what the augment scales with: its kit
 * tags (augments.json `kit_tags`) against the shop's categories of each item.
 * Mind to Matter (bonus health from 50% of max mana; tags tank + mana) puts the
 * champion's mana items first, then its health items. It is a reading of the
 * augment's text, never a win rate with that augment; within a match, items go
 * best against their slot first.
 */

/** How strongly a tag points at a category: a stat the augment scales with (3) over a style it suits (1). */
const PAYS_OFF: Partial<Record<ChampionTag, Record<string, number>>> = {
  mana: { Mana: 3 },
  crit: { CriticalStrike: 3 },
  on_hit: { OnHit: 3, AttackSpeed: 2 },
  haste: { AbilityHaste: 2, CooldownReduction: 2 },
  attack: { AttackSpeed: 1 },
  tank: { Health: 1, Armor: 1, SpellBlock: 1 },
  movement: { NonbootsMovement: 1 },
};

export const MAX_AUGMENT_ITEMS = 5;

export interface AugmentItem {
  item: string;
  /** How much of what the augments scale with the item gives (sum over augments of its best category weight). */
  fit: number;
  vs: number;
}

/** The champion's items the augments pay off, best fit first; empty when none of the tags points at an item stat. */
export function itemsForAugments(builds: OverlayBuilds, tagsPerAugment: readonly (readonly ChampionTag[])[]): AugmentItem[] {
  const rated = builds.pool.map(({ item, vs }) => {
    const stats = builds.items[item]?.stats ?? [];
    const fit = tagsPerAugment.reduce((sum, tags) => {
      const weights = tags.flatMap((tag) => stats.map((stat) => PAYS_OFF[tag]?.[stat] ?? 0));
      return sum + Math.max(0, ...weights);
    }, 0);
    return { item, fit, vs };
  });
  return rated
    .filter((entry) => entry.fit > 0)
    .sort((a, b) => b.fit - a.fit || b.vs - a.vs)
    .slice(0, MAX_AUGMENT_ITEMS);
}

/** How many items a card's badge names. */
export const BADGE_ITEMS = 3;

/**
 * The names, in the player's language, of the items one offered augment pays
 * off: what the card's badge shows before the pick. Empty when the augment
 * scales with no item stat, or the champion's builds are not known.
 */
export function augmentItemNames(builds: OverlayBuilds | null, tags: readonly ChampionTag[], locale: string): string[] {
  if (!builds || tags.length === 0) return [];
  const code = nameLocale(locale);
  return itemsForAugments(builds, [tags])
    .slice(0, BADGE_ITEMS)
    .map((entry) => builds.items[entry.item]?.names[code] ?? builds.items[entry.item]?.names.en ?? "")
    .filter((name) => name.length > 0);
}
