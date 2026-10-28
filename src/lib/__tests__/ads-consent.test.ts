import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { adsenseAccountMeta, adsensePublisherId, adsTxt, adUnitId, railAllowed } from "../ads/adsense";
import { parseStoredConsent, shouldLoadAds } from "../ads/consent";

describe("ad gating", () => {
  test("ads never load unless the build flag is explicitly 'true'", () => {
    expect(shouldLoadAds(undefined)).toBe(false);
    expect(shouldLoadAds("false")).toBe(false);
    expect(shouldLoadAds("1")).toBe(false);
    expect(shouldLoadAds("true")).toBe(true);
  });

  test("stored analytics consent parses only the known values", () => {
    expect(parseStoredConsent("granted")).toBe("granted");
    expect(parseStoredConsent("denied")).toBe("denied");
    expect(parseStoredConsent("yes")).toBeNull();
    expect(parseStoredConsent(null)).toBeNull();
  });

  test("the slot still renders nothing for members and nothing on the Pick screen", () => {
    const slot = readFileSync("src/components/ads/AdSlot.tsx", "utf8");
    const v3 = readFileSync("src/components/ads/V3AdSlot.tsx", "utf8");
    expect(slot).toMatch(/if \(member \|\| !adsLive\) return null;/);
    expect(slot).toMatch(/plan === "free"/);
    expect(v3).toMatch(/\^\\\/pick/);
  });
});

describe("AdSense identity", () => {
  test("accepts only a ca-pub client id", () => {
    expect(adsensePublisherId("ca-pub-1234567890123456")).toBe("pub-1234567890123456");
    expect(adsensePublisherId(" ca-pub-1234567890123456 ")).toBe("pub-1234567890123456");
    expect(adsensePublisherId("pub-1234567890123456")).toBeNull();
    expect(adsensePublisherId("ca-pub-12ab")).toBeNull();
    expect(adsensePublisherId(undefined)).toBeNull();
  });

  test("ads.txt names Google as a direct seller for the publisher", () => {
    expect(adsTxt("pub-1234567890123456")).toBe("google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
  });

  test("the site-review meta tag appears only with a valid client id", () => {
    expect(adsenseAccountMeta("ca-pub-1234567890123456")).toEqual({ "google-adsense-account": "ca-pub-1234567890123456" });
    expect(adsenseAccountMeta(undefined)).toEqual({});
    expect(adsenseAccountMeta("nonsense")).toEqual({});
  });
});

describe("ad units and the side rail", () => {
  test("an ad unit id is plain digits", () => {
    expect(adUnitId("1234567890")).toBe("1234567890");
    expect(adUnitId(" 1234567890 ")).toBe("1234567890");
    expect(adUnitId("v3-home")).toBeNull();
    expect(adUnitId("ca-pub-1234567890123456")).toBeNull();
    expect(adUnitId(undefined)).toBeNull();
  });

  test("the rail is allowed on public reference pages only", () => {
    for (const p of ["/", "/champions", "/champions/yasuo", "/champions/yasuo/plan", "/augments", "/augments/twin-fire", "/tier-list/gold", "/items", "/patch-notes", "/headliners"]) {
      expect(railAllowed(p), p).toBe(true);
    }
    for (const p of ["/pick", "/pick/yasuo", "/plan", "/advisor", "/account", "/membership", "/plans", "/overlay", "/feedback", "/admin", "/championsx"]) {
      expect(railAllowed(p), p).toBe(false);
    }
  });
});
