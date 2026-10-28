import { describe, expect, test } from "vitest";
import { handleAugmentChampions, type AugmentChampionsDeps } from "@/lib/api/augment-champions";

const deps = (over: Partial<AugmentChampionsDeps> = {}): AugmentChampionsDeps => ({
  statsEnabled: () => true,
  signedIn: async () => "yes",
  compute: () => ({
    available: true,
    baseline: 50,
    offered: 3,
    strongCount: 1,
    weakCount: 1,
    best: [{ slug: "ahri", wr: 56, lift: 6 }],
    worst: [{ slug: "garen", wr: 44, lift: -6 }],
    rounds: [],
  }),
  champions: () => [
    { slug: "ahri", name: "Ahri", name_zh_TW: "阿璃", icon: "ahri.png", tier: "S" },
    { slug: "garen", name: "Garen", icon: "garen.png" },
  ],
  ...over,
});
const req = (q: string) => new Request(`https://wasfun.lol/api/augments/champions?${q}`);

describe("longer strong / weak lists for signed-in visitors", () => {
  test("a signed-in account gets localized rows, no membership needed", async () => {
    const r = await handleAugmentChampions(req("id=Aug&locale=zh-TW"), deps());
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await r.json()).toEqual({
      available: true,
      strong: [{ slug: "ahri", wr: 56, lift: 6, name: "阿璃", icon: "ahri.png", tier: "S" }],
      weak: [{ slug: "garen", wr: 44, lift: -6, name: "Garen", icon: "garen.png", tier: null }],
    });
  });

  test("signed out is 401, an auth outage is 403, the kill switch wins over both", async () => {
    expect((await handleAugmentChampions(req("id=Aug"), deps({ signedIn: async () => "no" }))).status).toBe(401);
    expect((await handleAugmentChampions(req("id=Aug"), deps({ signedIn: async () => "unknown" }))).status).toBe(403);
    expect((await handleAugmentChampions(req("id=Aug"), deps({ statsEnabled: () => false, signedIn: async () => "no" }))).status).toBe(503);
    expect((await handleAugmentChampions(req("id=../x"), deps())).status).toBe(400);
  });
});
