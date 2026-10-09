import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  ANALYTICS_EVENTS,
  enableAnalytics,
  resetAnalyticsSenderForTests,
  setAnalyticsSenderForTests,
  track,
} from "@/lib/analytics";

describe("analytics consent gate", () => {
  const getItem = vi.fn<() => string | null>();

  const appendChild = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: { getItem },
    });
    // The Vercel counting runs for every visitor (owner decision 2026-10-09),
    // so only these in-code checks keep the Plausible script behind consent.
    vi.stubGlobal("document", {
      getElementById: () => null,
      createElement: () => ({ dataset: {} as Record<string, string> }),
      head: { appendChild },
    });
    getItem.mockReturnValue(null);
    appendChild.mockReset();
  });

  afterEach(() => {
    resetAnalyticsSenderForTests();
    vi.unstubAllGlobals();
  });

  test("does not call the provider without granted consent", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);

    expect(track("page_view")).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  test.each([null, "denied"])("does not load the Plausible script with stored consent %s", (stored) => {
    getItem.mockReturnValue(stored);

    expect(enableAnalytics()).toBe(false);
    expect(appendChild).not.toHaveBeenCalled();
    expect((window as { plausible?: unknown }).plausible).toBeUndefined();
  });

  test("does not call the provider after denied consent", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    getItem.mockReturnValue("denied");

    expect(track("page_view")).toBe(false);
    expect(sender).not.toHaveBeenCalled();
  });

  test("loads the Plausible script only after granted consent", () => {
    getItem.mockReturnValue("granted");

    expect(enableAnalytics()).toBe(true);
    expect(appendChild).toHaveBeenCalledTimes(1);
    expect(appendChild.mock.calls[0][0]).toMatchObject({
      id: "plausible-analytics-script",
      src: "https://plausible.io/js/script.manual.js",
    });
  });

  test("calls the provider after granted consent", () => {
    const sender = vi.fn();
    setAnalyticsSenderForTests(sender);
    getItem.mockReturnValue("granted");

    expect(track("entity_search", { result_count: 3 })).toBe(true);
    expect(sender).toHaveBeenCalledWith("entity_search", { result_count: 3 });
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
    ]);
  });
});
