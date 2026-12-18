import type { ItemsFile } from "@/lib/items/catalog";
import {
  computeChampionBuilds,
  NO_BOOTS,
  resolveBuildItems,
  type BuildFamily,
  type BuildRow,
  type FeedBuilds,
} from "@/lib/champions/champion-builds";
import { BOUGHT_AS, type MostBuilt, type OverlayRoutes } from "./overlay-routes";

/**
 * A champion's item builds for the desktop overlay, sent with the per-game
 * champion rates (/api/overlay/champion-rates) so the overlay draws them
 * without a rebuild. The same ARAMKit builds the Plan tab shows, ranked the
 * same way (best win rate among rows with `minGames` games, the most played
 * core marked), trimmed to what an in-game strip draws: the top build
 * families, their top cores in the order players buy them, and each core's
 * boots and starters. Rows under `minGames` games are left out, numbers carry
 * one decimal and no game counts. Names come in the overlay's languages, so
 * the overlay needs no item or label table of its own. `fits` carries, for
 * each augment (by catalog slug when available), the items this champion's players won most
 * with while holding it, for the overlay to show once it knows the card taken.
 * The answer is off with the augment-stats kill switch, so fits ride along.
 * Each core also lists the items most bought after it (`later`), and each
 * item its gold cost and every id the game may report it under (`ids`: the
 * base item, evolved forms and its Mayhem copies), so the overlay can tell which items the
 * player already holds and what to buy next. Each item also carries its shop
 * categories (`stats`: Mana, CriticalStrike, …), and `pool` lists the finished
 * items this champion's players buy in slots 2-6, each where it is bought most
 * with its win rate against the slot's other items (`vs`), so the overlay can
 * put first the items an augment pays off (Mind to Matter: mana) among the
 * items players of this champion really build. `augments` carries, by augment
 * slug, the build of the games that held that augment (ARAMKit's per-augment
 * builds, the champion's most played and best augments only): the most played
 * family among rows with `minGames` games, in the families' own layout, so the
 * overlay can show it in champion select and write it into the shop as one
 * item set per augment.
 */

/** The languages the overlay draws in, as message-file locale codes. */
export const OVERLAY_LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko"] as const;
export type OverlayLocale = (typeof OVERLAY_LOCALES)[number];
export type Names = Record<OverlayLocale, string>;

/** The few labels the strip needs, per language (messages/*.json `itemBuild`). */
export type OverlayBuildLabels = Record<OverlayLocale, { noBoots: string; family: Record<string, string> }>;

/** `pr`: share of the row above it (a family's share of the champion's games, a core's of its family, boots' of the buy order). */
export type OverlayBuildRow = { wr: number; pr: number };
export type OverlayCore = OverlayBuildRow & {
  /** The core's three items in the order most players buy them. */
  order: string[];
  mostPlayed: boolean;
  boots: (OverlayBuildRow & { item: string })[];
  starters: (OverlayBuildRow & { items: string[] })[];
  /** Items bought after the core, best first. */
  later: (OverlayBuildRow & { item: string })[];
};
export type OverlayFamily = OverlayBuildRow & { key: string; names: Names; cores: OverlayCore[] };
/** `lift`: ARAMKit's lift for the item with the augment, in points. */
export type OverlayFit = { item: string; wr: number; lift: number };
/** `vs`: win rate minus the games-weighted win rate of the slot's items, in points. */
export type OverlayPoolItem = { item: string; slot: number; vs: number };
export type OverlayBuilds = {
  families: OverlayFamily[];
  fits: Record<string, OverlayFit[]>;
  pool: OverlayPoolItem[];
  /** By augment slug: the build of the games that held it; empty without per-augment builds. */
  augments: Record<string, OverlayFamily>;
  /** The champion's play routes from the games overlay players shared (overlay-routes.ts); null without them. */
  routes: OverlayRoutes<OverlayLocale> | null;
  /** By augment slug: the route more than half of its games built (overlay-routes.ts computeMostBuilt); empty without. */
  mostBuilt: MostBuilt;
  /**
   * Every item id above ("0" = no boots), with its names, art, gold cost and
   * the ids the game can report it under.
   */
  items: Record<string, { names: Names; icon: string | null; cost: number | null; ids: number[]; stats: string[] }>;
};

