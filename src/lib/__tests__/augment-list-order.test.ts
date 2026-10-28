import { describe, expect, it } from "vitest";
import { byRate } from "@/lib/augments/list-order";

const row = (name: string, wr: number | null, thin: boolean, pr: number | null = null) => ({ name, wr, pr, thin });

describe("augment list order", () => {
  it("ranks thin rows after every measured one, then by the chosen rate", () => {
    const rows = [row("Thin high", 61, true), row("B", 52, false), row("A", 55, false), row("None", null, false)];
    expect(rows.sort(byRate("wr")).map((r) => r.name)).toEqual(["A", "B", "None", "Thin high"]);
  });

  it("orders by pick rate when asked", () => {
    const rows = [row("low", 50, false, 1), row("thin", 50, true, 9), row("high", 50, false, 5)];
    expect(rows.sort(byRate("pr")).map((r) => r.name)).toEqual(["high", "low", "thin"]);
  });
});
