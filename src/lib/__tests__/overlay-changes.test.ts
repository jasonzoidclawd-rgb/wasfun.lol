import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, test } from "vitest";
import {
  PAIR_GAMES_SHARE_FLOOR,
  championChanges,
  computeOverlayChanges,
  type ChangeFeed,
  type OverlayChanges,
} from "../api/overlay-changes";

const START = "2026-10-15T09:00:00Z";

type Row = { augmentId: string; winRate: number; appearanceRate: number; games?: number };
const feed = (
  dataDate: string,
  rows: Row[],
  over: Partial<ChangeFeed> = {},
  championGames = 1_000_000,
): ChangeFeed => ({
  patch: "26.21",
  dataDate,
  provenance: { provider: "aramkit" },
  champions: { garen: { games: championGames, augments: rows } },
  ...over,
});
const now = (rows: Row[]) => feed("2026-10-27", rows.map((row) => ({ games: 5000, ...row })));
const before = (rows: Row[], over: Partial<ChangeFeed> = {}, championGames?: number) =>
  feed("2026-10-25", rows, over, championGames);

describe("computeOverlayChanges", () => {
  test("is the win-rate gap in points, one decimal, and the pick-rate gap, two decimals, signed", () => {
    const result = computeOverlayChanges(
      now([
        { augmentId: "A", winRate: 53.04, appearanceRate: 5.37 },
        { augmentId: "B", winRate: 49.1, appearanceRate: 4.9 },
      ]),
      before([
        { augmentId: "A", winRate: 51.8, appearanceRate: 5.1 },
        { augmentId: "B", winRate: 50.37, appearanceRate: 5 },
      ]),
      START,
    );
    expect(result).toEqual({
      patch: "26.21",
      dataDate: "2026-10-27",
      since: "2026-10-25",
      changes: { garen: { A: { wr: 1.2, pr: 0.27 }, B: { wr: -1.3, pr: -0.1 } } },
    });
  });

  test("sends every measured move, whatever its size, and never a negative zero", () => {
    const result = computeOverlayChanges(
      now([
        { augmentId: "Small", winRate: 50.49, appearanceRate: 5.001 },
        { augmentId: "Flat", winRate: 49.96, appearanceRate: 4.999 },
      ]),
      before([
        { augmentId: "Small", winRate: 50, appearanceRate: 5 },
        { augmentId: "Flat", winRate: 50, appearanceRate: 5 },
      ]),
      START,
    );
    const { Small, Flat } = result!.changes.garen;
    expect(Small).toEqual({ wr: 0.5, pr: 0 });
    expect(Object.is(Flat.wr, 0)).toBe(true);
    expect(Object.is(Flat.pr, 0)).toBe(true);
  });

  test("leaves the pick-rate move out when the row has no pick rate now", () => {
    const result = computeOverlayChanges(
      now([{ augmentId: "A", winRate: 53, appearanceRate: null as unknown as number }]),
      before([{ augmentId: "A", winRate: 50, appearanceRate: 5 }]),
      START,
    );
    expect(result?.changes.garen).toEqual({ A: { wr: 3 } });
  });

  test("needs the games floor now and, bounded from the pick rate, at the earlier release", () => {
    // 900,000 games × 1% × 0.39 = 3,510 ≥ 400; 900,000 × 0.1% × 0.39 = 351 < 400.
    expect(PAIR_GAMES_SHARE_FLOOR).toBe(0.39);
    const result = computeOverlayChanges(
      feed("2026-10-27", [
        { augmentId: "Ok", winRate: 53, appearanceRate: 1, games: 5000 },
        { augmentId: "FewNow", winRate: 53, appearanceRate: 1, games: 399 },
        { augmentId: "FewThen", winRate: 53, appearanceRate: 0.1, games: 5000 },
        { augmentId: "NoGames", winRate: 53, appearanceRate: 1 },
      ]),
      before(
        [
          { augmentId: "Ok", winRate: 50, appearanceRate: 1 },
          { augmentId: "FewNow", winRate: 50, appearanceRate: 1 },
          { augmentId: "FewThen", winRate: 50, appearanceRate: 0.1 },
          { augmentId: "NoGames", winRate: 50, appearanceRate: 1 },
        ],
        {},
        900_000,
      ),
      START,
    );
    expect(result?.changes.garen).toEqual({ Ok: { wr: 3, pr: 0 } });
  });

  test("skips pairs the earlier release did not have or could not measure", () => {
    const result = computeOverlayChanges(
      now([
        { augmentId: "New", winRate: 53, appearanceRate: 5 },
        { augmentId: "NoRate", winRate: 53, appearanceRate: 5 },
      ]),
      before([{ augmentId: "NoRate", winRate: 50, appearanceRate: null as unknown as number }]),
      START,
    );
    expect(result?.changes).toEqual({});
  });

  test("compares only the same provider and the same patch", () => {
    const rows = [{ augmentId: "A", winRate: 53, appearanceRate: 5 }];
    const older = [{ augmentId: "A", winRate: 50, appearanceRate: 5 }];
    expect(computeOverlayChanges(now(rows), before(older, { provenance: { provider: "aramgg" } }), START)).toBeNull();
    expect(computeOverlayChanges(now(rows), before(older, { patch: "26.20" }), START)).toBeNull();
    expect(computeOverlayChanges(now(rows), before(older, { patch: "26.21.1" }), START)?.changes.garen).toEqual({ A: { wr: 3, pr: 0 } });
  });

  test("never reaches across the patch's release, and needs its start date", () => {
    const rows = [{ augmentId: "A", winRate: 53, appearanceRate: 5 }];
    const older = [{ augmentId: "A", winRate: 50, appearanceRate: 5 }];
    // The earlier snapshot was taken before the patch had a day of data.
    expect(computeOverlayChanges(now(rows), before(older, { dataDate: "2026-10-15" }), START)).toBeNull();
    expect(computeOverlayChanges(now(rows), before(older), undefined)).toBeNull();
  });

  test("needs an earlier snapshot", () => {
    const rows = [{ augmentId: "A", winRate: 53, appearanceRate: 5 }];
    expect(computeOverlayChanges(now(rows), feed("2026-10-27", rows), START)).toBeNull();
    expect(computeOverlayChanges(now(rows), feed("2026-10-28", rows), START)).toBeNull();
  });
});

