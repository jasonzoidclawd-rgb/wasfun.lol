import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { changeFor, loadChampionChanges, snapshotHistories } from "@/lib/champions/broadcast-rows";

const feed = { patch: "26.19", dataDate: "2026-09-22" };
// a release well before the snapshots used for 24H
const EARLY = "2026-09-01T00:00:00Z";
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
    expect(changeFor(c, feed, false, EARLY)).toEqual({ sincePatch: 0.1, fromPatch: "26.18", day: -0.3 });
  });

  it("leaves the patch change undetermined while rows predate the patch", () => {
    expect(changeFor(c, feed, true).sincePatch).toBeNull();
  });

  it("measures 24H between two snapshots a day apart, even when the feed value is newer", () => {
    const lagging = {
      winRate: 52,
      history: [row("20260918_0", "2026-09-18", "26.19", 50), row("20260917_0", "2026-09-17", "26.19", 49)],
    };
    expect(changeFor(lagging, feed, false, EARLY).day).toBe(1);
  });

  it("draws no 24H across a patch release, or when the release date is unknown", () => {
    // 09-21 is before the 09-22 18:00Z release, 09-22 is release day: both predate it (same side)
    expect(changeFor(c, feed, false, "2026-09-22T18:00:00Z").day).toBe(-0.3);
    // release on 09-21: the 09-21 snapshot predates it, the 09-22 one does not
    expect(changeFor(c, feed, false, "2026-09-21T06:00:00Z").day).toBeNull();
    expect(changeFor(c, feed, false).day).toBeNull();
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

describe("snapshotHistories", () => {
  const write = (dir: string, day: string, provider: string, patch: string, winRate: number) => {
    mkdirSync(path.join(dir, day), { recursive: true });
    const doc = { snapshotDate: day, patch, provenance: { provider }, champions: { yasuo: { winRate, pickRate: 11 } } };
    writeFileSync(path.join(dir, day, "champion-build-feed.json.gz"), gzipSync(JSON.stringify(doc)));
  };

  it("rebuilds the arrows for a provider whose feed carries no history, from its own snapshots only", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "snaps-"));
    write(dir, "2026-10-11", "arammayhem.com", "26.20", 56.94);
    write(dir, "2026-10-20", "aramkit", "26.20", 57.9);
    write(dir, "2026-10-24", "aramkit", "26.21", 58.48);
    write(dir, "2026-10-25", "aramkit", "26.21", 58.46);
    const history = snapshotHistories("aramkit", dir).get("yasuo");
    expect(history?.map((h) => h.date)).toEqual(["2026-10-20", "2026-10-24", "2026-10-25"]);
    const feed = { patch: "26.21", dataDate: "2026-10-25" };
    expect(changeFor({ winRate: 58.46, history }, feed, false, "2026-10-20T18:00:00Z")).toEqual({
      sincePatch: 0.6,
      fromPatch: "26.20",
      day: -0.0,
    });
  });

  it("returns nothing for an unknown provider, a missing folder or a corrupt snapshot", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "snaps-"));
    mkdirSync(path.join(dir, "2026-10-25"));
    writeFileSync(path.join(dir, "2026-10-25", "champion-build-feed.json.gz"), "not gzip");
    expect(snapshotHistories("aramkit", dir).size).toBe(0);
    expect(snapshotHistories(undefined, dir).size).toBe(0);
    expect(snapshotHistories("aramkit", path.join(dir, "missing")).size).toBe(0);
  });
});

describe("loadChampionChanges", () => {
  it("is computed once per production process, not once per page render", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const first = loadChampionChanges();
      expect(first.size).toBeGreaterThan(0);
      expect(loadChampionChanges()).toBe(first);
    } finally {
      vi.unstubAllEnvs();
    }
  }, 30000);
});
