import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => undefined,
}));

import { readsSession } from "@/lib/auth/session-pages";
import { generateMetadata as poolMetadata } from "@/app/[locale]/champions/[slug]/pool/page";

/**
 * The public champion page read the session for its member section, so every
 * request was rendered on the Mac mini (0.5-1.8 s, 2026-11-13) and Cloudflare
 * never cached it: 2,249 slow URLs in a site Google crawled a few dozen pages
 * a day. The session now lives only on the noindex /pool route.
 */
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("the champion page is static", () => {
  test("the public route never reads the session", () => {
    const page = read("src/app/[locale]/champions/[slug]/page.tsx");
    expect(page).toContain("session={false}");
    expect(page).not.toMatch(/force-dynamic|cookies\(|requireActiveEntitlement/);
    expect(readsSession("/zh-TW/champions/ahri")).toBe(false);
    expect(readsSession("/champions/ahri")).toBe(false);
  });

  test("the member view reads it, and stays out of search", async () => {
    expect(read("src/app/[locale]/champions/[slug]/pool/page.tsx")).toContain("session />");
    expect(readsSession("/zh-TW/champions/ahri/pool")).toBe(true);
    const meta = await poolMetadata({ params: Promise.resolve({ locale: "en", slug: "ahri" }) });
    expect(meta.robots).toMatchObject({ index: false, follow: true });
    expect(String(meta.alternates?.canonical)).toMatch(/\/champions\/ahri$/);
  });

  test("the public gate signs a reader in to the member view", () => {
    expect(read("src/app/[locale]/champions/[slug]/champion-detail.tsx")).toContain(
      "signInNextPath={!isAuthenticated ? `/champions/${slug}/pool` : undefined}",
    );
  });
});
