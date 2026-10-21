import { describe, expect, it } from "vitest";
import { assessAugmentExplainer, visualLength, type AugmentRowLike } from "../../../scripts/shorts/facts";
import { breakLong, buildAugmentExplainerStoryboard, type ExplainerLabels } from "../../../scripts/shorts/explainer";
import { checkShape, lintCopy, verifyFacts } from "../../../scripts/shorts/qa";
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
  description_zh_TW: "衝刺或閃現後，獲得持續2秒的護盾，可吸收傷害（冷卻5秒）。護盾啟動期間無法重新獲得。",
  description_zh_CN: "冲刺或闪现后，获得持续2秒的护盾，可吸收伤害（冷却5秒）。护盾生效期间无法刷新。",
  description_ja: "ダッシュまたはブリンクした後、2秒間持続するシールドを獲得し、ダメージを吸収する（クールダウン5秒）。",
  description_ko: "돌진하거나 점멸한 후 2초 동안 지속되는 보호막을 얻어 피해를 흡수합니다(재사용 대기시간 5초).",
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

const STACKS = "Basic attacks generate a stack, up to 4. The fourth stack consumes them all to launch 4 missiles that each deal 11 – 80 (based on level) (+ 35% bonus AD) damage, for a total of 44 – 320 (based on level).";

const staged = (row: AugmentRowLike, locale: (typeof LOCALES)[number] = "en") => {
  const stage = build(row, locale).scenes[1];
  if (stage.type !== "stage") throw new Error("stage expected");
  return stage;
};

