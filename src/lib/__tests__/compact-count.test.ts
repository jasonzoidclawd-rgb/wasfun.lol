import { describe, expect, test } from "vitest";
import { compactCount } from "@/lib/stats/compact-count";

describe("compactCount", () => {
  test("keeps small counts whole and thousands as k", () => {
    expect(compactCount(323, "en")).toBe("323");
    expect(compactCount(8_340, "en")).toBe("8.3k");
    expect(compactCount(17_300, "en")).toBe("17k");
    expect(compactCount(514_000, "en")).toBe("514k");
  });

  // Bug report 2026-10-26: Jhin's Plan tab read "1547k games" and "1312k games".
  test("switches to M from a million, never four-digit k", () => {
    expect(compactCount(1_547_000, "en")).toBe("1.5M");
    expect(compactCount(1_312_400, "en")).toBe("1.3M");
    expect(compactCount(999_700, "en")).toBe("1.0M");
    expect(compactCount(12_400_000, "en")).toBe("12M");
  });

  test("never rounds up into a longer unit label", () => {
    expect(compactCount(9_960, "en")).toBe("10k");
    expect(compactCount(999_400, "en")).toBe("999k");
  });

  test("writes the reader's decimal mark", () => {
    expect(compactCount(8_340, "de")).toBe("8,3k");
    expect(compactCount(1_547_000, "fr")).toBe("1,5M");
    expect(compactCount(17_300, "de")).toBe("17k");
  });
});
