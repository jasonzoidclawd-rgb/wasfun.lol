// The build card (overlay/BuildCard.tsx): the champion's build to show, with
// the player's inventory and gold laid over it in game. Pure.

import type { BuildCore, BuildFamily, OverlayBuilds } from "./builds";
import { nameLocale } from "./itemSet";
import type { LiveItem, LivePlayerData } from "../overlay/types";

/** One item on the card: its feed id, name in the player's language, shop price, and whether the player holds it. */
export interface CardItem {
  id: string;
  name: string;
  cost: number | null;
  held: boolean;
}

/** The item to buy next, with what the player's gold says about it (null when gold is unknown). */
export interface NextItem extends CardItem {
  /** The player can pay for it now; null without a price or gold. */
  affordable: boolean | null;
  /** Gold still missing, 0 when affordable; null without a price or gold. */
  short: number | null;
}

/** Another core of the same family, as ARAMGG's build tab lists them: its items, win rate and share. */
export interface AltCore {
  items: CardItem[];
  wr: number;
  share: number;
  mostPlayed: boolean;
}

export interface BuildCard {
  /** The build family's name in the player's language. */
  family: string;
  /** The core's win rate, percent. */
  wr: number;
  /** The family's share of the champion's games, percent. */
  share: number;
  mostPlayed: boolean;
  start: CardItem[];
  /** The starting items' win rate, percent; null without starters. */
  startWr: number | null;
  boots: CardItem | null;
  /** The core in the order most players buy it. */
  core: CardItem[];
  /** Items bought after the core, best first. */
  later: CardItem[];
  /** The family's other cores (best first, the most played marked), after the one shown in buy order. */
  cores: AltCore[];
  /** The first core item (then later item) the player does not hold; null when they hold the lot or nothing is known. */
  next: NextItem | null;
  /** Core items the player already holds. */
  heldCore: number;
}

const MAX_LATER = 3;
const MAX_START = 3;
const MAX_ALT_CORES = 2;

/** First `pick` rows of the first core that has any. */
function firstOf<T>(cores: BuildCore[], pick: (core: BuildCore) => T[]): T | undefined {
  for (const core of cores) {
    const rows = pick(core);
    if (rows.length) return rows[0];
  }
  return undefined;
}

/** The player's items as counts by the id the game reports, consumed as core items are matched. */
class Inventory {
  private counts = new Map<number, number>();

  constructor(items: readonly LiveItem[] | null) {
    for (const item of items ?? []) {
      if (!Number.isInteger(item.id) || item.id <= 0) continue;
      const count = Math.max(1, Math.floor(item.count));
      this.counts.set(item.id, (this.counts.get(item.id) ?? 0) + count);
    }
  }

  /** Takes one of the item under any of `ids`; false when the player holds none. */
  take(ids: readonly number[]): boolean {
    for (const id of ids) {
      const count = this.counts.get(id) ?? 0;
      if (count > 0) {
        this.counts.set(id, count - 1);
        return true;
      }
    }
    return false;
  }
}

/** The ids the game may report a feed item under: the ones the site lists, else the feed id itself. */
export function gameIds(builds: OverlayBuilds, id: string): number[] {
  const listed = builds.items[id]?.ids ?? [];
  return listed.length ? listed : [Number(id)].filter((n) => Number.isInteger(n) && n > 0);
}

/**
 * The card for the champion in the language of `locale`: its most played
 * family, that family's most played core in buy order, the starting items
 * and boots most players take with it, and the first items bought after.
 * `held` and `gold` (the Live Client API's inventory and gold; null before
 * the game, as in champion select) mark the items the player has and the
 * next one to buy. Null when the site sent no builds.
 */
