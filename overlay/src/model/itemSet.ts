import type { BuildCore, BuildFamily, ItemLocale, OverlayBuilds } from "./builds";
import { localizedKeyAugments } from "./keyAugmentLabels";
import { badgeLocale, formatRate, localizedItemSetLabels } from "./presentation";

/**
 * The champion's ARAMKit builds as item sets for the game's own shop (the
 * 建議 tab): one set per build family, laid out as the starting items, the
 * boots, each core route in buy order and the items bought after the core.
 * Each item is written under its base id only. CommunityDragon marks every
 * 22xxxx copy `displayInItemSets: false`, and the shop hid them all in both a
 * custom room (2026-11-07, 0.3.5) and Mayhem games, which show base prices;
 * written beside the base ids, the hidden copies only coincided with blocks
 * cut off on the left (2026-11-07, 2026-11-16).
 *
 * After them, one set per key augment (keyAugments.ts) that has a build of its
 * own, titled with the augment's name: the build of the games that held it, in
 * the same layout. The overlay cannot tell which augment the player took (the
 * client has no endpoint for it), so the shop lists them all and the player
 * opens the one for the card they took.
 *
 * Blocks are written plainly, first item first. One game (2026-11-07,
 * Caitlyn) showed the shop's list shifted about 30 px left and cut at its
 * edge; the next game (same build, same 1920×1080) showed it whole, so the
 * cut is the shop's state at that moment, not its layout, and padding every
 * block with a spare item only showed the spare twice.
 */

/** Names every set this overlay writes, so it only ever touches its own. */
export const ITEM_SET_PREFIX = "wasfun.lol";

/** A family played less than this share of the time is left out (unless none reaches it). */
const MIN_FAMILY_PICK_RATE = 5;
const MAX_BOOTS = 3;
const MAX_LATER = 6;
// What the app's side of the client accepts (item_sets.rs): sets per champion
// (play styles, then augments), and with start, boots and later the blocks of
// one set; 12 items a block.
const MAX_STYLE_SETS = 4;
const MAX_AUGMENT_SETS = 4;
const MAX_CORES = 6;

export interface ItemSetBlock {
  /** The heading the shop shows above the block. */
  type: string;
  items: { id: string; count: number }[];
}

export interface ItemSetSpec {
  title: string;
  blocks: ItemSetBlock[];
}

