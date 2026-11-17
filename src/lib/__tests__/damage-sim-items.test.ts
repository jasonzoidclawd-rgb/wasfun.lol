import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * The calculator's items already come from mayhemCatalog, which keeps the
 * base item (id below 100 000) Mayhem sells. An older skip of every base row
 * without a slug dropped 205 of the 230 (Infinity Edge, Rabadon's Deathcap…).
 */
describe("damage calculator item list", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/damage-sim/page.tsx"), "utf-8");

  test("takes the Mayhem catalog as it is, with no id-range skip", () => {
    expect(page).toContain("mayhemCatalog(");
    expect(page).not.toMatch(/id\s*<\s*200_000\s*&&\s*!item\.slug/);
  });
});
