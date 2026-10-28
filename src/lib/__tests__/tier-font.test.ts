import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

// Owner decision 2026-10-14: tier and grade letters use Oswald 700
// across the project (Barlow Condensed was rejected for badges), framed in the
// augment chrome ring.
describe("tier and grade typography", () => {
  const css = read("src/styles/globals.css");
  const rule = (selector: string) => css.match(new RegExp(`\\${selector}\\s*\\{[^}]*\\}`))?.[0] ?? "";

  test.each([".tier-label", ".tier-mini", ".grade-chip"])("%s uses the tier font", (selector) => {
    expect(rule(selector)).toContain("var(--font-tier)");
  });

  test("the tier font is a plain :root token backed by the bundled file", () => {
    expect(css).toMatch(/:root\s*\{[^}]*--font-tier:\s*var\(--font-oswald\)/);
    expect(read("src/app/[locale]/layout.tsx")).toContain("oswald-700.woff2");
  });

  test("the web app no longer ships Inter for badges", () => {
    expect(css).not.toContain("--font-badge");
    expect(read("src/app/[locale]/layout.tsx")).not.toContain("inter-latin.woff2");
  });

  test("overlay grade badges use the bundled tier font", () => {
    // The lean overlay (overlay/src/overlay) carries its own Latin Oswald file.
    const overlay = read("overlay/src/overlay/overlay.css");
    expect(overlay).not.toContain('"Inter"');
    expect(overlay).toMatch(/@font-face\s*\{[^}]*"Oswald"[^}]*oswald-latin-600\.woff2/);
    expect(overlay.match(/\.badge-tier\s*\{[^}]*\}/)?.[0]).toContain('"Oswald"');
  });

  test("tier badges wear the augment chrome ring, still under reduced motion", () => {
    expect(css).toMatch(/@property --tier-spin/);
    expect(css).toMatch(/conic-gradient\(from var\(--tier-spin\)[^;]*border-box/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.tier-god, \.tier-strong \{ animation: none; \}/);
    const overlay = read("overlay/src/overlay/overlay.css");
    expect(overlay).toMatch(/\.badge-frame > \.ring\s*\{[^}]*conic-gradient\(/);
    expect(overlay).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.badge-frame > \.ring \{\s*animation: none/);
  });
});
