import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { FeedBuilds } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";

/**
 * A champion's play routes for the overlay's augment screen, from the games
 * overlay players shared (data/internal/routes/<patch>-all.jsonl, made by
 * scripts/telemetry/routes/routes.sql; method in method.md, recounted by
 * verify_routes.py). Shares of games only, never a win rate or a game count:
 * each route's share of the champion's games with two finished items or more,
 * its core items (each held in at least half the route's games, most held
 * first; the file has no buy order), and for each augment the routes file
 * assigns to a route (`augment_routing[].route_id`), the share of that
 * augment's games that went that way. Augments the file leaves unassigned
 * (too few games, or no route stands out) get none: a gap, never a guess.
 *
 * Only for a champion with two routes or more (one route means the augments
 * do not change the build) and only while the file's patch is the game's;
 * otherwise null and the overlay keeps ARAMKit's per-augment builds.
 */

export type RouteLine = {
  champion_slug?: unknown;
  routes?: {
    patch?: unknown;
    routes?: { route_id?: unknown; share_of_eligible?: unknown; core_items?: unknown }[];
    augment_routing?: {
      slug?: unknown;
      route_id?: unknown;
      top_route_id?: unknown;
      top_route_rows?: unknown;
      runner_up_route_id?: unknown;
      runner_up_rows?: unknown;
      champion_eligible_rows?: unknown;
    }[];
  };
};

export type RouteNames<L extends string> = Record<L, string>;
export type OverlayRoute<L extends string> = {
  id: number;
  /** The build family the route reads as (crit, ap, …), or null when its core does not say. */
  key: string | null;
  names: RouteNames<L>;
  /** Percent of the champion's games (two finished items or more) on this route. */
  pr: number;
  /** Core item ids, most held first. */
  core: string[];
};
export type OverlayRoutes<L extends string> = {
  patch: string;
  list: OverlayRoute<L>[];
  /** By augment slug: its route and the percent of its games that went that way. */
  augments: Record<string, { route: number; pr: number }>;
};

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isShare = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;

/**
 * The family a route's core reads as. First ARAMKit's own family of the same
 * champion whose core shares the most items with it (two at least, one family
 * only); then the shop categories most of the core carries (two items at
 * least, one family only); else null and the route is named by its first
 * item the catalog names.
 */
export function routeFamily(core: string[], categoriesOf: (id: string) => string[], feedBuilds?: FeedBuilds | null): string | null {
  const best = new Map<string, number>();
  const families = [
    ...(feedBuilds?.families ?? []),
    ...Object.values(feedBuilds?.augmentBuilds ?? {}).flatMap((sub) => sub?.families ?? []),
  ];
  const inCore = new Set(core);
  for (const family of families) {
    if (typeof family?.key !== "string") continue;
    for (const c of family.cores ?? []) {
      const shared = (c.items ?? []).filter((id) => inCore.has(id)).length;
      if (shared > (best.get(family.key) ?? 0)) best.set(family.key, shared);
    }
  }
  const pick = (scores: Map<string, number>) => {
    const top = Math.max(0, ...scores.values());
    const keys = [...scores].filter(([, score]) => score === top).map(([key]) => key);
    return top >= 2 && keys.length === 1 ? keys[0] : null;
  };
  const fromFeed = pick(best);
  if (fromFeed) return fromFeed;

  const counts = new Map<string, number>();
  const add = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const id of core) {
    const cats = new Set(categoriesOf(id));
    const defence = cats.has("Health") || cats.has("Armor") || cats.has("SpellBlock");
    if (cats.has("CriticalStrike")) add("crit");
    if (cats.has("SpellDamage")) add("ap");
    if (cats.has("OnHit")) add("on_hit");
    if (cats.has("ArmorPenetration")) add("lethality");
    if (defence && cats.has("Damage") && !cats.has("CriticalStrike")) add("bruiser");
    if (defence && !cats.has("Damage") && !cats.has("SpellDamage") && !cats.has("CriticalStrike")) add("tank");
  }
  return pick(counts);
}

