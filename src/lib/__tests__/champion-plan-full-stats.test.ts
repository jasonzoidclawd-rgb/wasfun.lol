import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import type { AugmentStats } from "@/lib/augments/broadcast-stats";
import { buildChampionPlan } from "@/lib/champion-plans/build";
import type { PickPayload } from "@/lib/score/pick-payload";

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
      byId: new Map(
        payload.rarities.prismatic.map((card, i) => [
          card.id,
          { wr: 55 + i, pr: 20 + i, wrDay: 0.1, prDay: -0.1 },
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
      byId: new Map([
        ["A0", { wr: 58, pr: 31, wrDay: null, prDay: null }],
        ["A1", { wr: 57, pr: 29, wrDay: null, prDay: null }],
      ]),
    };

    const rows = buildChampionPlan({ payload, championKit: [], catalog, stats }).columns[0].rows;
    expect(rows[0]).toMatchObject({ pr: 31, seen: 12.5 });
    expect(rows[1]).toMatchObject({ pr: 29, seen: null });
  });

  test("the shared plan route renders every row's statistics even when rationale is metered", () => {
    const view = readFileSync(path.join(ROOT, "src/components/champion-plans/PlanView.tsx"), "utf8");
    const page = readFileSync(path.join(ROOT, "src/app/[locale]/champions/[slug]/plan/page.tsx"), "utf8");
    const build = readFileSync(path.join(ROOT, "src/lib/champion-plans/build.ts"), "utf8");

    expect(view).toContain("const rows = col.rows;");
    expect(view).not.toContain("col.rows.slice(0, 1)");
    expect(view).toContain("a.pr.toFixed(1)");
    expect(view).toContain("a.wr.toFixed(1)");
    expect(build).not.toContain("PLAN_SIZE");
    expect(build).not.toContain(".slice(0,");
    expect(page).toContain("champions.map((c) => ({ locale, slug: c.slug }))");
    expect(page).not.toContain("yasuo");
  });

  test("all five locales explain that WR/PR stay public", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko"]) {
      const messages = JSON.parse(readFileSync(path.join(ROOT, `messages/${locale}.json`), "utf8")) as {
        planMeter: Record<string, string>;
      };
      for (const key of ["statusStats", "whyLockedStats", "seenShort"]) {
        expect(messages.planMeter[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });
});
