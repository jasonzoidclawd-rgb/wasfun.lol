import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  buildChampionCatalogStats,
  loadChampionCatalogStats,
  withChampionCatalogStats,
} from "@/lib/champions/catalog-stats";
import { loadChampionDetailData } from "@/lib/champions/detail-data";
import { describeCatalogSource } from "@/lib/data/stats-provider-shared";

/**
 * Pages read champion tier, rank, win rate and pick rate from data/internal on
 * the server (src/lib/champions/catalog-stats.ts), so they render the same
 * numbers whichever provider is promoted. The public catalog carries them only
 * while arammayhem.com is the provider (owner decision 2026-10-09); with ARAMGG
 * the exporter keeps them out (ledger #21: no raw or bulk ARAMGG data), which
 * public-data-boundary.test.ts pins.
 */
const ROOT = process.cwd();
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf-8");
const STATS = ["tier", "rank", "win_rate", "pick_rate"] as const;
type Row = { slug: string } & Record<string, unknown>;

const internal = (JSON.parse(read("data/internal/champions.json")) as { champions: Row[] }).champions;
const publicRows = (JSON.parse(read("public/data/champions.json")) as { champions: Row[] }).champions;
const publicMeta = JSON.parse(read("public/data/meta.json")) as { source?: unknown };
const pick = (row: Row) => Object.fromEntries(STATS.map((k) => [k, row[k] ?? null]));

describe("champion catalog statistics (server-side)", () => {
  test("pure: reads the four statistics per slug, nulls for anything not a value", () => {
    const stats = buildChampionCatalogStats({
      champions: [
        { slug: "brand", tier: "S+", rank: 1, win_rate: 52.6, pick_rate: 4.1, name: "Brand" },
        { slug: "teemo", tier: null, rank: null, win_rate: null, pick_rate: null },
        { slug: "zed", tier: 3, rank: "2", win_rate: "50", pick_rate: undefined },
        { name: "no slug", tier: "A" },
      ],
    });
    expect(stats.get("brand")).toEqual({ tier: "S+", rank: 1, win_rate: 52.6, pick_rate: 4.1 });
    expect(stats.get("teemo")).toEqual({ tier: null, rank: null, win_rate: null, pick_rate: null });
    expect(stats.get("zed")).toEqual({ tier: null, rank: null, win_rate: null, pick_rate: null });
    expect(stats.size).toBe(3);
    expect(buildChampionCatalogStats(null).size).toBe(0);
  });

  test("pure merge: a row the internal catalog does not know gets no statistics", () => {
    const stats = buildChampionCatalogStats({ champions: [{ slug: "brand", tier: "S", rank: 2, win_rate: 51, pick_rate: null }] });
    const merged = withChampionCatalogStats([{ slug: "brand", icon: "b" }, { slug: "new", icon: "n" }], stats);
    expect(merged).toEqual([
      { slug: "brand", icon: "b", tier: "S", rank: 2, win_rate: 51, pick_rate: null },
      { slug: "new", icon: "n", tier: null, rank: null, win_rate: null, pick_rate: null },
    ]);
  });

  test("the live table carries every internal champion's own numbers", () => {
    const stats = loadChampionCatalogStats();
    expect(stats.size).toBe(internal.length);
    for (const row of internal) expect(stats.get(row.slug), row.slug).toEqual(pick(row));
  });

  test("merged public rows render the numbers the public catalog used to carry", () => {
    const merged = withChampionCatalogStats(publicRows);
    expect(merged.length).toBeGreaterThan(100);
    const bySlug = new Map(internal.map((r) => [r.slug, r]));
    for (const row of merged) expect(pick(row as Row), row.slug).toEqual(pick(bySlug.get(row.slug)!));
    // Non-statistical fields come from the public catalog unchanged.
    for (const [i, row] of merged.entries()) {
      for (const [k, v] of Object.entries(publicRows[i])) expect((row as Row)[k]).toEqual(v);
    }
  });

  test("the public champion detail data still carries tier, rank and rates for the header and JSON-LD", async () => {
    const data = await loadChampionDetailData("public");
    const bySlug = new Map(internal.map((r) => [r.slug, r]));
    expect(data.champions.map((c) => c.slug)).toEqual(publicRows.map((c) => c.slug));
    for (const c of data.champions) expect(pick(c as unknown as Row), c.slug).toEqual(pick(bySlug.get(c.slug)!));
  });

  test("every page that shows champion statistics merges them from the server module", () => {
    for (const file of [
      "src/app/[locale]/page.tsx",
      "src/app/[locale]/champions/(list)/page.tsx",
      "src/app/[locale]/champions/[slug]/plan/page.tsx",
      "src/lib/champions/detail-data.ts",
    ]) {
      expect(read(file), file).toContain("withChampionCatalogStats(");
    }
  });

  test("the tier list renders its rows on the server; the filter island gets markup, never the table", () => {
    // A "use client" component's props are serialized into the page's Flight
    // payload, so handing it the rows would publish every champion's tier, rank
    // and win rate as one JSON array on a public URL. The rows render on the
    // server; the island receives the header and the rendered rows, and filters
    // them by the roles and names each row carries as data attributes.
    const list = read("src/components/champions/BroadcastTierList.tsx");
    expect(list).not.toMatch(/^\s*["']use client["']/m);
    expect(list).toContain("<TierListFilter header={header}>");
    const island = read("src/components/champions/TierListFilter.tsx");
    expect(island).toMatch(/^"use client";/);
    expect(island).toContain("export function TierListFilter({ header, children }: { header: ReactNode; children: ReactNode })");
    expect(island).not.toMatch(/win_?rate|winRate|pick_?rate|\brank\b|TierRow|catalog-stats/i);
  });

  test("the module reads the internal catalog by a literal path, so output tracing ships it", () => {
    expect(read("src/lib/champions/catalog-stats.ts")).toContain(
      'path.join(process.cwd(), "data", "internal", "champions.json")',
    );
  });

  test("header search shows tier and win rate only when the public row carries them, ordered without rank", () => {
    const search = read("src/components/dashboard/CmdKSearch.tsx");
    // The client reads the public roster alone: no server table, no stats route.
    expect(search).toContain('fetch("/data/champions.json")');
    expect(search).not.toMatch(/catalog-stats|champion-search|\/api\/search/);
    // Conditional on the row: arammayhem rows carry both, ARAMGG rows neither,
    // and then the row shows its name alone.
    expect(search).toContain("{c.win_rate != null && (");
    expect(search).toContain("{c.tier && <span className={`tier-mini ${tierBadgeClass(c.tier)}`}>{c.tier}</span>}");
    // Ordering never reads rank, nor relies on file order (a provider's ranking):
    // prefix matches first, then name, then slug.
    expect(search).not.toMatch(/\.rank\b/);
    expect(search).toContain("name(a).localeCompare(name(b), locale) || a.slug.localeCompare(b.slug)");
    // The rows the search reads carry both numbers exactly while arammayhem.com is the provider.
    const arammayhem = describeCatalogSource(publicMeta.source).id === "arammayhem";
    expect(publicRows.filter((row) => "win_rate" in row && "tier" in row).length).toBe(
      arammayhem ? publicRows.length : 0,
    );
  });
});
