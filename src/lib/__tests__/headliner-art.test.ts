import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/lib/headliner-art.json";
import { headlinerArt } from "@/lib/headliner-art";

/**
 * Headliner card art (scripts/fetch_headliner_art.py): every live band has Riot
 * art, every file is served from our own public/ folder, small enough for the
 * patch notes page, and traces back to one CommunityDragon game file.
 */
const PUBLIC = path.join(process.cwd(), "public");
const headliners = JSON.parse(readFileSync(path.join(PUBLIC, "data", "headliners.json"), "utf-8")) as { bands: { id: string }[] };
type Layer = { src: string; width: number; height: number; bytes: number; source: string };
const bands = (manifest as unknown as { bands: Record<string, { kind: string; match: string; art?: Layer; logo?: Layer }> }).bands;
const layers = Object.entries(bands).flatMap(([id, band]) => [band.art, band.logo].filter((l): l is Layer => !!l).map((l) => [id, l] as const));

// Bands with no Riot art found; their cards stay plain. Add here only with the reason.
const KNOWN_GAPS: string[] = [];

describe("headliner card art", () => {
  it("covers every band on the site", () => {
    const missing = headliners.bands.map((b) => b.id).filter((id) => !headlinerArt(id) && !KNOWN_GAPS.includes(id));
    expect(missing).toEqual([]);
  });

  it("uses only Riot game files mirrored by CommunityDragon", () => {
    for (const [, layer] of layers) {
      expect(layer.source).toMatch(/^(game\/assets\/maps\/particles\/kiwi\/|plugins\/rcp-be-lol-game-data\/global\/default\/assets\/ux\/kiwis32026\/progression\/)[a-z0-9_.]+\.png$/);
    }
  });

  it("serves each file from our own origin as a small WebP", () => {
    let total = 0;
    for (const [id, layer] of layers) {
      expect(layer.src, id).toMatch(/^\/headliners\/[a-z0-9-]+\.webp$/);
      const file = path.join(PUBLIC, layer.src);
      const head = readFileSync(file).subarray(0, 12);
      expect(head.toString("latin1", 0, 4) + head.toString("latin1", 8, 12), id).toBe("RIFFWEBP");
      const bytes = statSync(file).size;
      expect(bytes, id).toBe(layer.bytes);
      expect(bytes, `${id} ${layer.src}`).toBeLessThanOrEqual(80_000);
      expect(layer.width).toBeLessThanOrEqual(720);
      total += bytes;
    }
    // all 13 cards together, lazy-loaded below the fold on the patch notes page
    expect(total).toBeLessThanOrEqual(700_000);
  });
});
