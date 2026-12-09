import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  METRIC_FIELD_KEYS,
  describeMetricLabel,
  diffRanks,
  diffTags,
  diffText,
  formatNumber,
  parseMetricValue,
} from "@/lib/patch-notes/metric-format";
import {
  buildPatchEntityIndex,
  lookupPatchEntity,
  patchEntityName,
} from "@/lib/patch-notes/entity-index";
import { pbePatchVersion } from "@/lib/patch-notes/pbe";
import { routing } from "@/i18n/routing";

const locales = routing.locales;

describe("patch metric labels", () => {
  test("CDragon field paths resolve to named fields and ability slots", () => {
    expect(describeMetricLabel("abilities.W.cooldown_coefficients")).toEqual({
      field: "cooldown",
      ability: "W",
      raw: "abilities.W.cooldown_coefficients",
    });
    expect(describeMetricLabel("abilities.R.effect_amounts.Effect2Amount").field).toBe("effect");
    expect(describeMetricLabel("abilities.Q.coefficients.coefficient1").field).toBe("ratio");
    expect(describeMetricLabel("base_stats.attackDamagePerLevel")).toMatchObject({ field: "attackDamagePerLevel", ability: null });
    expect(describeMetricLabel("base_stats.movespeed").field).toBe("moveSpeed");
    expect(describeMetricLabel("tooltip").field).toBe("tooltip");
    expect(describeMetricLabel("mystery.path")).toEqual({ field: null, ability: null, raw: "mystery.path" });
    // an augment's spell number reads as Riot's own value name
    expect(describeMetricLabel("values.UpgradeArmorPenFlat")).toEqual({ field: null, ability: null, raw: "UpgradeArmorPenFlat" });
    expect(describeMetricLabel("formulas.Calc_Damage.0.EndValue").raw).toBe("Calc_Damage.0.EndValue");
  });

  test("every field label exists in every locale", () => {
    for (const locale of locales) {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8"));
      for (const key of METRIC_FIELD_KEYS) {
        expect(messages.patchNotes.fields[key], `${locale} fields.${key}`).toEqual(expect.any(String));
      }
    }
  });
});

describe("patch metric values", () => {
  test("Python-style list strings parse as numbers or tags", () => {
    expect(parseMetricValue("[24.0, 22.0, 14.0]")).toEqual({ type: "numbers", values: [24, 22, 14] });
    expect(parseMetricValue("['SpellBlock', 'HealthRegen']")).toEqual({ type: "tags", values: ["SpellBlock", "HealthRegen"] });
    expect(parseMetricValue("3.0")).toEqual({ type: "number", value: 3 });
    expect(parseMetricValue("<b>Deal</b> @Damage@ magic damage")).toEqual({ type: "text", value: "Deal # magic damage" });
    expect(parseMetricValue("")).toEqual({ type: "empty" });
  });

  test("numbers print the way Riot writes them", () => {
    expect(formatNumber(3, "en")).toBe("3");
    expect(formatNumber(3.5, "en")).toBe("3.5");
    expect(formatNumber(0.1 + 0.2, "en")).toBe("0.3");
    expect(formatNumber(0.35, "de")).toBe("0,35");
    expect(formatNumber(1250, "de")).toBe("1250");
  });

  test("rank arrays mark only the ranks that changed and collapse flat values", () => {
    expect(diffRanks([24, 22, 20, 18, 16, 14], [24, 22, 20, 18, 16, 16], "en")).toEqual({
      before: ["24", "22", "20", "18", "16", "14"],
      after: ["24", "22", "20", "18", "16", "16"],
      changed: [false, false, false, false, false, true],
    });
    expect(diffRanks([8, 8, 8], [7, 7, 7], "en")).toEqual({ before: ["8"], after: ["7"], changed: [true] });
    expect(diffRanks([1, 2], [1, 2, 3], "en")).toBeNull();
    // Each side collapses on its own (26.23 K'Sante W cost, Syndra E cooldown).
    expect(diffRanks([45, 50, 55, 60, 65], [45, 45, 45, 45, 45], "en")).toEqual({
      before: ["45", "50", "55", "60", "65"],
      after: ["45"],
      changed: [true],
    });
    expect(diffRanks([15, 15, 15, 15, 15], [17, 16.5, 16, 15.5, 15], "en")).toEqual({
      before: ["15"],
      after: ["17", "16.5", "16", "15.5", "15"],
      changed: [true, true, true, true, false],
    });
    expect(diffRanks([0.3, 0.4], [0.3, 0.45], "fr")).toEqual({ before: ["0,3", "0,4"], after: ["0,3", "0,45"], changed: [false, true] });
  });

  test("tags report what was added and removed", () => {
    expect(diffTags(["SpellBlock", "HealthRegen", "SpellDamage"], ["Health", "SpellBlock", "HealthRegen"])).toEqual({
      added: ["Health"],
      removed: ["SpellDamage"],
    });
  });

  test("text diffs are a word-level redline that reassembles both sides", () => {
    const before = "On-Hit consume Mana to deal magic damage";
    const after = "On-Hit deal magic damage";
    const parts = diffText(before, after);
    expect(parts.filter((p) => p.op !== "added").map((p) => p.text).join("")).toBe(before);
    expect(parts.filter((p) => p.op !== "removed").map((p) => p.text).join("")).toBe(after);
    expect(parts.find((p) => p.op === "removed")?.text).toContain("consume Mana to");
    expect(diffText("same", "same")).toEqual([{ text: "same", op: "same" }]);
  });

  test("a rewrite with little shared text shows old and new whole, not a word salad", () => {
    expect(diffText("a savory blend of Avarosan herbs", "now sugar crystals with a dazzling coat")).toEqual([
      { text: "a savory blend of Avarosan herbs", op: "removed" },
      { text: "now sugar crystals with a dazzling coat", op: "added" },
    ]);
  });

  test("CJK text diffs per character", () => {
    const parts = diffText("造成魔法傷害", "造成物理傷害");
    expect(parts).toEqual([
      { text: "造成", op: "same" },
      { text: "魔法", op: "removed" },
      { text: "物理", op: "added" },
      { text: "傷害", op: "same" },
    ]);
  });
});

