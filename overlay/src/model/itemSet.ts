import type { ChampionTag } from "../scoring/types";
import { itemsForAugments } from "./augmentItems";
import type { BuildCore, BuildFamily, ItemLocale, OverlayBuilds } from "./builds";
import { localizedKeyAugments } from "./keyAugmentLabels";
import { badgeLocale, formatRate, localizedItemSetLabels } from "./presentation";

/**
 * The champion's ARAMKit builds as item sets for the game's own shop (the
 * 建議 tab): one set per play style, laid out compactly as Start (1–2),
 * Boots (up to 3), Core 1 (Most built), Core 2 (Highest WR if distinct),
 * Later & Situational (up to 6, backed by builds.pool), and optional
 * Augment synergy. Each item is written under a buyable id so evolved Tear
 * ids or 22xxxx Arena duplicates never disappear in the shop, while keeping
 * true Mayhem-exclusive 22xxxx items intact.
 */

/** Names every set this overlay writes, so it only ever touches its own. */
export const ITEM_SET_PREFIX = "wasfun.lol";

/** A family played less than this share of the time is left out (unless none reaches it). */
const MIN_FAMILY_PICK_RATE = 5;
const MAX_STARTERS = 2;
const MAX_BOOTS = 3;
const MAX_LATER = 6;
const MAX_SYNERGY = 5;
// What the app's side of the client accepts (item_sets.rs): sets per champion
// (play styles and augments), up to 12 blocks of 12 items, count 1..=9, 120 chars.
const MAX_STYLE_SETS = 4;
const MAX_AUGMENT_SETS = 4;
const MAX_CORES = 2;
const MAX_BLOCKS = 12;
const MAX_BLOCK_ITEMS = 12;
const MAX_ITEM_COUNT = 9;
const MAX_TEXT = 120;

/** Unbuyable evolved / duplicate item ids mapped to the shop item bought. */
const SHOP_BUYABLE_ID: Readonly<Record<string, string>> = {
  "2530": "2526", // Diadem of Songs -> Whispering Circlet
  "3040": "3003", // Seraph's Embrace -> Archangel's Staff
  "3042": "3004", // Muramana -> Manamune
  "3121": "3119", // Fimbulwinter -> Winter's Approach
  "222530": "222526",
  "223040": "223003",
  "223042": "223004",
  "223121": "223119",
  "322530": "322526",
  "323040": "323003",
  "323042": "323004",
  "323121": "323119",
  "773042": "773004",
  "773160": "773154",
};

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

function clipText(text: string, max = MAX_TEXT): string {
  const chars = [...text.trim()];
  return chars.length > max ? chars.slice(0, max).join("") : chars.join("");
}

/**
 * Normalizes an item id to a shop-buyable id: unbuyable evolved Tear forms
 * map to their bought item, and non-exclusive `22xxxx` copies map to their
 * base item (`< 200_000`) when `builds.items` lists a base counterpart, while
 * keeping true Mayhem-exclusive `22xxxx` items intact.
 */
export function normalizeShopItemId(id: string, builds?: OverlayBuilds | null): string {
  const mapped = SHOP_BUYABLE_ID[id] ?? id;
  const num = Number(mapped);
  if (Number.isInteger(num) && num >= 220_000 && num < 230_000 && builds) {
    const group = builds.items[mapped]?.ids ?? builds.items[id]?.ids ?? [];
    const buyable = group
      .map((candidate) => SHOP_BUYABLE_ID[String(candidate)] ?? String(candidate))
      .map(Number)
      .filter((candidate) => Number.isInteger(candidate) && candidate > 0 && candidate < 200_000);
    if (buyable.length > 0) {
      const base = buyable.filter((candidate) => candidate < 100_000);
      const picked = (base.length ? base : buyable).sort((a, b) => a - b)[0];
      return String(picked);
    }
  }
  return mapped;
}

/** Items in order, equal ids folded into a count and clamped for item_sets.rs. */
function fold(ids: string[]): ItemSetBlock["items"] {
  const items: ItemSetBlock["items"] = [];
  for (const id of ids) {
    if (!/^\d{1,7}$/.test(id) || id === "0") continue;
    const same = items.find((item) => item.id === id);
    if (same) {
      same.count = Math.min(MAX_ITEM_COUNT, same.count + 1);
    } else if (items.length < MAX_BLOCK_ITEMS) {
      items.push({ id, count: 1 });
    }
  }
  return items;
}

