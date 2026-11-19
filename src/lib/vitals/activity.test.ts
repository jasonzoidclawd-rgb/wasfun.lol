import { afterEach, expect, test, vi } from "vitest";
import { readLiveActivity } from "./activity";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("counts complete activity windows, paginates receipts and deduplicates games per device", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  const end = new Date("2026-11-20T00:00:00Z");
  const daily = "2026-11-19T02:00:00Z";
  const weekly = "2026-11-15T00:00:00Z";
  const grade = (game_hash: string, device_id: string, shown_tiers = ["A"]) => ({
    game_hash, shown_tiers, telemetry_matches: { telemetry_batches: { device_id } },
  });
  vi.stubGlobal("fetch", async (url: URL, opts: RequestInit) => {
    const params = url.searchParams;
    if (url.pathname === "/auth/v1/admin/users") {
      return Response.json({ users: [{ created_at: weekly, last_sign_in_at: daily }, { created_at: daily, last_sign_in_at: null }] },
        { headers: { "x-total-count": "2" } });
    }
    if (opts.method === "HEAD") {
      if (url.pathname.endsWith("/devices")) {
        const value = params.has("linked_at") ? 0 : params.get("kind") === "eq.anonymous" ? 5 : 1;
        return new Response(null, { headers: { "content-range": `*/${value}` } });
      }
      const times = params.getAll("ingested_at");
      expect(times[1]).toEqual("lt.2026-11-20T00:00:00.000Z");
      return new Response(null, { headers: { "content-range": times[0] === "gte.2026-11-19T00:00:00.000Z" ? "*/8" : "*/2500" } });
    }
    const offset = Number(params.get("offset"));
    if (url.pathname.endsWith("/telemetry_batches")) {
      return Response.json([{ device_id: "a", created_at: daily }, { device_id: "a", created_at: daily },
        { device_id: "b", created_at: weekly }].slice(offset, offset + 2));
    }
    return Response.json([grade("g1", "a"), grade("g1", "a"), grade("g2", "a"), grade("g3", "b"), grade("g4", "c", [""])]
      .slice(offset, offset + 2));
  });
  expect(await readLiveActivity(end)).toEqual({
    at: end.toISOString(), accounts: 2, newAccounts: 1, signedIn: 1, anonymous: 5, linked: 1, newAnonymous: 0,
    newLinked: 0, games24h: 8, games7d: 2500, uploaders: 2, uploaders24h: 1, gradedGames: 3, gradedDevices: 2, repeatDevices: 1,
  });
});

test("keeps valid zero counts and discards a partial receipt count when a later page fails", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.stubGlobal("fetch", async (url: URL, opts: RequestInit) => {
    if (opts.method === "HEAD") return new Response(null, { headers: { "content-range": "*/0" } });
    if (url.pathname.endsWith("/telemetry_batches") && url.searchParams.get("offset") === "0") {
      return Response.json([{ device_id: "a", created_at: "2026-11-20T00:00:00Z" }]);
    }
    return new Response(null, { status: 503 });
  });
  expect(await readLiveActivity()).toMatchObject({
    accounts: null, games7d: 0, uploaders: null, uploaders24h: null, gradedDevices: null, repeatDevices: null,
  });
});
