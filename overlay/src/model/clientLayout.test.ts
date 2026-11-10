import { describe, expect, it } from "vitest";
import { BENCH_SLOTS, benchSlot, boxStyle, teamMark, teamRow } from "./clientLayout";

describe("benchSlot", () => {
  it("steps the client's ten slots left to right inside the strip", () => {
    const first = benchSlot(0)!;
    const last = benchSlot(BENCH_SLOTS - 1)!;
    expect(first.x).toBeCloseTo(562 / 2048, 6);
    expect(last.x + last.w).toBeCloseTo((834 + 94 * 9 + 79 - 272) / 2048, 6);
    expect(benchSlot(1)!.x - first.x).toBeCloseTo(94 / 2048, 6);
    expect(first.y + first.h).toBeLessThan(0.1);
  });

  it("has no slot past the strip", () => {
    expect(benchSlot(-1)).toBeNull();
    expect(benchSlot(BENCH_SLOTS)).toBeNull();
    expect(benchSlot(1.5)).toBeNull();
  });
});

describe("teamRow", () => {
  it("puts a lone player where the client drew one", () => {
    const row = teamRow(0, 1)!;
    expect(row.y + row.h / 2).toBeCloseTo(470.5 / 1152, 6);
  });

  it("stacks five rows edge to edge around the same centre, inside the window", () => {
    const rows = [0, 1, 2, 3, 4].map((index) => teamRow(index, 5)!);
    expect(rows[2].y + rows[2].h / 2).toBeCloseTo(470.5 / 1152, 6);
    rows.slice(1).forEach((row, index) => expect(row.y).toBeCloseTo(rows[index].y + rows[index].h, 6));
    expect(rows[0].y).toBeGreaterThan(0.1);
    expect(rows[4].y + rows[4].h).toBeLessThan(0.9);
  });

  it("has no row outside the team", () => {
    expect(teamRow(5, 5)).toBeNull();
    expect(teamRow(0, 0)).toBeNull();
    expect(teamRow(0, 6)).toBeNull();
  });
});

describe("teamMark", () => {
  it("sits right of each row's separator lines, at the row's height", () => {
    [0, 1, 2, 3, 4].forEach((index) => {
      const row = teamRow(index, 5)!;
      const mark = teamMark(index, 5)!;
      expect(mark.x).toBeGreaterThan(row.x + row.w);
      expect(mark.y).toBeCloseTo(row.y, 6);
      expect(mark.h).toBeCloseTo(row.h, 6);
      expect(mark.x + mark.w).toBeLessThan(0.75);
    });
    expect(teamMark(5, 5)).toBeNull();
  });
});

describe("boxStyle", () => {
  it("is CSS percentages of the panel's window", () => {
    expect(boxStyle({ x: 0.5, y: 0.25, w: 0.1, h: 0.05 })).toEqual({
      left: "50.000%",
      top: "25.000%",
      width: "10.000%",
      height: "5.000%",
    });
  });
});
