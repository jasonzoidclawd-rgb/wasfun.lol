import { describe, expect, it } from "vitest";
import { contextOps, diffWords } from "../../../scripts/shorts/facts";
import {
  assessReword,
  buildRewordStoryboard,
  rankRewords,
  type RewordEventLike,
  type RewordCatalogs,
  type RewordLabels,
} from "../../../scripts/shorts/reword";
import { LOCALES } from "../../../scripts/shorts/storyboards";

const JEWELED: RewordEventLike = {
  entity_type: "augment",
  canonical_id: "ARAM_JeweledGauntlet",
  slug: "jeweled-gauntlet",
  names: { en: "Jeweled Gauntlet", "zh-TW": "寶石護手" },
  change_kind: "text",
  fields_changed: ["tooltip"],
  before: {
    tooltip:
      "Your Abilities can <crit>Critically Strike</crit> for @CritDamage*100@% total damage.<br><br>Gain <crit>%i:scaleCrit% @CritGranted@ Crit Chance</crit>.<br><br>Bonus Damage: @f2@",
  },
  after: {
    tooltip:
      "Your Abilities can <crit>Critically Strike</crit> for @CritDamageTooltip@% increased damage.<br><br>Gain <crit>%i:scaleCrit% @CritGranted@ Crit Chance</crit>.<br><br>Damage Dealt to Champions: @f2@",
  },
};

const WHITESPACE_ONLY: RewordEventLike = {
  ...JEWELED,
  canonical_id: "ARAM_Upgrade_Immolate",
  slug: "upgrade-immolate",
  names: { en: "Upgrade Immolate" },
  before: { tooltip: "Grant <gold>@GoldPerTick@ Gold</gold> per target.  Gain <gold>250 Gold</gold>." },
  after: { tooltip: "Grant <gold>@GoldPerTick@ Gold</gold> per target. Gain <gold>250 Gold</gold>." },
};

const FLAVOR_ONLY: RewordEventLike = {
  entity_type: "item",
  canonical_id: "220013",
  slug: "poro-snax",
  names: { en: "Poro-Snax" },
  change_kind: "text",
  fields_changed: ["description"],
  before: { description: "<mainText><active>Active - Consume:</active> Serves a scoop to a Poro.<br><br><flavorText>Savory blend of herbs.</flavorText></mainText>" },
  after: { description: "<mainText><active>Active - Consume:</active> Serves a scoop to a Poro.<br><br><flavorText>Dazzling sugar confection.</flavorText></mainText>" },
};

const CATALOGS: RewordCatalogs = {
  augments: [{ slug: "jeweled-gauntlet", name: "Jeweled Gauntlet", rarity: "prismatic", augmentId: "JeweledGauntlet", icon: "https://example.test/jg.png" }],
  items: [{ id: 220013, name: "Poro-Snax", icon: "https://example.test/poro.png" }],
};

const LABELS: RewordLabels = {
  rarity: { silver: "Silver", gold: "Gold", prismatic: "Prismatic" },
  augment: "Augment",
  item: "Item",
};

describe("contextOps", () => {
  it("keeps a few words around each change and elides the rest", () => {
    const before = "one two three four five six seven eight nine ten eleven twelve cat thirteen";
    const after = "one two three four five six seven eight nine ten eleven twelve dog thirteen";
    const ops = contextOps(diffWords(before, after), 3);
    expect(ops).toEqual([
      { type: "same", text: "…" },
      { type: "same", text: "ten eleven twelve" },
      { type: "del", text: "cat" },
      { type: "add", text: "dog" },
      { type: "same", text: "thirteen" },
    ]);
  });

  it("leaves short texts whole", () => {
    const ops = diffWords("a b c", "a x c");
    expect(contextOps(ops, 6)).toEqual(ops);
  });
});

