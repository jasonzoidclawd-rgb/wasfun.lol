import { describe, expect, it } from "vitest";
import {
  badgeLocale,
  cardTier,
  localizedDataPatch,
  localizedLiftLabel,
  localizedPending,
  localizedStripLabels,
  localizedTieNote,
  localizedWinRateLabel,
  tierLetter,
  type ChampionTiers,
} from "./presentation";

const tiers: ChampionTiers = {
  provider: "aramkit",
  patch: "26.20",
  dataDate: "2026-10-17",
  champions: { yasuo: { "mystic-punch": 1, escapade: 2, deft: 3, goliath: 4, "iron-skin": 5 } },
};

describe("cardTier", () => {
  it("shows ARAMKit's tier for the champion on the site's S+ to C scale", () => {
    const slugs = ["mystic-punch", "escapade", "deft", "goliath", "iron-skin"];
    expect(slugs.map((slug) => cardTier(tiers, "yasuo", slug))).toEqual(["S+", "S", "A", "B", "C"]);
  });

  it("gives no grade without a tier for that champion and augment", () => {
    expect(cardTier(tiers, "yasuo", "brand-new-augment")).toBeNull();
    expect(cardTier(tiers, "garen", "deft")).toBeNull();
    expect(cardTier(tiers, null, "deft")).toBeNull();
    expect(cardTier(null, "yasuo", "deft")).toBeNull();
  });
});

describe("tierLetter", () => {
  it("maps ARAMKit's 1 to 5 onto S+ to C and nothing else", () => {
    expect([1, 2, 3, 4, 5].map((tier) => tierLetter(tier))).toEqual(["S+", "S", "A", "B", "C"]);
    expect(tierLetter(0)).toBeNull();
    expect(tierLetter(6)).toBeNull();
    expect(tierLetter(undefined)).toBeNull();
  });
});

describe("localizedPending", () => {
  it("says data is being collected in the client's language", () => {
    expect(localizedPending("zh-TW").word).toBe("收集中");
    expect(localizedPending("zh-TW").note).toContain("有資料後自動顯示評級");
    expect(localizedPending("ko-KR").word).toBe("수집 중");
    expect(localizedPending("fr-FR").word).toBe("Bientôt");
    expect(localizedPending("xx-YY")).toEqual(localizedPending("en-US"));
  });

  it("says when the augment is new this patch", () => {
    expect(localizedPending("zh-TW", true)).toEqual({ word: "新", note: "本版本新增 · 尚無資料" });
  });
});

describe("badge languages", () => {
  it("speaks the site's 13 languages and falls back to English", () => {
    const codes = ["en-US", "zh-TW", "zh-Hant-HK", "zh-CN", "ja-JP", "ko-KR", "es-MX", "pt-BR", "pt-PT", "de-DE", "fr-FR", "ru-RU", "vi-VN", "tr-TR", "pl-PL", "it-IT"];
    expect(codes.map(badgeLocale)).toEqual(["en", "zh-TW", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl", "en"]);
  });

  it("labels the all-picks lift so the fallback is never silent", () => {
    expect(localizedLiftLabel("zh-TW", false)).toBe("vs 自己平均");
    expect(localizedLiftLabel("zh-TW", true)).toBe("全輪 vs 自己平均");
    expect(localizedDataPatch("zh-TW", "26.20")).toBe("ARAMKit 26.20 資料");
    expect(localizedTieNote("zh-TW")).toBe("差距在誤差內");
    expect(localizedStripLabels("zh-TW").core).toBe("核心路線");
  });
});

describe("localizedWinRateLabel", () => {
  it("names the pick when the rate is that pick's", () => {
    expect(localizedWinRateLabel("zh-TW", 2)).toBe("第2輪 WR");
    expect(localizedWinRateLabel("en-US", 4)).toBe("Pick 4 WR");
    expect(localizedWinRateLabel("zh-TW", null)).toBe("WR");
  });
});
