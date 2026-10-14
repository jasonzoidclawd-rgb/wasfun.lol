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
    const app = read("overlay/src/App.css");
    const fonts = read("overlay/src/fonts.css");
    expect(app).not.toContain('"Inter"');
    expect(fonts).toMatch(/@font-face\s*\{[^}]*"Oswald"[^}]*700/);
    expect(app).toContain('@import "./fonts.css"');
    expect(read("overlay/src/app/main.css")).toContain('@import "../fonts.css"');
    for (const selector of [".badge-tier", ".badge-grade"]) {
      expect(app.match(new RegExp(`\\${selector}\\s*\\{[^}]*\\}`))?.[0]).toContain("var(--mw-font-tier)");
    }
  });

  test("tier badges wear the augment chrome ring, still under reduced motion", () => {
    expect(css).toMatch(/@property --tier-spin/);
    expect(css).toMatch(/conic-gradient\(from var\(--tier-spin\)[^;]*border-box/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.tier-god, \.tier-strong \{ animation: none; \}/);
    expect(read("overlay/src/App.css")).toMatch(/conic-gradient\(from var\(--tier-spin\)/);
  });
});
