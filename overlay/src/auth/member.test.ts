import { describe, expect, test } from "vitest";
import { overlayTier } from "./member";

describe("overlayTier", () => {
  test("a linked VIP device is vip", () => {
    expect(overlayTier({ enabled: true, accessKind: "vip" })).toBe("vip");
  });

  test("Member and the Member trial are member", () => {
    expect(overlayTier({ enabled: true, accessKind: "member" })).toBe("member");
    expect(overlayTier({ enabled: true, accessKind: "trial" })).toBe("member");
  });

  test("unlinked, switched off, unknown kinds and one-game trial leases are free", () => {
    expect(overlayTier(null)).toBe("free");
    expect(overlayTier({ enabled: false, accessKind: "vip" })).toBe("free");
    expect(overlayTier({ enabled: true })).toBe("free");
    expect(overlayTier({ enabled: true, accessKind: "trial-lease" })).toBe("free");
  });
});
