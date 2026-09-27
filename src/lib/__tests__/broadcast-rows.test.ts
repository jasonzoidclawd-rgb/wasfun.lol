import { describe, expect, it } from "vitest";
import { changeFor } from "@/lib/champions/broadcast-rows";

const feed = { patch: "26.19", dataDate: "2026-09-22" };
const row = (snapshot: string, date: string, patch: string, winRate: number) => ({ snapshot, date, patch, winRate });

describe("changeFor", () => {
  const c = {
    winRate: 56.98,
    history: [
      row("20260922_081905", "2026-09-22", "26.19", 56.98),
      row("20260921_081905", "2026-09-21", "26.19", 57.3),
      row("20260920_001746", "2026-09-20", "26.18", 56.91),
      row("20260915_093546", "2026-09-15", "26.18", 56.64),
    ],
  };

  it("measures against the last snapshot of the previous patch and the day before", () => {
    expect(changeFor(c, feed, false)).toEqual({ sincePatch: 0.1, fromPatch: "26.18", day: -0.3 });
  });

  it("leaves the patch change undetermined while rows predate the patch", () => {
    expect(changeFor(c, feed, true).sincePatch).toBeNull();
  });

  it("measures 24H between two snapshots a day apart, even when the feed value is newer", () => {
    const lagging = {
      winRate: 52,
      history: [row("20260918_0", "2026-09-18", "26.19", 50), row("20260917_0", "2026-09-17", "26.19", 49)],
    };
    expect(changeFor(lagging, feed, false).day).toBe(1);
  });

  it("never invents a change without a comparable snapshot", () => {
    expect(changeFor({ winRate: 50, history: [row("20260922_0", "2026-09-22", "26.19", 50)] }, feed, false)).toEqual({
      sincePatch: null,
      fromPatch: null,
      day: null,
    });
    expect(changeFor(undefined, feed, false)).toEqual({ sincePatch: null, fromPatch: null, day: null });
  });
});
