import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ANALYTICS_EVENTS,
  isClickEvent,
  enableAnalytics,
  enableGoogleAnalytics,
  INTERNAL_VISITOR_KEY,
  markInternalVisitor,
  resetAnalyticsSenderForTests,
  setAnalyticsSenderForTests,
  track,
  trackingAllowed,
} from "@/lib/analytics";
import { pageTemplate, PAGE_TEMPLATES } from "@/lib/page-template";

describe("analytics gate (Microsoft Clarity)", () => {
  const getItem = vi.fn<() => string | null>();

  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: { getItem },
    });
    getItem.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "abc123xyz0");
  });

  afterEach(() => {
    resetAnalyticsSenderForTests();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("sends nothing until a Clarity project id is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "");
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(enableAnalytics()).toBe(false);
    expect(track("page_view")).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  test("ignores a malformed project id", () => {
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "abc\"><script>");
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(track("page_view")).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  test("sends with a project id and no stored choice (no banner exists)", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(track("entity_search", { result_count: 3 })).toBe(true);
    expect(sender).toHaveBeenCalledWith("entity_search", { result_count: 3 });
  });

  test("a stored denial still opts the visitor out", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    getItem.mockReturnValue("denied");

    expect(enableAnalytics()).toBe(false);
    expect(track("page_view")).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  test("drops properties outside the allowlist shape", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(track("augment_open", { slug: "Not A Slug!" })).toBe(true);
    expect(sender).toHaveBeenCalledWith("augment_open");
  });

  test("installer clicks only report the declared Windows or Mac button and respect opt-out", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    for (const installer of ["windows", "mac"]) {
      expect(track("overlay_cta_click", { installer, href: "ignored", account: "ignored" })).toBe(true);
      expect(sender).toHaveBeenLastCalledWith("overlay_cta_click", { installer });
    }
    track("overlay_cta_click", { installer: "windows?email=ignored" });
    expect(sender).toHaveBeenLastCalledWith("overlay_cta_click");
    getItem.mockReturnValue("denied");
    expect(track("overlay_cta_click", { installer: "windows" })).toBe(false);
    expect(sender).toHaveBeenCalledTimes(3);
    const runtime = readFileSync("src/components/analytics/AnalyticsRuntime.tsx", "utf8");
    expect(runtime).toContain('track("overlay_cta_click", { installer: anchor.dataset.platform })');
    expect(runtime).toContain('anchor.getAttribute("href")?.startsWith("#")');
  });

  test("keeps only the first path segment of an augment page's internal link", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(track("augment_internal_link", { to: "champions" })).toBe(true);
    expect(track("augment_internal_link", { to: "/champions/ahri?x=1" })).toBe(true);
    expect(sender.mock.calls).toEqual([["augment_internal_link", { to: "champions" }], ["augment_internal_link"]]);
    expect(isClickEvent("augment_wiki_link")).toBe(true);
    expect(isClickEvent("signup_complete")).toBe(false);
    expect(isClickEvent(undefined)).toBe(false);
  });

  test("loads the Clarity tag once and queues events with their tags", () => {
    const appended: { id?: string; src?: string; async?: boolean }[] = [];
    vi.stubGlobal("document", {
      createElement: () => ({}),
      getElementById: (id: string) => appended.find((el) => el.id === id) ?? null,
      head: { appendChild: (el: { id?: string }) => appended.push(el) },
    });
    const win = window as unknown as { clarity?: { q?: unknown[][] } };

    expect(track("champion_open", { slug: "ahri" })).toBe(true);
    expect(track("page_view")).toBe(true);

    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({ async: true, src: "https://www.clarity.ms/tag/abc123xyz0" });
    expect(win.clarity?.q).toEqual([
      ["set", "slug", "ahri"],
      ["event", "champion_open"],
      ["event", "page_view"],
    ]);
  });

  test("exposes exactly the launch event allowlist", () => {
    expect(ANALYTICS_EVENTS).toEqual([
      "page_view",
      "entity_search",
      "champion_open",
      "augment_open",
      "overlay_cta_click",
      "signup_start",
      "signup_complete",
      "ad_slot_viewable",
      "ad_slot_filled",
      "ad_slot_unfilled",
      "house_promo_click",
      "augment_wiki_text_open",
      "augment_wiki_link",
      "augment_internal_link",
      "augment_plan_click",
      "overlay_promo_click",
      "scroll_25",
      "scroll_50",
      "scroll_75",
      "section_view",
      "internal_link",
      "locale_switch",
      "community_click",
    ]);
  });
});