describe("buildAugmentExplainerStoryboard", () => {
  it("opens on the augment's art and name, stages the text, then closes with the disclaimer", () => {
    const sb = build(augment());
    expect(sb.scenes.map((s) => s.type)).toEqual(["hero", "stage", "end"]);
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
    // The name alone, big, in the rarity colour: no "What does ... do?" label.
    expect(hero.lines).toEqual(["Swift and Safe"]);
    expect(hero.rarity).toBe("silver");
    expect(hero.big).toBe(true);
    expect(hero.color).toBe("#cbd5e1");
    expect(hero.dur).toBe(1.5);

    const end = sb.scenes[2];
    if (end.type !== "end") throw new Error("end expected");
    expect(end.disclaimer).toMatch(/isn't endorsed by Riot Games/);
  });

  it("quotes the full text, one line per clause-sized beat", () => {
    const stage = staged(augment());
    const rebuilt = stage.lines.map((l) => l.runs.map((r) => r.text).join("")).join(" ");
    expect(rebuilt).toBe(TEXT);
    // The first sentence is long enough to be cut at "and"; the second is short.
    expect(stage.lines).toHaveLength(3);
    const nums = stage.lines.flatMap((l) => l.runs.filter((r) => r.num).map((r) => r.text));
    expect(nums).toEqual(["2", "65 – 290", "65%", "26%", "5"]);
  });

  it("headlines the first sentence only when it fits in a few big lines; a long one stays body text", () => {
    // 40 width units: one big line or two.
    const short = staged(augment({ wikiDescription: STACKS }));
    expect(short.lines[0].headline).toBe(true);
    expect(short.lines.slice(1).some((l) => l.headline)).toBe(false);
    // A 150-unit first sentence as a 51 px headline would be seven lines of grey text with no hook.
    const long = staged(augment());
    expect(long.lines.some((l) => l.headline)).toBe(false);
    for (const row of [augment(), augment({ wikiDescription: STACKS })]) {
      const stage = staged(row);
      expect(stage.lines.filter((l) => l.headline).length).toBeLessThanOrEqual(1);
    }
  });

  it("reveals each line on a half-second beat, at a pace a viewer can read, and holds after the last", () => {
    for (const row of [augment(), augment({ wikiDescription: STACKS })]) {
      const stage = staged(row);
      const ats = stage.lines.map((l) => l.at);
      expect(ats, row.slug).toEqual([...ats].sort((a, b) => a - b));
      for (const line of stage.lines) {
        expect((line.at * 2) % 1).toBe(0);
        expect(line.read).toBeGreaterThanOrEqual(1);
      }
      const last = stage.lines[stage.lines.length - 1];
      expect(stage.dur).toBeGreaterThanOrEqual(last.at + last.read + 1);
      // Each line starts after the one before it has been read.
      stage.lines.slice(1).forEach((line, i) => expect(line.at).toBeGreaterThanOrEqual(stage.lines[i].at + stage.lines[i].read));
    }
  });

  it("makes the big figures count up, at most two per line, and never the small ones", () => {
    const counted = (line: { runs: { text: string; count?: boolean }[] }) => line.runs.filter((r) => r.count).map((r) => r.text);
    const swift = staged(augment());
    expect(swift.lines.flatMap(counted)).toEqual(["65 – 290"]);

    const stacks = staged(augment({ wikiDescription: STACKS }));
    // No range or two-digit figure in the headline: its first number counts.
    expect(counted(stacks.lines[0])).toEqual(["4"]);
    expect(stacks.lines.slice(1).flatMap(counted)).toEqual(["11 – 80", "44 – 320"]);
    for (const stage of [swift, stacks]) {
      for (const line of stage.lines) {
        expect(counted(line).length).toBeLessThanOrEqual(2);
        for (const run of line.runs) if (run.count) expect(run.num).toBe(true);
      }
    }
  });

  it("lights one pip per stack for an 'up to N' stack, and only then", () => {
    expect(staged(augment()).pips).toBeUndefined();
    const stage = staged(augment({ wikiDescription: STACKS }));
    expect(stage.pips).toMatchObject({ count: 4, line: 0 });
    const pips = stage.pips;
    if (!pips) throw new Error("pips expected");
    // The pips land on the beat after the headline appears, and the next line waits for the last one.
    expect(pips.at).toBeGreaterThan(stage.lines[0].at);
    expect((pips.at * 2) % 1).toBe(0);
    expect(stage.lines[1].at).toBeGreaterThanOrEqual(pips.at + (pips.count - 1) * 0.5);
    // A bigger number is not a stack count.
    expect(staged(augment({ wikiDescription: "Gain a stack every hit, up to 75 – 150 (based on level) bonus damage on the next hit and more." })).pips).toBeUndefined();
  });

  it("records the quoted text and its source so qa can re-check it", () => {
    const sb = build(augment());
    expect(sb.facts).toEqual([
      { source: { file: "public/data/augments.json", key: "swift-and-safe", field: "wikiDescription" }, value: TEXT },
    ]);
  });

  it("shows rarity, type, cooldown and kit tags as chips", () => {
    expect(staged(augment()).chips).toEqual([
      { text: "Silver", tone: "silver" },
      { text: "Ability", tone: "neutral" },
      { text: "Cooldown 5s", tone: "neutral" },
      { text: "Mobility", tone: "neutral" },
      { text: "Heal/Shield", tone: "neutral" },
    ]);
  });

  it("keeps the total inside the short-video range and every cut on the half-second beat", () => {
    for (const locale of LOCALES) {
      const sb = build(augment(), locale);
      const total = sb.scenes.reduce((sum, s) => sum + s.dur, 0);
      expect(total, locale).toBeGreaterThanOrEqual(10);
      expect(total, locale).toBeLessThanOrEqual(20);
      for (const scene of sb.scenes) expect((scene.dur * 2) % 1, `${locale} ${scene.type}`).toBe(0);
    }
  });

  it("closes on the link to the augment pages and a comment question, and fades out to loop", () => {
    for (const locale of LOCALES) {
      const end = build(augment(), locale).scenes.at(-1);
      if (end?.type !== "end") throw new Error("end expected");
      expect(end.cta).toBe("wasfun.lol/augments");
      expect(end.prompt?.length, locale).toBeGreaterThan(0);
      expect(end.loop).toBe(true);
      expect(end.color).toBe(staged(augment(), locale).color);
    }
  });

  it("uses the localized name and text for a localized clip", () => {
    const sb = build(augment({ description_zh_TW: "衝刺或閃現後，獲得持續2秒的護盾，可吸收傷害（冷卻5秒）。" }), "zh-TW");
    const hero = sb.scenes[0];
    if (hero.type !== "hero") throw new Error("hero expected");
    expect(hero.lines.join("")).toContain("迅捷守護");
    const stage = sb.scenes[1];
    if (stage.type !== "stage") throw new Error("stage expected");
    expect(sb.facts?.[0].source.field).toBe("description_zh_TW");
    // A localized clip never carries another language's text: without clean text it is blocked, not built.
    expect(assessAugmentExplainer(augment({ description_zh_TW: "可造成@Amp*100@%傷害" }), "zh-TW")).toMatchObject({ ok: false });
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
      expect(lintCopy(build(augment(), locale)), locale).toEqual([]);
    }
  });

  it("passes the clip's own shape and fact checks", () => {
    const row = augment();
    const sb = build(row);
    expect(checkShape(sb)).toEqual([]);
    expect(verifyFacts(sb, () => [row])).toEqual([]);
    expect(verifyFacts({ ...sb, facts: [] }, () => [row]).some((f) => f.severity === "error")).toBe(true);
  });
});

