/**
 * Item grades by build rate (owner decision 2026-10-10, "Build rate"): how
 * often the source's top recorded builds use an item, across all champions,
 * weighted by how often each champion is played. It measures popularity, not
 * strength: a build path's win rate counts only the games that finished it,
 * so win rates are never used here (see buildOrders in lib/score/engine.ts).
 *
 * Server-only. Reads the internal build feed when a page is built; only the
 * letter reaches a page, never the shares or the build rows.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FrameGrade } from "@/components/entities/EntityFrame";

type BuildRow = { items: ({ sourceSlug: string } | string)[]; pickRate: number };
type BuildFeed = { champions: Record<string, { pickRate?: number | null; items?: Record<string, BuildRow[] | undefined> }> };

/** Item names and the feed's slugs meet on letters and digits only ("Giant's Belt" = "giants_belt"). */
export const itemKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Share of all champion-games whose recorded builds include each item (0..1). */
export function buildRateShares(feed: BuildFeed): Map<string, number> {
  const usage = new Map<string, number>();
  let total = 0;
  for (const champ of Object.values(feed.champions ?? {})) {
    const p = champ.pickRate ?? 0;
    if (!(p > 0)) continue;
    total += p;
    // Within one group (starting, boots, core…) the rows are alternative paths,
    // so an item's share there is the sum of the rows holding it. Across groups
    // the same game is counted again, so take the item's largest group share.
    const best = new Map<string, number>();
    for (const rows of Object.values(champ.items ?? {})) {
      if (!Array.isArray(rows)) continue;
      const group = new Map<string, number>();
      for (const row of rows) {
        for (const it of new Set(row.items.map((i) => itemKey(typeof i === "string" ? i : i.sourceSlug)))) {
          group.set(it, (group.get(it) ?? 0) + row.pickRate);
        }
      }
      for (const [k, v] of group) best.set(k, Math.max(best.get(k) ?? 0, Math.min(v, 100)));
    }
    for (const [k, v] of best) usage.set(k, (usage.get(k) ?? 0) + p * (v / 100));
  }
  const shares = new Map<string, number>();
  if (total > 0) for (const [k, v] of usage) shares.set(k, v / total);
  return shares;
}

// Rank cut-offs within a class: top 5% S+, next 10% S, next 20% A, next 30% B, the rest C.
const CUTS: [number, FrameGrade][] = [
  [0.05, "S+"],
  [0.15, "S"],
  [0.35, "A"],
  [0.65, "B"],
];

/**
 * Letters by rank within each item class (`classOf`, e.g. legendary vs boots),
 * so a Long Sword is never compared with a Deathcap. Items the builds never
 * use get no letter.
 */
export function gradeByBuildRate(shares: Map<string, number>, classOf: (key: string) => string): Map<string, FrameGrade> {
  const classes = new Map<string, [string, number][]>();
  for (const [k, v] of shares) {
    if (!(v > 0)) continue;
    const c = classOf(k);
    classes.set(c, [...(classes.get(c) ?? []), [k, v]]);
  }
  const grades = new Map<string, FrameGrade>();
  for (const rows of classes.values()) {
    rows.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    rows.forEach(([k], i) => {
      const q = i / rows.length;
      grades.set(k, CUTS.find(([cut]) => q < cut)?.[1] ?? "C");
    });
  }
  return grades;
}

const CLASS: Record<string, string> = { legendary: "legendary", boots: "boots" };

let cached: Map<string, FrameGrade> | null = null;

/** Item key → build-rate letter; empty when the feed or the catalog is missing. */
export function loadItemGrades(): Map<string, FrameGrade> {
  if (cached) return cached;
  try {
    const dir = path.join(process.cwd(), "data", "internal");
    const feed = JSON.parse(readFileSync(path.join(dir, "champion-build-feed.json"), "utf-8")) as BuildFeed;
    const catalog = JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "items.json"), "utf-8")) as {
      items?: { name: string; tier?: string | null }[];
    };
    const tierOf = new Map<string, string>();
    for (const it of catalog.items ?? []) if (it.tier && !tierOf.has(itemKey(it.name))) tierOf.set(itemKey(it.name), it.tier);
    cached = gradeByBuildRate(buildRateShares(feed), (k) => CLASS[tierOf.get(k) ?? ""] ?? "component");
  } catch {
    cached = new Map();
  }
  return cached;
}

/** The build-rate letter for an item by its display name, or null. */
export function itemGrade(name: string | null | undefined): FrameGrade | null {
  return name ? (loadItemGrades().get(itemKey(name)) ?? null) : null;
}
