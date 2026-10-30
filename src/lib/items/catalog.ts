/**
 * The ARAM Mayhem item catalog, shared by /items, the item pages and the
 * damage calculator.
 *
 * CommunityDragon's item list holds every mode's items. Mayhem uses the base
 * items (ids below 100 000) and the ARAM variants (220 000-229 999, the base
 * id + 220 000). The other id ranges belong to other modes: 32xxxx, 44xxxx
 * (Arena), 66xxxx, 77xxxx and so on. The 77xxxx rows in particular carry
 * old-style art and old stats (Infinity Edge at 3800 gold), and because they
 * have the highest ids they used to win the "keep the highest id" dedup, so
 * /items showed legacy icons and numbers. Every item the Mayhem build feed
 * records sits in the two Mayhem ranges (item-catalog.test.ts checks this).
 */
import type { Item } from "@/lib/types";

export type ItemsFile = { mayhemExclusive: Item[]; items: Item[] };

/** Base items and their ARAM (Mayhem) variants; every other range is another mode. */
export const isMayhemItemId = (id: number | null | undefined): boolean =>
  id != null && (id < 100_000 || (id >= 220_000 && id < 230_000));

// Summoner's Rift support-quest items (World Atlas → Wardstone evolution chain)
const SR_SUPPORT_QUEST_IDS = new Set([
  3865, 3869, 3870, 3871, 3876, 3877, // World Atlas and evolutions
  4638, 4643, // Watchful / Vigilant Wardstone
]);

// Arena mode (2v2v2v2) exclusive items — not available in ARAM Mayhem
const ARENA_ITEM_IDS = new Set([4012, 4013, 4015, 4016, 4017]);

// Specific non-Mayhem items by ID
const NON_MAYHEM_IDS = new Set([
  2055, // Control Ward (SR only)
  2161, 2162, 2163, // Bandle Juice (event consumables)
  2142, 2143, 2144, // Juice of Power/Vitality/Haste
  222141, // Cappa Juice
  6032, 550007, // test/placeholder items
  3128, // Deathfire Grasp (removed patch 5.11)
  4402, // Innervating Locket (Arena; only old-style art exists, no ARAM variant)
  994403, // "Golden Spatula" — duplicate of "The Golden Spatula" in mayhemExclusive
]);

/**
 * Shop-mechanic "items": in-client UI elements, not equipment. The selection
 * consumables (Prismatic Item, Legendary Fighter Item…) sit in 220 000–221 999
 * AND carry "Consumable"; real Mayhem components share the range but aren't
 * consumables.
 */
function isShopMechanic(item: Item): boolean {
  const id = item.id ?? 0;
  return id >= 220_000 && id < 222_000 && (item.categories?.includes("Consumable") ?? false);
}

/** Items inside the Mayhem id ranges that still aren't in the Mayhem shop. */
function isOtherModeItem(item: Item): boolean {
  const id = item.id ?? 0;
  if (id >= 5000 && id < 6000) return true; // URF items
  if (SR_SUPPORT_QUEST_IDS.has(id) || ARENA_ITEM_IDS.has(id) || NON_MAYHEM_IDS.has(id)) return true;
  if (isShopMechanic(item)) return true;
  // Variants priced at exactly 1 000 are Arena or removed items; real Mayhem
  // variants cost 1 300+ (B. F. Sword) or 500 (boots).
  if (id >= 200_000 && item.cost === 1000) return true;
  if (item.categories?.includes("Jungle") && !item.categories.includes("Consumable")) return true;
  return false;
}

/**
 * The items on sale in Mayhem, one row per name: the ARAM variant when there
 * is one (tagged "modified"), else the base item. Mayhem-exclusive items are
 * listed separately in `exclusive`, so a same-name catalog row is dropped.
 */
export function mayhemCatalog(data: ItemsFile): { exclusive: Item[]; items: Item[] } {
  const ids = new Set(data.items.map((i) => i.id));
  const exclusiveNames = new Set(data.mayhemExclusive.map((i) => i.name.toLowerCase()));
  const best = new Map<string, Item>();
  for (const item of data.items) {
    if (!isMayhemItemId(item.id) || isOtherModeItem(item)) continue;
    const key = item.name.toLowerCase();
    if (exclusiveNames.has(key)) continue;
    const prev = best.get(key);
    if (!prev || (item.id ?? 0) > (prev.id ?? 0)) best.set(key, item);
  }
  const items = [...best.values()].map((i): Item => {
    if (i.mayhemTag || (i.id ?? 0) < 200_000) return i;
    return { ...i, mayhemTag: ids.has((i.id ?? 0) - 220_000) ? "modified" : "exclusive" };
  });
  return { exclusive: data.mayhemExclusive, items };
}

/**
 * The Mayhem row an item row stands for (same name), so a link to another
 * mode's copy (patch notes link 77xxxx rows) lands on the Mayhem item. A
 * Mayhem-exclusive item wins over its base and ARAM-variant rows too: the
 * build feed records Stormrazor as 3095 (Summoner's Rift, 3 200 gold), while
 * Mayhem sells its own 3 000-gold Stormrazor.
 */
export function mayhemCounterpart(data: ItemsFile, item: Item): Item | null {
  if (item.slug) return null;
  const key = item.name.toLowerCase();
  const exclusive = data.mayhemExclusive.find((i) => i.name.toLowerCase() === key);
  if (exclusive) return exclusive;
  if (isMayhemItemId(item.id)) return null;
  return mayhemCatalog(data).items.find((i) => i.name.toLowerCase() === key) ?? null;
}

/** The URL identifier for an item: slug for Mayhem-exclusive items, numeric id otherwise. */
export function itemIdentifier(item: Item): string | null {
  if (item.slug) return item.slug;
  return item.id != null ? String(item.id) : null;
}

export type ItemClass = "legendary" | "boots" | "component" | "consumable";

/**
 * The shop shelf an item sits on. The wiki tier is missing for ~30 rows
 * (new ARAM variants, consumables), so cost and categories fill in.
 */
export function itemClass(item: Item): ItemClass {
  if (item.tier === "boots" || item.categories?.includes("Boots")) return "boots";
  if (item.categories?.includes("Consumable")) return "consumable";
  if (item.tier === "legendary" || (!item.tier && item.cost >= 2000)) return "legendary";
  return "component";
}
