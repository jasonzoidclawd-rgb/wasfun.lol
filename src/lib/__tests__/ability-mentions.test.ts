import { describe, expect, test } from "vitest";
import { abilityTerms, mentioningAbilities, wikiAbilityList, wikiNamedAbilities, type AbilityText } from "@/lib/augments/ability-mentions";

const spin = abilityTerms("ARAM_SpinToWin")!;
const ability = (key: string, nameEn: string, nameZh: string, textEn: string, textZh: string): AbilityText => ({ key, nameEn, nameZh, textEn, textZh });

describe("abilities whose Riot text names an augment's category", () => {
  test("Spin To Win: an ability whose own text or name says it spins, in English or zh-TW", () => {
    const garen = [
      ability("q", "Decisive Strike", "致命打擊", "Garen's next Attack silences.", "蓋倫的下一次普攻會沉默。"),
      ability("e", "Judgment", "審判", "Garen rapidly spins his sword around his body.", "蓋倫快速旋轉手中的大劍。"),
    ];
    expect(mentioningAbilities(spin, garen)).toEqual([{ key: "e", words: ["spins", "旋"] }]);
    // zh-TW alone is enough (Darius Q 26.23: the English text says "swings")
    expect(mentioningAbilities(spin, [ability("q", "Decimate", "毀滅風暴", "Darius swings his axe.", "達瑞斯旋轉戰斧。")])).toEqual([{ key: "q", words: ["旋"] }]);
  });

  test("another ability's name inside the text does not count", () => {
    // Draven W 26.23: "Catching a Spinning Axe ..." is about his Q, not a spin of its own
    const draven = [
      ability("q", "Spinning Axe", "迴旋飛斧", "Draven readies a Spinning Axe.", "達瑞文準備一把迴旋飛斧。"),
      ability("w", "Blood Rush", "好戲上場", "Catching a Spinning Axe refreshes Blood Rush.", "接住迴旋飛斧會重置好戲上場。"),
    ];
    expect(mentioningAbilities(spin, draven).map((m) => m.key)).toEqual(["q"]);
  });

  test("words that only contain the letters do not count, and other augments have no terms", () => {
    expect(mentioningAbilities(spin, [ability("p", "Spine", "脊", "A spinal strike.", "脊椎打擊。")])).toEqual([]);
    expect(abilityTerms("ARAM_Dashing")).toBeNull();
  });
});

describe("the LoL Wiki's list of eligible abilities", () => {
  // Spin To Win's wiki text, 2026-11-20 (cut)
  const wiki =
    "Your spinning abilities deal 30% increased damage. Eligible Abilities: Ahri's Fox-Fire and Spirit Rush, Amumu's Tantrum, Darius' Decimate, Rek'Sai's Queen's Wrath, Zed's Shadow Slash PENDING FOR TEST:: Akshan's Avengerang and Heroic Swing, Poppy's Keeper's Verdict, etc.";
  const names = ["Ahri", "Amumu", "Darius", "Rek'Sai", "Zed", "Akshan", "Poppy"];

  test("splits the listed part from the part pending a test", () => {
    const list = wikiAbilityList(wiki)!;
    expect(list.listed).toMatch(/^Ahri's .* Shadow Slash$/);
    expect(list.pending).toMatch(/^Akshan's /);
    expect(wikiAbilityList("Your spinning abilities deal more damage.")).toBeNull();
  });

  test("reads each ability name only under its own champion", () => {
    const { listed, pending } = wikiAbilityList(wiki)!;
    const ahri = [{ key: "q", nameEn: "Orb of Deception" }, { key: "w", nameEn: "Fox-Fire" }, { key: "r", nameEn: "Spirit Rush" }];
    expect(wikiNamedAbilities(listed, "Ahri", names, ahri)).toEqual(["w", "r"]);
    // two-form names, an apostrophe in the champion's name, and "Darius'" without an s
    expect(wikiNamedAbilities(listed, "Rek'Sai", names, [{ key: "q", nameEn: "Queen's Wrath / Prey Seeker" }])).toEqual(["q"]);
    expect(wikiNamedAbilities(listed, "Darius", names, [{ key: "q", nameEn: "Decimate" }])).toEqual(["q"]);
    // Zed's W is not on the list; his E is
    expect(wikiNamedAbilities(listed, "Zed", names, [{ key: "w", nameEn: "Living Shadow" }, { key: "e", nameEn: "Shadow Slash" }])).toEqual(["e"]);
    expect(wikiNamedAbilities(pending, "Akshan", names, [{ key: "q", nameEn: "Avengerang" }])).toEqual(["q"]);
    // a champion the list does not name
    expect(wikiNamedAbilities(listed, "Garen", [...names, "Garen"], [{ key: "e", nameEn: "Judgment" }])).toEqual([]);
  });
});
