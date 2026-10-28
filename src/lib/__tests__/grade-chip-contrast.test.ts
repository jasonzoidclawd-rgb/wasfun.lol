/** Site-wide gate: every letter chip clears 4.5:1 contrast in both themes and carries its letter as text. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, test } from "vitest";
import { LetterChip } from "@/components/grades/LetterChip";

const css = readFileSync(path.join(process.cwd(), "src/styles/globals.css"), "utf-8");

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** CSS `color-mix(in srgb, a pct%, b)` */
const mix = (a: string, pct: number, b: string) => toHex(hex(a).map((v, i) => (v * pct) / 100 + (hex(b)[i] * (100 - pct)) / 100));

/** the grade colour each tier class sets: `.tier-strong { --g: #ff8c00; …` */
function tierColor(cls: string): string {
  const m = css.match(new RegExp(`\\.${cls}\\s*\\{\\s*--g:\\s*(#[0-9a-f]{6})`, "i"));
  if (!m) throw new Error(`no --g on .${cls}`);
  return m[1];
}

function luminance(h: string): number {
  const c = hex(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const pct = (name: string, scope: string): number => {
  const m = css.slice(css.indexOf(scope)).match(new RegExp(`${name}:\\s*(\\d+)%`));
  if (!m) throw new Error(`no ${name} in ${scope}`);
  return Number(m[1]);
};

describe("letter chip contrast", () => {
  const GRADE_CLASS = ["tier-god", "tier-strong", "tier-good", "tier-avg", "tier-weak"];
  // the chip's fill is the grade colour at 14% over the card (.tier-* --tier-fill)
  for (const [theme, scope, inkMix, cardBg] of [
    ["dark", ":root {\n  --font-tier", "#ffffff", "#13111b"],
    ["light", '[data-theme="light"]', "#000000", "#ffffff"],
  ] as const) {
    test(`${theme}: every grade's letter on its tinted fill, and on the card when outlined, ≥ 4.5:1`, () => {
      const keep = pct("--grade-ink-pct", scope);
      for (const cls of GRADE_CLASS) {
        const g = tierColor(cls);
        const ink = mix(g, keep, inkMix);
        const fill = mix(g, 14, cardBg);
        expect(contrast(ink, fill), `${theme} ${cls} ink on fill`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink, cardBg), `${theme} ${cls} ink on card (outlined)`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  test("one palette per letter: the chip wears the champion tier badge for its letter", () => {
    const html = (letter: "S+" | "S" | "A" | "B" | "C" | "D") => renderToStaticMarkup(createElement(LetterChip, { letter, label: letter }));
    expect(html("S+")).toMatch(/class="grade-chip tier-god /);
    expect(html("S+")).toContain(">S+<");
    expect(html("S")).toMatch(/class="grade-chip tier-strong /);
    expect(html("A")).toMatch(/class="grade-chip tier-good /);
    expect(html("B")).toMatch(/class="grade-chip tier-avg /);
    expect(html("C")).toMatch(/class="grade-chip tier-weak /);
    expect(html("D")).toMatch(/class="grade-chip tier-weak /);
  });

  test("the chip carries its letter as text and its meaning as a label", () => {
    const html = renderToStaticMarkup(createElement(LetterChip, { letter: "S", estimated: true, label: "Grade S, estimated" }));
    expect(html).toContain(">S<");
    expect(html).toContain('aria-label="Grade S, estimated"');
    expect(html).toContain("is-dashed");
  });
});
