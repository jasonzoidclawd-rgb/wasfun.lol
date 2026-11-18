import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isMayhemItemId, mayhemCatalog, mayhemCounterpart, type ItemsFile } from "@/lib/items/catalog";
import { itemKey } from "@/lib/items/build-rate";

const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf-8"));
const data = read("public/data/items.json") as ItemsFile;
const catalog = mayhemCatalog(data);
const byName = (name: string) => catalog.items.find((i) => i.name === name);

describe("Mayhem item catalog", () => {
  it("keeps base items and ARAM variants, never another mode's copy", () => {
    expect(isMayhemItemId(3031)).toBe(true);
    expect(isMayhemItemId(223031)).toBe(true);
    for (const id of [773031, 443056, 663039, 323003, 126697, 994403]) expect(isMayhemItemId(id)).toBe(false);
    expect(catalog.items.every((i) => isMayhemItemId(i.id))).toBe(true);
  });

  it("shows the base item Mayhem sells, not another mode's 22xxxx or old-style 77xxxx copy", () => {
    // Mayhem's build feed and the overlay's uploads record 3031 / 3089, never 223031 / 223089.
    const ie = byName("Infinity Edge");
    expect(ie?.id).toBe(3031);
    // the base row's price, as Riot's item data states it (not a pinned patch value)
    const raw = (read("data/internal/cdragon-item-latest.json") as { entities: { id: string; fields: { cost: number } }[] })
      .entities.find((e) => e.id === "3031")!.fields.cost;
    expect(raw).toBeGreaterThan(0);
    expect(ie?.cost).toBe(raw);
    expect(ie?.icon).toContain("3031_marksman_t3_infinityedge.png");
    expect(byName("Rabadon's Deathcap")?.id).toBe(3089);
    expect(byName("Void Immolation")?.id).toBe(223069); // no base row: Mayhem's own item
    expect(byName("Void Immolation")?.mayhemTag).toBe("exclusive");
    expect(catalog.items.some((i) => /project_jade|\/77\d{4}_/.test(i.icon))).toBe(false);
  });

  it("lists each name once and leaves Mayhem-exclusive names to their own list", () => {
    const names = catalog.items.map((i) => i.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    const exclusive = new Set(catalog.exclusive.map((i) => i.name.toLowerCase()));
    expect(names.some((n) => exclusive.has(n))).toBe(false);
  });

  it("covers every item the Mayhem build feed records", () => {
    const feed = read("data/internal/champion-build-feed.json") as {
      champions: Record<string, { items?: Record<string, { items: ({ sourceSlug: string } | string)[] }[] | undefined> }>;
    };
    const listed = new Set([...catalog.items, ...catalog.exclusive].map((i) => itemKey(i.name)));
    const missing = new Set<string>();
    for (const champ of Object.values(feed.champions))
      for (const rows of Object.values(champ.items ?? {}))
        for (const row of rows ?? [])
          for (const it of row.items) {
            const key = itemKey(typeof it === "string" ? it : it.sourceSlug);
            if (!listed.has(key)) missing.add(key);
          }
    expect([...missing]).toEqual([]);
  });

  it("points another mode's copy at the Mayhem item of the same name", () => {
    const jade = data.items.find((i) => i.id === 773031)!;
    expect(mayhemCounterpart(data, jade)?.id).toBe(3031);
    expect(mayhemCounterpart(data, data.items.find((i) => i.id === 223089)!)?.id).toBe(3089);
    expect(mayhemCounterpart(data, byName("Infinity Edge")!)).toBeNull();
  });

  it("sends the base and ARAM rows of a Mayhem-exclusive item to the exclusive page", () => {
    for (const id of [3095, 223095, 4403, 3430]) {
      const row = data.items.find((i) => i.id === id)!;
      expect(mayhemCounterpart(data, row)?.slug, String(id)).toBeTruthy();
    }
    expect(mayhemCounterpart(data, data.items.find((i) => i.id === 3095)!)?.slug).toBe("stormrazor");
  });
});
