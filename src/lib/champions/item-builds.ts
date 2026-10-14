import { readFileSync } from "node:fs";
import path from "node:path";
import type { FrameGrade } from "@/components/entities/EntityFrame";
import { itemGrade, itemKey } from "@/lib/items/build-rate";
import { itemIdentifier, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import { localizedName } from "@/lib/i18n/localized-name";
import { BUILD_FLOOR } from "@/lib/score/engine";
import type { Item } from "@/lib/types";

/**
 * A champion's item builds from the build feed (data/internal, server only):
 * starting items, boots, core paths and later items, each with the share of
 * the champion's games that built it and its win rate. The same rows the
 * public /pick screen shows; core paths are ranked like `buildOrders`
 * (win rate among paths built in at least BUILD_FLOOR% of games, most-built
 * path marked), the other groups by how often they are built.
 */

type FeedItem = { sourceSlug?: string; name?: string } | string;
type FeedRow = { items?: FeedItem[]; pickRate?: number | null; winRate?: number | null };
export type ItemBuildsFeed = {
  provenance?: { provider?: unknown };
  champions: Record<string, { items?: Partial<Record<string, FeedRow[]>> }>;
};

export const BUILD_GROUPS = ["starting", "boots", "core", "late"] as const;
export type BuildGroupKey = (typeof BUILD_GROUPS)[number];
const SHOWN: Record<BuildGroupKey, number> = { starting: 3, boots: 3, core: 5, late: 6 };

export type BuildItem = { key: string; name: string; icon: string | null; ident: string | null; grade: FrameGrade | null };
export type BuildPath = { items: BuildItem[]; pr: number; wr: number | null; mostBuilt: boolean };
export type BuildGroup = { key: BuildGroupKey; paths: BuildPath[] };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const slugOf = (i: FeedItem) => (typeof i === "string" ? i : (i.sourceSlug ?? i.name ?? ""));
const nameOf = (i: FeedItem) =>
  typeof i === "string" || !i.name ? slugOf(i).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : i.name;

/** Pure: groups for one champion, items resolved by `resolve` (item key → catalog entry). */
export function computeItemBuilds(
  feed: ItemBuildsFeed,
  slug: string,
  resolve: (item: FeedItem) => BuildItem,
): BuildGroup[] {
  const items = feed.champions[slug]?.items ?? {};
  const groups: BuildGroup[] = [];
  for (const key of BUILD_GROUPS) {
    const rows = (items[key] ?? []).filter((r): r is FeedRow & { items: FeedItem[]; pickRate: number } =>
      Array.isArray(r.items) && r.items.length > 0 && num(r.pickRate));
    if (rows.length === 0) continue;
    const most = rows.reduce((a, b) => (b.pickRate > a.pickRate ? b : a));
    const ordered = key === "core"
      ? rows.filter((r) => r.pickRate >= BUILD_FLOOR && num(r.winRate)).sort((a, b) => b.winRate! - a.winRate! || b.pickRate - a.pickRate)
      : [...rows].sort((a, b) => b.pickRate - a.pickRate);
    const paths = ordered.slice(0, SHOWN[key]).map((r) => ({
      items: r.items.map(resolve),
      pr: r.pickRate,
      wr: num(r.winRate) ? r.winRate : null,
      mostBuilt: key === "core" && r === most,
    }));
    if (paths.length) groups.push({ key, paths });
  }
  return groups;
}

/** File-reading: the champion's groups with localized names, icons, item-page links and build-rate letters. */
export function loadItemBuilds(slug: string, locale: string): { provider: string | null; groups: BuildGroup[] } {
  let feed: ItemBuildsFeed;
  let catalog: ItemsFile;
  try {
    const cwd = process.cwd();
    feed = JSON.parse(readFileSync(path.join(cwd, "data", "internal", "champion-build-feed.json"), "utf-8"));
    catalog = JSON.parse(readFileSync(path.join(cwd, "public", "data", "items.json"), "utf-8"));
  } catch {
    return { provider: null, groups: [] };
  }
  const { exclusive, items } = mayhemCatalog(catalog);
  const byKey = new Map<string, Item>();
  for (const it of [...exclusive, ...items]) if (!byKey.has(itemKey(it.name))) byKey.set(itemKey(it.name), it);
  const resolve = (i: FeedItem): BuildItem => {
    const key = itemKey(slugOf(i));
    const it = byKey.get(key) ?? byKey.get(itemKey(nameOf(i)));
    return it
      ? { key, name: localizedName(it, locale), icon: it.icon ?? null, ident: itemIdentifier(it), grade: itemGrade(it.name) }
      : { key, name: nameOf(i), icon: null, ident: null, grade: null };
  };
  const provider = typeof feed.provenance?.provider === "string" ? feed.provenance.provider : null;
  return { provider, groups: computeItemBuilds(feed, slug, resolve) };
}
