import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ANALYTICS_EVENTS,
  isClickEvent,
  enableAnalytics,
  enableGoogleAnalytics,
  resetAnalyticsSenderForTests,
  setAnalyticsSenderForTests,
  track,
} from "@/lib/analytics";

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
      "augment_wiki_text_open",
      "augment_wiki_link",
      "augment_internal_link",
      "augment_plan_click",
      "overlay_promo_click",
    ]);
  });
});

describe("Google Analytics 4 gate", () => {
  const getItem = vi.fn<() => string | null>();
  let appended: { id?: string; src?: string; async?: boolean }[];
  const win = () => window as unknown as { dataLayer?: ArrayLike<unknown>[] };

  beforeEach(() => {
    appended = [];
    vi.stubGlobal("window", { localStorage: { getItem } });
    vi.stubGlobal("document", {
      createElement: () => ({}),
      getElementById: (id: string) => appended.find((el) => el.id === id) ?? null,
      head: { appendChild: (el: { id?: string }) => appended.push(el) },
    });
    getItem.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_CLARITY_PROJECT_ID", "");
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST123ABC");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  test("loads nothing until a measurement id is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
  });

  test("ignores a malformed measurement id", () => {
    vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-1\"><script>");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
  });

  test("a stored denial opts the visitor out", () => {
    getItem.mockReturnValue("denied");
    expect(enableGoogleAnalytics()).toBe(false);
    expect(appended).toHaveLength(0);
  });

  test("does not depend on the Clarity project id", () => {
    expect(enableGoogleAnalytics()).toBe(true);
    expect(appended).toHaveLength(1);
  });

  test("loads gtag.js once, analytics storage denied by default in the EEA, UK and Switzerland", () => {
    expect(enableGoogleAnalytics()).toBe(true);
    expect(enableGoogleAnalytics()).toBe(true);

    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({ async: true, src: "https://www.googletagmanager.com/gtag/js?id=G-TEST123ABC" });

    const calls = (win().dataLayer ?? []).map((args) => Array.from(args));
    expect(calls.map((c) => c[0])).toEqual(["consent", "js", "config"]);
    const [, mode, consent] = calls[0] as [string, string, { analytics_storage: string; region: string[] }];
    expect(mode).toBe("default");
    expect(consent.analytics_storage).toBe("denied");
    // the default is regional: everywhere else GA4 runs as Clarity does
    for (const region of ["DE", "FR", "IE", "NO", "IS", "LI", "GB", "CH"]) expect(consent.region).toContain(region);
    expect(consent.region).not.toContain("US");
    expect(Object.keys(consent).sort()).toEqual(["analytics_storage", "region", "wait_for_update"]);
    expect(calls[2]).toEqual(["config", "G-TEST123ABC", { allow_google_signals: false, allow_ad_personalization_signals: false }]);
  });
});
