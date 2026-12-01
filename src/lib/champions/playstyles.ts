import snapshotFile from "@/content/playstyles/snapshot.json";
import { PLAYSTYLE_LABELS, playstyleRoute, type PlaystyleLabels, type PointBasis } from "@/content/playstyles";
import { readItemsFile } from "@/lib/data/read-public-file";
import { localizedItemText, type ItemText } from "@/lib/items/item-text";
import { nativeDescription } from "@/lib/i18n/localized-name";
import { resolveBuildItems } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";
import type { AbilityEntry, AbilityProfile } from "@/lib/types";

/**
 * A champion's playstyles for the champion page: the routes counted from our
 * own collected matches (content/playstyles/snapshot.json, copied from the
 * routes query output) joined with the written notes. The section shows only
 * in languages the notes are written in, only while the counted patch is the
 * current one, and only the points whose Riot-text basis still holds.
 */

type SnapshotRoute = {
  id: number;
  rows: number;
  coreItems: { id: string; rowsOnRoute: number; shareOnRoute: number }[];
  augments: { slug: string; rowsOnRoute: number; championRows: number }[];
};
type SnapshotChampion = {
  totalRows: number;
  eligibleRows: number;
  routedRows: number;
  otherBuildsRows: number;
  fewItemsRows: number;
  routes: SnapshotRoute[];
};
type Snapshot = { patch: string; champions: Record<string, SnapshotChampion> };
const SNAPSHOT = snapshotFile as unknown as Snapshot;

/** the augments listed per route: the strongest co-occurrences, in the query's order */
const MAX_AUGMENTS = 6;

export const PLAYSTYLE_SNAPSHOT_PATCH = SNAPSHOT.patch;
export const playstyleChampionSlugs = (): string[] => Object.keys(SNAPSHOT.champions);
export const playstyleSnapshot = (slug: string): SnapshotChampion | null => SNAPSHOT.champions[slug] ?? null;

export type BasisContext = {
  locale: string;
  itemText: (id: string) => ItemText | null;
  abilities: AbilityEntry[];
  /** the ability's Riot scaling numbers by ability key (stats.apRatio, stats.totalAdRatio) */
  abilityStats: (key: string) => Record<string, unknown> | undefined;
};

/** Whether what a point rests on is in Riot's current text in the page's language. */
export function basisHolds(basis: PointBasis, ctx: BasisContext): boolean {
  if ("item" in basis) {
    const text = ctx.itemText(basis.item);
    if (!text) return false;
    return [...text.stats, ...text.effects.map((e) => e.text)].some((line) => line.includes(basis.fragment));
  }
  if ("scales" in basis) {
    const value = ctx.abilityStats(basis.ability)?.[basis.scales];
    return typeof value === "number" && value > 0;
  }
  const ability = ctx.abilities.find((a) => a.key === basis.ability);
  return !!ability && nativeDescription(ability, ctx.locale).includes(basis.fragment);
}

export function basisContext(locale: string, profile: AbilityProfile | undefined): BasisContext {
  const abilities = profile?.abilities ?? [];
  return {
    locale,
    itemText: (id) => localizedItemText(Number(id), locale),
    abilities,
    abilityStats: (key) => abilities.find((a) => a.key === key)?.stats as Record<string, unknown> | undefined,
  };
}

export type PlaystyleItem = { id: string; name: string; icon: string | null; href: string | null; share: number };
export type PlaystyleAugment = { slug: string; onRoute: number; all: number };
export type PlaystyleRouteView = {
  id: number;
  name: string;
  rows: number;
  /** of the champion's eligible matches */
  share: number;
  items: PlaystyleItem[];
  points: string[];
  augments: PlaystyleAugment[];
};
export type PlaystyleView = {
  labels: PlaystyleLabels;
  patch: string;
  eligible: number;
  routed: number;
  other: number;
  routes: PlaystyleRouteView[];
};

/**
 * The champion's playstyles for this page, or null: not written in this
 * language, a patch other than the one counted, or no route with text left.
 */
export async function loadPlaystyles(slug: string, locale: string, currentPatch: string, profile: AbilityProfile | undefined): Promise<PlaystyleView | null> {
  const labels = (PLAYSTYLE_LABELS as Partial<Record<string, PlaystyleLabels>>)[locale];
  const champion = SNAPSHOT.champions[slug];
  if (!labels || !champion || SNAPSHOT.patch !== currentPatch) return null;

  const itemInfo = resolveBuildItems(
    [...new Set(champion.routes.flatMap((r) => r.coreItems.map((c) => c.id)))],
    await readItemsFile<ItemsFile>(),
    locale,
  );
  const ctx = basisContext(locale, profile);

  const routes: PlaystyleRouteView[] = [];
  for (const route of champion.routes) {
    const text = playstyleRoute(slug, route.id, locale);
    if (!text) continue;
    const points = text.points.filter((p) => p.basis.length > 0 && p.basis.every((b) => basisHolds(b, ctx))).map((p) => p.text);
    const coreItems: PlaystyleItem[] = [];
    for (const core of route.coreItems) {
      const info = itemInfo[core.id];
      if (info) coreItems.push({ id: core.id, name: info.name, icon: info.icon, href: info.href, share: core.shareOnRoute });
    }
    // an item the catalog cannot name would leave the route half described
    if (coreItems.length !== route.coreItems.length) continue;
    routes.push({
      id: route.id,
      name: text.name,
      rows: route.rows,
      share: route.rows / champion.eligibleRows,
      items: coreItems,
      points,
      augments: route.augments.slice(0, MAX_AUGMENTS).map((a) => ({ slug: a.slug, onRoute: a.rowsOnRoute, all: a.championRows })),
    });
  }
  if (!routes.length) return null;
  return { labels, patch: SNAPSHOT.patch, eligible: champion.eligibleRows, routed: champion.routedRows, other: champion.otherBuildsRows, routes };
}
