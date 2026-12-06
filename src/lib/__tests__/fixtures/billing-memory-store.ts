/** Shared by the Stripe and Paddle billing suites. */
import { MissingUserError } from "@/lib/billing/sync";
import type { BillingDeps } from "@/lib/billing/handlers";

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * In-memory store with the same guarantees the SQL gives (unique link per
 * subscription, updates guarded by event time, admin revokes sticky), and an
 * await between steps so concurrent calls genuinely interleave.
 */
export function memoryStore() {
  type Ent = { status: string; expiresAt: string | null; userId: string; eventAt: string; revokedBy: string | null; kind: string };
  const s = {
    customers: new Map<string, string>(),
    subs: new Map<string, { status: string; eventAt: string; priceId?: string | null; userId?: string }>(),
    ents: new Map<string, Ent>(), // key: subscription id
    users: new Set(["u1"]),
  };
  const store: ReturnType<BillingDeps["store"]> & { openSubscription(u: string): Promise<{ id: string; priceId: string | null } | null> } = {
    async userForCustomer(c) { await tick(); return [...s.customers].find(([, v]) => v === c)?.[0] ?? null; },
    async customerFor(u) { await tick(); return s.customers.get(u) ?? null; },
    async linkCustomer(u, c) { await tick(); if (!s.users.has(u)) throw new MissingUserError(u); s.customers.set(u, c); },
    async hasSubscriptionHistory(u) { await tick(); return [...s.subs.values()].length > 0 && s.customers.has(u); },
    async hasOpenSubscription() { await tick(); return [...s.subs.values()].some((x) => ["trialing", "active", "past_due", "incomplete"].includes(x.status)); },
    async openSubscription(u) {
      await tick();
      const hit = [...s.subs].find(([, x]) => x.userId === u && ["trialing", "active", "past_due"].includes(x.status));
      return hit ? { id: hit[0], priceId: hit[1].priceId ?? null } : null;
    },
    async recordSubscription(r) {
      await tick();
      const cur = s.subs.get(r.id);
      const terminal = ["canceled", "unpaid", "incomplete_expired"].includes(r.status);
      if (!cur || cur.eventAt < r.eventAt || (terminal && cur.eventAt === r.eventAt)) s.subs.set(r.id, { status: r.status, eventAt: r.eventAt, priceId: r.priceId, userId: r.userId });
    },
    async applyEntitlement(userId, subId, target, at) {
      if (target.action === "hold") return "applied";
      await tick();
      const cur = s.ents.get(subId);
      if (target.action === "grant") {
        const kind = target.tier ?? "member";
        if (!cur) { s.ents.set(subId, { status: "active", expiresAt: target.expiresAt, userId, eventAt: at, revokedBy: null, kind }); return "applied"; }
        await tick();
        if (cur.eventAt < at && cur.revokedBy !== "admin") { Object.assign(cur, { status: "active", expiresAt: target.expiresAt, eventAt: at, revokedBy: null, kind }); return "applied"; }
        return "stale";
      }
      // no row yet: leave a revoked one so an older grant arriving later is stale
      if (!cur) { s.ents.set(subId, { status: "revoked", expiresAt: target.at, userId, eventAt: at, revokedBy: "billing", kind: "member" }); return "applied"; }
      if (cur.eventAt <= at && cur.revokedBy !== "admin") { Object.assign(cur, { status: "revoked", expiresAt: target.at, eventAt: at, revokedBy: "billing" }); return "applied"; }
      return "stale";
    },
  };
  return { s, store };
}
