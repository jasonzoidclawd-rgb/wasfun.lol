import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

// Owner decision 2026-10-14: tier and grade letters use the Claude Design
// grade face (Barlow Condensed 800, the display font) across the project.
describe("tier and grade typography", () => {
  const css = read("src/styles/globals.css");
  const rule = (selector: string) => css.match(new RegExp(`\\${selector}\\s*\\{[^}]*\\}`))?.[0] ?? "";

  test.each([".tier-label", ".tier-mini", ".grade-chip"])("%s uses the display font", (selector) => {
    expect(rule(selector)).toContain("var(--font-display)");
  });

  test("the web app no longer ships Inter for badges", () => {
    expect(css).not.toContain("--font-badge");
    expect(read("src/app/[locale]/layout.tsx")).not.toContain("inter-latin.woff2");
  });

  test("overlay grade badges use the bundled display font", () => {
    const app = read("overlay/src/App.css");
    const fonts = read("overlay/src/fonts.css");
    expect(app).not.toContain('"Inter"');
    expect(fonts).toMatch(/@font-face\s*\{[^}]*"Barlow Condensed"[^}]*800/);
    expect(app).toContain('@import "./fonts.css"');
    expect(read("overlay/src/app/main.css")).toContain('@import "../fonts.css"');
    for (const selector of [".badge-tier", ".badge-grade"]) {
      expect(app.match(new RegExp(`\\${selector}\\s*\\{[^}]*\\}`))?.[0]).toContain("var(--mw-font-display)");
    }
  });
});
