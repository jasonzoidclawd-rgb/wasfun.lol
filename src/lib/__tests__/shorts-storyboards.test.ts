import { describe, expect, it } from "vitest";
import {
  LOCALES,
  buildPatchDayStoryboard,
  buildPbePreviewStoryboard,
  formatMetricChange,
  type PatchLabels,
  type PatchNoteLike,
  type PbePreviewLike,
  type Scene,
  type Storyboard,
} from "../../../scripts/shorts/storyboards";

const FIELDS: Record<string, string> = {
  health: "Health",
  attackDamagePerLevel: "Attack damage per level",
  cooldown: "Cooldown",
  cost: "Cost",
  tooltip: "Effect text",
  description: "Description",
  name: "Name",
};
const LABELS: PatchLabels = {
  fields: FIELDS,
  sections: { champions: "Champion balance", augments: "Augment changes", new_items: "Item changes" },
  kinds: { changed: "Changed", added: "New", removed: "Removed" },
};

const pbeEvent = (
  id: string,
  change_kind: string,
  name: string,
  extra: Partial<PbePreviewLike["events"][number]> = {},
): PbePreviewLike["events"][number] => ({
  entity_type: "augment",
  canonical_id: id,
  slug: name.toLowerCase().replace(/\s+/g, "-"),
  names: { en: name },
  change_kind,
  fields_changed: [],
  before: {},
  after: {},
  ...extra,
});

const PBE_FULL: PbePreviewLike = {
  events: [
    pbeEvent("A1", "added", "Fresh One", { after: { rarity: "gold" } }),
    pbeEvent("A2", "removed", "High Roller", {
      names: { en: "High Roller", "zh-TW": "土豪賭客" },
      before: { rarity: "prismatic" },
    }),
    pbeEvent("A3", "text", "Jeweled Gauntlet", { fields_changed: ["tooltip"] }),
    { ...pbeEvent("C1", "numeric", "Varus"), entity_type: "champion" },
  ],
};

function textOf(sb: Storyboard): string {
  return JSON.stringify(sb.scenes);
}

function types(sb: Storyboard): string[] {
  return sb.scenes.map((scene) => scene.type);
}

function lists(sb: Storyboard): Extract<Scene, { type: "list" }>[] {
  return sb.scenes.filter((scene): scene is Extract<Scene, { type: "list" }> => scene.type === "list");
}

describe("formatMetricChange", () => {
  it("rounds float noise and labels a scalar change", () => {
    expect(formatMetricChange("base_stats.attackDamagePerLevel", "2.5", "2.9000000953674316", FIELDS)).toEqual({
      sub: "Attack damage per level",
      value: "2.5 → 2.9",
    });
  });

  it("shows the first and last rank of a list, prefixed with the ability slot", () => {
    expect(
      formatMetricChange(
        "abilities.W.cooldown_coefficients",
        "[24.0, 22.0, 20.0, 18.0, 16.0, 14.0]",
        "[24.0, 22.0, 20.0, 18.0, 16.0, 16.0]",
        FIELDS,
      ),
    ).toEqual({ sub: "W · Cooldown", value: "24–14 → 24–16" });
  });

  it("collapses a flat list to one value", () => {
    expect(
      formatMetricChange(
        "abilities.Q.cost_coefficients",
        "[46.0, 42.0, 38.0, 34.0, 30.0, 26.0]",
        "[30.0, 30.0, 30.0, 30.0, 30.0, 30.0]",
        FIELDS,
      ),
    ).toEqual({ sub: "Q · Cost", value: "46–26 → 30" });
  });

  it("drops a list whose ranks jump by more than 4x (a data glitch, not a balance change)", () => {
    expect(
      formatMetricChange(
        "abilities.R.cooldown_coefficients",
        "[140.0, 120.0, 100.0, 90.0, 80.0, 8.0]",
        "[120.0, 110.0, 100.0, 100.0, 100.0, 100.0]",
        FIELDS,
      ),
    ).toBeNull();
  });

  it("drops text fields, unnamed fields and unchanged values", () => {
    expect(formatMetricChange("tooltip", "a", "b", FIELDS)).toBeNull();
    expect(formatMetricChange("base_stats.mystery", "1", "2", FIELDS)).toBeNull();
    expect(formatMetricChange("base_stats.health", "630.0", "630.0", FIELDS)).toBeNull();
  });
});

