import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/vitals/server", () => ({
  loadVitals: async () => ({
    history: { series: { clicks: new Map([["2026-11-25", { day: "2026-11-25", value: 8 }]]) }, latest: null, traffic: null },
    demographics: { status: "unavailable" },
    behavior: { status: "unavailable" },
    revenue: { ads: { status: "not-connected" } },
  }),
}));

const env = { ...process.env };
beforeEach(() => { process.env.WASFUN_VITALS_OWNER = "d51341a0-36cb-4b68-9e2c-d7b2020fe483"; });
afterEach(() => { process.env = { ...env }; getUser.mockReset(); });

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

  it("gives the owner the summary lines and every section, Maps as plain JSON", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "d51341a0-36cb-4b68-9e2c-d7b2020fe483" } }, error: null });
    const response = await get("7");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body.schema).toBe(1);
    expect(body.range).toEqual({ days: 7 });
    expect(body.summary.find((l: { topic: string }) => l.topic === "search").text).toContain("2026-11-25");
    expect(body.sections.history.series.clicks).toEqual([{ day: "2026-11-25", value: 8 }]);
    expect(body.notes.ownVisits).toBeTruthy();
  });
});
