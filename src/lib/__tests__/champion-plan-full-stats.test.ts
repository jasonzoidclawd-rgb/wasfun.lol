import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import { buildChampionPlan } from "@/lib/champion-plans/build";
import type { PickPayload } from "@/lib/score/pick-payload";
import { routing } from "@/i18n/routing";

const ROOT = process.cwd();

function payloadWith(count: number): PickPayload {
  const cards = Array.from({ length: count }, (_, i) => ({
    id: `A${i}`,
    name: `Augment ${i}`,
    icon: `/a${i}.png`,
    letter: "A" as const,
    outlined: false,
    order: i,
    plan: true,
    m: 1,
    v: 1,
    winRate: 50 + i,
    pick: i === 0 ? 12.5 : null,
    gamble: false,
  }));

  return {
    champion: { slug: "yasuo", name: "Yasuo", icon: null, letter: "A", outlined: false, winRate: 52 },
    meta: { patch: "26.19", dataDate: "2026-09-25", provider: "fixture", tau: 1 },
    rarities: { prismatic: cards, gold: [], silver: [] },
    boots: [],
    builds: [],
  } as PickPayload;
}

describe("champion plan full public WR/PR", () => {
  test("keeps every offered augment instead of truncating to six", () => {
    const payload = payloadWith(8);
    const catalog = payload.rarities.prismatic.map((card) => ({
      augmentId: card.id,
      slug: card.id.toLowerCase(),
      icon: card.icon ?? "",
      rarity: "prismatic",
      kit_tags: ["ability"],
    }));
    const stats: AugmentStats = {
      patch: "26.19",
      dataDate: "2026-09-25",
      previousDate: null,
      byId: new Map(
        payload.rarities.prismatic.map((card, i) => [
          card.id,
          { wr: 55 + i, pr: 20 + i, wrDay: 0.1, prDay: -0.1, thin: false, tier: null },
        ]),
      ),
    };

    const plan = buildChampionPlan({
      payload,
      championKit: ["ability"],
      catalog,
      stats,
    });
    const rows = plan.columns.find((column) => column.rarity === "prismatic")!.rows;

    expect(rows).toHaveLength(8);

    // Ordering is global WR descending, so the fixture's highest-WR augment
    // leads and its lowest trails. It is deliberately NOT the payload's graded
    // `order`, which is a private grading value: sorting the public table by it
    // would publish a member signal as row position.
    expect(rows.at(0)).toMatchObject({ n: 1, wr: 62, pr: 27, wrDay: 0.1, prDay: -0.1 });
    expect(rows.at(-1)).toMatchObject({ n: 8, wr: 55, pr: 20, wrDay: 0.1, prDay: -0.1 });
    expect(rows.map((row) => row.wr)).toEqual([62, 61, 60, 59, 58, 57, 56, 55]);
  });

  test("uses global PR for the public statistic and keeps champion appearance separate", () => {
    const payload = payloadWith(2);
    const catalog = payload.rarities.prismatic.map((card) => ({
      augmentId: card.id,
      slug: card.id.toLowerCase(),
      icon: card.icon ?? "",
      rarity: "prismatic",
    }));
    const stats: AugmentStats = {
      patch: "26.19",
      dataDate: "2026-09-25",
      previousDate: null,
      byId: new Map([
        ["A0", { wr: 58, pr: 31, wrDay: null, prDay: null, thin: false, tier: null }],
        ["A1", { wr: 57, pr: 29, wrDay: null, prDay: null, thin: false, tier: null }],
      ]),
    };

    const rows = buildChampionPlan({ payload, championKit: [], catalog, stats }).columns[0].rows;
    expect(rows[0]).toMatchObject({ pr: 31, seen: 12.5 });
    expect(rows[1]).toMatchObject({ pr: 29, seen: null });
  });

  test("champion scope shows the champion's own WR/PR/games and per-pick split, never the global value", () => {
    const payload = payloadWith(3);
    const catalog = payload.rarities.prismatic.map((card) => ({ augmentId: card.id, slug: card.id.toLowerCase(), icon: "", rarity: "prismatic" }));
    const stats: AugmentStats = {
      patch: "26.19",
      dataDate: "2026-09-25",
      previousDate: null,
      byId: new Map(payload.rarities.prismatic.map((card) => [card.id, { wr: 99, pr: 99, wrDay: 1, prDay: 1, thin: false, tier: null }])),
    };
    const row = (augmentId: string, wr: number, games: number, stages: Record<string, { wr: number; pr: number | null; games: number }> = {}) => ({
      augmentId, wr, pr: 2, games, lift: null, tier: null, picks: [], highWr: null, highGames: null, stages,
    });
    const plan = buildChampionPlan({
      payload,
      championKit: [],
      catalog,
      stats,
      // A0 is the best WR but thin; A1 has a per-pick split; A2 was never taken
      champion: { championWr: 50, rows: [row("A0", 70, 100), row("A1", 55, 5000, { "1": { wr: 54, pr: 1.5, games: 3000 }, "2": { wr: 57, pr: 0.5, games: 2000 } })] },
      minGames: 400,
    });
    expect(plan.scope).toBe("champion");
    expect(plan.picks).toEqual(["1", "2"]);
    const rows = plan.columns[0].rows;
    // A2 is measured on other champions but never on this one: the game does
    // not offer it to this champion, so it is not part of the plan (Jason
    // 2026-10-29: the provider's rows are the champion's augment pool).
    expect(rows.map((r) => r.augmentId)).toEqual(["A1", "A0"]);
    expect(rows[0]).toMatchObject({ wr: 55, pr: 2, games: 5000, wrDay: null, prDay: null, seen: null });
    expect(rows[0].stages["2"]).toEqual({ wr: 57, pr: 0.5, games: 2000 });
  });

  test("champion scope keeps an augment the provider measures nowhere yet, unmeasured", () => {
    const payload = payloadWith(2);
    const catalog = payload.rarities.prismatic.map((card) => ({ augmentId: card.id, slug: card.id.toLowerCase(), icon: "", rarity: "prismatic" }));
    // A1 is new this patch: no global row, so its absence here says nothing about the pool
    const stats: AugmentStats = {
      patch: "26.19",
      dataDate: "2026-09-25",
      previousDate: null,
      byId: new Map([["A0", { wr: 50, pr: 1, wrDay: null, prDay: null, thin: false, tier: null }]]),
    };
    const plan = buildChampionPlan({
      payload,
      championKit: [],
      catalog,
      stats,
      champion: { championWr: 50, rows: [{ augmentId: "A0", wr: 51, pr: 2, games: 5000, lift: null, tier: null, picks: [], highWr: null, highGames: null, stages: {} }] },
      minGames: 400,
    });
    const rows = plan.columns[0].rows;
    expect(rows.map((r) => r.augmentId)).toEqual(["A0", "A1"]);
    expect(rows[1]).toMatchObject({ wr: null, pr: null, games: null, stages: {} });
  });

  test("the shared plan route renders every row's statistics even when rationale is metered", () => {
    const view = readFileSync(path.join(ROOT, "src/components/champion-plans/PlanView.tsx"), "utf8");
    const page = readFileSync(path.join(ROOT, "src/app/[locale]/champions/[slug]/plan/page.tsx"), "utf8");
    const build = readFileSync(path.join(ROOT, "src/lib/champion-plans/build.ts"), "utf8");

    // Measured rows are ranked; only an augment with no number at all (new,
    // not yet measured) folds under one line per column. An augment measured
    // overall but not at the chosen pick is not offered at that pick, so it
    // is left out (Jason 2026-10-29: no "no data for this champion" block).
    expect(view).toContain("const rows = col.rows.filter((x) => x.wr != null);");
    expect(view).toContain("const unseen = col.rows.filter((x) => x.r.wr == null);");
    expect(view).toContain('t("offered", { count: rows.length + unseen.length })');
    expect(view).not.toContain("unseenOwn");
    expect(view).not.toContain("col.rows.slice(0, 1)");
    expect(view).toContain("formatDecimal(pr, 1, locale)");
    expect(view).toContain("formatDecimal(wr, 1, locale)");
    expect(build).not.toContain("PLAN_SIZE");
    expect(build).not.toContain(".slice(0,");
    expect(page).toContain("champions.map((c) => ({ locale, slug: c.slug }))");
    expect(page).not.toContain("yasuo");
  });

  test("all five locales explain that WR/PR stay public", () => {
    for (const locale of routing.locales) {
      const messages = JSON.parse(readFileSync(path.join(ROOT, `messages/${locale}.json`), "utf8")) as {
        planMeter: Record<string, string>;
      };
      for (const key of ["statusStats", "whyLockedStats", "seenShort"]) {
        expect(messages.planMeter[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });
});
