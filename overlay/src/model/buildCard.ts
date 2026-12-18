// The build card (overlay/BuildCard.tsx): the champion's build to show, with
// the player's inventory and gold laid over it in game. Pure.

import type { ChampionTag } from "../scoring/types";
import type { BuildCore, BuildFamily, OverlayBuilds } from "./builds";
import { nameLocale, normalizeShopItemId, synergyItemsFor } from "./itemSet";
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

/** A taken augment passed into `buildCard` to pivot the card and/or surface item synergy. */
export interface BuildCardTaken {
  slug: string;
  name: string;
  tags?: readonly ChampionTag[];
}

export interface BuildCard {
  /** The build family's name in the player's language. */
  family: string;
  /** Latest taken augment that pivoted this card, when any. */
  augment?: string | null;
  /** True when `core` is in buy order; false for play-route cores. */
  ordered?: boolean;
  /** The core's win rate, percent. */
  wr: number;
  /** The family's share of the champion's games, percent. */
  share: number;
  mostPlayed: boolean;
  start: CardItem[];
  /** The starting items' win rate, percent; null without starters. */
  startWr: number | null;
  boots: CardItem | null;
  /** The core in the order most players buy it (or most-held first for routes). */
  core: CardItem[];
  /** Items bought after the core, best first. */
  later: CardItem[];
  /** Non-core items with high synergy for the taken augments. */
  synergy?: CardItem[];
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
const MAX_CARD_SYNERGY = 4;

/** Defensive evolved-Tear counterpart ids (e.g. if player finished Fimbulwinter for Winter's Approach). */
const EVOLVED_GAME_IDS: Readonly<Record<string, number[]>> = {
  "2526": [2530, 222530, 322530],
  "3003": [3040, 223040, 323040],
  "3004": [3042, 223042, 323042, 773042],
  "3119": [3121, 223121, 323121],
};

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

/** The ids the game may report a feed item under: the ones the site lists plus evolved Tear forms, else the feed id itself. */
export function gameIds(builds: OverlayBuilds, id: string): number[] {
  const listed = builds.items[id]?.ids ?? [];
  const base = listed.length ? listed : [Number(id)].filter((n) => Number.isInteger(n) && n > 0);
  const evolved = EVOLVED_GAME_IDS[id];
  if (!evolved) return base;
  const out = [...base];
  for (const extra of evolved) {
    if (!out.includes(extra)) out.push(extra);
  }
  return out;
}

/**
 * The card for the champion in the language of `locale`: when `context.taken`
 * holds an augment with a route or augment build, switches to that augment's
 * build and surfaces `augment` + `synergy`; otherwise the champion's most played
 * family and core. `held` and `gold` mark held items and next to buy.
 */
export function buildCard(
  builds: OverlayBuilds | null,
  locale: string,
  held: readonly LiveItem[] | null,
  gold: number | null,
  context?: { taken?: readonly BuildCardTaken[] },
): BuildCard | null {
  if (!builds || builds.families.length === 0) return null;
  const defaultFamily: BuildFamily = [...builds.families].sort((a, b) => b.pr - a.pr)[0];
  const defaultCore = defaultFamily.cores.find((entry) => entry.mostPlayed) ?? defaultFamily.cores[0];
  if (!defaultCore) return null;

  const language = nameLocale(locale);
  const norm = (id: string) => normalizeShopItemId(id, builds);
  const taken = context?.taken ?? [];
  const reversedTaken = [...taken].reverse();

  let familyName = defaultFamily.names[language] ?? defaultFamily.names.en ?? defaultFamily.key;
  let sourceFamily: BuildFamily = defaultFamily;
  let activeCore: BuildCore = defaultCore;
  let coreOrder: string[] = defaultCore.order.map(norm);
  let ordered = true;
  let wr = defaultCore.wr;
  let share = defaultFamily.pr;
  let mostPlayed = defaultCore.mostPlayed;
  let augmentName: string | null = null;
  let showAltCores = true;

  if (builds.routes && reversedTaken.length > 0) {
    for (const aug of reversedTaken) {
      const routed = builds.routes.augments[aug.slug];
      const route = routed ? builds.routes.list.find((candidate) => candidate.id === routed.route) : undefined;
      if (!route) continue;
      const matchedFamily = (route.key ? builds.families.find((entry) => entry.key === route.key) : undefined) ?? defaultFamily;
      const matchedCore = matchedFamily.cores.find((entry) => entry.mostPlayed) ?? matchedFamily.cores[0] ?? defaultCore;
      familyName = route.names[language] ?? route.names.en ?? Object.values(route.names)[0] ?? familyName;
      sourceFamily = matchedFamily;
      activeCore = matchedCore;
      coreOrder = route.core.map(norm);
      ordered = false;
      wr = matchedCore.wr;
      share = route.pr;
      mostPlayed = false;
      augmentName = aug.name.trim() || null;
      showAltCores = false;
      break;
    }
  } else if (!builds.routes && reversedTaken.length > 0) {
    for (const aug of reversedTaken) {
      const augFamily = builds.augments[aug.slug];
      const augCore = augFamily?.cores.find((entry) => entry.mostPlayed) ?? augFamily?.cores[0];
      if (!augFamily || !augCore) continue;
      familyName = augFamily.names[language] ?? augFamily.names.en ?? augFamily.key;
      sourceFamily = augFamily;
      activeCore = augCore;
      coreOrder = augCore.order.map(norm);
      ordered = true;
      wr = augCore.wr;
      share = augFamily.pr;
      mostPlayed = augCore.mostPlayed;
      augmentName = aug.name.trim() || null;
      break;
    }
  }

  const inventory = new Inventory(held);
  const item = (rawId: string): CardItem => {
    const id = norm(rawId);
    const row = builds.items[id] ?? builds.items[rawId];
    return {
      id,
      name: row?.names[language] ?? row?.names.en ?? id,
      cost: row?.cost ?? null,
      held: held !== null && inventory.take(gameIds(builds, id)),
    };
  };

  // Core first: a starter or boots the player sold must not count as held
  // where a core item of the same id would.
  const coreItems = coreOrder.map(item);
  const inCore = new Set(coreItems.map((entry) => entry.id));
  const searchCores = [activeCore, ...sourceFamily.cores.filter((entry) => entry !== activeCore)];

  const laterIds: string[] = [];
  const seenLater = new Set<string>(inCore);
  for (const c of searchCores) {
    for (const row of c.later) {
      const id = norm(row.item);
      if (id === "0" || seenLater.has(id)) continue;
      seenLater.add(id);
      laterIds.push(id);
      if (laterIds.length >= MAX_LATER) break;
    }
    if (laterIds.length >= MAX_LATER) break;
  }
  const later = laterIds.map(item);

  const synergyIds = reversedTaken.length > 0 ? synergyItemsFor(builds, reversedTaken, inCore).slice(0, MAX_CARD_SYNERGY) : [];
  const synergy = synergyIds.length > 0 ? synergyIds.map(item) : undefined;

  const starter = firstOf(searchCores, (entry) => entry.starters);
  const bootsRow = firstOf(searchCores, (entry) => entry.boots.filter((row) => norm(row.item) !== "0"));
  // The other cores are listed, not matched against the inventory.
  const plain = (rawId: string): CardItem => {
    const id = norm(rawId);
    const row = builds.items[id] ?? builds.items[rawId];
    return { id, name: row?.names[language] ?? row?.names.en ?? id, cost: row?.cost ?? null, held: false };
  };
  const cores: AltCore[] = showAltCores
    ? sourceFamily.cores
        .filter((entry) => entry !== activeCore)
        .slice(0, MAX_ALT_CORES)
        .map((entry) => ({ items: entry.order.map(plain), wr: entry.wr, share: entry.pr, mostPlayed: entry.mostPlayed }))
    : [];

  const candidate = held === null ? null : ([...coreItems, ...later].find((entry) => !entry.held) ?? null);
  let next: NextItem | null = null;
  if (candidate) {
    const known = candidate.cost !== null && gold !== null && Number.isFinite(gold);
    const short = known ? Math.max(0, Math.ceil(candidate.cost! - gold!)) : null;
    next = { ...candidate, affordable: known ? short === 0 : null, short };
  }

  return {
    family: familyName,
    ...(augmentName ? { augment: augmentName } : {}),
    ordered,
    wr,
    share,
    mostPlayed,
    start: starter ? starter.items.slice(0, MAX_START).map(item) : [],
    startWr: starter ? starter.wr : null,
    boots: bootsRow ? item(bootsRow.item) : null,
    core: coreItems,
    later,
    ...(synergy ? { synergy } : {}),
    cores,
    next,
    heldCore: coreItems.filter((entry) => entry.held).length,
  };
}

/** Every item id on the card, for fetching icons. */
export function cardItemIds(card: BuildCard): string[] {
  const items = [
    ...card.start,
    ...(card.boots ? [card.boots] : []),
    ...card.core,
    ...card.later,
    ...(card.synergy ?? []),
    ...card.cores.flatMap((c) => c.items),
  ];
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