describe("patch entity index", () => {
  const index = buildPatchEntityIndex({
    champions: [{ slug: "ashe", name: "Ashe", name_zh_TW: "艾希", icon: "ashe.png" }],
    items: [{ id: 773102, name: "Banshee's Veil", name_zh_TW: "女妖面紗", icon: "veil.png" }],
    augments: [{ slug: "juiced", name: "Juiced", name_zh_TW: "強化攻擊", rarity: "silver", icon: "j.png" }],
  });

  test("rows resolve to catalog art by slug, item id or item name", () => {
    expect(lookupPatchEntity(index, { type: "champion", slug: "ashe" })?.icon).toBe("ashe.png");
    expect(lookupPatchEntity(index, { type: "item", href: "/items/773102" })?.icon).toBe("veil.png");
    expect(lookupPatchEntity(index, { type: "item", name: "Banshee's Veil" })?.icon).toBe("veil.png");
    expect(lookupPatchEntity(index, { type: "augment", slug: "juiced" })?.rarity).toBe("silver");
    expect(lookupPatchEntity(index, { type: "champion", slug: "nobody" })).toBeNull();
  });

  test("names come from the catalog, never the English copy CDragon puts in every locale slot", () => {
    const ashe = lookupPatchEntity(index, { type: "champion", slug: "ashe" });
    const rowNames = { "zh-tw": "Ashe", "ko-kr": "Ashe" };
    expect(patchEntityName(ashe, rowNames, "Ashe", "zh-TW")).toBe("艾希");
    expect(patchEntityName(ashe, rowNames, "Ashe", "ko")).toBe("Ashe");
    expect(patchEntityName(null, { "ja-jp": "パワーアップ" }, "Juiced", "ja")).toBe("パワーアップ");
    expect(patchEntityName(null, undefined, "Juiced", "ja")).toBe("Juiced");
  });
});

describe("PBE patch version", () => {
  test("client 16.x on PBE is patch 26.x", () => {
    expect(pbePatchVersion("pbe-cycle-16.21.8268295+branch.main.content.beta")).toBe("26.21");
    expect(pbePatchVersion("16.3.123")).toBe("26.3");
    expect(pbePatchVersion("pbe-cycle-unknown")).toBeNull();
    expect(pbePatchVersion(undefined)).toBeNull();
  });
});
