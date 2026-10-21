import { describe, expect, it } from "vitest";
import { buildExplainerPackage, buildPackage, type ClipKind } from "../../../scripts/shorts/package";
import { assessAugmentExplainer, type AugmentRowLike } from "../../../scripts/shorts/facts";
import { LOCALES } from "../../../scripts/shorts/storyboards";
import { lintTexts } from "../../../scripts/shorts/qa";

const row: AugmentRowLike = {
  slug: "twin-fire",
  name: "Twin Fire",
  rarity: "silver",
  availability: { status: "confirmed_live" },
  wikiDescription:
    "Damaging abilities against enemy champions launch 1 missile at the target that deals 10 – 30 magic damage (5 second cooldown). Additionally, gain 25% critical strike chance.",
  name_zh_TW: "雙子之火",
  name_zh_CN: "双子之火",
  name_ja: "ツインファイア",
  name_ko: "쌍둥이 불꽃",
  description_zh_TW: "對敵方英雄造成傷害的技能會向目標發射1枚飛彈，造成10 – 30魔法傷害（冷卻5秒）。另外，獲得25%暴擊機率。",
  description_zh_CN: "对敌方英雄造成伤害的技能会向目标发射1枚飞弹，造成10 – 30魔法伤害（冷却5秒）。另外，获得25%暴击几率。",
  description_ja: "敵チャンピオンにダメージを与えるスキルは、ターゲットにミサイルを1発発射し、10 – 30の魔法ダメージを与える（クールダウン5秒）。さらに、クリティカル率が25%上昇する。",
  description_ko: "적 챔피언에게 피해를 주는 스킬이 대상에게 미사일 1개를 발사해 10 – 30의 마법 피해를 줍니다(재사용 대기시간 5초). 추가로 치명타 확률 25%를 얻습니다.",
};

function pack(locale: (typeof LOCALES)[number]) {
  const assessed = assessAugmentExplainer(row, locale);
  if (!assessed.ok) throw new Error(assessed.reasons.join());
  return buildExplainerPackage(assessed.facts, locale, { baseUrl: "https://wasfun.lol" });
}

describe("buildExplainerPackage", () => {
  it("gives each platform its own copy with a tracked link to the augment page", () => {
    const p = pack("en");
    expect(p.link).toBe("https://wasfun.lol/augments/twin-fire");
    expect(p.platforms.youtube.title).toContain("Twin Fire");
    expect(p.platforms.youtube.title.length).toBeLessThanOrEqual(100);
    expect(p.platforms.youtube.description).toContain(
      "https://wasfun.lol/augments/twin-fire?utm_source=youtube&utm_medium=short&utm_campaign=augment-explainer",
    );
    expect(p.platforms.tiktok.caption).toContain("#ARAMMayhem");
    expect(p.platforms.bilibili.title.length).toBeLessThanOrEqual(80);
  });

  it("uses the locale's page prefix, name and disclaimer", () => {
    const p = pack("zh-TW");
    expect(p.link).toBe("https://wasfun.lol/zh-TW/augments/twin-fire");
    expect(p.platforms.youtube.title).toContain("雙子之火");
    expect(p.platforms.youtube.description).toMatch(/未經 Riot Games 認可/);
  });

  it("credits the data and carries the disclaimer on every platform that has a description", () => {
    const p = pack("en");
    for (const text of [p.platforms.youtube.description, p.platforms.bilibili.description]) {
      expect(text).toMatch(/isn't endorsed by Riot Games/);
      expect(text).toMatch(/Riot Games/);
    }
  });

  it("lists the checks a person does before posting", () => {
    const en = pack("en");
    expect(en.checklist.length).toBeGreaterThan(3);
    expect(en.checklist.join(" ")).toMatch(/sound/i);
    expect(pack("ja").checklist.join(" ")).toMatch(/native/i);
    expect(en.checklist.join(" ")).not.toMatch(/native/i);
  });

  it("has copy for every locale that passes the same copy rules as the clip", () => {
    for (const locale of LOCALES) {
      const p = pack(locale);
      const texts = [
        p.platforms.youtube.title,
        p.platforms.tiktok.caption,
        p.platforms.bilibili.title,
        ...p.platforms.youtube.tags,
      ].map((text) => ({ scene: -1, text }));
      expect(lintTexts(texts)).toEqual([]);
    }
  });
});

describe("buildPackage for the other formats", () => {
  const input = (kind: ClipKind, locale: (typeof LOCALES)[number]) => ({
    id: `${kind}:x`,
    kind,
    locale,
    subject: kind === "patch-day" ? "26.21" : "Jeweled Gauntlet",
    pagePath: "/patch-notes",
  });

  it("points reword and patch-day clips at the patch notes page with their own campaign", () => {
    const reword = buildPackage(input("reword", "en"), { baseUrl: "https://wasfun.lol" });
    expect(reword.link).toBe("https://wasfun.lol/patch-notes");
    expect(reword.platforms.youtube.title).toBe("Jeweled Gauntlet reworded on PBE (not final)");
    expect(reword.platforms.youtube.description).toContain("utm_campaign=reword");
    const patch = buildPackage(input("patch-day", "ko"), { baseUrl: "https://wasfun.lol" });
    expect(patch.link).toBe("https://wasfun.lol/ko/patch-notes");
    expect(patch.platforms.youtube.title).toContain("26.21");
  });

  it("asks for a number check against the game on diff-based clips", () => {
    const patch = buildPackage(input("patch-day", "en"), { baseUrl: "https://wasfun.lol" });
    expect(patch.checklist.join(" ")).toMatch(/Riot's notes/);
  });

  it("passes the clip's copy rules for every kind and locale", () => {
    for (const kind of ["augment-explainer", "reword", "patch-day"] as const) {
      for (const locale of LOCALES) {
        const p = buildPackage(input(kind, locale), { baseUrl: "https://wasfun.lol" });
        const texts = [p.platforms.youtube.title, p.platforms.tiktok.caption, p.platforms.bilibili.title].map((text) => ({ scene: -1, text }));
        expect(lintTexts(texts)).toEqual([]);
      }
    }
  });
});