describe("assessReword", () => {
  it("finds the wording that really changed and ignores renamed variables", () => {
    const result = assessReword(JEWELED, "en", CATALOGS);
    if (!result.ok) throw new Error(result.reasons.join());
    const removed = result.facts.ops.filter((o) => o.type === "del").map((o) => o.text);
    const added = result.facts.ops.filter((o) => o.type === "add").map((o) => o.text);
    expect(removed).toEqual(["total", "Bonus Damage:"]);
    expect(added).toEqual(["increased", "Damage Dealt to Champions:"]);
    expect(result.facts).toMatchObject({
      kind: "reword",
      slug: "jeweled-gauntlet",
      entityType: "augment",
      displayName: "Jeweled Gauntlet",
      rarity: "prismatic",
      art: { kind: "aug", id: "JeweledGauntlet", url: "https://example.test/jg.png", alt: "Jeweled Gauntlet" },
    });
    expect(result.facts.sources.map((s) => s.field)).toEqual(["before.tooltip", "after.tooltip"]);
    expect(result.facts.maskedValues).toBe(true);
  });

  it("blocks a change that is only spacing", () => {
    const result = assessReword(WHITESPACE_ONLY, "en", CATALOGS);
    if (result.ok) throw new Error("expected blocked");
    expect(result.reasons.join()).toMatch(/no visible wording change/);
  });

  it("blocks a change that is only flavour text", () => {
    const result = assessReword(FLAVOR_ONLY, "en", CATALOGS);
    if (result.ok) throw new Error("expected blocked");
    expect(result.reasons.join()).toMatch(/no visible wording change/);
  });

  it("blocks events that are not text changes", () => {
    const result = assessReword({ ...JEWELED, change_kind: "added" }, "en", CATALOGS);
    expect(result).toMatchObject({ ok: false });
  });

  it("uses the localized name when the event has one", () => {
    const result = assessReword(JEWELED, "zh-TW", CATALOGS);
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.displayName).toBe("寶石護手");
  });
});

describe("rankRewords", () => {
  it("lists ready changes first and every blocked one with its reason", () => {
    const ranked = rankRewords([WHITESPACE_ONLY, JEWELED, FLAVOR_ONLY], "en", CATALOGS);
    expect(ranked.map((c) => [c.id, c.ready])).toEqual([
      ["reword:augment:jeweled-gauntlet", true],
      ["reword:augment:upgrade-immolate", false],
      ["reword:item:poro-snax", false],
    ]);
    expect(ranked[1].reasons.length).toBeGreaterThan(0);
  });
});

describe("buildRewordStoryboard", () => {
  const build = (locale: (typeof LOCALES)[number]) => {
    const result = assessReword(JEWELED, locale, CATALOGS);
    if (!result.ok) throw new Error(result.reasons.join());
    return buildRewordStoryboard(result.facts, locale, LABELS);
  };

  it("shows the art, the wording before and after, then the disclaimer", () => {
    const sb = build("en");
    expect(sb.scenes.map((s) => s.type)).toEqual(["hero", "diff", "end"]);
    expect(sb.id).toBe("reword:augment:jeweled-gauntlet");
    const diff = sb.scenes[1];
    if (diff.type !== "diff") throw new Error("diff expected");
    expect(diff.before.some((o) => o.type === "del" && o.text === "total")).toBe(true);
    expect(diff.after.some((o) => o.type === "add" && o.text === "increased")).toBe(true);
    expect(diff.before.every((o) => o.type !== "add")).toBe(true);
    expect(diff.after.every((o) => o.type !== "del")).toBe(true);
    expect(diff.note).toBeTruthy(); // X marks values the files do not hold yet
    expect(diff.afterAt).toBeGreaterThan(1);
    expect(diff.dur).toBeGreaterThan(diff.afterAt + 2);
  });

  it("records both quoted texts with their sources", () => {
    const sb = build("en");
    expect(sb.facts?.map((f) => f.source.field)).toEqual(["before.tooltip", "after.tooltip"]);
    expect(sb.facts?.[0].source.file).toBe("public/data/pbe-preview.json");
    expect(sb.facts?.[1].value).toContain("increased damage");
  });

  it("says it is from the PBE and not final", () => {
    const sb = build("en");
    const hero = sb.scenes[0];
    if (hero.type !== "hero") throw new Error("hero expected");
    expect(hero.kicker).toMatch(/PBE/);
    expect(sb.scenes.some((s) => s.type === "diff" && /final/i.test(s.note ?? ""))).toBe(true);
  });

  it("has copy for every locale", () => {
    for (const locale of LOCALES) {
      const sb = build(locale);
      expect(sb.htmlLang).toBeTruthy();
      expect(sb.scenes).toHaveLength(3);
    }
  });
});
