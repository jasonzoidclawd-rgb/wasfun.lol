import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const clearVitalsCacheMock = vi.fn();
const loadVitalsMock = vi.fn(async () => ({
  history: { series: { clicks: new Map([["2026-11-25", { day: "2026-11-25", value: 8 }]]) }, latest: null, traffic: null },
  demographics: { status: "unavailable" },
  behavior: { status: "unavailable" },
  revenue: { adsense: { status: "not-connected" }, stripe: { status: "ok", value: "STRIPE-ROUTE-MARKER" }, paddle: { status: "ok", value: "PADDLE-ROUTE-MARKER" } },
  activeSubscriptions: 0,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/vitals/server", () => ({
  loadVitals: loadVitalsMock,
  clearVitalsCache: clearVitalsCacheMock,
}));

const env = { ...process.env };
beforeEach(() => { process.env.WASFUN_VITALS_OWNER = "d51341a0-36cb-4b68-9e2c-d7b2020fe483"; });
afterEach(() => {
  process.env = { ...env };
  getUser.mockReset();
  loadVitalsMock.mockClear();
  clearVitalsCacheMock.mockClear();
});

const get = async (range = "30") => {
  const { GET } = await import("./route");
  return GET(new Request(`https://wasfun.lol/api/admin/vitals?range=${range}`));
};

describe("/api/admin/vitals (the page's numbers as JSON, for Claude's daily read)", () => {
  it("answers only the owner, never cached", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const anonymous = await get();
    expect(anonymous.status).toBe(401);
    getUser.mockResolvedValue({ data: { user: { id: "someone-else" } }, error: null });
    expect((await get()).status).toBe(403);
    expect((await get()).headers.get("cache-control")).toContain("no-store");
  });

  it("gives the owner the summary lines and every section, Maps as plain JSON, and forwards fresh=1", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "d51341a0-36cb-4b68-9e2c-d7b2020fe483" } }, error: null });
    const response = await get("7&fresh=1");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(loadVitalsMock).toHaveBeenCalledWith(7, undefined, { fresh: true });
    const body = await response.json();
    expect(body.schema).toBe(1);
    expect(body.range).toEqual({ days: 7 });
    expect(body.summary.find((l: { topic: string }) => l.topic === "search").text).toContain("2026-11-25");
    expect(body.sections.history.series.clicks).toEqual([{ day: "2026-11-25", value: 8 }]);
    expect(body.notes.ownVisits).toBeTruthy();
  });

  it("lets only the owner clear server caches via POST", async () => {
    const { POST } = await import("./route");
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await POST(new Request("https://wasfun.lol/api/admin/vitals", { method: "POST" }))).status).toBe(401);
    expect(clearVitalsCacheMock).not.toHaveBeenCalled();

    getUser.mockResolvedValue({ data: { user: { id: "someone-else" } }, error: null });
    expect((await POST(new Request("https://wasfun.lol/api/admin/vitals", { method: "POST" }))).status).toBe(403);
    expect(clearVitalsCacheMock).not.toHaveBeenCalled();

    getUser.mockResolvedValue({ data: { user: { id: "d51341a0-36cb-4b68-9e2c-d7b2020fe483" } }, error: null });
    const res = await POST(new Request("https://wasfun.lol/api/admin/vitals", { method: "POST" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(clearVitalsCacheMock).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("/api/admin/vitals export token (a saved copy for Claude and Neon without the owner's browser)", () => {
  const token = "t".repeat(48);
  const call = async (auth?: string, query = "range=30") => {
    const { GET } = await import("./route");
    return GET(new Request(`https://wasfun.lol/api/admin/vitals?${query}`, { headers: auth ? { Authorization: auth } : {} }));
  };

  it("answers the matching bearer token without a sign-in, never cached", async () => {
    process.env.WASFUN_VITALS_EXPORT_TOKEN = token;
    const response = await call(`Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(getUser).not.toHaveBeenCalled();
  });

  it("refuses a wrong token outright, even for a signed-in owner", async () => {
    process.env.WASFUN_VITALS_EXPORT_TOKEN = token;
    getUser.mockResolvedValue({ data: { user: { id: "d51341a0-36cb-4b68-9e2c-d7b2020fe483" } }, error: null });
    expect((await call(`Bearer ${"x".repeat(48)}`)).status).toBe(401);
    expect((await call(token)).status).toBe(401);
  });

  it("is off when the server's token is unset or shorter than 32 characters", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    delete process.env.WASFUN_VITALS_EXPORT_TOKEN;
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call(`Bearer ${token}`)).status).toBe(401);
    process.env.WASFUN_VITALS_EXPORT_TOKEN = "short";
    expect((await call("Bearer short")).status).toBe(401);
  });

  it("serves the text copy for Claude or the allowlisted one for Neon", async () => {
    process.env.WASFUN_VITALS_EXPORT_TOKEN = token;
    const claude = await call(`Bearer ${token}`, "range=7&format=text");
    expect(claude.headers.get("content-type")).toContain("text/plain");
    expect(await claude.text()).toContain("## revenue");
    const neon = await call(`Bearer ${token}`, "format=text&audience=neon");
    const text = await neon.text();
    expect(text).toContain("## revenue");
    expect(text).not.toContain("STRIPE-ROUTE-MARKER");
    expect(text).not.toContain("PADDLE-ROUTE-MARKER");
    expect(text).not.toContain("## activeSubscriptions");
    expect(text).toContain("audience: neon");
  });
});
