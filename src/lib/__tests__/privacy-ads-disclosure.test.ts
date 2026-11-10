import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// AdSense program policy: a publisher's privacy policy must say that third
// parties, including Google, use cookies to serve ads based on prior visits,
// and must link to Google's ad settings so visitors can opt out.
const MESSAGES = join(process.cwd(), "messages");
const PAGE = join(process.cwd(), "src/app/[locale]/privacy/page.tsx");

describe("privacy page: AdSense third-party cookie disclosure", () => {
  const locales = readdirSync(MESSAGES).filter((f) => f.endsWith(".json"));

  it.each(locales)("%s has the disclosure with one opt-out link", (file) => {
    const privacy = JSON.parse(readFileSync(join(MESSAGES, file), "utf8")).privacy;
    const text: string = privacy.s4Optout;
    expect(typeof text).toBe("string");
    expect(text).toContain("Google");
    expect(text.match(/<link>[^<]+<\/link>/g)).toHaveLength(1);
  });

  it("renders the opt-out link to Google's ad settings in the Cookies section", () => {
    const src = readFileSync(PAGE, "utf8");
    expect(src).toContain('t.rich("s4Optout"');
    expect(src).toContain("https://adssettings.google.com");
  });
});
