/**
 * WASFUN.LOL's Discord and YouTube channels are linked from the home page and
 * the footer in every language, Chinese readers get the Mandarin channel, the
 * site graph names them as sameAs, and each click is counted by channel and
 * place. The URLs themselves were opened by hand on 2026-11-26 (channels.ts).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { routing } from "@/i18n/routing";
import { COMMUNITY_CHANNELS, communityLinks, communityProfiles } from "@/lib/community/channels";
import { buildSiteJsonLd } from "@/lib/seo/site-graph";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";
import { isClickEvent, resetAnalyticsSenderForTests, setAnalyticsSenderForTests, track } from "@/lib/analytics";

const DISCORD = "https://discord.gg/aW7hDuS264";
const YOUTUBE_ZH = "https://www.youtube.com/@wasfunlol";
const YOUTUBE_EN = "https://www.youtube.com/@wasfunlol_en";
const INSTAGRAM = "https://www.instagram.com/wasfun.lol/";
const X = "https://x.com/wasfun_lol";
const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetAnalyticsSenderForTests();
});

describe("which channel each language gets", () => {
  test("every language gets the Discord invite, a YouTube channel, Instagram and X", () => {
    for (const locale of routing.locales) {
      const links = communityLinks(locale);
      expect(links.map((l) => l.channel)).toEqual(["discord", "youtube", "instagram", "x"]);
      expect(links[0].href).toBe(DISCORD);
    }
  });

  test("Chinese readers get the Mandarin channel, everyone else the English one", () => {
    for (const locale of routing.locales) {
      const youtube = communityLinks(locale).find((l) => l.channel === "youtube")!.href;
      expect(youtube).toBe(locale === "zh-TW" || locale === "zh-CN" ? YOUTUBE_ZH : YOUTUBE_EN);
    }
  });

  test("only finished channels on https hosts we checked, linked by handle", () => {
    const hosts = new Set(communityProfiles().map((url) => new URL(url).host));
    expect([...hosts].sort()).toEqual(["discord.gg", "www.instagram.com", "www.youtube.com", "x.com"]);
    expect(communityProfiles()).toEqual([DISCORD, YOUTUBE_EN, YOUTUBE_ZH, INSTAGRAM, X]);
    for (const { urls } of COMMUNITY_CHANNELS) {
      for (const url of Object.values(urls)) expect(url.startsWith("https://")).toBe(true);
    }
  });
});

describe("where the links are", () => {
  test("the Organization in the site graph lists the channels as sameAs", () => {
    const org = (buildSiteJsonLd("en", "x")["@graph"] as Record<string, unknown>[])[0];
    expect(org["@type"]).toBe("Organization");
    expect(org.sameAs).toEqual([DISCORD, YOUTUBE_EN, YOUTUBE_ZH, INSTAGRAM, X]);
  });

  test("the home page and the footer render the links, counted by channel and place", () => {
    expect(read("src/app/[locale]/page.tsx")).toContain("<CommunityCard locale={locale} />");
    const card = read("src/components/home/CommunityCard.tsx");
    expect(card).toContain('data-track="community_click"');
    expect(card).toContain('data-track-from="home"');
    const footer = read("src/components/ui/Footer.tsx");
    expect(footer).toContain("communityLinks(await getLocale())");
    expect(footer).toContain('data-track-from="footer"');
    expect(footer).toContain("data-track-channel={link.channel}");
  });

  test("every language has the copy, and the brand is written WASFUN.LOL", () => {
    for (const locale of routing.locales) {
      const messages = JSON.parse(read(`messages/${locale}.json`));
      for (const key of ["communityKicker", "communityTitle", "communityBody", "communityDiscord", "communityYoutube"]) {
        expect(messages.home[key], `${locale} home.${key}`).toBeTruthy();
      }
      expect(messages.footer.communityTitle, locale).toBeTruthy();
      expect(messages.home.communityTitle).toContain("WASFUN.LOL");
    }
  });

  test("llms.txt lists the channels", () => {
    const text = buildLlmsTxt({ champions: [], augments: [], riotDisclaimer: "x" });
    expect(text).toContain("## Community");
    expect(text).toContain(`- [Discord](${DISCORD})`);
    expect(text).toContain(`- [YouTube](${YOUTUBE_EN})`);
    expect(text).toContain(`- [YouTube](${YOUTUBE_ZH})`);
    expect(text).toContain(`- [Instagram](${INSTAGRAM})`);
    expect(text).toContain(`- [X](${X})`);
  });
});

describe("counting the clicks", () => {
  test("a click keeps its channel and place, and nothing else", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "abc123xyz0");
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    expect(isClickEvent("community_click")).toBe(true);
    track("community_click", { channel: "discord", from: "home" });
    track("community_click", { channel: "youtube", from: "footer" });
    track("community_click", { channel: "instagram", from: "footer" });
    track("community_click", { channel: "https://evil.test", from: "home" });
    track("community_click", { channel: "discord", from: "somewhere" });
    expect(sender.mock.calls).toEqual([
      ["community_click", { channel: "discord", from: "home" }],
      ["community_click", { channel: "youtube", from: "footer" }],
      ["community_click", { channel: "instagram", from: "footer" }],
      ["community_click"],
      ["community_click"],
    ]);
  });
});
