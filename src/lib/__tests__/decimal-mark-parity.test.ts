import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import registry from "@/i18n/locales.json";
import { formatUpTo } from "@/lib/i18n/format-decimal";

/**
 * scripts/export_public_catalog.py writes numbers into the localized augment
 * descriptions it publishes. Its list of comma-decimal languages must give the
 * mark the site's own formatter gives, or one page would mix "7,5" and "7.5".
 */
describe("the exporter's decimal mark matches the site's", () => {
  const source = readFileSync(path.join(process.cwd(), "scripts", "export_public_catalog.py"), "utf8");
  const block = /COMMA_DECIMAL_LOCALES = frozenset\(\{([^}]*)\}\)/.exec(source);
  const comma = new Set((block?.[1] ?? "").split(",").map((key) => key.trim().replace(/"/g, "")).filter(Boolean));

  it("finds the exporter's list", () => {
    expect(comma.size).toBeGreaterThan(0);
  });

  it.each(registry.locales.map((row) => [row.code, row.key] as const))("%s", (code, key) => {
    expect(comma.has(key)).toBe(formatUpTo(7.5, 2, code).includes(","));
  });
});
