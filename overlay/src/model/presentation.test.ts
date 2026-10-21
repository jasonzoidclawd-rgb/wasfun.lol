import { describe, expect, it } from "vitest";
import { GRADE_TIERS, cardBadge, localizedHardWarning, localizedNoData } from "./presentation";

describe("GRADE_TIERS", () => {
  it("shows the site's S+ to C scale, best grade first", () => {
    const grades = ["hot", "strong", "steady", "average", "weak"] as const;
    expect(grades.map((grade) => GRADE_TIERS[grade].tier)).toEqual(["S+", "S", "A", "B", "C"]);
  });
});

describe("badge labels", () => {
  it("speaks the player's language and falls back to English", () => {
    expect(localizedNoData("zh-TW")).toBe("尚無資料");
    expect(localizedHardWarning("zh-TW")).toBe("不適合此英雄");
    expect(localizedHardWarning("fr-FR")).toBe("Doesn't fit");
  });
});

describe("cardBadge", () => {
  it("grades a card the pool accepts", () => {
    expect(cardBadge([])).toBe("grade");
    expect(cardBadge(["kit-mismatch"])).toBe("grade");
  });

  it("warns when the card does not fit the champion's kit", () => {
    expect(cardBadge(["hard-incompatible", "excluded:tag-mismatch"])).toBe("kit-warning");
    expect(cardBadge(["hard-incompatible", "excluded:resource-mismatch"])).toBe("kit-warning");
  });

  it("shows nothing for a card that was most likely misread", () => {
    expect(cardBadge(["hard-incompatible", "excluded:wrong-rarity"])).toBe("hidden");
    expect(cardBadge(["hard-incompatible", "excluded:not-in-residual-pool"])).toBe("hidden");
  });
});
