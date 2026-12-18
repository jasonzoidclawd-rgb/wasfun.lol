/**
 * The champion's item builds as wasfun.lol sends them with the per-game rates
 * (ARAMKit's builds, ranked as on the site's Plan tab).
 */

/** The languages the site names items in; other languages use English. */
export type ItemLocale = "en" | "zh-TW" | "zh-CN" | "ja" | "ko";

export interface BuildRow {
  wr: number;
  pr: number;
}
export interface BuildCore extends BuildRow {
  /** The three core items in the order most players buy them. */
  order: string[];
  mostPlayed: boolean;
  boots: (BuildRow & { item: string })[];
  starters: (BuildRow & { items: string[] })[];
  /** Items bought after the core, best first. */
  later: (BuildRow & { item: string })[];
}
export interface BuildFamily extends BuildRow {
  key: string;
  names: Partial<Record<ItemLocale, string>>;
  cores: BuildCore[];
}
export interface BuildItem {
  names: Partial<Record<ItemLocale, string>>;
  cost: number | null;
  /** Every id the game may report the item under (base item and Mayhem copies). */
  ids: number[];
  /** The shop's categories for it (Mana, CriticalStrike, Health, …); empty from older answers. */
  stats: string[];
}
/** A finished item this champion's players buy in slots 2-6: where most buy it, and its win rate against that slot's items. */
export interface PoolItem {
  item: string;
  slot: number;
  vs: number;
}
/**
 * One of the champion's play routes from the games overlay players shared
 * (the site's overlay-routes.ts): what the core reads as, its share of the
 * champion's games and its core items, most held first (no buy order).
 */
export interface BuildRoute {
  id: number;
  /** The build family it reads as (crit, ap, …); null when its core does not say. */
  key: string | null;
  names: Partial<Record<ItemLocale, string>>;
  /** Percent of the champion's games on this route. */
  pr: number;
  core: string[];
}
export interface BuildRoutes {
  patch: string;
  list: BuildRoute[];
  /** By augment slug: the route its games lean to and the percent of its games that went that way. */
  augments: Record<string, { route: number; pr: number }>;
}
export interface MostBuilt {
  core: string[];
  pr: number;
  usual: number;
}
export interface BuildFit {
  item: string;
  wr: number;
  lift: number;
}
export interface OverlayBuilds {
  families: BuildFamily[];
  /** By augment slug: items this champion wins most with while holding it (empty from older answers). */
  fits?: Record<string, BuildFit[]>;
  /** Best against its slot first; empty from older answers. */
  pool: PoolItem[];
  /**
   * By augment slug: the build of the games that held that augment (the
   * champion's most played and best augments only); empty from older answers.
   */
  augments: Record<string, BuildFamily>;
  /**
   * The champion's play routes, when it has two or more for the game's patch:
   * then the augment screen's directions and the augment item sets follow
   * them instead of `augments`. Null otherwise and from older answers.
   */
  routes: BuildRoutes | null;
  /**
   * By augment slug: the route more than half of the games holding it built,
   * whether or not it leans there (the site's overlay-routes.ts
   * computeMostBuilt): its core, most held first, the percent of the
   * augment's games on it and the route's percent of all the champion's
   * games. Empty from older answers.
   */
  mostBuilt: Record<string, MostBuilt>;
  /** Item id ("0" = no boots) to its names, cost and ids. */
  items: Record<string, BuildItem>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,7}$/.test(value);
const ITEM_LOCALES: ItemLocale[] = ["en", "zh-TW", "zh-CN", "ja", "ko"];

function names(value: unknown): Partial<Record<ItemLocale, string>> {
  const out: Partial<Record<ItemLocale, string>> = {};
  if (!isObject(value)) return out;
  for (const locale of ITEM_LOCALES) {
    const name = value[locale];
    if (typeof name === "string" && name) out[locale] = name;
  }
  return out;
}

function row(value: unknown): BuildRow | null {
  if (!isObject(value) || !isNumber(value.wr) || !isNumber(value.pr)) return null;
  return { wr: value.wr, pr: value.pr };
}

function itemRows(value: unknown): (BuildRow & { item: string })[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const base = row(entry);
    return base && isObject(entry) && isId(entry.item) ? [{ ...base, item: entry.item }] : [];
  });
}

function core(value: unknown): BuildCore | null {
  const base = row(value);
  if (!base || !isObject(value) || !Array.isArray(value.order) || !value.order.every(isId)) return null;
  const starters = Array.isArray(value.starters)
    ? value.starters.flatMap((entry) => {
        const r = row(entry);
        return r && isObject(entry) && Array.isArray(entry.items) && entry.items.every(isId)
          ? [{ ...r, items: entry.items as string[] }]
          : [];
      })
    : [];
  return {
    ...base,
    order: value.order as string[],
    mostPlayed: value.mostPlayed === true,
    boots: itemRows(value.boots),
    starters,
    later: itemRows(value.later),
  };
}