/**
 * An item that upgrades in the inventory is counted by routes.sql as its upgraded form (Manamune as Muramana, and
 * so on), which the shop catalog (public/data/items.json) does not hold, so the overlay could not name it and
 * dropped it from the core. The core names the item bought instead. The pairs are routes.sql's catalog rows whose
 * counted id is not in the shop catalog; overlay-routes.test.ts fails when the two disagree.
 */
export const BOUGHT_AS: Readonly<Record<string, string>> = {
  "2530": "2526", // Diadem of Songs: Whispering Circlet
  "3040": "3003", // Seraph's Embrace: Archangel's Staff
  "3042": "3004", // Muramana: Manamune
  "3121": "3119", // Fimbulwinter: Winter's Approach
  "222530": "222526",
  "223040": "223003",
  "223042": "223004",
  "223121": "223119",
  "322530": "322526",
  "323040": "323003",
  "323042": "323004",
  "323121": "323119",
  "773042": "773004",
  "773160": "773154", // Wriggle's Lantern
};

/** A route's core item ids from the file, each as the item bought (`BOUGHT_AS`), in the file's order. */
export function routeCore(items: unknown): string[] {
  const ids = Array.isArray(items) ? items.filter((id): id is string => typeof id === "string" && /^\d{1,7}$/.test(id)) : [];
  return [...new Set(ids.map((id) => BOUGHT_AS[id] ?? id))];
}

export function computeOverlayRoutes<L extends string>(
  line: RouteLine | null | undefined,
  gamePatch: string | null,
  locales: readonly L[],
  itemsFile: ItemsFile,
  itemName: (id: string, locale: L) => string | undefined,
  familyLabel: (key: string, locale: L) => string | undefined,
  feedBuilds?: FeedBuilds | null,
): OverlayRoutes<L> | null {
  const doc = line?.routes;
  if (!doc || typeof doc.patch !== "string" || gamePatch === null || doc.patch !== gamePatch) return null;
  const byId = new Map<number, string[]>();
  for (const item of [...itemsFile.items, ...itemsFile.mayhemExclusive]) {
    if (item.id != null && !byId.has(item.id)) byId.set(item.id, (item.categories ?? []).filter((c): c is string => typeof c === "string"));
  }
  const categoriesOf = (id: string) => byId.get(Number(id)) ?? [];

  const raw = (doc.routes ?? []).flatMap((route) => {
    const core = routeCore(route.core_items);
    if (!isCount(route.route_id) || !isShare(route.share_of_eligible) || core.length < 2) return [];
    return [{ id: route.route_id, pr: oneDecimal(route.share_of_eligible * 100), core, key: routeFamily(core, categoriesOf, feedBuilds) }];
  });
  if (raw.length < 2) return null;

  const list: OverlayRoute<L>[] = raw.map((route) => {
    // Two routes reading as one family are told apart by their first item.
    const shared = route.key !== null && raw.filter((other) => other.key === route.key).length > 1;
    const names = Object.fromEntries(
      locales.map((locale) => {
        const family = route.key === null ? undefined : familyLabel(route.key, locale);
        const first = route.core.map((id) => itemName(id, locale)).find((name) => name);
        const name = family && (!shared || !first) ? family : family && first ? `${family}・${first}` : (first ?? family ?? "");
        return [locale, name];
      }),
    ) as RouteNames<L>;
    return { id: route.id, key: route.key, names, pr: route.pr, core: route.core };
  });
  if (list.some((route) => locales.some((locale) => !route.names[locale]))) return null;

  const ids = new Set(list.map((route) => route.id));
  const augments: OverlayRoutes<L>["augments"] = {};
  for (const row of doc.augment_routing ?? []) {
    if (typeof row.slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(row.slug)) continue;
    if (!isCount(row.route_id) || !ids.has(row.route_id) || row.top_route_id !== row.route_id) continue;
    if (!isCount(row.top_route_rows) || !isCount(row.champion_eligible_rows) || row.champion_eligible_rows === 0) continue;
    augments[row.slug] = { route: row.route_id, pr: oneDecimal((row.top_route_rows / row.champion_eligible_rows) * 100) };
  }
  return { patch: doc.patch, list, augments };
}