/** A block of actual items in purchase order, with no visual placeholders. */
function block(type: string, ids: string[]): ItemSetBlock {
  return { type: clipText(type), items: fold(ids) };
}

function pushBlock(blocks: ItemSetBlock[], type: string, ids: string[]): void {
  const title = clipText(type);
  if (!title) return;
  const candidate = block(title, ids);
  if (candidate.items.length > 0 && blocks.length < MAX_BLOCKS) blocks.push(candidate);
}

function orderedFamilyCores(family: BuildFamily, builds: OverlayBuilds | null): {
  allCores: BuildCore[];
  shownCores: BuildCore[];
  primary: BuildCore | null;
  primarySig: string;
} {
  if (family.cores.length === 0) return { allCores: [], shownCores: [], primary: null, primarySig: "" };
  const norm = (id: string) => normalizeShopItemId(id, builds);
  const primary = family.cores.find((core) => core.mostPlayed) ?? family.cores[0];
  const primarySig = primary.order.map(norm).join(",");
  const bestAlt = family.cores.find((core) => core !== primary && core.order.map(norm).join(",") !== primarySig) ?? null;
  const shownCores = (bestAlt ? [primary, bestAlt] : [primary]).slice(0, MAX_CORES);
  const allCores = [primary, ...family.cores.filter((core) => core !== primary)];
  return { allCores, shownCores, primary, primarySig };
}

function collectStarters(
  cores: readonly BuildCore[],
  builds: OverlayBuilds | null,
): { wr: number; items: string[] }[] {
  const out: { wr: number; items: string[] }[] = [];
  const seen = new Set<string>();
  for (const core of cores) {
    for (const starter of core.starters) {
      const folded = fold(starter.items.map((id) => normalizeShopItemId(id, builds)));
      if (folded.length === 0) continue;
      const sig = folded.map((entry) => `${entry.id}x${entry.count}`).join(",");
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ wr: starter.wr, items: starter.items.map((id) => normalizeShopItemId(id, builds)) });
      if (out.length >= MAX_STARTERS) return out;
    }
  }
  return out;
}

function collectBoots(cores: readonly BuildCore[], builds: OverlayBuilds | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const core of cores) {
    for (const row of core.boots) {
      const id = normalizeShopItemId(row.item, builds);
      if (id === "0" || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_BOOTS) return out;
    }
  }
  return out;
}

function collectLater(
  cores: readonly BuildCore[],
  inCores: ReadonlySet<string>,
  builds: OverlayBuilds | null,
): string[] {
  const isBoots = (id: string) => builds?.items[id]?.stats.includes("Boots") ?? false;
  const out: string[] = [];
  const seen = new Set<string>(inCores);
  for (const core of cores) {
    for (const row of core.later) {
      const id = normalizeShopItemId(row.item, builds);
      if (id === "0" || seen.has(id) || isBoots(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_LATER) return out;
    }
  }
  if (!builds || out.length >= MAX_LATER) return out;

  const coreStats = new Set<string>();
  for (const id of inCores) {
    for (const stat of builds.items[id]?.stats ?? []) coreStats.add(stat);
  }
  const singleFamily = builds.families.length === 1;
  for (const entry of builds.pool) {
    const id = normalizeShopItemId(entry.item, builds);
    if (id === "0" || seen.has(id) || isBoots(id)) continue;
    const stats = builds.items[id]?.stats ?? [];
    if (!singleFamily && !stats.some((stat) => coreStats.has(stat))) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_LATER) break;
  }
  return out;
}

/**
 * High-synergy non-core items for `augments`: highest-lift items from
 * `builds.fits[slug]` first, supplemented by kit-tag matches in `builds.pool`.
 */
