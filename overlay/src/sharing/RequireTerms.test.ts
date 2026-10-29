import { describe, expect, it } from "vitest";
import { termsAccepted } from "./RequireTerms";

describe("termsAccepted", () => {
  it("lets the app run only after the terms were accepted", () => {
    expect(termsAccepted({ consent: "accepted" })).toBe(true);
    expect(termsAccepted({ consent: "pending" })).toBe(false);
    expect(termsAccepted(null)).toBe(false);
  });
});
