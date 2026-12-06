/**
 * Monetization phase M3 (docs/plans/2026-12-06-monetization-and-tiered-plans.md):
 * high-rank splits, pick-round win-rate curves and the full combo letters
 * (A/B/C traps) are Member depth: served only by /api/member/* behind
 * requireActiveEntitlement(), never in static HTML or public/data.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { handleMemberDepth, type MemberDepthDeps } from "@/lib/api/member-depth";

const read = (f: string) => readFileSync(f, "utf8");
const depth = { highRank: { wr: 55.2, allWr: 52.1, delta: 3.1 }, rounds: [{ pick: 1, wr: 53, share: 40 }], combos: [{ champion: "ahri", name: "Ahri", tier: "C" }] };

function deps(over: Partial<MemberDepthDeps> = {}): MemberDepthDeps {
  return {
    statsEnabled: () => true,
    gate: async () => ({ ok: true, user: { id: "u" }, entitlement: { kind: "member" } }),
    augment: () => depth,
    champion: () => ({ highRank: { wr: 51, pr: 2.1, tier: "A" }, combos: [] }),
    ...over,
  };
}
const req = (path: string) => new Request(`https://wasfun.lol${path}?locale=en`);

describe("member depth routes", () => {
  test("signed out gets 401 and a non-member 403, with no data", async () => {
    for (const [result, status] of [
      [{ ok: false, status: 401, reason: "unauthenticated" }, 401],
      [{ ok: false, status: 403, reason: "none" }, 403],
      [{ ok: false, status: 403, reason: "expired" }, 403],
    ] as const) {
      const res = await handleMemberDepth("augment", "ARAM_TankEngine", req("/api/member/augment-depth/ARAM_TankEngine"), deps({ gate: async () => result }));
      expect(res.status).toBe(status);
      const body = await res.json();
      expect(Object.keys(body)).toEqual(["error"]);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });

  test("member, vip and trial get the depth, never cached", async () => {
    for (const kind of ["member", "vip", "trial"] as const) {
      const res = await handleMemberDepth("augment", "ARAM_TankEngine", req("/x"), deps({ gate: async () => ({ ok: true, user: { id: "u" }, entitlement: { kind } }) }));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await res.json()).toEqual(depth);
    }
    const champ = await handleMemberDepth("champion", "ahri", req("/x"), deps());
    expect((await champ.json()).highRank.tier).toBe("A");
  });

  test("the augment stats kill switch closes member depth too, before any sign-in check", async () => {
    let asked = false;
    const res = await handleMemberDepth("augment", "ARAM_TankEngine", req("/x"), deps({
      statsEnabled: () => false,
      gate: async () => { asked = true; return { ok: true, user: { id: "u" }, entitlement: { kind: "vip" } }; },
    }));
    // the same answer every augment-stats surface gives (augmentStatsDisabledResponse)
    expect(res.status).toBe(503);
    expect(asked).toBe(false);
  });

  test("bad keys are refused and an unknown augment is a 404, not an empty default", async () => {
    expect((await handleMemberDepth("augment", "../x", req("/x"), deps())).status).toBe(400);
    expect((await handleMemberDepth("champion", "Ahri!", req("/x"), deps())).status).toBe(400);
    expect((await handleMemberDepth("augment", "ARAM_Nope", req("/x"), deps({ augment: () => null }))).status).toBe(404);
  });

  test("the routes wire the real gate", () => {
    for (const f of ["src/app/api/member/augment-depth/[id]/route.ts", "src/app/api/member/champion-depth/[slug]/route.ts"]) {
      expect(read(f)).toContain("createMemberDepthDeps");
    }
    const lib = read("src/lib/api/member-depth.ts");
    expect(lib).toContain("requireActiveEntitlement");
    expect(lib).toContain("augmentStatsEnabled");
  });
});

describe("static pages carry no member depth", () => {
  test("the augment page no longer renders the high-rank rate or the pick-round bars", () => {
    const page = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(page).not.toContain("augmentHighRates");
    expect(page).not.toContain('tChamp("perfHigh")');
    expect(page).toContain("<MemberAugmentDepth");
    const who = read("src/components/augments/AugmentChampions.tsx");
    expect(who).not.toContain("whoRoundsShare");
  });

  test("the champion page passes no high-rank bracket to its public performance block", () => {
    const detail = read("src/app/[locale]/champions/[slug]/champion-detail.tsx");
    expect(detail).toMatch(/performance=\{\{ \.\.\.statsDetail\.performance, high: null \}\}/);
    expect(detail).toContain("<MemberChampionDepth");
  });

  test("the member components ask the member routes only for members, and show free visitors a plans card", () => {
    const parts = read("src/components/member/MemberDepthParts.tsx");
    for (const f of ["src/components/member/MemberAugmentDepth.tsx", "src/components/member/MemberChampionDepth.tsx"]) {
      const src = read(f) + parts;
      expect(src).toMatch(/plan === "member" \|\| plan === "vip"/);
      expect(src).toContain("/api/member/");
      expect(src).toContain('href="/plans"');
      expect(src).toContain('data-track-section="member-upsell"');
    }
  });

  test("full combo letters stay out of public data", () => {
    const pub = JSON.parse(read("public/data/combos.json")) as { combos: { tier: string }[] };
    expect(new Set(pub.combos.map((c) => c.tier))).toEqual(new Set(["S"]));
  });

  test("the combo letters are labelled as our own kit reading, not game results", () => {
    const en = JSON.parse(read("messages/en.json"));
    expect(en.memberDepth.combosNote).toMatch(/not game results/i);
  });
});
