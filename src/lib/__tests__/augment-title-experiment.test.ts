import { readFileSync } from "node:fs";
import { createTranslator } from "use-intl/core";
import { describe, expect, test, vi } from "vitest";
import { routing } from "@/i18n/routing";
import { generateMetadata } from "@/app/[locale]/augments/[slug]/page";
import * as weapon from "@/lib/augments/weapon-of-destiny";
import { languageAlternates } from "@/lib/site";

const messages = (locale: string) => JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) =>
    createTranslator({ locale, messages: messages(locale), namespace, onError(error) { throw error; } }),
  setRequestLocale: () => undefined,
}));

const metadata = (locale: string, slug: string) => generateMetadata({ params: Promise.resolve({ locale, slug }) });
const target = "weapon-of-destiny";

describe("single English augment title experiment", () => {
  test("the item upgrades on this page have a concise title and the same canonical and alternates", async () => {
    const meta = await metadata("en", target);
    expect(meta.title).toBe("Weapon of Destiny – ARAM Mayhem Item Upgrades");
    expect(meta.openGraph?.title).toBe(meta.title);
    expect(meta.twitter?.title).toBe(meta.title);
    expect(meta.alternates?.canonical).toBe(`https://wasfun.lol/augments/${target}`);
    expect(meta.alternates?.languages).toEqual(languageAlternates(`/augments/${target}`));
    expect(meta.robots).toBeUndefined();
  });

  test("both comparison pages still use the original English title", async () => {
    for (const [slug, name] of [["tickle-monster", "Tickle Monster"], ["jeweled-gauntlet", "Jeweled Gauntlet"]]) {
      const meta = await metadata("en", slug);
      expect(meta.title).toBe(messages("en").augments.metaDetailTitle.replace("{name}", name));
    }
  });

  test("every other language keeps its localized title template", async () => {
    for (const locale of routing.locales.filter((code) => code !== "en")) {
      const meta = await metadata(locale, target);
      const t = messages(locale).augments;
      expect(meta.title, locale).toContain(t.metaDetailTitle.split("{name}")[1]);
      expect(meta.alternates?.canonical).toBe(`https://wasfun.lol/${locale}/augments/${target}`);
    }
  });

  test("falls back if the item upgrades are unavailable", async () => {
    const mock = vi.spyOn(weapon, "readWodConstants").mockReturnValue(null);
    try {
      const meta = await metadata("en", target);
      expect(meta.title).toBe(messages("en").augments.metaDetailTitle.replace("{name}", "Weapon of Destiny"));
    } finally {
      mock.mockRestore();
    }
  });
});
