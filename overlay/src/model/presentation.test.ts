import { describe, expect, it } from "vitest";
import {
  badgeLocale,
  cardTier,
  formatChance,
  formatOneDecimal,
  formatRate,
  localizedPending,
  localizedPickRateLabel,
  localizedChampSelect,
  localizedItemSetLabels,
  localizedRatesDown,
  localizedSwapLabel,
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
});

describe("badge languages", () => {
  it("speaks the site's 13 languages and falls back to English", () => {
    const codes = ["en-US", "zh-TW", "zh-Hant-HK", "zh-CN", "ja-JP", "ko-KR", "es-MX", "pt-BR", "pt-PT", "de-DE", "fr-FR", "ru-RU", "vi-VN", "tr-TR", "pl-PL", "it-IT"];
    expect(codes.map(badgeLocale)).toEqual(["en", "zh-TW", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl", "en"]);
  });
});

describe("localizedWinRateLabel", () => {
  it("names the pick when the rate is that pick's", () => {
    expect(localizedWinRateLabel("zh-TW", 2)).toBe("第2輪 WR");
    expect(localizedWinRateLabel("en-US", 4)).toBe("Pick 4 WR");
    expect(localizedWinRateLabel("zh-TW", null)).toBe("WR");
  });
});

describe("localizedPickRateLabel", () => {
  it("names the pick the way the win rate's label does", () => {
    expect(localizedPickRateLabel("zh-TW", 2)).toBe("第2輪 PR");
    expect(localizedPickRateLabel("ko-KR", 3)).toBe("3번째 PR");
    expect(localizedPickRateLabel("en-US", null)).toBe("PR");
  });
});

describe("localizedSwapLabel", () => {
  it("is filled in all 13 languages and falls back to English", () => {
    const codes = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];
    const labels = codes.map(localizedSwapLabel);
    expect(labels.every((label) => label.trim().length > 0)).toBe(true);
    // Spanish and Portuguese share their words; no other language reuses another's.
    expect(new Set(labels).size).toBe(12);
    expect(localizedSwapLabel("zh-TW")).toBe("較上一張");
    expect(localizedSwapLabel("it-IT")).toBe(localizedSwapLabel("en-US"));
  });
});

describe("localizedRatesDown", () => {
  const codes = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];

  it("says the rates are missing and what is still shown, in all 13 languages", () => {
    const lines = codes.map((code) => localizedRatesDown(code, "Rates request failed: network"));
    expect(lines.every((line) => line.includes(" · "))).toBe(true);
    expect(new Set(lines).size).toBe(codes.length);
    expect(localizedRatesDown("zh-TW", "x")).toBe("即時勝率暫時無法取得 · 僅顯示評級");
    expect(localizedRatesDown("it-IT", "x")).toBe(localizedRatesDown("en-US", "x"));
  });

  it("names the HTTP status when the backend reported one", () => {
    expect(localizedRatesDown("en-US", "Rates request failed: HTTP 429")).toBe(
      "Live rates unavailable (HTTP 429) · grades only",
    );
    expect(localizedRatesDown("de-DE", "Rates request failed: HTTP 503")).toContain("(HTTP 503)");
    expect(localizedRatesDown("en-US", "Rates request failed: error sending request")).not.toContain("HTTP");
  });
});

describe("localizedChampSelect", () => {
  const codes = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];

  it("is filled in all 13 languages, every line", () => {
    for (const code of codes) {
      const labels = localizedChampSelect(code);
      for (const [key, text] of Object.entries(labels)) {
        expect(text.trim().length, `${code} ${key}`).toBeGreaterThan(0);
      }
    }
    expect(new Set(codes.map((code) => localizedChampSelect(code).team)).size).toBe(codes.length);
    expect(localizedChampSelect("zh-TW").own).toBe("你的英雄");
    expect(localizedChampSelect("it-IT")).toEqual(localizedChampSelect("en-US"));
  });

  it("says in every language that the team number covers the player's side only", () => {
    expect(localizedChampSelect("en").teamNote).toContain("your side only");
    expect(localizedChampSelect("zh-TW").teamNote).toContain("僅我方");
  });
});

describe("formatChance", () => {
  it("keeps a small chance from reading as zero", () => {
    // Smolder's silver pool: one better card among 30 is 3.3%, which a whole number turned into "3%",
    // and anything under half a percent into "0%"
    expect(formatChance(1 / 30, "en")).toBe("3.3%");
    expect(formatChance(0.004, "en")).toBe("0.4%");
    expect(formatChance(0.25, "en")).toBe("25.0%");
    expect(formatChance(0.5, "en")).toBe("50.0%");
  });

  it("writes the decimal the player's language writes", () => {
    expect(formatChance(1 / 30, "de")).toBe("3,3%");
  });

  it("says plain 0% only when nothing can beat the best card", () => {
    expect(formatChance(0, "en")).toBe("0%");
    expect(formatChance(1, "en")).toBe("100%");
  });
});

describe("formatRate", () => {
  // The overlay wrote "54.3%" in every language; German, French, Polish, Russian,
  // Turkish, Vietnamese, Spanish and Brazilian Portuguese write a decimal comma.
  it("uses the player's decimal mark", () => {
    expect(formatRate(54.25, "en-US")).toBe("54.3%");
    expect(formatRate(54.25, "de-DE")).toBe("54,3%");
    expect(formatRate(54.25, "fr")).toBe("54,3 %");
    expect(formatRate(54, "zh-TW")).toBe("54.0%");
  });

  it("never groups thousands and keeps one decimal for scores and points", () => {
    expect(formatOneDecimal(1234.56, "de")).toBe("1234,6");
    expect(formatOneDecimal(3, "en")).toBe("3.0");
  });
});

describe("localizedItemSetLabels", () => {
  const codes = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];

  it("provides augmentSynergy and all item set labels in all 13 languages", () => {
    for (const code of codes) {
      const labels = localizedItemSetLabels(code);
      expect(labels.augmentSynergy.trim().length, `${code} augmentSynergy`).toBeGreaterThan(0);
      expect(labels.start.trim().length, `${code} start`).toBeGreaterThan(0);
      expect(labels.later.trim().length, `${code} later`).toBeGreaterThan(0);
    }
    expect(localizedItemSetLabels("zh-TW").augmentSynergy).toBe("增幅搭配裝備");
    expect(localizedItemSetLabels("en").augmentSynergy).toBe("Augment synergy");
  });
});
