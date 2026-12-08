import { afterEach, expect, test, vi } from "vitest";
import { readSiteLive, siteLiveEnabled, siteLiveTick, writeSiteLive } from "./site-live";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

type Body = { dimensions?: { name: string }[]; minuteRanges?: { startMinutesAgo: number; endMinutesAgo: number }[] };
const users = (value: string, ...dimensions: string[]) => ({
  dimensionValues: dimensions.map(dimension => ({ value: dimension })),
  metricValues: [{ value }],
});
const quota = (day: number, hour: number) => ({ tokensPerDay: { remaining: day }, tokensPerHour: { remaining: hour } });

/** Answers the three realtime reports by what each one asks for. */
function analytics(answers: { total?: unknown; countries?: unknown; five?: unknown }) {
  const calls: { method: string; body: Body }[] = [];
  const request = async <T>(method: string, body: object) => {
    calls.push({ method, body });
    const asked = body as Body;
    const answer = asked.dimensions ? answers.countries : asked.minuteRanges ? answers.five : answers.total;
    if (answer instanceof Error) throw answer;
    return answer as T;
  };
  return { request, calls };
}

function serverEnv() {
  vi.stubEnv("WASFUN_GA_PROPERTY_ID", "123456");
  vi.stubEnv("WASFUN_GA_CREDENTIALS_FILE", "/nowhere/key.json");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  vi.stubEnv("WASFUN_SITE_LIVE", "");
}

test("reads active users for 30 minutes, 5 minutes and per country from the realtime report", async () => {
  const { request, calls } = analytics({
    total: { rows: [users("7")], propertyQuota: quota(190_000, 39_000) },
    countries: { rows: [users("2", "US"), users("4", "TW"), users("1", "(not set)"), users("1", "TW")] },
    five: { rows: [users("3")] },
  });
  expect(await readSiteLive(request)).toEqual({
    row: { active30: 7, active5: 3, countries: [["TW", 5], ["US", 2]], unlocated: 1 },
    quotaLow: false,
  });
  expect(calls.map(call => call.method)).toEqual(["runRealtimeReport", "runRealtimeReport", "runRealtimeReport"]);
  expect(calls.find(call => call.body.dimensions)?.body.dimensions).toEqual([{ name: "countryId" }]);
  // Minutes 4 to 0 before now, both ends included: the last five minutes.
  expect(calls.find(call => call.body.minuteRanges)?.body.minuteRanges).toEqual([{ startMinutesAgo: 4, endMinutesAgo: 0 }]);
});

test("a report with no rows is nobody on the site, not a gap", async () => {
  const { request } = analytics({ total: {}, countries: { rows: [] }, five: {} });
  expect((await readSiteLive(request)).row).toEqual({ active30: 0, active5: 0, countries: [], unlocated: 0 });
});

test("writes nothing when the 30-minute total is missing or unreadable", async () => {
  for (const total of [new Error("quota"), { rows: [users("many")] }, { rows: [users("1"), users("2")] }, null]) {
    const { request } = analytics({ total, countries: { rows: [users("4", "TW")] }, five: { rows: [users("3")] } });
    expect((await readSiteLive(request)).row).toBeNull();
  }
});

test("a part Analytics did not answer stays empty instead of becoming zero", async () => {
  const { request } = analytics({
    total: { rows: [users("7")] },
    countries: new Error("unknown dimension"),
    five: { rows: [users("soon")] },
  });
  expect((await readSiteLive(request)).row).toEqual({ active30: 7, active5: null, countries: null, unlocated: null });

  const broken = analytics({ total: { rows: [users("7")] }, countries: { rows: [users("4", "TW"), users("?", "US")] }, five: {} });
  expect((await readSiteLive(broken.request)).row).toEqual({ active30: 7, active5: 0, countries: null, unlocated: null });
});

test("reports a nearly spent Analytics quota", async () => {
  for (const [day, hour, low] of [[190_000, 39_000, false], [19_999, 39_000, true], [190_000, 1_999, true]] as const) {
    const { request } = analytics({ total: { rows: [users("1")], propertyQuota: quota(day, hour) }, countries: {}, five: {} });
    expect((await readSiteLive(request)).quotaLow).toBe(low);
  }
});

test("replaces the single site_live row through the service role", async () => {
  serverEnv();
  const sent: { url: URL; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => { sent.push({ url, init }); return new Response(null, { status: 201 }); });
  await writeSiteLive({ active30: 7, active5: 3, countries: [["TW", 5]], unlocated: 1 }, new Date("2026-12-08T00:00:00Z"));
  expect(sent).toHaveLength(1);
  expect(sent[0].url.href).toBe("https://example.test/rest/v1/site_live?on_conflict=id");
  expect(sent[0].init.method).toBe("POST");
  expect(sent[0].init.headers).toMatchObject({ apikey: "fixture", Prefer: "resolution=merge-duplicates,return=minimal" });
  expect(JSON.parse(String(sent[0].init.body))).toEqual({
    id: 1, updated_at: "2026-12-08T00:00:00.000Z", active_30m: 7, active_5m: 3, countries: [["TW", 5]], unlocated: 1,
  });

  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  await expect(writeSiteLive({ active30: 7, active5: 3, countries: [], unlocated: 0 })).rejects.toThrow("404");
});

test("one round writes what it read and leaves the row alone when Analytics fails", async () => {
  serverEnv();
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => { writes.push(JSON.parse(String(init.body))); return new Response(null, { status: 201 }); });
  const ok = analytics({ total: { rows: [users("7")] }, countries: {}, five: {} });
  expect(await siteLiveTick(ok.request)).toEqual({ written: true, quotaLow: false });
  expect(writes).toHaveLength(1);

  const down = analytics({ total: new Error("timeout"), countries: {}, five: {} });
  await expect(siteLiveTick(down.request)).rejects.toThrow("Analytics");
  expect(writes).toHaveLength(1);
});

test("runs only on a serving site that has Analytics and the service role, and can be switched off", () => {
  serverEnv();
  expect(siteLiveEnabled()).toBe(true);
  vi.stubEnv("WASFUN_SITE_LIVE", "0");
  expect(siteLiveEnabled()).toBe(false);
  vi.stubEnv("WASFUN_SITE_LIVE", "");
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  expect(siteLiveEnabled()).toBe(false);
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  expect(siteLiveEnabled()).toBe(false);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  vi.stubEnv("WASFUN_GA_CREDENTIALS_FILE", "");
  expect(siteLiveEnabled()).toBe(false);
});