describe("Google Analytics 4 gate (loaded through Google Tag Manager)", () => {
  const getItem = vi.fn<() => string | null>();
  let appended: { id?: string; src?: string; async?: boolean }[];
  let dataLayerLengthAtAppend: number[];
  const win = () => window as unknown as { dataLayer?: ArrayLike<unknown>[] };

  beforeEach(() => {
    appended = [];
    dataLayerLengthAtAppend = [];
    vi.stubGlobal("window", { localStorage: { getItem } });
    vi.stubGlobal("document", {
      createElement: () => ({}),
      getElementById: (id: string) => appended.find((el) => el.id === id) ?? null,
      head: {
        appendChild: (el: { id?: string }) => {
          appended.push(el);
          dataLayerLengthAtAppend.push(win().dataLayer?.length ?? 0);
        },
      },
    });
    getItem.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "");
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "GTM-TEST123");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("loads nothing until a GTM container id is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
    expect(win().dataLayer ?? []).toHaveLength(0);
  });

  test("ignores a malformed container id", () => {
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "GTM-1\"><script>");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
    expect(win().dataLayer ?? []).toHaveLength(0);
  });

  test("does not read the old GA measurement id, so it cannot double-load", () => {
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "");
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST123ABC");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
    expect(win().dataLayer ?? []).toHaveLength(0);
  });

  test("a stored denial opts the visitor out", () => {
    getItem.mockReturnValue("denied");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
    expect(win().dataLayer ?? []).toHaveLength(0);
  });

  test("does not depend on the Clarity project id", () => {
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "");
    expect(enableGoogleAnalytics()).toBe(true);
    expect(appended).toHaveLength(1);
  });

  test("loads the GTM container once, consent denied by default in the EEA, UK and Switzerland", () => {
    expect(enableGoogleAnalytics()).toBe(true);
    expect(enableGoogleAnalytics()).toBe(true);

    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({
      id: "google-tag-manager-script",
      async: true,
      src: "https://www.googletagmanager.com/gtm.js?id=GTM-TEST123",
    });

    const calls = (win().dataLayer ?? []).map((args) => Array.from(args));
    expect(calls.map((c) => c[0])).toEqual(["consent", "set", "js"]);
    // all three commands are queued before the container script is appended
    expect(dataLayerLengthAtAppend).toEqual([3]);

    const [, mode, consent] = calls[0] as [string, string, { analytics_storage: string; region: string[]; wait_for_update: number }];
    expect(mode).toBe("default");
    expect(consent.analytics_storage).toBe("denied");
    // the default is regional: everywhere else GA4 runs as Clarity does
    for (const region of ["DE", "FR", "IE", "NO", "IS", "LI", "GB", "CH"]) expect(consent.region).toContain(region);
    expect(consent.region).not.toContain("US");
    expect(consent.wait_for_update).toBe(500);
    expect(Object.keys(consent).sort()).toEqual(["analytics_storage", "region", "wait_for_update"]);

    expect(calls[1]).toEqual(["set", { allow_google_signals: false, allow_ad_personalization_signals: false }]);
    expect(calls[2][0]).toBe("js");
    expect(calls[2][1]).toBeInstanceOf(Date);
  });
});

describe("site-behaviour events reach GA4 through the dataLayer", () => {
  const getItem = vi.fn<() => string | null>();
  let gtag: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    gtag = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem }, gtag });
    getItem.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "");
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "GTM-TEST123");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("sends an event with only its normalized parameters, without Clarity", () => {
    expect(trackingAllowed()).toBe(true);
    expect(track("internal_link", { from: "augment", to: "champion-plan", section: "who", href: "/x?q=me" })).toBe(true);
    expect(track("section_view", { section: "builds" })).toBe(true);
    expect(track("scroll_50")).toBe(true);
    expect(gtag.mock.calls).toEqual([
      ["event", "internal_link", { from: "augment", to: "champion-plan", section: "who" }],
      ["event", "section_view", { section: "builds" }],
      ["event", "scroll_50", {}],
    ]);
  });

  test("an unknown template, locale or section never reaches GA4 as free text", () => {
    track("internal_link", { from: "augment", to: "/champions/ahri", section: "who" });
    track("internal_link", { from: "augment", to: "champion", section: "Not A Section" });
    track("locale_switch", { from: "en", to: "xx", section: "nav" });
    track("locale_switch", { from: "en", to: "zh-TW", section: "footer" });
    track("section_view", { section: "<script>" });
    expect(gtag.mock.calls).toEqual([
      ["event", "internal_link", {}],
      ["event", "internal_link", { from: "augment", to: "champion", section: "none" }],
      ["event", "locale_switch", {}],
      ["event", "locale_switch", { from: "en", to: "zh-TW", section: "footer" }],
      ["event", "section_view", {}],
    ]);
  });

  test("page views and the Clarity-only duplicates stay off GA4", () => {
    for (const event of ["page_view", "champion_open", "augment_open", "augment_internal_link", "augment_plan_click"] as const) {
      expect(track(event)).toBe(false);
    }
    expect(gtag).not.toHaveBeenCalled();
  });

  test("a stored denial or a missing container sends nothing", () => {
    getItem.mockReturnValue("denied");
    expect(track("scroll_25")).toBe(false);
    getItem.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "");
    expect(trackingAllowed()).toBe(false);
    expect(track("scroll_25")).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
  });
});

