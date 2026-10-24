import type { BuildCore, BuildFamily, ItemLocale, OverlayBuilds } from "./builds";
import { badgeLocale, formatRate, localizedItemSetLabels } from "./presentation";

/**
 * The champion's ARAMKit builds as item sets for the game's own shop (the
 * 建議 tab): one set per build family, laid out as the starting items, the
 * boots, each core route in buy order and the items bought after the core.
 * Every id is the one the Mayhem shop sells.
 */

/** Names every set this overlay writes, so it only ever touches its own. */
export const ITEM_SET_PREFIX = "wasfun.lol";

/** A family played less than this share of the time is left out (unless none reaches it). */
const MIN_FAMILY_PICK_RATE = 5;
const MAX_BOOTS = 3;
const MAX_LATER = 6;

export interface ItemSetBlock {
  /** The heading the shop shows above the block. */
  type: string;
  items: { id: string; count: number }[];
}

export interface ItemSetSpec {
  title: string;
  blocks: ItemSetBlock[];
}

/**
 * The id the Mayhem shop sells: the item's Mayhem copy (220000 to 229999)
 * where it has one, else its base id. Items the list does not know keep their id.
 */
export function mayhemItemId(builds: OverlayBuilds, id: string): string {
  const ids = builds.items[id]?.ids ?? [];
  const copy = ids.find((alias) => alias >= 220_000 && alias <= 229_999);
  return copy === undefined ? id : String(copy);
}

function nameLocale(locale: string): ItemLocale {
  const code = badgeLocale(locale);
  return code === "zh-TW" || code === "zh-CN" || code === "ja" || code === "ko" ? code : "en";
}

/** Items in order, equal ids folded into a count. */
function fold(ids: string[]): ItemSetBlock["items"] {
  const items: ItemSetBlock["items"] = [];
  for (const id of ids) {
    const same = items.find((item) => item.id === id);
    if (same) same.count += 1;
    else items.push({ id, count: 1 });
  }
  return items;
}

/** The first core, best first, that has `pick` data: the core a block's data comes from. */
function fromFirstCore<T>(cores: BuildCore[], pick: (core: BuildCore) => T[]): T[] {
  for (const core of cores) {
    const rows = pick(core);
    if (rows.length) return rows;
  }
  return [];
}

function familySet(builds: OverlayBuilds, family: BuildFamily, locale: string): ItemSetSpec {
  const labels = localizedItemSetLabels(locale);
  const id = (item: string) => mayhemItemId(builds, item);
  const blocks: ItemSetBlock[] = [];

  const starter = fromFirstCore(family.cores, (core) => core.starters)[0];
  if (starter) blocks.push({ type: labels.start, items: fold(starter.items.map(id)) });

  const boots = fromFirstCore(family.cores, (core) => core.boots.filter((row) => row.item !== "0"));
  if (boots.length) {
    blocks.push({ type: labels.boots, items: fold(boots.slice(0, MAX_BOOTS).map((row) => id(row.item))) });
  }

  family.cores.forEach((core, index) => {
    const marker = core.mostPlayed ? ` · ${labels.mostBuilt}` : "";
    blocks.push({
      type: `${labels.core} ${index + 1} · ${formatRate(core.wr)} WR${marker}`,
      items: fold(core.order.map(id)),
    });
  });

  const later = fromFirstCore(family.cores, (core) => core.later);
  if (later.length) {
    blocks.push({ type: labels.later, items: fold(later.slice(0, MAX_LATER).map((row) => id(row.item))) });
  }

  const name = family.names[nameLocale(locale)] ?? family.names.en ?? family.key;
  return { title: `${ITEM_SET_PREFIX}: ${name}`, blocks };
}

/** The item sets for the champion's builds, in the language of `locale`; none without builds. */
export function buildItemSets(builds: OverlayBuilds | null, locale: string): ItemSetSpec[] {
  if (!builds) return [];
  const byPlay = [...builds.families].sort((a, b) => b.pr - a.pr);
  const played = byPlay.filter((family) => family.pr >= MIN_FAMILY_PICK_RATE);
  const chosen = played.length ? played : byPlay.slice(0, 1);
  return chosen.map((family) => familySet(builds, family, locale));
}