export function nameLocale(locale: string): ItemLocale {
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

/**
 * The shop's item-set tab drew every row about 45 px left of its edge in both
 * Mayhem games played on 2026-11-16 (the first two words of a heading and the
 * first item of every row cut off; the starter row, which holds no hidden
 * second id, too). So each heading starts with two wide spaces that take the
 * cut, and each block starts with a spare copy of its own first item that
 * does. When the list is whole, the heading is indented and that item shows
 * twice.
 */
export const HEADING_PAD = "\u3000\u3000";

/** A block of the items in order, led by the spare that the shop's cut takes. */
function block(type: string, ids: string[]): ItemSetBlock {
  const items = fold(ids);
  const spare = items[0] ? [{ id: items[0].id, count: 1 }] : [];
  return { type: `${HEADING_PAD}${type}`, items: [...spare, ...items] };
}

/** The first core, best first, that has `pick` data: the core a block's data comes from. */
function fromFirstCore<T>(cores: BuildCore[], pick: (core: BuildCore) => T[]): T[] {
  for (const core of cores) {
    const rows = pick(core);
    if (rows.length) return rows;
  }
  return [];
}

function familySet(family: BuildFamily, locale: string): ItemSetSpec {
  const labels = localizedItemSetLabels(locale);
  const blocks: ItemSetBlock[] = [];

  const starter = fromFirstCore(family.cores, (core) => core.starters)[0];
  if (starter) blocks.push(block(`${labels.start} · ${formatRate(starter.wr, locale)} WR`, starter.items));

  const boots = fromFirstCore(family.cores, (core) => core.boots.filter((row) => row.item !== "0"));
  if (boots.length) {
    blocks.push(block(labels.boots, boots.slice(0, MAX_BOOTS).map((row) => row.item)));
  }

  family.cores.slice(0, MAX_CORES).forEach((core, index) => {
    const marker = core.mostPlayed ? ` · ${labels.mostBuilt}` : "";
    blocks.push(block(`${labels.core} ${index + 1} · ${formatRate(core.wr, locale)} WR${marker}`, core.order));
  });

  // Items already in a core block above are not offered again as later buys.
  const inCores = new Set(family.cores.slice(0, MAX_CORES).flatMap((core) => core.order));
  const later = fromFirstCore(family.cores, (core) => core.later).filter((row) => !inCores.has(row.item));
  if (later.length) {
    blocks.push(block(labels.later, later.slice(0, MAX_LATER).map((row) => row.item)));
  }

  const name = family.names[nameLocale(locale)] ?? family.names.en ?? family.key;
  return { title: `${ITEM_SET_PREFIX}: ${name}`, blocks };
}

/** An augment the shop gets a set for: its slug and its name in the player's language. */
export interface AugmentSetName {
  slug: string;
  name: string;
}

/** Marks the set of an augment the player took in this game (useTakenAugments). */
export const TAKEN_MARK = "★";
/** The most sets the app writes at once (item_sets.rs MAX_SETS). */
export const MAX_ITEM_SETS = 8;

/**
 * The item sets for the champion's builds, in the language of `locale`: one
 * per play style, then one per augment in `augments` (in that order) that the
 * builds carry a build for. None without builds. In game, `taken` (the
 * augments the player took, latest first) go before all of them, marked ★, so
 * the shop's first set is the build of the games that held the latest one.
 */
export function buildItemSets(
  builds: OverlayBuilds | null,
  locale: string,
  augments: readonly AugmentSetName[] = [],
  taken: readonly AugmentSetName[] = [],
): ItemSetSpec[] {
  if (!builds) return [];
  const byPlay = [...builds.families].sort((a, b) => b.pr - a.pr);
  const played = byPlay.filter((family) => family.pr >= MIN_FAMILY_PICK_RATE);
  const chosen = (played.length ? played : byPlay.slice(0, 1)).slice(0, MAX_STYLE_SETS);
  const prefix = localizedKeyAugments(locale).setPrefix;
  const augmentSet = (augment: AugmentSetName, mark: string): ItemSetSpec | null => {
    const family = builds.augments[augment.slug];
    const name = augment.name.trim();
    if (!family || !name) return null;
    return { ...familySet(family, locale), title: `${ITEM_SET_PREFIX}: ${mark}${prefix} · ${name}` };
  };

  const takenSlugs = new Set<string>();
  const first: ItemSetSpec[] = [];
  for (const augment of taken) {
    if (takenSlugs.has(augment.slug)) continue;
    const set = augmentSet(augment, `${TAKEN_MARK} `);
    if (!set) continue;
    takenSlugs.add(augment.slug);
    first.push(set);
  }
  const sets = chosen.map((family) => familySet(family, locale));
  const titles = new Set([...first, ...sets].map((set) => set.title));
  let added = 0;
  for (const augment of augments) {
    if (added >= MAX_AUGMENT_SETS) break;
    if (takenSlugs.has(augment.slug)) continue;
    const set = augmentSet(augment, "");
    if (!set || titles.has(set.title)) continue;
    titles.add(set.title);
    sets.push(set);
    added += 1;
  }
  return [...first, ...sets].slice(0, MAX_ITEM_SETS);
}

/** What the app answers when asked to put the sets into the client (item_sets.rs). */
export type ImportOutcome =
  | "written"
  | "unchanged"
  | "restored"
  /** A set of the player's went missing and putting their list back was refused. */
  | "restoreFailed"
  | "unverified"
  | "disabled"
  | "notInChampSelect"
  /** An in-game switch outside an ARAM Mayhem game. */
  | "notInGame"
  /** An in-game switch with no champion select write to follow. */
  | "notPlaced"
  | "noChampion"
  | "championChanged"
  | "noSummoner"
  | "clientUnavailable"
  | "listUnreadable"
  | "writeFailed"
  | "badRequest";

/**
 * What to do after an answer: `done` (the sets are in, or the player switched
 * it off), `retry` (the client may be ready a moment later), or `stop` (asking
 * again cannot help, or would only repeat something that went wrong).
 */
export function importFollowUp(outcome: ImportOutcome): "done" | "retry" | "stop" {
  switch (outcome) {
    case "written":
    case "unchanged":
    case "unverified":
    case "disabled":
      return "done";
    case "notInChampSelect":
    case "noChampion":
    case "clientUnavailable":
    case "listUnreadable":
    case "writeFailed":
      return "retry";
    default:
      return "stop";
  }
}

/** Names one champion and the exact sets for it: the same key means nothing new to write. */
export function importKey(championId: number, sets: ItemSetSpec[]): string {
  return `${championId}|${JSON.stringify(sets)}`;
}

/** The answers that leave the champion's sets in the client's list. */
const IN_SHOP: ReadonlySet<ImportOutcome> = new Set<ImportOutcome>(["written", "unchanged", "unverified"]);

/**
 * The champion (slug) whose build sets the shop has, after `state`: the one
 * just written, none when they were taken back or switched off, else as it was
 * (`previous`). A write for one champion replaces the sets of any other
 * (item_sets.rs), so there is only ever one.
 */
export function shopChampionAfter(state: ItemSetImportState, slug: string | null, previous: string | null): string | null {
  if (state.step !== "answered" || slug === null) return previous;
  if (IN_SHOP.has(state.outcome)) return slug;
  if (state.outcome === "restored" || state.outcome === "disabled") return null;
  return previous;
}

export type ItemSetImportState =
  | { step: "idle" }
  /** `for`: the player has no champion yet (a pick between two), or its builds have not come. */
  | { step: "waiting"; for?: "champion" | "builds" }
  | { step: "working"; attempt: number }
  | { step: "answered"; outcome: ImportOutcome; sets: number };

const plural = (count: number) => `${count} ${count === 1 ? "set" : "sets"}`;

/** One line for the diagnostics panel. */
export function describeItemSetImport(state: ItemSetImportState): string {
  switch (state.step) {
    case "idle":
      return "not in champion select";
    case "waiting":
      return state.for === "champion" ? "waiting for the champion pick" : "waiting for the champion's builds";
    case "working":
      return `writing (try ${state.attempt})`;
    case "answered":
      switch (state.outcome) {
        case "written":
          return `${plural(state.sets)} written`;
        case "unchanged":
          return `${plural(state.sets)} already there`;
        case "unverified":
          return `${plural(state.sets)} written, not checked`;
        case "restored":
          return "the client dropped one of your sets, your list was put back";
        case "restoreFailed":
          return "the client dropped one of your sets and refused to take your list back";
        case "disabled":
          return "off in the tray";
        default:
          return state.outcome;
      }
  }
}