describe("championChanges", () => {
  const file: OverlayChanges = {
    patch: "26.21",
    dataDate: "2026-10-27",
    since: "2026-10-25",
    changes: { garen: { A: { wr: 1.2, pr: -0.1 } } },
  };

  test("gives one champion's slice with the release it is measured against", () => {
    expect(championChanges(file, { patch: "26.21", dataDate: "2026-10-27" }, "garen")).toEqual({
      since: "2026-10-25",
      byAugmentId: { A: { wr: 1.2, pr: -0.1 } },
    });
    expect(championChanges(file, { patch: "26.21", dataDate: "2026-10-27" }, "teemo")).toBeNull();
  });

  test("says nothing for a feed the file was not made from", () => {
    expect(championChanges(file, { patch: "26.21", dataDate: "2026-10-28" }, "garen")).toBeNull();
    expect(championChanges(file, { patch: "26.22", dataDate: "2026-10-27" }, "garen")).toBeNull();
    expect(championChanges(null, { patch: "26.21", dataDate: "2026-10-27" }, "garen")).toBeNull();
  });
});

describe("scripts/build-overlay-changes.ts", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  const run = (root: string) =>
    execFileSync(
      path.join(process.cwd(), "node_modules", ".bin", "jiti"),
      [path.join(process.cwd(), "scripts", "build-overlay-changes.ts")],
      { cwd: root, encoding: "utf-8" },
    );
  const project = (): { root: string; internal: string } => {
    const root = mkdtempSync(path.join(tmpdir(), "overlay-changes-"));
    roots.push(root);
    const internal = path.join(root, "data", "internal");
    mkdirSync(internal, { recursive: true });
    return { root, internal };
  };
  const rows = (rate: number) => [{ augmentId: "A", winRate: rate, appearanceRate: 5, games: 5000 }];

  test("writes the file from the feed, the newest earlier snapshot and the patch's start", () => {
    const { root, internal } = project();
    writeFileSync(path.join(internal, "champion-build-feed.json"), JSON.stringify(feed("2026-10-27", rows(53))));
    writeFileSync(
      path.join(internal, "patch-metadata.json"),
      JSON.stringify({ patches: [{ version: "26.21", publishedAt: START }] }),
    );
    for (const [day, rate] of [["2026-10-24", 40], ["2026-10-25", 51]] as const) {
      mkdirSync(path.join(internal, "stats-snapshots", day), { recursive: true });
      writeFileSync(
        path.join(internal, "stats-snapshots", day, "champion-build-feed.json.gz"),
        gzipSync(JSON.stringify(feed(day, rows(rate)))),
      );
    }
    expect(run(root)).toContain("1 changes across 1 champions since 2026-10-25");
    const written = JSON.parse(readFileSync(path.join(internal, "champion-augment-changes.json"), "utf-8"));
    expect(written.changes).toEqual({ garen: { A: { wr: 2, pr: 0 } } });
  });

  test("writes nothing, removes a stale file and still exits cleanly without snapshots or data", () => {
    const { root, internal } = project();
    writeFileSync(path.join(internal, "champion-augment-changes.json"), "{}");
    expect(run(root)).toContain("no champion-build-feed.json");
    expect(existsSync(path.join(internal, "champion-augment-changes.json"))).toBe(false);

    writeFileSync(path.join(internal, "champion-build-feed.json"), JSON.stringify(feed("2026-10-27", rows(53))));
    expect(run(root)).toContain("no snapshots");
    mkdirSync(path.join(internal, "stats-snapshots", "2026-10-25"), { recursive: true });
    writeFileSync(path.join(internal, "stats-snapshots", "2026-10-25", "champion-build-feed.json.gz"), "not gzip");
    expect(run(root)).toContain("no readable snapshot");
    expect(existsSync(path.join(internal, "champion-augment-changes.json"))).toBe(false);
  });

  test("a broken patch-metadata file is a skipped step, not a failed build", () => {
    const { root, internal } = project();
    writeFileSync(path.join(internal, "champion-build-feed.json"), JSON.stringify(feed("2026-10-27", rows(53))));
    mkdirSync(path.join(internal, "stats-snapshots", "2026-10-25"), { recursive: true });
    writeFileSync(
      path.join(internal, "stats-snapshots", "2026-10-25", "champion-build-feed.json.gz"),
      gzipSync(JSON.stringify(feed("2026-10-25", rows(51)))),
    );
    writeFileSync(path.join(internal, "patch-metadata.json"), "{oops");
    expect(run(root)).toContain("failed");
    expect(existsSync(path.join(internal, "champion-augment-changes.json"))).toBe(false);
  });
});
