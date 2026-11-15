import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { AUTH_DEADLINE_MS, withDeadline } from "@/lib/supabase/deadline";
import { readsSession } from "@/lib/auth/session-pages";

/**
 * Regression, 2026-10-08: the Supabase project was paused, auth-js retried the
 * token refresh for ~25 s, and src/proxy.ts awaited it on every page, so every
 * signed-in page took ~25 s (champion pages ~51 s). No page may wait on
 * Supabase for longer than the auth deadline, and pre-rendered pages not at all.
 */
const never = <T,>() => new Promise<T>(() => {});

const getUser = vi.hoisted(() => vi.fn());
const createServerClient = vi.hoisted(() => vi.fn(() => ({ auth: { getUser } })));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("next-intl/middleware", () => ({ default: () => () => undefined }));

describe("withDeadline", () => {
  test("passes a prompt answer through", async () => {
    await expect(withDeadline(Promise.resolve("user"), "fallback", 50)).resolves.toBe("user");
  });

  test("falls back when the work hangs past the deadline", async () => {
    const started = Date.now();
    await expect(withDeadline(never<string>(), "fallback", 30)).resolves.toBe("fallback");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("falls back when the work throws", async () => {
    await expect(withDeadline(Promise.reject(new Error("ENOTFOUND")), "fallback", 50)).resolves.toBe("fallback");
  });

  test("the deadline is well under a second and a half", () => {
    expect(AUTH_DEADLINE_MS).toBeLessThanOrEqual(1500);
  });
});

describe("only pages that read the session refresh it", () => {
  test.each(["/account", "/zh-TW/account", "/admin", "/membership", "/ko/membership", "/advisor", "/overlay", "/zh-TW/overlay", "/champions/ahri/pool", "/ja/champions/ahri/pool"])(
    "%s reads the session",
    (path) => expect(readsSession(path)).toBe(true),
  );
  test.each(["/", "/zh-TW", "/champions", "/champions/ahri", "/ja/champions/ahri", "/champions/ahri/plan", "/augments", "/augments/tank-engine", "/tier-list", "/privacy", "/patch-notes/26.19", "/plan"])(
    "%s does not",
    (path) => expect(readsSession(path)).toBe(false),
  );
});

describe("proxy and server client never hold a request on Supabase", () => {
  const signedIn = { cookie: "sb-krmyzbcoifdpgrszcfun-auth-token=base64-e30" };

  beforeEach(() => {
    vi.resetModules();
    getUser.mockReset();
    createServerClient.mockClear();
    process.env.NEXT_PUBLIC_SITE_URL = "https://wasfun.lol";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://krmyzbcoifdpgrszcfun.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  });
  afterEach(() => vi.useRealTimers());

  test("a pre-rendered page never touches Supabase, even signed in", async () => {
    const { default: proxy } = await import("@/proxy");
    await proxy(new NextRequest("https://wasfun.lol/privacy", { headers: signedIn }));
    await proxy(new NextRequest("https://wasfun.lol/champions", { headers: signedIn }));
    expect(createServerClient).not.toHaveBeenCalled();
  });

  test("a session page answers within the deadline when Supabase hangs", async () => {
    vi.useFakeTimers();
    getUser.mockImplementation(never);
    const { default: proxy } = await import("@/proxy");
    const pending = proxy(new NextRequest("https://wasfun.lol/account", { headers: signedIn }));
    await vi.advanceTimersByTimeAsync(AUTH_DEADLINE_MS);
    await expect(pending).resolves.toBeDefined();
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  test("server components see a signed-out visitor when Supabase hangs", async () => {
    vi.useFakeTimers();
    getUser.mockImplementation(never);
    const { createClient } = await import("@/lib/supabase/server");
    const pending = (await createClient()).auth.getUser();
    await vi.advanceTimersByTimeAsync(AUTH_DEADLINE_MS);
    const { data } = await pending;
    expect(data.user).toBeNull();
  });
});
