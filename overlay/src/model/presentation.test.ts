import { describe, expect, it } from "vitest";
import { GRADE_TIERS, localizedHardWarning, localizedNoData } from "./presentation";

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
