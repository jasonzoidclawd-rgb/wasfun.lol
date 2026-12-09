import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ GoogleSignInButton: ({ label }: { label: string }) => label }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  useRouter: () => ({ push: () => {} }),
}));

const env = { ...process.env };
const owner = {
  id: "u-owner",
  email: "owner@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  identities: [{ provider: "google", identity_data: { email: "owner@example.com", email_verified: true } }],
};
beforeEach(() => {
  process.env.WASFUN_VITALS_OWNER = "owner@example.com";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  delete process.env.WASFUN_AUGMENT_STATS;
});
afterEach(() => { process.env = { ...env }; getUser.mockReset(); });

async function render(champion?: string) {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: Page } = await import("./page");
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ champion }) }));
}

describe("/admin/offer-odds is the owner's alone", () => {
  it("asks a signed-out visitor to sign in and shows no odds", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const html = await render();
    expect(html).toContain("擁有者帳號登入");
    expect(html).not.toContain("<table");
  });

  it("tells a signed-in member who is not the owner, without odds", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1", email: "member@example.com", identities: [] } }, error: null });
    const html = await render();
    expect(html).toContain("member@example.com");
    expect(html).not.toContain("<table");
  });

  it("404s when no owner is configured", async () => {
    delete process.env.WASFUN_VITALS_OWNER;
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows nothing while the augment-statistics kill switch is off", async () => {
    process.env.WASFUN_AUGMENT_STATS = "off";
    getUser.mockResolvedValue({ data: { user: owner }, error: null });
    const html = await render();
    expect(html).toContain("WASFUN_AUGMENT_STATS");
    expect(html).not.toContain("<table");
  });

  it("shows the owner the chosen champion's table", async () => {
    getUser.mockResolvedValue({ data: { user: owner }, error: null });
    const html = await render("yasuo");
    expect(html).toContain("<table");
    expect(html).toContain("整場至少一次");
    expect(html).toContain("彈跳蜜蜂");
    expect(html).toContain("缺口");
    expect(html).not.toContain(">二次閃現<");
  }, 30000);
});
