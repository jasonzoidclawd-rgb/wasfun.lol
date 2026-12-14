import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmUpgrade, startPurchase, upgradePrice } from "@/components/plans/purchase";

const quote = { interval: "month", confirmation: "confirmed-price", currency: "USD", dueNow: "125", recurring: "699" } as const;
afterEach(() => vi.unstubAllGlobals());

describe("VIP storefront", () => {
  it.each(["pass-conflict", "upgrade-available"])("never upgrades a pass on a checkout conflict (%s)", async (error) => {
    const send = vi.fn(async () => Response.json({ error }, { status: 409 }));
    vi.stubGlobal("fetch", send);
    expect(await startPurchase("vip", "pass30d", "zh-CN")).toEqual({ error: "pass-conflict" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("requests only a preview until the buyer confirms the same period and quote", async () => {
    const calls: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push([url, JSON.parse(String(init.body))]);
      if (url === "/api/billing/checkout") return Response.json({ error: "upgrade-available" }, { status: 409 });
      return Response.json(calls.length === 2 ? quote : { upgraded: true });
    });
    const result = await startPurchase("vip", "month", "en");
    expect(result).toEqual({ quote });
    expect(calls).toEqual([
      ["/api/billing/checkout", { tier: "vip", interval: "month", locale: "en" }],
      ["/api/billing/upgrade/preview", { interval: "month", action: "preview" }],
    ]);
    expect(await confirmUpgrade(quote)).toEqual({ upgraded: true });
    expect(calls[2]).toEqual(["/api/billing/upgrade", { interval: "month", action: "confirm", confirmation: quote.confirmation }]);
  });

  it("discards a quote for a different interval and a failed confirmation", async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "upgrade-available" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json(quote))
      .mockResolvedValueOnce(Response.json({ error: "quote-changed" }, { status: 409 }));
    vi.stubGlobal("fetch", send);
    expect(await startPurchase("vip", "year", "en")).toEqual({ error: "interval-mismatch" });
    expect(await confirmUpgrade(quote)).toEqual({ error: "quote-changed" });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it.each([{ currency: ["USD"] }, { recurring: "9007199254740992" }])("rejects malformed quote fields %o", async (bad) => {
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "upgrade-available" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ...quote, ...bad }));
    vi.stubGlobal("fetch", send);
    expect(await startPurchase("vip", "month", "en")).toEqual({ error: "bad-preview" });
  });

  it("displays Paddle minor units without treating zero-decimal currencies as cents", () => {
    expect(upgradePrice("125", "USD", "en")).toMatch(/1\.25/);
    expect(upgradePrice("125", "KRW", "en")).toContain("125");
  });
});
