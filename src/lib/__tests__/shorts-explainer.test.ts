import { describe, expect, it } from "vitest";
import { assessAugmentExplainer, type AugmentRowLike } from "../../../scripts/shorts/facts";
import { buildAugmentExplainerStoryboard, type ExplainerLabels } from "../../../scripts/shorts/explainer";
import { LOCALES } from "../../../scripts/shorts/storyboards";

const TEXT =
  "After dashing or blinking, gain a shield that lasts for 2 seconds and absorbs 65 – 290 (based on level) (+ 65% AD) (+ 26% AP) damage (5 second cooldown). The shield cannot be refreshed while it is active.";

const augment = (over: Partial<AugmentRowLike> = {}): AugmentRowLike => ({
  slug: "swift-and-safe",
  name: "Swift and Safe",
  augmentId: "SwiftAndSafe",
  rarity: "silver",
  icon: "https://example.test/swift_small.png",
  type: "ability",
  kit_tags: ["movement", "heal_shield"],
  availability: { status: "confirmed_live" },
  wikiDescription: TEXT,
  name_zh_TW: "迅捷守護",
  ...over,
});

const LABELS: ExplainerLabels = {
  rarity: { silver: "Silver", gold: "Gold", prismatic: "Prismatic" },
  kitTag: { movement: "Mobility", heal_shield: "Heal/Shield" },
  types: { quest: "Quest", ability: "Ability" },
  cooldown: "Cooldown",
};

function build(row: AugmentRowLike, locale: (typeof LOCALES)[number] = "en") {
  const assessed = assessAugmentExplainer(row, locale);
  if (!assessed.ok) throw new Error(assessed.reasons.join());
  return buildAugmentExplainerStoryboard(assessed.facts, locale, LABELS);
}

describe("buildAugmentExplainerStoryboard", () => {
  it("opens on the augment's art and name, explains the text, then closes with the disclaimer", () => {
    const sb = build(augment());
    expect(sb.scenes.map((s) => s.type)).toEqual(["hero", "explain", "end"]);
    expect(sb.shellPath).toBeUndefined();
    expect(sb.id).toBe("augment:swift-and-safe");

    const hero = sb.scenes[0];
    if (hero.type !== "hero") throw new Error("hero expected");
    expect(hero.art).toEqual({
      kind: "aug",
      id: "SwiftAndSafe",
      url: "https://example.test/swift_small.png",
      alt: "Swift and Safe",
    });
    expect(hero.lines.join(" ")).toContain("Swift and Safe");
    expect(hero.rarity).toBe("silver");

    const end = sb.scenes[2];
    if (end.type !== "end") throw new Error("end expected");
    expect(end.disclaimer).toMatch(/isn't endorsed by Riot Games/);
  });

  it("quotes the full text, split into ordered beats with numbers flagged", () => {
    const sb = build(augment());
    const explain = sb.scenes[1];
    if (explain.type !== "explain") throw new Error("explain expected");
    const rebuilt = explain.beats.map((b) => b.runs.map((r) => r.text).join("")).join(" ");
    expect(rebuilt).toBe(TEXT);
    expect(explain.beats).toHaveLength(2);
    const nums = explain.beats.flatMap((b) => b.runs.filter((r) => r.num).map((r) => r.text));
    expect(nums).toEqual(["2", "65 – 290", "65%", "26%", "5"]);
    // Beats appear one after another and the scene lasts until the last one has been read.
    const times = explain.beats.map((b) => b.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeLessThan(1);
    expect(explain.dur).toBeGreaterThan(times[times.length - 1] + 2);
  });

  it("records the quoted text and its source so qa can re-check it", () => {
    const sb = build(augment());
    expect(sb.facts).toEqual([
      { source: { file: "public/data/augments.json", key: "swift-and-safe", field: "wikiDescription" }, value: TEXT },
    ]);
  });

  it("shows rarity, type, cooldown and kit tags as chips", () => {
    const explain = build(augment()).scenes[1];
    if (explain.type !== "explain") throw new Error("explain expected");
    expect(explain.chips).toEqual([
      { text: "Silver", tone: "silver" },
      { text: "Ability", tone: "neutral" },
      { text: "Cooldown 5s", tone: "neutral" },
      { text: "Mobility", tone: "neutral" },
      { text: "Heal/Shield", tone: "neutral" },
    ]);
  });

  it("keeps the total inside the short-video range", () => {
    const total = build(augment()).scenes.reduce((sum, s) => sum + s.dur, 0);
    expect(total).toBeGreaterThanOrEqual(11);
    expect(total).toBeLessThanOrEqual(25);
  });

  it("uses the localized name and text for a localized clip, and says when it fell back", () => {
    const sb = build(augment({ description_zh_TW: "衝刺或閃現後，獲得持續2秒的護盾，可吸收傷害（冷卻5秒）。" }), "zh-TW");
    const hero = sb.scenes[0];
    if (hero.type !== "hero") throw new Error("hero expected");
    expect(hero.lines.join("")).toContain("迅捷守護");
    const explain = sb.scenes[1];
    if (explain.type !== "explain") throw new Error("explain expected");
    expect(explain.note).toBeUndefined();
    expect(sb.facts?.[0].source.field).toBe("description_zh_TW");

    const fallback = build(augment({ description_zh_TW: "可造成@Amp*100@%傷害" }), "zh-TW");
    const fb = fallback.scenes[1];
    if (fb.type !== "explain") throw new Error("explain expected");
    expect(fb.note).toBeTruthy();
  });

  it("has copy for every locale", () => {
    for (const locale of LOCALES) {
      const sb = build(augment(), locale);
      const hero = sb.scenes[0];
      if (hero.type !== "hero") throw new Error("hero expected");
      expect(hero.kicker.length).toBeGreaterThan(0);
      expect(sb.htmlLang).toBeTruthy();
    }
  });

  it("never prints a statistic, tier or recommendation in its own copy", () => {
    for (const locale of LOCALES) {
      const sb = build(augment(), locale);
      const own = sb.scenes.flatMap((s) =>
        s.type === "hero" ? [s.kicker, ...s.lines] : s.type === "explain" ? [s.kicker, s.label] : [],
      );
      expect(own.join(" ")).not.toMatch(/win ?rate|pick ?rate|tier|best|should|勝率|胜率|选取率|選取率|승률|픽률/i);
    }
  });
});
