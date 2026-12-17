import { describe, expect, it } from "vitest";
import { loadOfferModel } from "@/lib/offer-odds/load";
import { copy } from "./copy";

// Owner rule 2026-11-17: a fitted or borrowed number is not "measured in game".
describe("offer-odds method copy", () => {
  it("names the rarity source the loaded model actually uses", () => {
    const model = loadOfferModel();
    const rarity = copy.methodLines(model.rarityJointSource)[0];
    if (model.rarityJointSource === "aramkit-16.23") expect(rarity).toContain("ARAMKit 16.23");
    else expect(rarity).toContain("overlay");
  });

  it("never calls the fitted weights, the dead-card rule or ARAMKit's table measured in game", () => {
    for (const source of ["aramkit-16.23", "overlay-screens"] as const) {
      const lines = copy.methodLines(source);
      for (const line of lines) expect(line).not.toContain("遊戲內實測");
      expect(lines.find((l) => l.includes("權重"))).toContain("未驗證");
      expect(lines.find((l) => l.includes("不會再出"))).toContain("未驗證");
    }
  });
});
