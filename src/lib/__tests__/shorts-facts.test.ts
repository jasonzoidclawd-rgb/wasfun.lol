import { describe, expect, it } from "vitest";
import {
  assessAugmentExplainer,
  classifyDirection,
  diffWords,
  hasUnresolvedTokens,
  maskTokens,
  rankAugmentExplainers,
  splitRuns,
  splitSentences,
  type AugmentRowLike,
} from "../../../scripts/shorts/facts";

const SHIELD =
  "After dashing or blinking, gain a shield that lasts for 2 seconds and absorbs 65 – 290 (based on level) (+ 65% AD) (+ 26% AP) damage (5 second cooldown).";

const row = (over: Partial<AugmentRowLike> = {}): AugmentRowLike => ({
  slug: "swift-and-safe",
  name: "Swift and Safe",
  rarity: "silver",
  icon: "https://example.test/icons/swift_small.png",
  type: "standalone",
  kit_tags: ["movement", "heal_shield"],
  availability: { status: "confirmed_live" },
  wikiDescription: SHIELD,
  ...over,
});

describe("splitRuns", () => {
  it("flags numbers, ranges and percentages and reassembles to the original text", () => {
    const runs = splitRuns(SHIELD);
    expect(runs.map((r) => r.text).join("")).toBe(SHIELD);
    const nums = runs.filter((r) => r.num).map((r) => r.text);
    expect(nums).toEqual(["2", "65 – 290", "65%", "26%", "5"]);
  });

  it("keeps decimals together", () => {
    expect(splitRuns("Deal 0.5 bonus damage").filter((r) => r.num).map((r) => r.text)).toEqual(["0.5"]);
  });
});

describe("splitSentences", () => {
  it("splits on sentence ends but not inside decimals", () => {
    expect(splitSentences("Gain 0.5 speed. Lose it on death! Done?")).toEqual([
      "Gain 0.5 speed.",
      "Lose it on death!",
      "Done?",
    ]);
  });
});

describe("splitSentences (CJK)", () => {
  it("splits at 。！？ without needing a space", () => {
    expect(splitSentences("獲得召喚師技能欺詐魔術。欺詐魔術：傳送並進入隱形狀態。死亡時生成一個盒子！")).toEqual([
      "獲得召喚師技能欺詐魔術。",
      "欺詐魔術：傳送並進入隱形狀態。",
      "死亡時生成一個盒子！",
    ]);
  });
});

describe("hasUnresolvedTokens", () => {
  it.each([
    "deal @DamageAmp*100@% damage",
    "your {{SpellName}} fires",
    "<b>bold</b> text",
    "slows enemies by % for 2 seconds",
    "( seconds Cooldown)",
    "for seconds",
    "healed for 「 40 – 300 (based on level) 」",
  ])("flags %s", (text) => {
    expect(hasUnresolvedTokens(text)).toBe(true);
  });

  it("passes clean game text", () => {
    expect(hasUnresolvedTokens(SHIELD)).toBe(false);
  });
});