export const OVERLAY_BUILD_LIMITS = { families: 3, cores: 3, boots: 3, starters: 2, later: 6, fits: 3, augmentCores: 2 } as const;

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const short = (r: BuildRow): OverlayBuildRow => ({ wr: oneDecimal(r.wr), pr: oneDecimal(r.share) });

/** Evolved Tear / upgrade items are stored under their unbuyable id; map them back to the shop item bought. */
const buyableId = (id: string): string => BOUGHT_AS[id] ?? id;

const EVOLVED_IDS: Record<string, number[]> = {};
for (const [evolved, bought] of Object.entries(BOUGHT_AS)) {
  const num = Number(evolved);
  if (!Number.isInteger(num) || num <= 0) continue;
  const root = buyableId(bought);
  (EVOLVED_IDS[root] ??= []).push(num);
  if (bought !== root) (EVOLVED_IDS[bought] ??= []).push(num);
}

function dedupeByItem<T extends { item: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.item)) continue;
    seen.add(row.item);
    out.push(row);
  }
  return out;
}

/** Null when the champion has no builds with enough games. */
export function computeOverlayBuilds(
  feed: FeedBuilds | null | undefined,
  itemsFile: ItemsFile,
  labels: OverlayBuildLabels,
  minGames: number,
  /** The catalog's slug for an augmentId; augments it does not know are left out. */
  slugOf: (augmentId: string) => string | undefined = () => undefined,
  routes: OverlayRoutes<OverlayLocale> | null = null,
  mostBuilt: MostBuilt = {},
): OverlayBuilds | null {
  const builds = computeChampionBuilds(feed, minGames, { augmentStats: true });
  if (!builds) return null;
  const solid = <T extends BuildRow>(rows: T[]) => rows.filter((r) => r.games >= minGames);

  const familyOf = (family: BuildFamily, maxCores: number): OverlayFamily | null => {
    const ranked = solid(family.cores);
    const shown = ranked.slice(0, maxCores);
    // The most played core always shows, after the best ones when it is not among them.
    const most = ranked.find((c) => c.mostBuilt);
    if (most && !shown.includes(most)) shown.push(most);
    const cores: OverlayCore[] = [];
    for (const core of shown) {
      const route = core.routes[0];
      if (!route) continue;
      cores.push({
        ...short(core),
        order: route.order.map(buyableId),
        mostPlayed: core.mostBuilt,
        boots: dedupeByItem(solid(route.boots).map((b) => ({ ...short(b), item: buyableId(b.item) }))).slice(
          0,
          OVERLAY_BUILD_LIMITS.boots,
        ),
        starters: solid(route.starters)
          .slice(0, OVERLAY_BUILD_LIMITS.starters)
          .map((s) => ({ ...short(s), items: s.items.map(buyableId) })),
        later: dedupeByItem(solid(route.later).map((l) => ({ ...short(l), item: buyableId(l.item) }))).slice(
          0,
          OVERLAY_BUILD_LIMITS.later,
        ),
      });
    }
    if (!cores.length) return null;
    const names = Object.fromEntries(
      OVERLAY_LOCALES.map((locale) => [locale, labels[locale].family[family.key] ?? family.key]),
    ) as Names;
    return { ...short(family), key: family.key, names, cores };
  };

  const families: OverlayFamily[] = [];
  for (const family of solid(builds.families).slice(0, OVERLAY_BUILD_LIMITS.families)) {
    const made = familyOf(family, OVERLAY_BUILD_LIMITS.cores);
    if (made) families.push(made);
  }
  if (!families.length) return null;
  // Families stay most played first (computeChampionBuilds), so the first that
  // holds a solid core is the augment's most played build.
  const augments: OverlayBuilds["augments"] = {};
  for (const [augmentId, sub] of Object.entries(builds.byAugment)) {
    const slug = slugOf(augmentId);
    if (!slug) continue;
    for (const family of solid(sub.families)) {
      const made = familyOf(family, OVERLAY_BUILD_LIMITS.augmentCores);
      if (made) {
        augments[slug] = made;
        break;
      }
    }
  }
  const fits: OverlayBuilds["fits"] = {};
  for (const [augment, list] of Object.entries(builds.fits)) {
    const key = slugOf(augment) ?? augment;
    if (fits[key]) continue;
    const rows = dedupeByItem(
      solid(list).map((r) => ({ item: buyableId(r.item), wr: oneDecimal(r.wr), lift: oneDecimal(r.lift) })),
    ).slice(0, OVERLAY_BUILD_LIMITS.fits);
    if (rows.length) fits[key] = rows;
  }

  // Slot 1 is mostly starters and boots; past it, each item where most players buy it.
  const where = new Map<string, OverlayPoolItem & { games: number }>();
  for (const { slot, rows } of builds.slots) {
    if (slot < 2) continue;
    for (const r of solid(rows)) {
      const item = buyableId(r.item);
      if (r.vs === null || item === NO_BOOTS) continue;
      const seen = where.get(item);
      if (!seen || r.games > seen.games) where.set(item, { item, slot, vs: oneDecimal(r.vs), games: r.games });
    }
  }
  const pool = [...where.values()].sort((a, b) => b.vs - a.vs).map(({ item, slot, vs }) => ({ item, slot, vs }));

  const ids = new Set<string>();
  for (const f of [...families, ...Object.values(augments)]) {
    for (const c of f.cores) {
      c.order.forEach((id) => ids.add(id));
      c.boots.forEach((b) => ids.add(b.item));
      c.starters.forEach((s) => s.items.forEach((id) => ids.add(id)));
      c.later.forEach((l) => ids.add(l.item));
    }
  }
  for (const list of Object.values(fits)) list.forEach((f) => ids.add(f.item));
  pool.forEach((p) => ids.add(p.item));
  routes?.list.forEach((route) => route.core.forEach((id) => ids.add(buyableId(id))));
  Object.values(mostBuilt).forEach((most) => most.core.forEach((id) => ids.add(buyableId(id))));
  const perLocale = OVERLAY_LOCALES.map((locale) => resolveBuildItems([...ids], itemsFile, locale));
  const catalog = [...itemsFile.items, ...itemsFile.mayhemExclusive].filter((it) => it.id != null);
  const byId = new Map(catalog.map((it) => [it.id, it]));
  const items: OverlayBuilds["items"] = {};
  for (const id of ids) {
    if (id === NO_BOOTS) {
      items[id] = {
        names: Object.fromEntries(OVERLAY_LOCALES.map((l) => [l, labels[l].noBoots])) as Names,
        icon: null,
        cost: null,
        ids: [],
        stats: [],
      };
      continue;
    }
    const en = perLocale[0][id];
    // An id the catalog does not hold is left out, as on the Plan tab; the
    // overlay shows the row without that item's name rather than a guess.
    if (!en) continue;
    const row = byId.get(Number(id));
    const name = row?.name.toLowerCase();
    items[id] = {
      names: Object.fromEntries(OVERLAY_LOCALES.map((l, i) => [l, perLocale[i][id]?.name ?? en.name])) as Names,
      icon: en.icon,
      cost: typeof row?.cost === "number" ? row.cost : null,
      // The base item, evolved forms and its Mayhem copies share a card slot; the game reports any of them.
      ids: [
        ...new Set([
          ...catalog.filter((it) => it.name.toLowerCase() === name).map((it) => it.id as number),
          ...(EVOLVED_IDS[id] ?? []),
        ]),
      ].sort((a, b) => a - b),
      stats: Array.isArray(row?.categories) ? row.categories.filter((c): c is string => typeof c === "string") : [],
    };
  }
  return { families, fits, pool: pool.filter((p) => items[p.item]), augments, routes, mostBuilt, items };
}
