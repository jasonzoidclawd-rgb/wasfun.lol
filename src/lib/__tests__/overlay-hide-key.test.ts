import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";

// A player asked for a key to hide the overlay (visitor report, 2026-11-30):
// the key already existed but the /overlay page never named it. The page must
// name the key the overlay actually registers, in every language.
const root = process.cwd();
const visibility = readFileSync(path.join(root, "overlay/src-tauri/src/visibility.rs"), "utf8");
const shortcutKey = visibility.match(/pub const SHORTCUT_KEY: &str = "([^"]+)";/)?.[1];

describe("/overlay names the hide key", () => {
  it("reads the key from the overlay's own code", () => {
    expect(shortcutKey).toBe("Home");
  });

  it("names that key in every language", () => {
    for (const locale of routing.locales) {
      const messages = JSON.parse(readFileSync(path.join(root, `messages/${locale}.json`), "utf8"));
      const line: string | undefined = messages.overlay?.setupHideKey;
      expect(line, locale).toBeTruthy();
      expect(line, locale).toContain(shortcutKey!);
    }
  });

  it("shows the line in the setup list", () => {
    const page = readFileSync(path.join(root, "src/app/[locale]/overlay/page.tsx"), "utf8");
    expect(page).toContain('t("setupHideKey")');
  });
});
