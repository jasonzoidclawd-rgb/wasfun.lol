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
export interface OverlayBuilds {
  families: BuildFamily[];
  /** Best against its slot first; empty from older answers. */
  pool: PoolItem[];
  /**
   * By augment slug: the build of the games that held that augment (the
   * champion's most played and best augments only); empty from older answers.
   */
  augments: Record<string, BuildFamily>;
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
  return { families, pool, augments, items };
}