describe("buildPbePreviewStoryboard", () => {
  it("leads with new augments, then missing, then reworded, with no counts", () => {
    const sb = buildPbePreviewStoryboard(PBE_FULL, "en")!;
    expect(types(sb)).toEqual(["title", "list", "list", "list", "site", "end"]);
    expect(sb.scenes[0]).toMatchObject({ lines: ["New Mayhem", "augments are", "in the files"] });
    expect(lists(sb).map((scene) => scene.items[0].tagKind)).toEqual(["new", "gone", "changed"]);
    expect(textOf(sb)).not.toMatch(/\b\d+\s+(new|augments|removed)/i);
  });

  it("shows the rarest new augments first, then by name, when there are more than fit", () => {
    const added = [
      pbeEvent("S", "added", "Alpha", { after: { rarity: "silver" } }),
      pbeEvent("G", "added", "Fresh One", { after: { rarity: "gold" } }),
      pbeEvent("P2", "added", "Zed Thing", { after: { rarity: "prismatic" } }),
      pbeEvent("P1", "added", "Big Shot", { after: { rarity: "prismatic" } }),
      pbeEvent("N", "added", "Unrated"),
    ];
    const sb = buildPbePreviewStoryboard({ events: added }, "en")!;
    expect(lists(sb)[0].items.map((row) => row.name)).toEqual(["Big Shot", "Zed Thing", "Fresh One", "Alpha"]);
  });

  it("falls back to the missing hook, then the reworded hook", () => {
    const missing = buildPbePreviewStoryboard({ events: PBE_FULL.events.slice(1) }, "en")!;
    expect(missing.scenes[0]).toMatchObject({ lines: ["These Mayhem", "augments are", "gone from PBE"] });
    const reworded = buildPbePreviewStoryboard({ events: PBE_FULL.events.slice(2, 3) }, "en")!;
    expect(reworded.scenes[0]).toMatchObject({ lines: ["Mayhem augments", "changing next", "patch"] });
  });

  it("returns null when the preview holds no augment event", () => {
    expect(buildPbePreviewStoryboard({ events: [PBE_FULL.events[3]] }, "en")).toBeNull();
  });

  it("caps a list at four rows and uses the locale's name", () => {
    const many = ["a", "b", "c", "d", "e", "f"].map((n) => pbeEvent(`R${n}`, "removed", `Gone ${n}`));
    const sb = buildPbePreviewStoryboard({ events: [...many, PBE_FULL.events[1]] }, "zh-TW")!;
    const rows = lists(sb)[0].items;
    expect(rows).toHaveLength(4);
    const withName = buildPbePreviewStoryboard({ events: [PBE_FULL.events[1]] }, "zh-TW")!;
    expect(lists(withName)[0].items[0].name).toBe("土豪賭客");
  });

  it("hides the PBE count strip on the site scene", () => {
    const site = buildPbePreviewStoryboard(PBE_FULL, "ja")!.scenes.find((scene) => scene.type === "site");
    expect(site).toMatchObject({ path: "/ja/patch-notes", hide: ["#pbe .bc-stats"] });
  });
});

describe("every locale", () => {
  it("builds the same scene sequence and ends on the Riot disclaimer and the site", () => {
    const pbe = LOCALES.map((locale) => buildPbePreviewStoryboard(PBE_FULL, locale)!);
    expect(new Set(pbe.map((sb) => types(sb).join(","))).size).toBe(1);
    for (const sb of pbe) {
      const end = sb.scenes[sb.scenes.length - 1];
      expect(end).toMatchObject({ type: "end", cta: "wasfun.lol" });
      expect(JSON.stringify(end)).toContain("Riot Games");
    }
  });

  it("never shows win rates, pick rates or tier letters in a clip (owner decision 2026-10-10)", () => {
    const patch = patchFixture();
    const all = LOCALES.flatMap((locale) => [
      buildPbePreviewStoryboard(PBE_FULL, locale)!,
      buildPatchDayStoryboard({ patch, catalogs: CATALOGS, labels: LABELS, locale })!,
    ]);
    for (const sb of all) {
      expect(textOf(sb)).not.toMatch(/win ?rate|pick ?rate|tier|勝率|胜率|选取率|選取率|勝利率|ピック率|승률|픽률/i);
    }
  });
});

const CATALOGS = {
  champions: [
    { slug: "ashe", name: "Ashe", name_zh_TW: "艾希" },
    { slug: "cassiopeia", name: "Cassiopeia", name_zh_TW: "卡莎碧雅" },
    { slug: "vayne", name: "Vayne" },
    { slug: "mordekaiser", name: "Mordekaiser" },
    { slug: "lucian", name: "Lucian" },
    { slug: "swain", name: "Swain" },
    { slug: "ksante", name: "K'Sante" },
  ],
  augments: [{ slug: "juiced", name: "Juiced", name_zh_TW: "強化攻擊" }],
  items: [],
};

function change(
  slug: string,
  name: string,
  type: "champion" | "augment" | "item",
  metrics: { label: string; before: string; after: string }[],
  known = true,
): PatchNoteLike["sections"][number]["changes"][number] {
  return {
    kind: "changed",
    subject: { en: name },
    targets: [{ type, slug, name, known, names: {} }],
    metrics,
  };
}