describe("assessAugmentExplainer", () => {
  it("builds facts with their source from the English wiki description", () => {
    const result = assessAugmentExplainer(row(), "en");
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts).toMatchObject({
      kind: "augment-explainer",
      slug: "swift-and-safe",
      name: "Swift and Safe",
      rarity: "silver",
      type: "standalone",
      cooldownSeconds: 5,
      source: { file: "public/data/augments.json", key: "swift-and-safe", field: "wikiDescription" },
    });
    expect(result.facts.sentences).toEqual([SHIELD]);
    expect(result.facts.icon).toBe("https://example.test/icons/swift_small.png");
  });

  it("uses the localized description when it is clean", () => {
    const result = assessAugmentExplainer(
      row({ description_zh_TW: "衝刺或閃現後，獲得持續2秒的護盾，可吸收傷害（冷卻5秒）。" }),
      "zh-TW",
    );
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.facts.source.field).toBe("description_zh_TW");
  });

  it("blocks a localized clip whose own text still has placeholders instead of showing English under a translated name", () => {
    const result = assessAugmentExplainer(row({ description_zh_TW: "可造成額外@DamageAmplification*100@%傷害" }), "zh-TW");
    expect(result).toMatchObject({ ok: false });
    if (result.ok) return;
    expect(result.reasons.join(" ")).toMatch(/zh-TW/);
    expect(assessAugmentExplainer(row({ description_zh_TW: "" }), "zh-TW")).toMatchObject({ ok: false });
    // The same augment is still a clip in English.
    expect(assessAugmentExplainer(row({ description_zh_TW: "" }), "en")).toMatchObject({ ok: true });
  });

  it("blocks augments that are not confirmed live", () => {
    const result = assessAugmentExplainer(row({ availability: { status: "removed" } }), "en");
    expect(result).toEqual({ ok: false, reasons: [expect.stringContaining("not live")] });
  });

  it("blocks a missing or too-short description", () => {
    expect(assessAugmentExplainer(row({ wikiDescription: "" }), "en")).toMatchObject({ ok: false });
    const short = assessAugmentExplainer(row({ wikiDescription: "Gain a reroll." }), "en");
    expect(short).toMatchObject({ ok: false });
    if (short.ok) throw new Error("expected blocked");
    expect(short.reasons.join()).toMatch(/too little text/);
  });

  it("blocks a description too long for a short and names the length", () => {
    const long = "Gain a shield that absorbs damage. ".repeat(20);
    const result = assessAugmentExplainer(row({ wikiDescription: long }), "en");
    if (result.ok) throw new Error("expected blocked");
    expect(result.reasons.join()).toMatch(/too long/);
  });

  it("blocks an English text with unresolved values", () => {
    const result = assessAugmentExplainer(row({ wikiDescription: "Slows enemies by % for 2 seconds after a cast." }), "en");
    if (result.ok) throw new Error("expected blocked");
    expect(result.reasons.join()).toMatch(/unresolved/);
  });

  it("scores a text with numbers above the same length without", () => {
    const withNumbers = assessAugmentExplainer(row(), "en");
    const plain = assessAugmentExplainer(
      row({ wikiDescription: "After dashing or blinking, gain a shield that lasts for a short time and absorbs damage." }),
      "en",
    );
    if (!withNumbers.ok || !plain.ok) throw new Error("expected ready");
    expect(withNumbers.score).toBeGreaterThan(plain.score);
  });
});

describe("rankAugmentExplainers", () => {
  it("lists ready ones first by score, then blocked ones with reasons, deterministically", () => {
    const rows = [
      row({ slug: "b", name: "B" }),
      row({ slug: "a", name: "A" }),
      row({ slug: "x", name: "X", wikiDescription: "" }),
    ];
    const ranked = rankAugmentExplainers(rows, "en");
    expect(ranked.map((c) => [c.id, c.ready])).toEqual([
      ["augment:a", true],
      ["augment:b", true],
      ["augment:x", false],
    ]);
    expect(ranked[2].reasons.length).toBeGreaterThan(0);
  });

  it("skips excluded slugs entirely", () => {
    const ranked = rankAugmentExplainers([row({ slug: "a" }), row({ slug: "b" })], "en", { exclude: new Set(["a"]) });
    expect(ranked.map((c) => c.id)).toEqual(["augment:b"]);
  });
});

describe("maskTokens", () => {
  it("replaces value tokens with X and strips markup", () => {
    expect(maskTokens("Abilities can <crit>Critically Strike</crit> for @CritDamage*100@% total damage.<br><br>Gain %i:scaleCrit% @CritGranted@ Crit Chance.")).toBe(
      "Abilities can Critically Strike for X% total damage. Gain X Crit Chance.",
    );
  });
});

describe("diffWords", () => {
  it("marks removed and added words and keeps shared ones", () => {
    const ops = diffWords("crit for X% total damage", "crit for X% increased damage");
    expect(ops).toEqual([
      { type: "same", text: "crit for X%" },
      { type: "del", text: "total" },
      { type: "add", text: "increased" },
      { type: "same", text: "damage" },
    ]);
  });

  it("returns a single same op for identical text", () => {
    expect(diffWords("a b", "a b")).toEqual([{ type: "same", text: "a b" }]);
  });
});

describe("classifyDirection", () => {
  it("treats a lower cooldown or cost as a buff and a higher one as a nerf", () => {
    expect(classifyDirection("abilities.W.cooldown_coefficients", [22, 20], [20, 18])).toBe("buff");
    expect(classifyDirection("abilities.Q.cost_coefficients", [40], [50])).toBe("nerf");
  });

  it("treats a higher value for ordinary stats as a buff", () => {
    expect(classifyDirection("base_stats.health", [630], [650])).toBe("buff");
    expect(classifyDirection("base_stats.attackDamagePerLevel", [3.5], [3])).toBe("nerf");
  });

  it("calls mixed movements an adjustment", () => {
    expect(classifyDirection("abilities.W.cooldown_coefficients", [24, 22, 14], [24, 22, 16])).toBe("nerf");
    expect(classifyDirection("abilities.Q.effect_amounts", [10, 20], [15, 15])).toBe("adjusted");
  });
});
