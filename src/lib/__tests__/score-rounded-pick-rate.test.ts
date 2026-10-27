import { describe, expect, test } from "vitest";
import { restoreRoundedPickRates } from "@/lib/score/pack";

const row = (augmentId: string, pickRate: number, games: number | null) => ({
  sourceSlug: augmentId,
  augmentId,
  name: augmentId,
  rarity: "silver" as const,
  availability: "live",
  winRate: 50,
  pickRate,
  games,
});

// 2026-10-26: Sound Barrier (1,447 games) read 0% from ARAMKit, the grader
// keeps only pickRate > 0, so it vanished from 9 enchanters' Plan tabs.
describe("restoreRoundedPickRates", () => {
  test("a row rounded to 0% gets its pick rate back from its games", () => {
    const rows = [row("A", 1.16, 2_000_000), row("B", 0.58, 1_000_000), row("Z", 0, 1_447)];
    const out = restoreRoundedPickRates(rows);
    expect(out[2].pickRate).toBeGreaterThan(0);
    expect(out[2].pickRate).toBeCloseTo(0.58 * (1_447 / 1_000_000), 6);
  });

  test("rows with a published rate, or no games, are left as they are", () => {
    const rows = [row("A", 1.16, 2_000_000), row("N", 0, null), row("G", 0, 0)];
    const out = restoreRoundedPickRates(rows);
    expect(out.map((r) => r.pickRate)).toEqual([1.16, 0, 0]);
  });

  test("without any row to scale from, nothing is invented", () => {
    expect(restoreRoundedPickRates([row("Z", 0, 1_447)])[0].pickRate).toBe(0);
  });
});
