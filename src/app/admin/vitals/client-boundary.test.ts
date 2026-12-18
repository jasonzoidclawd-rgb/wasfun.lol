import { readdirSync, readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The owner's page, rendered with every outside source unreachable, walked the
// way the React server does: server components are called, and every prop that
// crosses into a "use client" component must be data React can send to the
// browser. A function there is a 500 for the owner on every load
// (ERROR 4129436649, 2026-12-18: VitalsNav got copy.days as dayLabel).

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));

const owner = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "owner@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  identities: [{ provider: "google", identity_data: { email: "owner@example.com", email_verified: true } }],
};

const env = { ...process.env };
beforeEach(() => {
  for (const key of Object.keys(process.env)) {
    if (/^(GA4|GOOGLE|BQ|SUPABASE|R2|CLARITY|BING|STRIPE|PADDLE|ADSENSE|WASFUN|FEEDBACK|GITHUB|GCP)/.test(key)) delete process.env[key];
  }
  process.env.WASFUN_VITALS_OWNER = owner.email;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline in test"); }));
  getUser.mockResolvedValue({ data: { user: owner }, error: null });
});
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  getUser.mockReset();
});

const here = new URL(".", import.meta.url);
async function componentsByBoundary() {
  const client = new Set<unknown>();
  const server = new Set<unknown>();
  for (const file of readdirSync(here).filter((name) => name.endsWith(".tsx") && name !== "page.tsx" && name !== "layout.tsx")) {
    const source = readFileSync(new URL(file, here), "utf8");
    const exports = await import(/* @vite-ignore */ new URL(file, here).href);
    const target = /^\s*["']use client["']/.test(source) ? client : server;
    for (const value of Object.values(exports)) if (typeof value === "function") target.add(value);
  }
  return { client, server };
}

/** Where a prop value that React cannot send to the browser sits, or null. */
function unsendable(value: unknown, at: string, seen = new Set<unknown>()): string | null {
  if (typeof value === "function") return `${at} is a function`;
  if (typeof value === "symbol") return `${at} is a symbol`;
  if (value === null || typeof value !== "object" || seen.has(value) || isValidElement(value)) return null;
  seen.add(value);
  if (value instanceof Map) {
    for (const [k, v] of value) { const bad = unsendable(k, `${at}<key>`, seen) ?? unsendable(v, `${at}.get(${String(k)})`, seen); if (bad) return bad; }
    return null;
  }
  if (value instanceof Set) {
    for (const v of value) { const bad = unsendable(v, `${at}<item>`, seen); if (bad) return bad; }
    return null;
  }
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && !(value instanceof Date) && proto !== Object.prototype && proto !== null) {
    return `${at} is a ${proto?.constructor?.name ?? "class"} instance`;
  }
  for (const [k, v] of Object.entries(value)) { const bad = unsendable(v, `${at}.${k}`, seen); if (bad) return bad; }
  return null;
}

type Boundaries = Awaited<ReturnType<typeof componentsByBoundary>>;
async function walk(node: ReactNode | Promise<ReactNode>, sets: Boundaries, found: string[], reached: Set<string>) {
  const resolved = await node;
  if (Array.isArray(resolved)) {
    for (const child of resolved) await walk(child, sets, found, reached);
    return;
  }
  if (!isValidElement(resolved)) return;
  const element = resolved as ReactElement<Record<string, unknown>>;
  const { type, props } = element;
  if (sets.client.has(type)) {
    const name = (type as { name?: string }).name ?? "client component";
    reached.add(name);
    for (const [key, value] of Object.entries(props)) {
      if (key === "children") continue;
      const bad = unsendable(value, `${name}.${key}`);
      if (bad) found.push(bad);
    }
  } else if (sets.server.has(type)) {
    await walk((type as (p: unknown) => ReactNode | Promise<ReactNode>)(props), sets, found, reached);
    return;
  }
  for (const value of Object.values(props)) {
    if (isValidElement(value) || Array.isArray(value)) await walk(value as ReactNode, sets, found, reached);
  }
}

describe("/admin/vitals server to client boundary", () => {
  it("passes only data, never functions or class instances, to client components", async () => {
    const sets = await componentsByBoundary();
    const { default: VitalsPage } = await import("./page");
    const found: string[] = [];
    const reached = new Set<string>();
    await walk(VitalsPage({ searchParams: Promise.resolve({}) }), sets, found, reached);
    // The walk really got past the access gate and into the dashboard.
    expect(reached).toContain("VitalsNav");
    expect(reached).toContain("RefreshVitals");
    expect(found).toEqual([]);
  });
});
