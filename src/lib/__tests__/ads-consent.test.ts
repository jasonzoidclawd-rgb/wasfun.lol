import { existsSync, readFileSync } from "node:fs";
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
    expect(slot).toMatch(/if \(member \|\| !adSlotsOn\) return null;/);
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

  test("the rail is allowed on eligible public reference and guide pages only", () => {
    for (const p of ["/", "/champions", "/augments", "/tier-list", "/tier-list/prismatic", "/tier-list/gold", "/tier-list/silver", "/patch-notes", "/guides"]) {
      expect(railAllowed(p), p).toBe(true);
    }
    for (const p of [
      "/pick", "/pick/yasuo", "/plan", "/advisor", "/account", "/membership", "/plans", "/overlay", "/feedback", "/admin",
      "/items", "/items/123", "/headliners", "/headliners/missing", "/tier-list/missing",
      "/championsx", "/champions/yasuo", "/champions/missing", "/champions/yasuo/plan", "/champions/yasuo/plan/", "/champions/yasuo/pool",
      "/augments/twin-fire", "/guides/missing", "/patch-notes/99.99", "/missing-page",
    ]) {
      expect(railAllowed(p), p).toBe(false);
    }
    expect(railAllowed("/augments/twin-fire", "/augments/twin-fire")).toBe(true);
    expect(railAllowed("/champions/yasuo", "/champions/yasuo")).toBe(true);
    expect(railAllowed("/guides/best-augments-for-mages", "/guides/best-augments-for-mages")).toBe(true);
    expect(railAllowed("/patch-notes/26.24", "/patch-notes/26.24")).toBe(true);
    expect(railAllowed("/items/123", "/items/124")).toBe(false);
  });
});

describe("production build settings (.env.production)", () => {
  const settings = Object.fromEntries(
    readFileSync(".env.production", "utf8")
      .split("\n")
      .filter((line) => line.trim() && !line.trimStart().startsWith("#"))
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
      }),
  );

  test("holds only public NEXT_PUBLIC_ values, never secrets", () => {
    for (const key of Object.keys(settings)) expect(key).toMatch(/^NEXT_PUBLIC_[A-Z0-9_]+$/);
  });

  test("names a valid AdSense publisher for the site-review meta tag", () => {
    expect(adsensePublisherId(settings.NEXT_PUBLIC_ADSENSE_CLIENT)).toBe("pub-3605957424730683");
  });

  test("serves a fixed root ads.txt even if the build host overrides the publisher env", () => {
    const publisherId = adsensePublisherId(settings.NEXT_PUBLIC_ADSENSE_CLIENT);
    expect(publisherId).not.toBeNull();
    expect(readFileSync("public/ads.txt", "utf8")).toBe(adsTxt(publisherId!));
    expect(existsSync("src/app/ads.txt/route.ts")).toBe(false);
  });

  test("ads stay off unless both a real unit and the switch are set", () => {
    const unit = settings.NEXT_PUBLIC_ADSENSE_SLOT ?? "";
    expect(unit === "" || adUnitId(unit) !== null).toBe(true);
    expect(["true", "false"]).toContain(settings.NEXT_PUBLIC_ADS_ENABLED);
    if (settings.NEXT_PUBLIC_ADS_ENABLED === "true") expect(adUnitId(unit)).not.toBeNull();
  });

  test("turns on Google Analytics with the wasfun.lol web stream id", () => {
    // GA4 property wasfun.lol, web stream 16383609006 (#422); without it gtag.js never loads.
    expect(settings.NEXT_PUBLIC_GA_MEASUREMENT_ID).toBe("G-SGQB8TSV1F");
  });

  test("names the Google tag container for the same stream", () => {
    expect(settings.NEXT_PUBLIC_GTM_CONTAINER_ID).toBe("GTM-5984B79Q");
  });
});
