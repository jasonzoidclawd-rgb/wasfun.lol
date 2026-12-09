/**
 * Keeps what Weapon of Destiny's upgrade gives each item on this patch and on
 * the patch before it (public/data/weapon-of-destiny-changes.json), so the
 * augment page can mark the rows a patch moved and show their old numbers.
 *
 * Runs in Update Data after scripts/weapon_of_destiny.py and the game
 * tooltips. A run on a new patch moves the stored patch to `previous`; a run
 * on the same patch replaces only `current`. When Riot's values are missing
 * (the constants file holds a gap) it writes nothing and exits 1, so the
 * optional lane keeps the last good file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ItemsFile } from "../src/lib/items/catalog";
import { nextWodChanges, readWodConstants, wodGainTable, type WodChanges } from "../src/lib/augments/weapon-of-destiny";

const ROOT = resolve(__dirname, "..");
const OUT = join(ROOT, "public", "data", "weapon-of-destiny-changes.json");

function main(): number {
  const wod = readWodConstants();
  if (!wod?.goldValue || !wod.patch) {
    console.error(`weapon-of-destiny-changes: no constants (${wod?.gap ?? "file missing"}); keeping the last file`);
    return 1;
  }
  const items = JSON.parse(readFileSync(join(ROOT, "public", "data", "items.json"), "utf-8")) as ItemsFile;
  const gains = wodGainTable(items, wod);
  if (!Object.keys(gains).length) {
    console.error("weapon-of-destiny-changes: no item rows; keeping the last file");
    return 1;
  }
  let existing: WodChanges | null = null;
  try {
    existing = JSON.parse(readFileSync(OUT, "utf-8"));
  } catch {
    existing = null;
  }
  const next = nextWodChanges(existing, { patch: wod.patch, gains });
  writeFileSync(OUT, JSON.stringify(next, null, 1) + "\n", "utf-8");
  const prev = next.previous;
  const moved = prev ? Object.keys(gains).filter((id) => JSON.stringify(prev.gains[id]) !== JSON.stringify(gains[id])).length : 0;
  console.log(`weapon-of-destiny-changes: ${Object.keys(gains).length} items on ${wod.patch}` + (prev ? `, ${moved} differ from ${prev.patch}` : ", no older patch yet"));
  return 0;
}

process.exit(main());
