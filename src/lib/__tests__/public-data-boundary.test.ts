import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = process.cwd();

function readJson(relativePath: string): unknown {
  return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf-8"));
}

function collectForbiddenKeys(
  value: unknown,
  forbidden: ReadonlySet<string>,
  currentPath = "$",
): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      collectForbiddenKeys(entry, forbidden, `${currentPath}[${index}]`),
    );
  }
  if (!value || typeof value !== "object") return [];

  return Object.entries(value).flatMap(([key, entry]) => [
    ...(forbidden.has(key) ? [`${currentPath}.${key}`] : []),
    ...collectForbiddenKeys(entry, forbidden, `${currentPath}.${key}`),
  ]);
}

describe("public data boundary", () => {
  test("keeps full decision telemetry internal and strips it from public catalogs", () => {
    const internalAugments = readJson("data/internal/augments.json") as {
      augments: Array<Record<string, unknown>>;
    };
    const publicAugments = readJson("public/data/augments.json") as {
      augments: Array<Record<string, unknown>>;
    };

    expect(internalAugments.augments.some((augment) => "win_rate" in augment)).toBe(true);
    expect(publicAugments.augments.every((augment) => !("win_rate" in augment))).toBe(true);
  });

  test("does not publish decision-only combos, rules, weights, pools, or item telemetry", () => {
    const publicCombos = readJson("public/data/combos.json") as {
      combos: Array<Record<string, unknown>>;
    };
    const publicPoolRules = readJson("public/data/pool-rules.json") as {
      disabled: unknown[];
      mutually_exclusive: unknown[];
      item_exclusions: unknown[];
      ally_exclusions: unknown[];
      lifecycle?: { added?: Record<string, unknown>; removed?: Record<string, unknown> };
      availability?: unknown;
      availability_overrides?: unknown;
    };
    const publicItems = readJson("public/data/items.json") as {
      items: Array<Record<string, unknown>>;
    };
    const publicAugments = readJson("public/data/augments.json");
    const forbiddenTelemetry = [
      "win_rate",
      "winRate",
      "oracleScore",
      "modelWeights",
      "scoreBreakdown",
      "computedPool",
      "championPools",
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
    ];
    // Items have no availability concept — keep it forbidden there.
    const forbiddenItemKeys = new Set([...forbiddenTelemetry, "availability"]);
    const forbiddenAugmentKeys = new Set([...forbiddenTelemetry, "wikiNotes"]);

    // Freemium teaser: a small slice of S-tier "strong combos" is published
    // (names + tier only) for SEO/AI-citability and as a conversion hook. The
    // full combo set, traps (C-tier), oracle scores, and the curated internal
    // `ref` stay member-only.
    const teaser = publicCombos.combos;
    expect(teaser.length).toBeGreaterThan(0);
    // only the headline S-tier strong combos are teased — never traps or A/B
    expect(teaser.every((combo) => combo.tier === "S")).toBe(true);
    // exactly champion/augment/tier are exposed — no `ref` leak, no telemetry
    for (const combo of teaser) {
      expect(Object.keys(combo).sort()).toEqual(["augment", "champion", "tier"]);
    }
    // at most 3 teased per champion — a hook, not the full pool
    const perChampion = new Map<string, number>();
    for (const combo of teaser) {
      const key = String(combo.champion);
      perChampion.set(key, (perChampion.get(key) ?? 0) + 1);
    }
    expect([...perChampion.values()].every((count) => count <= 3)).toBe(true);

    // Which augments are currently switched off is a plain fact about the live
    // game (the League wiki publishes it). Emptying this list made the site
    // unable to distinguish "disabled this patch" from "removed patches ago".
    expect(Array.isArray(publicPoolRules.disabled)).toBe(true);
    expect(publicPoolRules.mutually_exclusive).toEqual([]);
    expect(publicPoolRules.item_exclusions).toEqual([]);
    expect(publicPoolRules.ally_exclusions).toEqual([]);
    expect(publicPoolRules.lifecycle).toEqual({ added: {}, removed: {} });
    expect(publicPoolRules.availability).toBeUndefined();
    expect(publicPoolRules.availability_overrides).toBeUndefined();
    expect(collectForbiddenKeys(publicItems, forbiddenItemKeys)).toEqual([]);
    expect(collectForbiddenKeys(publicAugments, forbiddenAugmentKeys)).toEqual([]);
    expect(
      publicItems.items.filter((item) =>
        Array.isArray(item.wikiNotes) && item.wikiNotes.length > 0
      ).length,
    ).toBeGreaterThan(0);
  });

  test("publishes bounded availability status without the raw signal tree", () => {
    const publicAugments = readJson("public/data/augments.json") as {
      augments: Array<{ slug: string; availability?: Record<string, unknown> }>;
    };
    const allowedStatuses = new Set([
      "confirmed_live",
      "disabled",
      "removed",
      "unverified_legacy",
      "candidate_registry_present",
      "conflict",
    ]);

    const withAvailability = publicAugments.augments.filter((a) => a.availability);
    expect(withAvailability.length).toBe(publicAugments.augments.length);

    for (const augment of withAvailability) {
      // Exactly the resolved verdict — the multi-source signals tree that
      // produced it stays internal.
      expect(Object.keys(augment.availability!)).toEqual(["status"]);
      expect(allowedStatuses.has(String(augment.availability!.status))).toBe(true);
    }

    // The distinction that matters: disabled must not be flattened into removed.
    const statuses = new Set(
      withAvailability.map((a) => String(a.availability!.status)),
    );
    expect(statuses.has("confirmed_live")).toBe(true);
    expect(statuses.has("disabled")).toBe(true);
    expect(statuses.has("removed")).toBe(true);
  });

  test("keeps champion rank, win rate, and pick rate public", () => {
    const publicChampions = readJson("public/data/champions.json") as {
      champions: Array<Record<string, unknown>>;
    };

    expect(publicChampions.champions.length).toBeGreaterThan(100);
    for (const champion of publicChampions.champions) {
      expect(champion).toHaveProperty("rank");
      expect(champion).toHaveProperty("win_rate");
      expect(champion).toHaveProperty("pick_rate");
    }
  });

  test("augment win and pick rates are public on pages only, never in static catalogs", () => {
    // Ladder decision (owner, 2026-09-27): an augment's win and pick rate across
    // all champions render on public pages (Augments, Home, Plan), read from
    // data/internal at render time behind the kill switch. They are not a
    // public-data field, and synergy stays member-gated behind
    // /api/augments/synergy. A champion's own rows are public on its page (next test).
    const catalog = readJson("public/data/augments.json");
    const stat = new Set(["win_rate", "winRate", "pick_rate", "pickRate", "appearanceRate", "lift"]);
    expect(collectForbiddenKeys(catalog, stat)).toEqual([]);

    const page = readFileSync(path.join(ROOT, "src/app/[locale]/augments/(list)/page.tsx"), "utf-8");
    expect(page).toContain("loadAugmentStats()");
    const stats = readFileSync(path.join(ROOT, "src/lib/augments/broadcast-stats.ts"), "utf-8");
    expect(stats).toContain("if (!augmentStatsEnabled()) return null;");
    const synergy = readFileSync(path.join(ROOT, "src/lib/api/synergy.ts"), "utf-8");
    expect(synergy).toContain("await deps.isMember()");
    expect(synergy).toContain("requireActiveEntitlement");
  });

  test("a champion's own augment table, picks and profile are public on its page only", () => {
    // Ladder decision (owner, 2026-10-13, ledger #25, "Everyone"; Riot policy 7D
    // stays an owner-accepted risk): a champion page shows that champion's own
    // augment win rate, pick rate, games, lift and per-pick split, plus the
    // provider's champion profile. One champion per request, read server-side
    // from data/internal; never a public-data field, so no bulk export exists.
    const champions = readJson("public/data/champions.json");
    const perChampion = new Set(["augments", "stages", "lift", "profile", "sideWinRate", "high", "appearanceRate"]);
    expect(collectForbiddenKeys(champions, perChampion)).toEqual([]);

    const detail = readFileSync(path.join(ROOT, "src/lib/champions/champion-stats-detail.ts"), "utf-8");
    // one memoized reader of the internal feed (build-feed.ts keeps the literal path for the file tracer)
    expect(detail).toContain("loadBuildFeed<ChampionStatsFeed>()");
    expect(readFileSync(path.join(ROOT, "src/lib/data/build-feed.ts"), "utf-8")).toContain(
      'path.join(process.cwd(), "data", "internal", "champion-build-feed.json")',
    );
    expect(detail).toContain("augments: augmentStatsEnabled() ? computeChampionAugmentTable(feed, slug) : null");
    // a provider that copies the global rate into champion rows never shows as the champion's own
    expect(detail).toContain('status !== "champion-specific") return null');
    expect(detail).toMatch(/export function loadChampionStatsDetail\(slug: string\)/);
    // augment pairs are augment statistics; spell pairs and skill orders are not
    expect(detail).toContain("computeChampionLoadout(feed.champions[slug], PICK_MIN_GAMES, { augmentStats: augmentStatsEnabled() })");

    const picks = readFileSync(path.join(ROOT, "src/lib/augments/pick-stages.ts"), "utf-8");
    expect(picks).toContain('if (!augmentStatsEnabled()) return { available: false, reason: "kill-switch" };');

    const page = readFileSync(path.join(ROOT, "src/app/[locale]/champions/[slug]/champion-detail.tsx"), "utf-8");
    expect(page).toContain("loadChampionStatsDetail(slug)");
    expect(page).toContain("loadPickStages(slug)");
  });

  test("member overlay sync is a separate package and does not loosen website public catalogs", () => {
    const syncSource = readFileSync(
      path.join(ROOT, "overlay/scripts/sync-data.mjs"),
      "utf-8",
    );
    const publicAugments = readJson("public/data/augments.json") as {
      augments: Array<Record<string, unknown>>;
    };
    const publicCombos = readJson("public/data/combos.json") as {
      combos: Array<Record<string, unknown>>;
    };

    expect(syncSource).toContain('"data", "internal"');
    expect(publicAugments.augments.every((augment) => !("win_rate" in augment))).toBe(true);
    expect(publicCombos.combos.every((combo) => combo.tier === "S")).toBe(true);
  });

  test("publishes only sanitized localized augment descriptions", () => {
    const publicAugments = readJson("public/data/augments.json") as {
      augments: Array<Record<string, unknown>>;
    };

    expect(publicAugments.augments.length).toBeGreaterThan(0);
    let localizedCount = 0;
    for (const augment of publicAugments.augments) {
      expect(augment.effectTextByLocale).toBeUndefined();
      const localizedDescriptions = [
        augment.description_zh_TW,
        augment.description_zh_CN,
        augment.description_ja,
        augment.description_ko,
      ];
      const hasDescriptions = localizedDescriptions.every((value) => typeof value === "string");
      const hasNoDescriptions = localizedDescriptions.every((value) => value === undefined);
      expect(hasDescriptions || hasNoDescriptions, `${augment.slug}.description_<locale>`).toBe(true);
      if (hasDescriptions) {
        localizedCount += 1;
        for (const description of localizedDescriptions) {
          expect(String(description), `${augment.slug}.description_<locale>`).not.toMatch(/<[^>]+>/);
        }
      }
    }
    expect(localizedCount).toBeGreaterThan(200);
  });

  test("bounds the PBE preview to active public events without raw lineage or history", () => {
    const preview = readJson("public/data/pbe-preview.json") as {
      branch?: string;
      lane?: string;
      status?: string;
      events?: Array<Record<string, unknown>>;
    };
    const forbiddenPreviewKeys = new Set([
      "comparison",
      "lifecycle",
      "first_seen_cycle",
      "last_seen_cycle",
      "last_seen_at",
      "observed_cycles",
      "landed_at",
      "source_version",
      "entities",
      "history",
      "provenance",
      "dataValues",
      "calculations",
      "modelWeights",
      "scoreBreakdown",
    ]);
    const publicFiles = readdirSync(path.join(ROOT, "public", "data"));
    const publicLoader = readFileSync(path.join(ROOT, "src/lib/data/public-loader.ts"), "utf-8");
    const publicApi = readFileSync(path.join(ROOT, "src/lib/api/public-catalog.ts"), "utf-8");
    const previewComponent = readFileSync(
      path.join(ROOT, "src/components/patch-notes/PbePreview.tsx"),
      "utf-8",
    );

    expect(preview.branch).toBe("pbe");
    expect(preview.lane).toBe("preview");
    expect(["fresh", "stale", "unavailable", "not_yet_confirmed"]).toContain(preview.status);
    expect(collectForbiddenKeys(preview, forbiddenPreviewKeys)).toEqual([]);
    expect(
      publicFiles.filter((name) =>
        name.startsWith("cdragon-") || name === "patch-events.json" || name === "pbe-preview-history.json",
      ),
    ).toEqual([]);
    expect(publicLoader).not.toContain("pbe-preview.json");
    expect(publicApi).not.toContain("pbe-preview");
    expect(previewComponent).not.toContain("use client");

    for (const event of preview.events ?? []) {
      expect(event.branch).toBe("pbe");
      expect(event.lane).toBe("preview");
      expect(event.landed).toBe(false);
    }
  });
});
