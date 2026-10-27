import { describe, expect, test } from "vitest";
import { compactCount } from "@/lib/stats/compact-count";

describe("compactCount", () => {
  test("keeps small counts whole and thousands as k", () => {
    expect(compactCount(323)).toBe("323");
    expect(compactCount(8_340)).toBe("8.3k");
    expect(compactCount(17_300)).toBe("17k");
    expect(compactCount(514_000)).toBe("514k");
  });

  // Bug report 2026-10-26: Jhin's Plan tab read "1547k games" and "1312k games".
  test("switches to M from a million, never four-digit k", () => {
    expect(compactCount(1_547_000)).toBe("1.5M");
    expect(compactCount(1_312_400)).toBe("1.3M");
    expect(compactCount(999_700)).toBe("1.0M");
    expect(compactCount(12_400_000)).toBe("12M");
  });

  test("never rounds up into a longer unit label", () => {
    expect(compactCount(9_960)).toBe("10k");
    expect(compactCount(999_400)).toBe("999k");
  });
});