describe("our own visits stay out of GA4 and Clarity", () => {
  let stored: Record<string, string>;
  let appended: { id?: string }[];

  beforeEach(() => {
    stored = {};
    appended = [];
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => stored[key] ?? null,
        setItem: (key: string, value: string) => { stored[key] = value; },
      },
    });
    vi.stubGlobal("navigator", { webdriver: false });
    vi.stubGlobal("document", {
      createElement: () => ({}),
      getElementById: (id: string) => appended.find((el) => el.id === id) ?? null,
      head: { appendChild: (el: { id?: string }) => { appended.push(el); } },
    });
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "abc123xyz0");
    vi.stubEnv("NEXT_PUBLIC_GTM_CONTAINER_ID", "GTM-TEST123");
  });

  afterEach(() => {
    resetAnalyticsSenderForTests();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("an ordinary visitor is still measured", () => {
    expect(enableGoogleAnalytics()).toBe(true);
    expect(trackingAllowed()).toBe(true);
  });

  test("a browser the owner opened /admin/vitals in loads neither collector", () => {
    markInternalVisitor();
    expect(stored[INTERNAL_VISITOR_KEY]).toBe("1");
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(enableGoogleAnalytics()).toBe(false);
    expect(enableAnalytics()).toBe(false);
    expect(trackingAllowed()).toBe(false);
    expect(track("scroll_25")).toBe(false);
    expect(appended).toHaveLength(0);
    expect(sender).not.toHaveBeenCalled();
  });

  test("an automated browser (Playwright, WebDriver) loads neither collector", () => {
    vi.stubGlobal("navigator", { webdriver: true });
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(enableGoogleAnalytics()).toBe(false);
    expect(trackingAllowed()).toBe(false);
    expect(track("page_view")).toBe(false);
    expect(appended).toHaveLength(0);
    expect(sender).not.toHaveBeenCalled();
  });

  test("blocked storage never breaks the page or the mark", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => { throw new Error("blocked"); },
        setItem: () => { throw new Error("blocked"); },
      },
    });
    expect(() => markInternalVisitor()).not.toThrow();
    expect(enableGoogleAnalytics()).toBe(true);
  });
});

describe("page templates", () => {
  test("group a path the same way in every language", () => {
    expect(pageTemplate("/")).toBe("home");
    expect(pageTemplate("/zh-TW")).toBe("home");
    expect(pageTemplate("/zh-TW/augments/weapon-of-destiny")).toBe("augment");
    expect(pageTemplate("/augments/weapon-of-destiny?x=1")).toBe("augment");
    expect(pageTemplate("/ko/augments")).toBe("augments");
    expect(pageTemplate("/champions/ahri/plan")).toBe("champion-plan");
    expect(pageTemplate("/pt-BR/champions/ahri")).toBe("champion");
    expect(pageTemplate("/tier-list/prismatic")).toBe("tier-list");
    expect(pageTemplate("/guides/aram-mayhem-4-0")).toBe("guide");
    expect(pageTemplate("/privacy")).toBe("other");
    expect(PAGE_TEMPLATES.at(-1)).toBe("other");
  });
});

// The detail pages already 404 an unknown slug, so the open event is sent from the
// page itself; the runtime used to download the whole augments.json (about 1.2 MB)
// on every detail page only to confirm the slug.
describe("detail open events", () => {
  test("the analytics runtime downloads no data file", () => {
    const runtime = readFileSync("src/components/analytics/AnalyticsRuntime.tsx", "utf8");
    expect(runtime).not.toMatch(/\/data\//);
    expect(runtime).not.toMatch(/\bfetch\(/);
  });

  test.each([
    ["src/app/[locale]/champions/[slug]/champion-detail.tsx", '<EntityOpen event="champion_open" slug={champ.slug} />'],
    ["src/app/[locale]/augments/[slug]/page.tsx", '<EntityOpen event="augment_open" slug={augment.slug} />'],
  ])("%s sends its open event", (file, element) => {
    expect(readFileSync(file, "utf8")).toContain(element);
  });
});

// entity_search used to look for a `max-h-[46vh]` list inside a role="dialog", and the
// header search has neither, so the event never fired.
test("entity_search finds the header search by the hooks it renders", () => {
  const runtime = readFileSync("src/components/analytics/AnalyticsRuntime.tsx", "utf8");
  const search = readFileSync("src/components/dashboard/CmdKSearch.tsx", "utf8");
  expect(runtime).not.toContain("max-h-[46vh]");
  expect(runtime).toContain('closest("[data-search]")');
  expect(runtime).toContain(`querySelectorAll('[role="option"]')`);
  expect(search).toMatch(/\sdata-search\s/);
  expect(search).toContain('role="option"');
});
