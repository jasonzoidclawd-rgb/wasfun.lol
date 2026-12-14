import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { OverlayDataSection } from "./OverlayDataSection";
import { emptyOverlayData, PARTICIPANT_FIELDS, type OverlayData } from "@/lib/vitals/overlay-data";

it("keeps Windows first-week counts separate from downloads and labels incomplete observation", () => {
  const base = emptyOverlayData(new Date("2026-12-14T05:10:00Z"), "ok");
  const render = (data: OverlayData) => renderToStaticMarkup(createElement(OverlayDataSection, { data }));
  const zero = { registered: 0, shared: 0, graded: 0, repeat: 0 };
  const html = render({ ...base, source: "bigquery", windowsFirstWeek: {
    cn: { registered: 14, shared: 11, graded: 5, repeat: 2 }, other: zero, unknown: { ...zero, registered: 42 },
  } });
  expect(html).toContain("China (CN)</th><td>14</td><td>11</td><td>5</td><td>2</td>");
  expect(html).toContain("Other known</th><td>0</td>");
  expect(html).toContain("Unknown</th><td>42</td>");
  expect(html).toContain("28 days");
  expect(html).toContain("less than seven days");
  expect(html).toContain("WeGame");
  expect(html).toContain("Taipei");
  for (const source of ["supabase", "bigquery"] as const) {
    const missing = render({ ...base, source });
    expect(missing).toContain("First-week counts unavailable");
    expect(missing).not.toContain("China (CN)</th>");
  }
});

it("shows each count with its denominator, a gap as a dash, and no win rate", () => {
  const data: OverlayData = {
    status: "ok", at: "2026-11-27T02:30:00Z", games: 30_606, bySource: { ownedHistory: 1_581, snowball: 29_025 }, screenGames: 673,
    byPatch: [{ patch: "26.23", games: 28_273 }, { patch: "26.22", games: null }],
    days: [{ day: "2026-11-26", games: 900, partial: false }, { day: "2026-11-27", games: 12, partial: true }],
    participants: 306_060,
    fields: PARTICIPANT_FIELDS.map(({ column, label }) => ({ column, label, filled: column === "heals_on_teammates" ? 0 : column === "damage_taken" ? 292_240 : null })),
    rounds: { total: 2_693, selected: 2_600, graded: null }, batches: { processed: 5_561, stored: 0, quarantined: 0 },
    uploaders: 52, versions: [{ version: "0.3.12", devices: 31 }, { version: "not reported", devices: 1 }],
  };
  const html = renderToStaticMarkup(createElement(OverlayDataSection, { data }));
  expect(html).toContain("1,581 of 30,606 (5.2%)");
  expect(html).toContain("292,240 of 306,060 (95.5%)");
  expect(html).toContain("0 of 306,060 (0%)");
  expect(html).toContain("— of 30,606");
  expect(html).toContain("2026-11-27 (so far)");
  expect(html.replace("Win rates are not shown here.", "")).not.toMatch(/win rate/i);
  expect(html.indexOf("2026-11-27")).toBeLessThan(html.indexOf("2026-11-26"));
});
