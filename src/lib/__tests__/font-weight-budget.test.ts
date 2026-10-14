import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Page-weight guard: every page pulls the self-hosted Latin webfonts, so one
 * oversized file costs every visitor on a phone. Each Barlow weight is ~22KB
 * (the Inter badge font was retired 2026-10-14: badges use Barlow Condensed).
 */
const FONT_DIR = path.join(process.cwd(), "public/fonts");
const MAX_BYTES = 40 * 1024;

describe("self-hosted webfonts", () => {
  const files = readdirSync(FONT_DIR).filter((f) => f.endsWith(".woff2"));

  test("are all woff2", () => {
    expect(readdirSync(FONT_DIR).filter((f) => !f.endsWith(".woff2"))).toEqual([]);
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files)("%s stays under 40KB", (file) => {
    expect(statSync(path.join(FONT_DIR, file)).size).toBeLessThanOrEqual(MAX_BYTES);
  });
});
