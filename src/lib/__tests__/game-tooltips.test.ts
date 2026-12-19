import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { inlineIconUrl, itemStatLines, parseTooltip, statIconUrl } from "@/lib/game-tooltips/markup";
import type { ItemTooltip, TooltipEntry, TooltipValue } from "@/lib/game-tooltips/data";
import { mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import locales from "@/i18n/locales.json";

type TooltipFile = {
  augments: Record<string, TooltipEntry>;
  spells: Record<string, Record<string, TooltipEntry>>;
  items: Record<string, ItemTooltip>;
};
const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf-8"));
const tooltips = (code: string) => read(`public/data/game-tooltips/${code}.json`) as TooltipFile;
const slot = (parts: (string | TooltipValue)[] | undefined, name: string) =>
  (parts ?? []).find((p): p is TooltipValue => typeof p !== "string" && p.n === name);

describe("tooltip markup", () => {
  it("maps tags, icons and values to nodes and never passes HTML through", () => {
    const nodes = parseTooltip(["<passive>Lifeline</passive> %i:cooldown% (", { b: [60], n: "Cooldown" }, "s)<br><img src=x>"]);
    expect(nodes[0]).toMatchObject({ kind: "tag", tag: "passive", children: [{ kind: "text", text: "Lifeline" }] });
    expect(nodes).toContainEqual({ kind: "icon", name: "cooldown" });
    expect(nodes).toContainEqual({ kind: "value", value: { b: [60], n: "Cooldown" } });
    expect(nodes).toContainEqual({ kind: "br" });
    expect(JSON.stringify(nodes)).not.toContain("src=x>");
  });

  it("points icons at Riot's texticons", () => {
    expect(inlineIconUrl("scaleHealth")).toMatch(/statsicon\/scalehealth\.png$/);
    expect(inlineIconUrl("activeEffect")).toMatch(/gameplay\/activeeffect\.png$/);
    expect(inlineIconUrl("noSuchIcon")).toBeNull();
    expect(statIconUrl("bonus_ad")).toMatch(/statsicon\/scalead\.png$/);
  });

  it("serves the icons from our own origin, never hotlinked from CommunityDragon", () => {
    expect(inlineIconUrl("scaleHealth")).toMatch(/^\/assets\/cd\/latest\//);
    expect(statIconUrl("bonus_ad")).toMatch(/^\/assets\/cd\/latest\//);
  });
});

describe("generated tooltips (public/data/game-tooltips)", () => {
  it("has a file for every language", () => {
    for (const { code } of locales.locales) expect(Object.keys(tooltips(code).augments).length, code).toBeGreaterThan(200);
  });

  it("has a label in every language for every stat a ratio reads", () => {
    // 26.23: "bonus_ap" (Bel'Veth W) and "bonus_crit_damage" (Clown College) were printed as raw keys.
    const stats = new Set<string>();
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      const row = node as Record<string, unknown>;
      if (typeof row.s === "string" && typeof row.u === "string" && !/^(stacks|elapsed)/.test(row.s))
        stats.add(row.s.replace(/^target_/, ""));
      Object.values(row).forEach(walk);
    };
    walk(tooltips("en"));
    expect(stats.size).toBeGreaterThan(20);
    for (const { code } of locales.locales) {
      const labels = read(`messages/${code}.json`).gameTooltip.stat as Record<string, string>;
      expect([...stats].filter((stat) => !labels[stat]), code).toEqual([]);
    }
  });

  it("fills items with numbers that match Riot's data in every language", () => {
    // Which number wins (Kiwi 60 s over Rift 90 s) is pinned on a frozen fixture in
    // scripts/test_game_tooltips.py. Here only patch-independent facts: a value that
    // Riot rebalances must never block a data publish (Update Data, 2026-11-17).
    const steraks = tooltips("en").items["3053"];
    const cooldown = slot(steraks.text, "Cooldown")?.b;
    expect(cooldown?.length).toBe(1);
    expect(cooldown![0]).toBeGreaterThan(0);
    // Stat lines read the same number Riot's own item text states.
    const raw = (read("data/internal/cdragon-item-latest.json") as { entities: { id: string; fields: { description: string } }[] })
      .entities.find((e) => e.id === "3053")!.fields.description;
    const health = Number(/<attention>\s*(\d+)<\/attention>\s*Health/.exec(raw)?.[1]);
    expect(health).toBeGreaterThan(0);
    expect(slot(steraks.stats, "FlatHPPoolMod")?.b).toEqual([health]);
    for (const { code } of locales.locales) {
      expect(slot(tooltips(code).items["3053"].text, "Cooldown")?.b, code).toEqual(cooldown);
    }
  });

  it("covers every item the Mayhem shop lists", () => {
    const { items } = mayhemCatalog(read("public/data/items.json") as ItemsFile);
    const file = tooltips("en").items;
    const missing = items.filter((i) => i.id != null && !file[String(i.id)]).map((i) => i.id);
    expect(missing.length, String(missing)).toBeLessThanOrEqual(items.length * 0.05);
  });
});

describe("itemStatLines", () => {
  // Sword of the Divine (3131) as the Nov 18, 2026 file has it: its one-line
  // description ends "18 Lethality Active - Divine Blessing…", which the
  // calculator read as no lethality at all.
  const swordOfTheDivine: ItemTooltip["stats"] = [
    "<attention>%i:scaleAD% ", { b: [30], n: "FlatPhysicalDamageMod" }, "</attention> Attack Damage<br><attention>%i:scaleAS% ",
    { b: [25], n: "PercentAttackSpeedMod" }, "%</attention> Attack Speed<br><attention>%i:scaleAPen% ",
    { b: [18], n: "PhysicalLethality" }, "</attention> Lethality",
  ];

  it("reads one stat line per <br>, numbers from the data", () => {
    expect(itemStatLines(swordOfTheDivine!)).toEqual(["30 Attack Damage", "25% Attack Speed", "18 Lethality"]);
  });

  it("returns null when a number is not one flat value", () => {
    expect(itemStatLines(["<attention>", { b: [10, 20], n: "X" }, "</attention> Armor"])).toBeNull();
    expect(itemStatLines(["<attention>", { n: "X", gap: "unknown" }, "</attention> Armor"])).toBeNull();
  });
});
