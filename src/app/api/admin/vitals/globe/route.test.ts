import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const loadInstallGlobe = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/vitals/install-globe", () => ({ loadInstallGlobe: () => loadInstallGlobe() }));

const OWNER = "d51341a0-36cb-4b68-9e2c-d7b2020fe483";
const env = { ...process.env };
beforeEach(() => { process.env.WASFUN_VITALS_OWNER = OWNER; });
afterEach(() => { process.env = { ...env }; getUser.mockReset(); loadInstallGlobe.mockReset(); vi.restoreAllMocks(); });

const get = async () => (await import("./route")).GET();

describe("/api/admin/vitals/globe (the installs globe's numbers)", () => {
  it("answers only the owner and never reads the database for anyone else", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await get()).status).toBe(401);
    getUser.mockResolvedValue({ data: { user: { id: "someone-else" } }, error: null });
    const other = await get();
    expect(other.status).toBe(403);
    expect(other.headers.get("cache-control")).toContain("no-store");
    expect(loadInstallGlobe).not.toHaveBeenCalled();
  });

  it("gives the owner the aggregate, uncached", async () => {
    getUser.mockResolvedValue({ data: { user: { id: OWNER } }, error: null });
    loadInstallGlobe.mockResolvedValue({ now: 1, total: 0, unk: { n: 0, never: 0, d1: 0, wk: 0, on: 0, on5: 0 }, c: [], site: null });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({ total: 0, c: [], site: null });
  });

  it("says 503, not an empty globe, when the database does not answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getUser.mockResolvedValue({ data: { user: { id: OWNER } }, error: null });
    loadInstallGlobe.mockRejectedValue(new Error("Supabase is not configured on this server"));
    expect((await get()).status).toBe(503);
  });
});