export function buildCard(
  builds: OverlayBuilds | null,
  locale: string,
  held: readonly LiveItem[] | null,
  gold: number | null,
): BuildCard | null {
  if (!builds || builds.families.length === 0) return null;
  const family: BuildFamily = [...builds.families].sort((a, b) => b.pr - a.pr)[0];
  const core = family.cores.find((entry) => entry.mostPlayed) ?? family.cores[0];
  if (!core) return null;
  const language = nameLocale(locale);
  const inventory = new Inventory(held);
  const item = (id: string): CardItem => {
    const row = builds.items[id];
    return {
      id,
      name: row?.names[language] ?? row?.names.en ?? id,
      cost: row?.cost ?? null,
      held: held !== null && inventory.take(gameIds(builds, id)),
    };
  };

  // Core first: a starter or boots the player sold must not count as held
  // where a core item of the same id would.
  const coreItems = core.order.map(item);
  const laterRows = firstOf(family.cores, (entry) => (entry.later.length ? [entry.later] : [])) ?? [];
  const later = laterRows.slice(0, MAX_LATER).map((row) => item(row.item));
  const starter = firstOf(family.cores, (entry) => entry.starters);
  const bootsRow = firstOf(family.cores, (entry) => entry.boots.filter((row) => row.item !== "0"));
  // The other cores are listed, not matched against the inventory.
  const plain = (id: string): CardItem => {
    const row = builds.items[id];
    return { id, name: row?.names[language] ?? row?.names.en ?? id, cost: row?.cost ?? null, held: false };
  };
  const cores: AltCore[] = family.cores
    .filter((entry) => entry !== core)
    .slice(0, MAX_ALT_CORES)
    .map((entry) => ({ items: entry.order.map(plain), wr: entry.wr, share: entry.pr, mostPlayed: entry.mostPlayed }));

  const candidate = held === null ? null : ([...coreItems, ...later].find((entry) => !entry.held) ?? null);
  let next: NextItem | null = null;
  if (candidate) {
    const known = candidate.cost !== null && gold !== null && Number.isFinite(gold);
    const short = known ? Math.max(0, Math.ceil(candidate.cost! - gold!)) : null;
    next = { ...candidate, affordable: known ? short === 0 : null, short };
  }

  return {
    family: family.names[language] ?? family.names.en ?? family.key,
    wr: core.wr,
    share: family.pr,
    mostPlayed: core.mostPlayed,
    start: starter ? starter.items.slice(0, MAX_START).map(item) : [],
    startWr: starter ? starter.wr : null,
    boots: bootsRow ? item(bootsRow.item) : null,
    core: coreItems,
    later,
    cores,
    next,
    heldCore: coreItems.filter((entry) => entry.held).length,
  };
}

/** Every item id on the card, for fetching icons. */
export function cardItemIds(card: BuildCard): string[] {
  const items = [...card.start, ...(card.boots ? [card.boots] : []), ...card.core, ...card.later, ...card.cores.flatMap((c) => c.items)];
  return [...new Set(items.map((entry) => entry.id))];
}

/**
 * When the in-game card is wanted: the first seconds of the game, when
 * everyone is at the shop, and while the player is dead (ARAM has no recall,
 * so death is the only other time the shop opens). The card then lingers
 * (BUILD_CARD_LINGER_MS) so it does not vanish mid-read.
 */
export const EARLY_GAME_SECONDS = 60;
export const BUILD_CARD_LINGER_MS = 5000;

export function buildCardWanted(live: Pick<LivePlayerData, "game_time" | "is_dead"> | null): boolean {
  if (!live) return false;
  return live.is_dead || live.game_time < EARLY_GAME_SECONDS;
}

/**
 * Whether the card shows now: wanted, or wanted within the linger after it was
 * last wanted. `lastWantedAt` is the time (ms) the card was last wanted, 0 for never.
 */
export function buildCardVisible(wanted: boolean, lastWantedAt: number, now: number): boolean {
  return wanted || (lastWantedAt > 0 && now - lastWantedAt < BUILD_CARD_LINGER_MS);
}

/**
 * Whether the card lingers after a change of `wanted`: it does when it was
 * wanted and no longer is (the linger then ends by a timer, not a clock).
 */
export function lingersAfter(wasWanted: boolean, wanted: boolean): boolean {
  return wasWanted && !wanted;
}

/**
 * The player's choice for the in-game card (tray: "Build card in game"):
 * `auto` is the shop moments above, `always` keeps it up for the whole game,
 * `hidden` never shows it. The words are the ones the app sends
 * (`BuildCardMode` in settings.rs).
 */
export type BuildCardMode = "auto" | "always" | "hidden";

/** The mode a word from the app names; anything else is the default, `auto`. */
export function buildCardMode(word: unknown): BuildCardMode {
  return word === "always" || word === "hidden" ? word : "auto";
}

/**
 * Whether the card is drawn over the game. `auto` follows the shop moments
 * (`atShop`) and stays away when the champion's build is already in the game's
 * shop (`buildInShop`); `always` is the player asking for it, so the shop copy
 * does not hide it; `hidden` wins over everything.
 */
export function buildCardShown(mode: BuildCardMode, atShop: boolean, buildInShop: boolean): boolean {
  if (mode === "hidden") return false;
  if (mode === "always") return true;
  return atShop && !buildInShop;
}