function patchFixture(): PatchNoteLike {
  return {
    version: "26.20",
    sections: [
      {
        id: "champions",
        changes: [
          change("ashe", "Ashe", "champion", [{ label: "base_stats.attackDamagePerLevel", before: "3.5", after: "3.0" }]),
          change("cassiopeia", "Cassiopeia", "champion", [
            { label: "abilities.W.cooldown_coefficients", before: "[24.0, 22.0, 20.0, 18.0, 16.0, 14.0]", after: "[24.0, 22.0, 20.0, 18.0, 16.0, 16.0]" },
            { label: "base_stats.health", before: "630.0", after: "610.0" },
          ]),
          change("mordekaiser", "Mordekaiser", "champion", [
            { label: "abilities.R.cooldown_coefficients", before: "[140.0, 120.0, 100.0, 90.0, 80.0, 8.0]", after: "[120.0, 110.0, 100.0, 100.0, 100.0, 100.0]" },
          ]),
          change("lucian", "Lucian", "champion", [{ label: "base_stats.attackDamagePerLevel", before: "2.5", after: "2.9000000953674316" }]),
          change("swain", "Swain", "champion", [{ label: "base_stats.health", before: "600", after: "590" }]),
          change("ksante", "K'Sante", "champion", [{ label: "base_stats.health", before: "700", after: "690" }]),
        ],
      },
      {
        id: "augments",
        changes: [
          change("juiced", "Juiced", "augment", [{ label: "tooltip", before: "old text", after: "new text" }]),
          change("sonic-boom", "Sonic Boom", "augment", [{ label: "name", before: "x", after: "Sonic Boom" }]),
        ],
      },
      {
        id: "new_items",
        changes: [
          change("warmogs-armor", "Warmog's Armor", "item", [
            { label: "description", before: "920 Health 10 Health Regen per 5 seconds Passive", after: "920 Health 30 Health Regen per 5 seconds Passive" },
          ]),
          change("top-lane-quest", "Top Lane Quest", "item", [
            { label: "description", before: "Rewards 10 Health", after: "Rewards 20 Health" },
          ], false),
        ],
      },
    ],
  };
}

describe("buildPatchDayStoryboard", () => {
  const build = (locale: (typeof LOCALES)[number], patch = patchFixture()) =>
    buildPatchDayStoryboard({ patch, catalogs: CATALOGS, labels: LABELS, locale })!;

  it("puts the version in the hook and builds champion, augment and item lists", () => {
    const sb = build("en");
    expect(types(sb)).toEqual(["title", "list", "list", "list", "site", "end"]);
    expect(JSON.stringify(sb.scenes[0])).toContain("26.20");
    expect(lists(sb).map((scene) => scene.title)).toEqual(["Champion balance", "Augment changes", "Item changes"]);
  });

  it("lists the champions with the most clean changes first, capped at four, glitches dropped", () => {
    const champions = lists(build("en"))[0].items;
    expect(champions).toHaveLength(4);
    expect(champions[0].name).toBe("Cassiopeia");
    expect(champions.map((row) => row.name)).not.toContain("Mordekaiser");
    expect(champions.find((row) => row.name === "Lucian")).toMatchObject({ value: "2.5 → 2.9" });
  });

  it("uses catalog names for the locale and falls back to English", () => {
    const champions = lists(build("zh-TW"))[0].items.map((row) => row.name);
    expect(champions).toContain("卡莎碧雅");
    expect(champions).toContain("Lucian");
    expect(lists(build("zh-TW"))[1].items[0].name).toBe("強化攻擊");
  });

  it("skips augments whose only change is the name key and items the site does not know", () => {
    const sb = build("en");
    expect(lists(sb)[1].items.map((row) => row.name)).toEqual(["Juiced"]);
    expect(lists(sb)[2].items.map((row) => row.name)).toEqual(["Warmog's Armor"]);
    expect(lists(sb)[2].items[0]).toMatchObject({ value: "10 → 30", sub: "Health Regen" });
  });

  it("lists an item once when the patch changes it in two game modes", () => {
    const patch = patchFixture();
    const items = patch.sections.find((section) => section.id === "new_items")!;
    items.changes.push(
      change("warmogs-armor", "Warmog's Armor", "item", [
        { label: "description", before: "60 Health 10 Health Regen", after: "60 Health 30 Health Regen" },
      ]),
    );
    expect(lists(build("en", patch))[2].items.map((row) => row.name)).toEqual(["Warmog's Armor"]);
  });

  it("drops the item detail line outside English, where descriptions are English only", () => {
    expect(lists(build("ja"))[2].items[0].sub).toBeUndefined();
  });

  it("returns null when nothing usable changed", () => {
    const empty: PatchNoteLike = { version: "26.99", sections: [] };
    expect(buildPatchDayStoryboard({ patch: empty, catalogs: CATALOGS, labels: LABELS, locale: "en" })).toBeNull();
  });
});