describe("breakLong", () => {
  const TWIN_FIRE =
    "Damaging abilities against enemy champions launch 1 (+ 1 per 33.33% critical strike chance) missiles at the target that each deal 10 – 30 (based on level) (+ 7% bonus AD) (+ 7% AP) magic damage (5 second cooldown).";
  const OMINOUS =
    "In return, you gain ability power based on your missing health, up to 75 – 150 (based on level) at 70% missing health, 0% – 50% (based on missing health) bonus movement speed, and 0% – 20% (based on missing health) omnivamp.";

  it("leaves a sentence that fits in a few lines alone", () => {
    expect(breakLong("Basic attacks generate a stack, up to 4.")).toEqual(["Basic attacks generate a stack, up to 4."]);
  });

  it("cuts a long sentence at its clauses and never rewords it", () => {
    for (const text of [TWIN_FIRE, OMINOUS, TEXT.split(". ")[0] + "."]) {
      const parts = breakLong(text);
      expect(parts.length).toBeGreaterThan(1);
      expect(parts.join(" ")).toBe(text);
    }
  });

  it("cuts before a relative word when there is no comma, and at commas when there are some", () => {
    expect(breakLong(TWIN_FIRE)[1]).toMatch(/^that each deal 10 – 30/);
    expect(breakLong(OMINOUS).map((part) => part.slice(-1))).toEqual([",", ",", ",", "."]);
  });

  it("never cuts inside a bracket or a range, and never leaves a stub", () => {
    for (const text of [TWIN_FIRE, OMINOUS, STACKS]) {
      for (const part of breakLong(text)) {
        expect(part.split("(").length - part.split(")").length, part).toBe(0);
        expect(part).not.toMatch(/(?:^|\s)[–-]\s*$|^[–-]\s/);
        expect(visualLength(part)).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it("cuts CJK text after its commas, counting each character as two units", () => {
    const text = "衝刺或閃現後，獲得持續2秒的護盾，可以吸收65 – 290（依等級）（+65%攻擊力）傷害，護盾啟動期間無法重新獲得，冷卻時間5秒。";
    const parts = breakLong(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("")).toBe(text);
    expect(parts.slice(0, -1).every((part) => part.endsWith("，"))).toBe(true);
  });

  it("puts the stack pips under the beat that says 'up to N'", () => {
    const longStacks =
      "Whenever you hit with a basic attack against an enemy champion while this is active you gain a stack, up to 4, which are all consumed by the next ability you cast.";
    const stage = staged(augment({ wikiDescription: longStacks }));
    expect(stage.pips).toBeDefined();
    const pipLine = stage.lines[stage.pips!.line].runs.map((r) => r.text).join("");
    expect(pipLine).toMatch(/up to 4/);
  });
});
