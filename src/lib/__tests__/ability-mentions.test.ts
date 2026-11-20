import { describe, expect, test } from "vitest";
import { abilityTerms, mentioningAbilities, type AbilityText } from "@/lib/augments/ability-mentions";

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
