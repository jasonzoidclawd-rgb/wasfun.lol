import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ GoogleSignInButton: ({ label }: { label: string }) => label }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

const env = { ...process.env };
beforeEach(() => {
  process.env.WASFUN_VITALS_OWNER = "owner@example.com";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
});
afterEach(() => { process.env = { ...env }; getUser.mockReset(); });

async function render() {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: VitalsPage } = await import("./page");
  return renderToStaticMarkup(await VitalsPage({ searchParams: Promise.resolve({}) }));
}

describe("/admin/vitals for a visitor who may not see it", () => {
  it("asks a signed-out visitor to sign in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await render()).toContain("Sign in with the owner account");
  });

  it("tells a signed-in non-owner which account they used instead of a bare 404", async () => {
    // Jason, 2026-11-25: a 404 in Safari and Chrome while signed in with another Google account
    getUser.mockResolvedValue({ data: { user: { id: "u1", email: "someone@example.com", identities: [] } }, error: null });
    const html = await render();
    expect(html).toContain("someone@example.com");
    expect(html).toContain("not the owner account");
    expect(html).toContain("Sign in with Google");
    expect(html).not.toContain("owner@example.com");
  });
});

describe("/admin/vitals for the owner", () => {
  it("marks the owner's browser so its visits stay out of GA4 and Clarity", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
    const gate = source.indexOf("!canViewVitals(data.user, owner)");
    const mark = source.indexOf("<MarkInternalVisitor />");
    // rendered only after the access gate has returned for everyone else
    expect(gate).toBeGreaterThan(0);
    expect(mark).toBeGreaterThan(gate);
  });
});
