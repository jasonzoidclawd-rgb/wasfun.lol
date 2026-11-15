import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  buildOverlayPayload,
  loadOverlayPayload,
} from "../../../overlay/scripts/overlay-payload.mjs";
import { parseOverlayUpdate } from "../../../overlay/src/overlay/dataSource";

const ROOT = process.cwd();
const INTERNAL = path.join(ROOT, "data", "internal");

// The data-only update is a public URL. These are the only top-level fields it
// may carry; combos and pool rules (member-only, see public-data-boundary.test.ts)
// stay in the installer.
const ALLOWED_TOP_LEVEL = ["augments", "champions", "tiers", "version", "withheld"];

// Keys public/data strips from augments (see public-data-boundary.test.ts)
// that must not appear in the update either. `rosterId` is the one deliberate
// extra: CDragon's public roster number the collector needs.
const FORBIDDEN_AUGMENT_KEYS = [
  "oracleScore",
  "modelWeights",
  "scoreBreakdown",
  "signals",
  "provenance",
  "dataValues",
  "calculations",
  "wikiAvailabilityNotes",
  "wikiFetchedAt",
  "cdragon",
  "cdragonIcon",
  "cdragonRarity",
  "canonicalTooltip",
  "effectText",
  "effectTextByLocale",
  "definitionPlaceholder",
  "legacyCatalogRow",
  "wikiNotes",
  "availability",
];

describe("overlay data-only update payload", () => {
  const payload = loadOverlayPayload(INTERNAL, {});

  test("carries only the allowed top-level fields, and no combos or pool rules", () => {
    expect(Object.keys(payload).sort()).toEqual(ALLOWED_TOP_LEVEL);
  });

  test("augment and champion rows hold no internal-only field", () => {
    for (const row of payload.augments) {
      for (const key of FORBIDDEN_AUGMENT_KEYS) expect(row, `${row.slug}.${key}`).not.toHaveProperty(key);
    }
    for (const row of payload.champions) {
      expect(row).not.toHaveProperty("pick_rate");
      expect(row).not.toHaveProperty("provenance");
    }
  });

  test("carries a readable version and is accepted by the app's parser", () => {
    expect(payload.version.patch).toMatch(/^\d+\.\d+$/);
    expect(Number.isNaN(Date.parse(payload.version.scrapedAt))).toBe(false);
    expect(parseOverlayUpdate(JSON.parse(JSON.stringify(payload)))).not.toBeNull();
  });

  test("version is the catalog's own patch and time", () => {
    const augments = JSON.parse(readFileSync(path.join(INTERNAL, "augments.json"), "utf-8"));
    expect(payload.version).toEqual({ patch: augments.patch, scrapedAt: augments.scraped_at });
  });

  test("honours the augment-statistics kill switch", () => {
    const on = loadOverlayPayload(INTERNAL, { WASFUN_AUGMENT_STATS: "on" });
    expect(on.augments.some((a: { win_rate: number | null }) => typeof a.win_rate === "number")).toBe(true);
    expect(Object.keys(on.tiers.champions).length).toBeGreaterThan(0);

    for (const value of ["off", "", "typo"]) {
      const off = loadOverlayPayload(INTERNAL, { WASFUN_AUGMENT_STATS: value });
      expect(off.augments.every((a: { win_rate: number | null }) => a.win_rate === null)).toBe(true);
      expect(off.tiers.champions).toEqual({});
    }
  });

  // An installed app keeps its installer's tiers unless the download says they
  // are withheld (the version alone does not change when the switch flips).
  test("tells installed apps what is withheld", () => {
    expect(loadOverlayPayload(INTERNAL, {}).withheld).toEqual({ augmentStats: false, teammateScores: false });
    expect(loadOverlayPayload(INTERNAL, { WASFUN_AUGMENT_STATS: "off" }).withheld).toEqual({ augmentStats: true, teammateScores: false });
    expect(loadOverlayPayload(INTERNAL, { WASFUN_TEAMMATE_SCORES: "off" }).withheld).toEqual({ augmentStats: false, teammateScores: true });
    expect(loadOverlayPayload(INTERNAL, { WASFUN_TEAMMATE_SCORES: "typo" }).withheld.teammateScores).toBe(true);
  });

  test("builds from plain documents without touching the disk", () => {
    const built = buildOverlayPayload({
      augmentsDoc: { patch: "26.30", scraped_at: "2026-12-01T00:00:00+00:00", augments: [] },
      championsDoc: { champions: [] },
      feed: null,
    });
    expect(built.version).toEqual({ patch: "26.30", scrapedAt: "2026-12-01T00:00:00+00:00" });
    expect(built.tiers.champions).toEqual({});
  });

  test("the route is static, cached, and built from the shared module", () => {
    const route = readFileSync(path.join(ROOT, "src/app/api/overlay/data/route.ts"), "utf-8");
    expect(route).toContain('export const dynamic = "force-static"');
    expect(route).toContain("s-maxage");
    expect(route).toContain("loadOverlayPayload");
    const sync = readFileSync(path.join(ROOT, "overlay/scripts/sync-data.mjs"), "utf-8");
    expect(sync).toContain('"./overlay-payload.mjs"');
  });
});
