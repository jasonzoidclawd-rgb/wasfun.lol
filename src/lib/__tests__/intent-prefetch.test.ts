import { readFileSync } from "fs";
import path from "path";
import { describe, expect, test } from "vitest";
import { prefetchMode } from "@/i18n/prefetch-mode";

describe("links fetch the next page when a reader shows intent, not when they scroll past", () => {
  test("a link nobody has pointed at fetches nothing", () => {
    expect(prefetchMode(undefined, false)).toBe(false);
  });

  test("hover, focus or touch turns the router's own prefetch on", () => {
    // null is Next's default ("auto"): the whole page when it is prebuilt
    expect(prefetchMode(undefined, true)).toBeNull();
  });

  test("a link that sets prefetch itself keeps what it asked for", () => {
    expect(prefetchMode(true, false)).toBe(true);
    expect(prefetchMode(false, true)).toBe(false);
    expect(prefetchMode("auto", false)).toBe("auto");
  });

  test("the site's Link is the intent one, so no page can bring the scroll-past prefetch back by accident", () => {
    const source = readFileSync(path.join(process.cwd(), "src/i18n/navigation.ts"), "utf-8");
    expect(source).toContain('export { IntentLink as Link } from "./IntentLink"');
  });
});