/** By augment slug: the route most of that augment's games built, as `computeMostBuilt` finds it. */
export type MostBuilt = Record<string, { core: string[]; pr: number; usual: number }>;

/**
 * For each augment with enough games (the file's `augment_routing` rows), the
 * route more than half of its games built, whether or not the augment leans
 * there: what most players holding it bought. Its core (most held first),
 * the percent of the augment's games on it and the route's percent of all the
 * champion's games. A route leaning is a different question (an augment can
 * lean to a small route while most of its games still build the main one); a
 * champion with a single route has these too. The file names two routes per
 * augment (the top by lift and the runner-up), so one holding more than half
 * of the games is always among them. No route with more than half, a route
 * the file does not list, or another patch than the game's: nothing, a gap.
 */
export function computeMostBuilt(line: RouteLine | null | undefined, gamePatch: string | null): MostBuilt {
  const doc = line?.routes;
  if (!doc || typeof doc.patch !== "string" || gamePatch === null || doc.patch !== gamePatch) return {};
  const routes = new Map<number, { core: string[]; pr: number }>();
  for (const route of doc.routes ?? []) {
    const core = routeCore(route.core_items);
    if (!isCount(route.route_id) || !isShare(route.share_of_eligible) || core.length < 2) continue;
    routes.set(route.route_id, { core, pr: oneDecimal(route.share_of_eligible * 100) });
  }
  const most: MostBuilt = {};
  for (const row of doc.augment_routing ?? []) {
    if (typeof row.slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(row.slug)) continue;
    const games = row.champion_eligible_rows;
    if (!isCount(games) || games === 0) continue;
    for (const [id, rows] of [
      [row.top_route_id, row.top_route_rows],
      [row.runner_up_route_id, row.runner_up_rows],
    ]) {
      const route = isCount(id) ? routes.get(id) : undefined;
      if (!route || !isCount(rows) || rows > games || rows * 2 <= games) continue;
      most[row.slug] = { core: route.core, pr: oneDecimal((rows / games) * 100), usual: route.pr };
      break;
    }
  }
  return most;
}

const ROUTES_DIR = path.join(process.cwd(), "data", "internal", "routes");
let cached: { file: string; lines: Map<string, RouteLine> } | null = null;

/** The newest patch's all-champion routes file name, e.g. 26.23-all.jsonl; null when there is none. */
export function newestRoutesFile(names: string[]): string | null {
  const key = (name: string) => name.split("-")[0].split(".").map((part) => Number(part) || 0);
  const files = names.filter((name) => /^\d+\.\d+-all\.jsonl$/.test(name));
  files.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1];
  });
  return files.at(-1) ?? null;
}

/**
 * One champion's line of the newest routes file, parsed once per production
 * process (dev and tests re-read). Null when there is no file or no line.
 */
export function loadRouteLine(champion: string, dir = ROUTES_DIR): RouteLine | null {
  let file: string | null;
  try {
    file = newestRoutesFile(readdirSync(dir));
  } catch {
    return null;
  }
  if (!file) return null;
  const production = process.env.NODE_ENV === "production";
  if (!production || cached?.file !== path.join(dir, file)) {
    let text: string;
    try {
      text = readFileSync(path.join(dir, file), "utf-8");
    } catch {
      return null;
    }
    const lines = new Map<string, RouteLine>();
    for (const row of text.split("\n")) {
      if (!row.trim()) continue;
      try {
        const parsed = JSON.parse(row) as RouteLine;
        if (typeof parsed.champion_slug === "string") lines.set(parsed.champion_slug, parsed);
      } catch {
        // A broken line is that champion's gap, not the file's.
      }
    }
    cached = { file: path.join(dir, file), lines };
  }
  return cached.lines.get(champion) ?? null;
}
