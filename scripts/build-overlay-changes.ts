/**
 * Writes data/internal/champion-augment-changes.json: how each champion's own
 * win rate with each augment moved since the previous provider release, which
 * /api/overlay/champion-rates sends to the overlay for its change arrow (rules
 * in src/lib/api/overlay-changes.ts).
 *
 * Runs before `next build` (package.json "prebuild"): the snapshots are 45 MB
 * each, too heavy to read on a request, so the small answer is made once per
 * deploy from the committed feed and snapshots. It never fails the build:
 * without the file the overlay simply draws no arrows. The file is ignored by
 * git; it is derived and rebuilt on every deploy.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { computeOverlayChanges, type ChangeFeed } from "../src/lib/api/overlay-changes";
import { previousSnapshotDays } from "../src/lib/stats/snapshot-days";

const DATA = path.join(process.cwd(), "data", "internal");
const OUT = path.join(DATA, "champion-augment-changes.json");

const log = (message: string) => console.log(`overlay changes: ${message}`);

function readSnapshot(day: string): ChangeFeed | null {
  const file = path.join(DATA, "stats-snapshots", day, "champion-build-feed.json.gz");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(gunzipSync(readFileSync(file)).toString("utf-8")) as ChangeFeed;
  } catch {
    return null;
  }
}

function build(): void {
  rmSync(OUT, { force: true });
  const feedFile = path.join(DATA, "champion-build-feed.json");
  if (!existsSync(feedFile)) return log("no champion-build-feed.json, nothing written");
  const current = JSON.parse(readFileSync(feedFile, "utf-8")) as ChangeFeed;
  if (!current.dataDate) return log("the feed has no data date, nothing written");
  const snapshots = path.join(DATA, "stats-snapshots");
  if (!existsSync(snapshots)) return log("no snapshots, nothing written");

  // The newest earlier snapshot we can read, as the site's own change columns pick it.
  let previous: ChangeFeed | null = null;
  for (const day of previousSnapshotDays(readdirSync(snapshots), current.dataDate)) {
    previous = readSnapshot(day);
    if (previous) break;
  }
  if (!previous) return log(`no readable snapshot within a week of ${current.dataDate}, nothing written`);

  const patches = JSON.parse(readFileSync(path.join(DATA, "patch-metadata.json"), "utf-8")) as {
    patches?: { version: string; publishedAt?: string }[];
  };
  const start = patches.patches?.find((patch) => patch.version === current.patch)?.publishedAt;
  const changes = computeOverlayChanges(current, previous, start);
  if (!changes) return log(`${previous.dataDate} is not comparable with ${current.dataDate}, nothing written`);

  writeFileSync(OUT, JSON.stringify(changes));
  const rows = Object.values(changes.changes).reduce((sum, row) => sum + Object.keys(row).length, 0);
  log(`${rows} changes across ${Object.keys(changes.changes).length} champions since ${changes.since}`);
}

try {
  build();
} catch (error) {
  rmSync(OUT, { force: true });
  log(`failed (${error instanceof Error ? error.message : String(error)}), nothing written`);
}
