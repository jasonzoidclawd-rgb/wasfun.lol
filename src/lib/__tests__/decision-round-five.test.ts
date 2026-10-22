import { describe, expect, test } from "vitest";
import { parseDecisionContext } from "../api/decision-validation";
import { DEFAULT_MODEL_CONFIG } from "../decision/model-config";
import { DEFAULT_MODEL_CONFIG as OVERLAY_DEFAULT_MODEL_CONFIG } from "../../../overlay/src/decision/model-config";
import { roundValueFor } from "../decision/round-value";

// 26.21 K/DA Headliner: collecting four Photocards grants an extra augment,
// so a game can hold a fifth pick. Its timing is not tied to a level, so the
// fifth pick carries no round adjustment until real data says otherwise.
function body(round: number) {
  return {
    championSlug: "jhin",
    round,
    screenRarity: "gold",
    mode: "competitive",
    ownedAugmentSlugs: [],
    currentItemIds: [],
    plannedItemIds: [],
    rerollsRemaining: 1,
    goldenRerollAvailable: false,
  };
}

describe("fifth augment pick", () => {
  test("decision requests accept round 5 and still reject 0 and 7", () => {
    expect(parseDecisionContext(body(5))).toMatchObject({ ok: true, context: { round: 5 } });
    expect(parseDecisionContext(body(0))).toMatchObject({ ok: false, error: "round must be 1-6" });
    expect(parseDecisionContext(body(7))).toMatchObject({ ok: false, error: "round must be 1-6" });
  });

  // A player saw six screens in one game: photocard rewards can add two extra picks.
  test("decision requests accept round 6, a second K/DA extra pick, with a neutral round value", () => {
    expect(parseDecisionContext(body(6))).toMatchObject({ ok: true, context: { round: 6 } });
    for (const type of ["quest", "ability", "standalone"] as const) {
      expect(roundValueFor({ type }, 6, DEFAULT_MODEL_CONFIG)).toBe(DEFAULT_MODEL_CONFIG.roundValue.neutral[5]);
      expect(roundValueFor({ type }, 6, DEFAULT_MODEL_CONFIG)).toBe(roundValueFor({ type }, 5, DEFAULT_MODEL_CONFIG));
    }
  });

  test("round 5 has a neutral round value in web and overlay configs", () => {
    for (const type of ["quest", "ability", "standalone"] as const) {
      expect(roundValueFor({ type }, 5, DEFAULT_MODEL_CONFIG)).toBe(0);
    }
    expect(OVERLAY_DEFAULT_MODEL_CONFIG.roundValue).toEqual(DEFAULT_MODEL_CONFIG.roundValue);
  });
});
