import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assetSrc, cdragonPathAllowed } from "@/lib/assets/asset-src";

const AUG = "latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/cherry/augments/icons/tank_engine_small.png";

describe("assetSrc", () => {
  it("serves CommunityDragon art from our own origin", () => {
    expect(assetSrc(`https://raw.communitydragon.org/${AUG}`)).toBe(`/assets/cd/${AUG}`);
  });
  it("passes every other URL through", () => {
    expect(assetSrc("/assets/icons/aug/ARAM_TankEngine.png")).toBe("/assets/icons/aug/ARAM_TankEngine.png");
    expect(assetSrc("https://ddragon.leagueoflegends.com/cdn/x.png")).toBe("https://ddragon.leagueoflegends.com/cdn/x.png");
    expect(assetSrc(null)).toBeNull();
    expect(assetSrc(undefined)).toBeUndefined();
  });
  it("only accepts art paths without traversal", () => {
    expect(cdragonPathAllowed(AUG)).toBe(true);
    expect(cdragonPathAllowed("latest/../../etc/passwd.png")).toBe(false);
    expect(cdragonPathAllowed("latest/plugins/x.json")).toBe(false);
    expect(cdragonPathAllowed("evil/x.png")).toBe(false);
  });
});

describe("/assets/cd route", () => {
  const cwd = process.cwd();
  let dir: string;
  beforeEach(() => {
    vi.resetModules();
    dir = mkdtempSync(path.join(tmpdir(), "assets-cd-"));
    mkdirSync(path.join(dir, "public", "assets", "icons", "aug"), { recursive: true });
    writeFileSync(path.join(dir, "public", "assets", "icons", "aug", "ARAM_TankEngine.png"), "PNGDATA");
    writeFileSync(
      path.join(dir, "public", "assets", "icons", "manifest.json"),
      JSON.stringify({ urls: { [AUG]: "/assets/icons/aug/ARAM_TankEngine.png" } }),
    );
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllGlobals();
  });
  const get = async (rel: string) => {
    const { GET } = await import("@/app/assets/cd/[...path]/route");
    return GET(new Request(`https://wasfun.lol/assets/cd/${rel}`), { params: Promise.resolve({ path: rel.split("/") }) });
  };

  it("answers from the build-time mirror without asking CommunityDragon", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await get(AUG);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    expect(await res.text()).toBe("PNGDATA");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("caches what CommunityDragon returns, then serves it from disk", async () => {
    const rel = "latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/4.png";
    const fetchSpy = vi.fn(async () => new Response("CHAMP", { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await (await get(rel)).text()).toBe("CHAMP");
    expect(await (await get(rel)).text()).toBe("CHAMP");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("answers 404 at once while CommunityDragon is down", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error("timeout");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const a = await get("latest/game/a.png");
    const b = await get("latest/game/b.png");
    expect([a.status, b.status]).toEqual([404, 404]);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("refuses paths that are not art", async () => {
    expect((await get("latest/../secret.png")).status).toBe(404);
  });
});
