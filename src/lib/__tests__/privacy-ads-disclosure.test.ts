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

  it("has third-party vendor opt-out and Google partner-sites disclosure in every locale", () => {
    for (const file of locales) {
      const messages = JSON.parse(readFileSync(join(MESSAGES, file), "utf8"));
      const text: string = messages.privacy.s4ThirdParty;
      expect(typeof text, `${file}: s4ThirdParty`).toBe("string");
      expect(text, `${file}: s4ThirdParty`).toContain("Google");
      expect(text.match(/<aboutads>[^<]+<\/aboutads>/g), `${file}: aboutads`).toHaveLength(1);
      expect(text.match(/<partner>[^<]+<\/partner>/g), `${file}: partner`).toHaveLength(1);
    }
  });

  it("renders the opt-out link to Google's ad settings in the Cookies section", () => {
    const src = readFileSync(PAGE, "utf8");
    expect(src).toContain('t.rich("s4Optout"');
    expect(src).toContain("https://adssettings.google.com");
    expect(src).toContain('t.rich("s4ThirdParty"');
    expect(src).toContain("https://www.aboutads.info/choices/");
    expect(src).toContain("https://policies.google.com/technologies/partner-sites");
  });

  it.each(locales)("%s reflects Paddle billing in privacy and terms copy", (file) => {
    const messages = JSON.parse(readFileSync(join(MESSAGES, file), "utf8"));
    expect(messages.privacy.s6Body, `${file}: privacy.s6Body`).toContain("Paddle");
    expect(messages.terms.s3Body, `${file}: terms.s3Body`).toContain("Paddle");
  });
});
