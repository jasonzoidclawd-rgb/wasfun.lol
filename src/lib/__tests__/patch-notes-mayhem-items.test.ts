import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import type { PatchNotesData } from "@/lib/types";

// The patch-notes lists come from scripts/mayhem_item_shop.py, the Python twin of
// mayhemCatalog. Jason (Dec 9): the 27.1 PBE preview showed jungle quests, wards
// and three Redemptions; the 26.24 card printed the Arena copy of Iceborn
// Gauntlet (45 Armor) instead of the base row (50).
const ROOT = process.cwd();
const read = (file: string) => JSON.parse(readFileSync(path.join(ROOT, file), "utf-8"));
const items = read("public/data/items.json") as ItemsFile;
const catalog = mayhemCatalog(items);
const shopIds = new Set(catalog.items.map((i) => i.id));
const exclusive = new Set(catalog.exclusive.map((i) => i.name.toLowerCase()));
const sold = (id: number | null, name: string) => exclusive.has(name.toLowerCase()) || (id != null && shopIds.has(id));

describe("patch notes list only the items the Mayhem shop sells", () => {
  it("the Python twin picks the same shop rows as mayhemCatalog", () => {
    const python = execFileSync(
      "python3",
      [
        "-c",
        "import json,sys; sys.path.insert(0,'scripts'); from mayhem_item_shop import mayhem_item_shop; " +
          "s=mayhem_item_shop(json.load(open('public/data/items.json'))); " +
          "print(json.dumps({'ids': sorted(s.ids), 'exclusive': sorted(s.exclusive_names)}))",
      ],
      { cwd: ROOT, encoding: "utf-8" },
    );
    const twin = JSON.parse(python) as { ids: number[]; exclusive: string[] };
    expect(twin.ids).toEqual([...shopIds].map(Number).sort((a, b) => a - b));
    expect(twin.exclusive).toEqual([...exclusive].sort());
  });

  it("every item row on every patch card is a Mayhem shop row", () => {
    const notes = read("public/data/patch-notes.json") as PatchNotesData;
    const rows = notes.patches.flatMap((patch) =>
      patch.sections.flatMap((section) => section.changes.filter((c) => c.targets?.[0]?.type === "item")),
    );
    const outside = rows
      .map((c) => {
        const id = c.targets[0].href?.match(/\/items\/(\d+)$/)?.[1];
        return { id: id ? Number(id) : null, name: c.subject.en ?? "" };
      })
      .filter((row) => !sold(row.id, row.name));
    expect(outside).toEqual([]);
  });

  it("every item row in the PBE preview is a Mayhem shop row, once per item", () => {
    const preview = read("public/data/pbe-preview.json") as {
      events: { entity_type: string; canonical_id: string; names: Record<string, string> }[];
    };
    const rows = preview.events.filter((e) => e.entity_type === "item");
    expect(rows.filter((e) => !sold(Number(e.canonical_id), e.names.en ?? ""))).toEqual([]);
    const names = rows.map((e) => (e.names.en ?? "").toLowerCase());
    expect(names.length).toBe(new Set(names).size);
  });
});
