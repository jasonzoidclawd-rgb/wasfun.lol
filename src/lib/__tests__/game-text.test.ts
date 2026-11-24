import { describe, expect, it } from "vitest";
import {
  KEYWORD_MESSAGE_KEYS,
  hasUnfilledValues,
  keywordLabels,
  plainGameText,
  resolveKeywordSlots,
  slotValue,
  splitGameText,
  stripIconSlots,
} from "@/lib/augments/game-text";
import { readFileSync } from "node:fs";
import path from "node:path";
import { routing } from "@/i18n/routing";

type Messages = { gameText: Record<string, string> };
const messagesByLocale = Object.fromEntries(
  routing.locales.map((locale) => [locale, JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${locale}.json`), "utf8")) as Messages]),
);
const zhTW = messagesByLocale["zh-TW"];

// real rows from public/data/augments.json on main, 2026-10-21
const MYSTIC_PUNCH_ZH_TW = "{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒%i:scaleCooldown%。";
const MYSTIC_PUNCH_EN = "{{ Item_Keyword_OnHit }} reduce the cooldown of your abilities by @CooldownRefund@ seconds %i:scaleCooldown%.";
const DUAL_WIELD_ZH_TW = "普攻會射出一道箭矢，施加{{ Item_Keyword_OnHit }}但威力減弱。增加@AttackSpeed*100@%總攻速。";
const QUEST_ZH_TW = "任務：擁有@StackThreshold@層以上的雄心之鋼。 獎勵：雄心之鋼堆層乘以@StackMultiplication@倍。";

const zhKeywords = { item_keyword_onhit: "命中效果" };

describe("game text markers", () => {
  it("drops inline icon markers without leaving a space before punctuation", () => {
    expect(stripIconSlots(MYSTIC_PUNCH_ZH_TW)).toBe("{{ Item_Keyword_OnHit }}會縮短技能冷卻時間@CooldownRefund@秒。");
    expect(stripIconSlots(MYSTIC_PUNCH_EN)).toBe("{{ Item_Keyword_OnHit }} reduce the cooldown of your abilities by @CooldownRefund@ seconds.");
    expect(stripIconSlots("gain %i:scaleAD% 10 AD and %i:scaleAP% 20 AP")).toBe("gain 10 AD and 20 AP");
  });

  it("resolves known keyword slots in any spacing and case, and leaves unknown ones", () => {
    expect(resolveKeywordSlots("a {{ Item_Keyword_OnHit }} b {{item_keyword_onhit}} c", zhKeywords)).toBe("a 命中效果 b 命中效果 c");
    expect(resolveKeywordSlots("{{SpellName}} deals more", zhKeywords)).toBe("{{SpellName}} deals more");
    expect(resolveKeywordSlots("{{ Item_Keyword_OnHit }}", {})).toBe("{{ Item_Keyword_OnHit }}");
  });

  it("splits into text and slot parts with icons gone and keywords filled", () => {
    expect(splitGameText(MYSTIC_PUNCH_ZH_TW, zhKeywords)).toEqual([
      { kind: "text", value: "命中效果會縮短技能冷卻時間" },
      { kind: "slot", value: "@CooldownRefund@" },
      { kind: "text", value: "秒。" },
    ]);
    expect(splitGameText(DUAL_WIELD_ZH_TW, zhKeywords).filter((p) => p.kind === "slot")).toEqual([{ kind: "slot", value: "@AttackSpeed*100@" }]);
    expect(splitGameText("{{SpellName}} x", zhKeywords)[0]).toEqual({ kind: "slot", value: "{{SpellName}}" });
    expect(splitGameText("plain text")).toEqual([{ kind: "text", value: "plain text" }]);
  });

  it("renders a plain string with a placeholder per unresolved slot", () => {
    expect(plainGameText(MYSTIC_PUNCH_ZH_TW, zhKeywords)).toBe("命中效果會縮短技能冷卻時間?秒。");
    expect(plainGameText(QUEST_ZH_TW, zhKeywords)).toBe("任務：擁有?層以上的雄心之鋼。 獎勵：雄心之鋼堆層乘以?倍。");
    expect(plainGameText(DUAL_WIELD_ZH_TW, {}, "…")).toBe("普攻會射出一道箭矢，施加…但威力減弱。增加…%總攻速。");
    expect(plainGameText(MYSTIC_PUNCH_ZH_TW, zhKeywords)).not.toMatch(/[@{}%]/);
  });

  it("gives a slot its cross-checked value and nothing for a slot nobody checked", () => {
    const values = { Calc_Damage: { b: [40] }, "Amp*100": { b: [15] } };
    expect(slotValue("@Calc_Damage@", values)).toEqual({ b: [40] });
    expect(slotValue("@Amp*100@", values)).toEqual({ b: [15] });
    expect(slotValue("@Amp@", values)).toBeNull();
    expect(slotValue("@toString@", values)).toBeNull();
    expect(slotValue("{{SpellName}}", values)).toBeNull();
    expect(slotValue("@Calc_Damage@", undefined)).toBeNull();
  });

  it("reports unfilled values for number and name slots, not for a keyword it can resolve", () => {
    expect(hasUnfilledValues(QUEST_ZH_TW)).toBe(true);
    expect(hasUnfilledValues("{{SpellName}} hits harder")).toBe(true);
    expect(hasUnfilledValues("技能會施加{{ Item_Keyword_OnHit }}。對每個目標有1秒冷卻時間。", zhKeywords)).toBe(false);
    expect(hasUnfilledValues("技能會施加{{ Item_Keyword_OnHit }}。")).toBe(true);
    expect(hasUnfilledValues("plain %i:scaleAD% text")).toBe(false);
  });

  it("has a gameText label in every routed locale for every keyword it knows", () => {
    expect(Object.keys(messagesByLocale).length).toBe(routing.locales.length);
    for (const [locale, messages] of Object.entries(messagesByLocale)) {
      const labels = keywordLabels((key) => messages.gameText[key]);
      for (const keyword of Object.keys(KEYWORD_MESSAGE_KEYS)) {
        expect(labels[keyword], `${locale} ${keyword}`).toBeTruthy();
        expect(labels[keyword]).not.toMatch(/[@{}%]/);
      }
    }
    expect(keywordLabels((k) => zhTW.gameText[k])).toEqual(zhKeywords);
  });
});