function family(entry: unknown): BuildFamily | null {
  const base = row(entry);
  if (!base || !isObject(entry) || typeof entry.key !== "string" || !Array.isArray(entry.cores)) return null;
  const cores = entry.cores.map(core).filter((c): c is BuildCore => c !== null);
  return cores.length ? { ...base, key: entry.key, names: names(entry.names), cores } : null;
}

/** The routes from the site's answer: null unless two or more are well formed. */
export function parseRoutes(value: unknown): BuildRoutes | null {
  if (!isObject(value) || typeof value.patch !== "string" || !Array.isArray(value.list)) return null;
  const list = value.list.flatMap((entry): BuildRoute[] => {
    if (!isObject(entry) || !Number.isInteger(entry.id) || !isNumber(entry.pr) || !Array.isArray(entry.core)) return [];
    const core = entry.core.filter(isId);
    const routeNames = names(entry.names);
    if (core.length < 2 || !Object.keys(routeNames).length) return [];
    const key = typeof entry.key === "string" ? entry.key : null;
    return [{ id: entry.id as number, key, names: routeNames, pr: entry.pr, core }];
  });
  if (list.length < 2) return null;
  const ids = new Set(list.map((route) => route.id));
  const augments: BuildRoutes["augments"] = {};
  if (isObject(value.augments)) {
    for (const [slug, entry] of Object.entries(value.augments)) {
      if (!/^[a-z0-9-]{1,80}$/.test(slug) || !isObject(entry)) continue;
      if (!Number.isInteger(entry.route) || !ids.has(entry.route as number) || !isNumber(entry.pr)) continue;
      augments[slug] = { route: entry.route as number, pr: entry.pr };
    }
  }
  return { patch: value.patch, list, augments };
}

/** Each augment's most built route from the site's answer, keeping well-formed entries. */
export function parseMostBuilt(value: unknown): Record<string, MostBuilt> {
  const out: Record<string, MostBuilt> = {};
  if (!isObject(value)) return out;
  for (const [slug, entry] of Object.entries(value)) {
    if (!/^[a-z0-9-]{1,80}$/.test(slug) || !isObject(entry) || !Array.isArray(entry.core)) continue;
    const core = entry.core.filter(isId);
    if (core.length < 2 || !isNumber(entry.pr) || !isNumber(entry.usual)) continue;
    out[slug] = { core, pr: entry.pr, usual: entry.usual };
  }
  return out;
}

/** Each augment's high-synergy items from the site's answer; empty when absent (older answers). */
export function parseFits(value: unknown): Record<string, BuildFit[]> {
  const out: Record<string, BuildFit[]> = {};
  if (!isObject(value)) return out;
  for (const [slug, list] of Object.entries(value)) {
    if (!/^[a-z0-9-]{1,80}$/.test(slug) || !Array.isArray(list)) continue;
    const rows = list.flatMap((entry): BuildFit[] => {
      if (!isObject(entry) || !isId(entry.item) || !isNumber(entry.wr) || !isNumber(entry.lift)) return [];
      return [{ item: entry.item, wr: entry.wr, lift: entry.lift }];
    });
    if (rows.length) out[slug] = rows;
  }
  return out;
}

/** The builds from the site's answer, keeping well-formed rows; null when there are none. */
export function parseBuilds(value: unknown): OverlayBuilds | null {
  if (!isObject(value) || !Array.isArray(value.families) || !isObject(value.items)) return null;
  const families = value.families.map(family).filter((f): f is BuildFamily => f !== null);
  if (!families.length) return null;
  const augments: Record<string, BuildFamily> = {};
  if (isObject(value.augments)) {
    for (const [slug, entry] of Object.entries(value.augments)) {
      const made = /^[a-z0-9-]{1,80}$/.test(slug) ? family(entry) : null;
      if (made) augments[slug] = made;
    }
  }
  const items: Record<string, BuildItem> = {};
  for (const [id, entry] of Object.entries(value.items)) {
    if (!isId(id) || !isObject(entry)) continue;
    items[id] = {
      names: names(entry.names),
      cost: isNumber(entry.cost) ? entry.cost : null,
      ids: Array.isArray(entry.ids) ? entry.ids.filter((n): n is number => Number.isInteger(n)) : [],
      stats: Array.isArray(entry.stats) ? entry.stats.filter((c): c is string => typeof c === "string") : [],
    };
  }
  const pool: PoolItem[] = Array.isArray(value.pool)
    ? value.pool.flatMap((entry) =>
        isObject(entry) && isId(entry.item) && Number.isInteger(entry.slot) && isNumber(entry.vs) && items[entry.item]
          ? [{ item: entry.item, slot: entry.slot as number, vs: entry.vs }]
          : [],
      )
    : [];
  return {
    families,
    fits: parseFits(value.fits),
    pool,
    augments,
    routes: parseRoutes(value.routes),
    mostBuilt: parseMostBuilt(value.mostBuilt),
    items,
  };
}