export function synergyItemsFor(
  builds: OverlayBuilds,
  augments: readonly AugmentSetName[],
  excludeIds: ReadonlySet<string> = new Set(),
): string[] {
  const out: string[] = [];
  const seen = new Set<string>(excludeIds);
  const add = (rawId: string) => {
    const id = normalizeShopItemId(rawId, builds);
    if (id === "0" || seen.has(id) || !/^\d{1,7}$/.test(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const augment of augments) {
    for (const fit of builds.fits?.[augment.slug] ?? []) {
      add(fit.item);
      if (out.length >= MAX_SYNERGY) return out;
    }
  }
  const tagsPerAugment = augments.map((augment) => augment.tags ?? []).filter((tags) => tags.length > 0);
  if (tagsPerAugment.length > 0) {
    for (const entry of itemsForAugments(builds, tagsPerAugment)) {
      add(entry.item);
      if (out.length >= MAX_SYNERGY) break;
    }
  }
  return out;
}

/** Whether any augment carries item fits or kit-tag synergy items in `builds`. */
export function hasAugmentSynergy(builds: OverlayBuilds | null, augments: readonly AugmentSetName[]): boolean {
  if (!builds || augments.length === 0) return false;
  return synergyItemsFor(builds, augments).length > 0;
}

function familySet(
  family: BuildFamily,
  locale: string,
  builds: OverlayBuilds | null = null,
  extraSynergy: readonly string[] = [],
): { set: ItemSetSpec; primarySig: string; hasSynergy: boolean } {
  const labels = localizedItemSetLabels(locale);
  const blocks: ItemSetBlock[] = [];
  const { allCores, shownCores, primarySig } = orderedFamilyCores(family, builds);
  const norm = (id: string) => normalizeShopItemId(id, builds);

  const starters = collectStarters(allCores, builds);
  starters.forEach((starter, index) => {
    const head = index === 0 ? labels.start : `${labels.start} 2`;
    pushBlock(blocks, `${head} · ${formatRate(starter.wr, locale)} WR`, starter.items);
  });

  const boots = collectBoots(allCores, builds);
  if (boots.length) pushBlock(blocks, labels.boots, boots);

  shownCores.forEach((core, index) => {
    const marker = index === 0 && core.mostPlayed ? ` · ${labels.mostBuilt}` : "";
    pushBlock(blocks, `${labels.core} ${index + 1} · ${formatRate(core.wr, locale)} WR${marker}`, core.order.map(norm));
  });

  const inCores = new Set(shownCores.flatMap((core) => core.order.map(norm)));
  const later = collectLater(allCores, inCores, builds);
  if (later.length) pushBlock(blocks, labels.later, later);

  const synergy = [...new Set(extraSynergy.map(norm).filter((id) => id !== "0" && !inCores.has(id)))].slice(
    0,
    MAX_SYNERGY,
  );
  if (synergy.length) pushBlock(blocks, labels.augmentSynergy, synergy);

  const name = family.names[nameLocale(locale)] ?? family.names.en ?? family.key;
  return { set: { title: clipText(`${ITEM_SET_PREFIX}: ${name}`), blocks }, primarySig, hasSynergy: synergy.length > 0 };
}

/**
 * The build an augment leads to, as a set: with play routes (`builds.routes`)
 * the core of the route its games lean to enriched with the matching style's
 * Start/Boots/Later plus Augment synergy (routes without an assignment never
 * fall back to ARAMKit); without routes, ARAMKit's per-augment family.
 */
function augmentBuildSet(
  builds: OverlayBuilds,
  augment: AugmentSetName,
  locale: string,
): { set: ItemSetSpec; primarySig: string; hasSynergy: boolean } | null {
  const labels = localizedItemSetLabels(locale);
  const norm = (id: string) => normalizeShopItemId(id, builds);

  if (builds.routes) {
    const routed = builds.routes.augments[augment.slug];
    const route = routed ? builds.routes.list.find((candidate) => candidate.id === routed.route) : undefined;
    if (!route) return null;
    const name = route.names[nameLocale(locale)] ?? route.names.en ?? Object.values(route.names)[0] ?? "";
    const coreIds = route.core.map(norm).filter((id) => id !== "0");
    if (coreIds.length === 0) return null;
    const matchingFamily = route.key ? builds.families.find((candidate) => candidate.key === route.key) : undefined;
    const blocks: ItemSetBlock[] = [];
    if (matchingFamily) {
      const { allCores } = orderedFamilyCores(matchingFamily, builds);
      const starters = collectStarters(allCores, builds);
      starters.forEach((starter, index) => {
        const head = index === 0 ? labels.start : `${labels.start} 2`;
        pushBlock(blocks, `${head} · ${formatRate(starter.wr, locale)} WR`, starter.items);
      });
      const boots = collectBoots(allCores, builds);
      if (boots.length) pushBlock(blocks, labels.boots, boots);
    }
    pushBlock(blocks, `${labels.core} · ${name}`, coreIds);
    const inCore = new Set(coreIds);
    if (matchingFamily) {
      const { allCores } = orderedFamilyCores(matchingFamily, builds);
      const later = collectLater(allCores, inCore, builds);
      if (later.length) pushBlock(blocks, labels.later, later);
    }
    const synergy = synergyItemsFor(builds, [augment], inCore);
    if (synergy.length) pushBlock(blocks, labels.augmentSynergy, synergy);
    return {
      set: { title: clipText(`${ITEM_SET_PREFIX}: ${name}`), blocks },
      primarySig: coreIds.join(","),
      hasSynergy: synergy.length > 0,
    };
  }

  const family = builds.augments[augment.slug];
  if (!family || family.cores.length === 0) return null;
  const { shownCores } = orderedFamilyCores(family, builds);
  const inCores = new Set(shownCores.flatMap((core) => core.order.map(norm)));
  const synergy = synergyItemsFor(builds, [augment], inCores);
  return familySet(family, locale, builds, synergy);
}

/** Whether the shop gets a set for this augment (augmentBuildSet). */
export function hasAugmentSet(builds: OverlayBuilds | null, slug: string): boolean {
  if (!builds) return false;
  return builds.routes ? Boolean(builds.routes.augments[slug]) : Boolean(builds.augments[slug]);
}

/** An augment the shop gets a set for: its slug, its name in the player's language, and optional kit tags. */
export interface AugmentSetName {
  slug: string;
  name: string;
  tags?: readonly ChampionTag[];
}

/** Marks the set of an augment the player took in this game (useTakenAugments). */
export const TAKEN_MARK = "★";
/** The most sets the app writes at once (item_sets.rs MAX_SETS). */
export const MAX_ITEM_SETS = 8;

/**
 * The item sets for the champion's builds, in the language of `locale`:
 * taken augments with builds go first marked ★; taken augments without their
 * own build still attach their synergy items to the top play-style set; then
 * play styles, then key augments that meaningfully diverge from the play
 * styles or add augment synergy.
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
  const titled = (augment: AugmentSetName, built: ItemSetSpec, mark: string): ItemSetSpec | null => {
    const name = augment.name.trim();
    if (!name || built.blocks.length === 0) return null;
    return { ...built, title: clipText(`${ITEM_SET_PREFIX}: ${mark}${prefix} · ${name}`) };
  };

  const takenSlugs = new Set<string>();
  const first: ItemSetSpec[] = [];
  const unbuiltTaken: AugmentSetName[] = [];
  for (const augment of taken) {
    if (takenSlugs.has(augment.slug)) continue;
    takenSlugs.add(augment.slug);
    const built = augmentBuildSet(builds, augment, locale);
    const named = built ? titled(augment, built.set, `${TAKEN_MARK} `) : null;
    if (named) first.push(named);
    else unbuiltTaken.push(augment);
  }

  let topStyleSynergy: string[] = [];
  if (unbuiltTaken.length > 0 && chosen.length > 0) {
    const norm = (id: string) => normalizeShopItemId(id, builds);
    const { shownCores } = orderedFamilyCores(chosen[0], builds);
    const inTopCores = new Set(shownCores.flatMap((core) => core.order.map(norm)));
    topStyleSynergy = synergyItemsFor(builds, unbuiltTaken, inTopCores);
  }

  const styleEntries = chosen
    .map((family, index) => familySet(family, locale, builds, index === 0 ? topStyleSynergy : []))
    .filter((entry) => entry.set.blocks.length > 0);
  const stylePrimaryCores = new Set(styleEntries.map((entry) => entry.primarySig).filter(Boolean));
  const sets = styleEntries.map((entry) => entry.set);

  const titles = new Set([...first, ...sets].map((set) => set.title));
  let added = 0;
  for (const augment of augments) {
    if (added >= MAX_AUGMENT_SETS) break;
    if (takenSlugs.has(augment.slug)) continue;
    const built = augmentBuildSet(builds, augment, locale);
    const named = built ? titled(augment, built.set, "") : null;
    if (!built || !named || titles.has(named.title)) continue;
    if (!built.hasSynergy && built.primarySig && stylePrimaryCores.has(built.primarySig)) continue;
    titles.add(named.title);
    sets.push(named);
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
  /** The China client: the overlay reads it but does not write the list there. */
  | "chinaClient"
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
        case "chinaClient":
          return "not written on the China client";
        default:
          return state.outcome;
      }
  }
}
