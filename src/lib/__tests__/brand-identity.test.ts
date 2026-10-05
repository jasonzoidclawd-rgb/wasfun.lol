import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

/**
 * Brand guard: the former brand ("Mayhem Oracle" and its localized names) must
 * not reappear. Every surviving occurrence is listed below with an exact
 * per-file count, so the list can only shrink: a stale or over-broad entry
 * fails just like a new occurrence. "Mayhem" alone is the game mode, not brand.
 * Migration record: docs/plans/2026-09-27-brand-migration.md
 */
const BRAND =
  /mayhem[\s_-]?oracle|大亂鬥神諭|大乱斗神谕|メイヘムオラクル|메이헴\s?오라클/giu;
const SELF = "src/lib/__tests__/brand-identity.test.ts"; // quotes the old brand by necessity

const OVERLAY_IDENTITY = "pending overlay-identity PR (needs Tauri release build); remove when it lands";
const HISTORICAL = "dated record (history, research or draft): old name is what was true when written";

export const ALLOWLIST: { path: string; count: number; reason: string }[] = [
  { path: "overlay/src-tauri/tauri.conf.json", count: 2, reason: "identifier com.mayhem-oracle.overlay keys OS app-data (consent/collector state) — permanent compat until a release moves app data; productName: " + OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/Cargo.toml", count: 2, reason: OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/Cargo.lock", count: 1, reason: OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/src/main.rs", count: 1, reason: OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/tests/calibration.rs", count: 1, reason: OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/tests/member_contract.rs", count: 1, reason: OVERLAY_IDENTITY },
  { path: "overlay/src-tauri/tests/ocr_corpus.rs", count: 1, reason: OVERLAY_IDENTITY },
  { path: ".github/workflows/windows-overlay.yml", count: 1, reason: OVERLAY_IDENTITY },
  { path: "CLAUDE.md", count: 2, reason: "'formerly' note in the title + release binary path (" + OVERLAY_IDENTITY + ")" },
  { path: "prototype/companion.html", count: 1, reason: "superseded prototype; intentional 'formerly' wording" },
  { path: "prototype/dashboard.html", count: 2, reason: "superseded prototype; intentional 'formerly' wording" },
  // docs/**: historical records and documents about the rename itself
  { path: "docs/competitive-aram-mayhem-assistant-prd.md", count: 6, reason: HISTORICAL },
  { path: "docs/design/2026-09-27-prototype-baseline-red-team.md", count: 3, reason: "subject matter: naming delta (canonical design contract)" },
  { path: "docs/handoffs/INTEGRATION-READY.md", count: 2, reason: HISTORICAL },
  { path: "docs/handoffs/aramgg-client-windows-reference.md", count: 2, reason: HISTORICAL },
  { path: "docs/handoffs/augment-truth-progress.md", count: 6, reason: HISTORICAL },
  { path: "docs/handoffs/bigquery-private-calibration-schema.md", count: 1, reason: HISTORICAL },
  { path: "docs/handoffs/mobile-dashboard-integration-packet.md", count: 3, reason: HISTORICAL },
  { path: "docs/handoffs/overlay-current-state.md", count: 1, reason: "names the retained Tauri identifier com.mayhem-oracle.overlay" },
  { path: "docs/mobile-first-companion-addendum-2026-06.md", count: 2, reason: HISTORICAL },
  { path: "docs/modernization-proposal-2026-06.md", count: 2, reason: HISTORICAL },
  { path: "docs/patch-26-12-engine-impact.md", count: 1, reason: HISTORICAL },
  { path: "docs/plans/2026-06-24-sonnet46-max-mobile-dashboard-execution-plan.md", count: 4, reason: HISTORICAL },
  { path: "docs/plans/2026-09-27-brand-migration.md", count: 28, reason: "subject matter: the migration record" },
  { path: "docs/plans/2026-09-27-broadcast-redesign.md", count: 1, reason: "owner decision recording the rename itself" },
  { path: "docs/plans/patch-26.12-scoring-engine-rebuild-plan-prompt.md", count: 3, reason: HISTORICAL },
  { path: "docs/plans/riot-api-bigquery-discovery.md", count: 2, reason: HISTORICAL },
  { path: "docs/plans/windows-client-acceleration-plan.md", count: 1, reason: HISTORICAL },
  { path: "docs/reviews/2026-07-02-architecture-review.md", count: 1, reason: HISTORICAL },
  { path: "docs/superpowers/plans/2026-06-13-claude-codex-split-implementation.md", count: 1, reason: HISTORICAL },
  { path: "docs/superpowers/plans/2026-07-05-p5-geo-seo-static-generation.md", count: 1, reason: HISTORICAL },
];

/**
 * Content-scoped, not a directory exclusion: under the prefix, a match is
 * allowed only inside one of these literals (local path; npm script banners
 * recorded in the gate logs). Any other occurrence there still fails.
 */
export const LITERAL_RULE = {
  pathPrefix: "docs/reviews/2026-10-05-aramgg-model-c-clean/",
  literals: ["/Users/jason/Desktop/mayhem-oracle", "mayhem-oracle-overlay@0.1.0", "mayhem-oracle@0.1.0"],
  reason: "hash-bound evidence (verify_aramgg_present.py re-hashes the logs)",
};

/** Legacy MAYHEM_* names outside docs/**. New config must use WASFUN_*. */
export const LEGACY_MAYHEM_NAMES: Record<string, string> = {
  MAYHEM_DATA_DIR: "env: pipeline data dir (coordinated CI/Vercel rename needed)",
  MAYHEM_PUBLISH_STATUS: "env: script-internal",
  MAYHEM_MODEL_SIGNING_KEY: "env/GitHub secret: model signing",
  MAYHEM_OVERLAY_WINDOWS_URL: "env: Vercel overlay download",
  MAYHEM_OVERLAY_MAC_URL: "env: Vercel overlay download",
  MAYHEM_OVERLAY_WINDOWS_SHA256: "env: example only",
  MAYHEM_OVERLAY_MAC_SHA256: "env: example only",
  MAYHEM_API_BASE: "env: overlay dev override",
  MAYHEM_TELEMETRY_ENDPOINT: "env: overlay runtime",
  MAYHEM_DEVICE_TOKEN: "env: overlay runtime",
  MAYHEM_TAG_STYLES: "game-mode constant, not brand",
  MAYHEM_START: "game-mode constant, not brand",
  MAYHEM_END: "game-mode constant, not brand",
  MAYHEM_EXCLUSIVE_ITEMS: "game-mode constant, not brand",
  MAYHEM_DESCRIPTION_OVERRIDES: "game-mode constant, not brand",
  MAYHEM_PRICE_OVERRIDES: "game-mode constant, not brand",
};

const BINARY_EXT = /\.(png|jpe?g|ico|icns|webp|woff2?|gz)$/i;
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 })
  .split("\0")
  .filter((p) => p && p !== SELF && !BINARY_EXT.test(p));
const texts = new Map<string, string>();
for (const p of files) {
  let text: string;
  try {
    text = readFileSync(p, "utf-8");
  } catch {
    continue; // listed but absent from the working tree (e.g. staged deletion)
  }
  if (!text.includes("\0")) texts.set(p, text);
}

const matchesIn = (text: string) => [...text.matchAll(BRAND)];
const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;
const allowed = new Map(ALLOWLIST.map((e) => [e.path, e]));

describe("brand identity guard", () => {
  test("no unallowlisted former-brand occurrences", () => {
    const offenders: string[] = [];
    for (const [p, text] of texts) {
      if (allowed.has(p)) continue;
      const scoped = p.startsWith(LITERAL_RULE.pathPrefix)
        ? LITERAL_RULE.literals.reduce((t, lit) => t.split(lit).join(""), text)
        : text;
      for (const m of matchesIn(scoped)) {
        // Line numbers are exact outside the literal-scoped prefix.
        offenders.push(`${p}:${lineOf(scoped, m.index ?? 0)}: ${m[0]}`);
      }
    }
    expect(offenders, `Former brand found. Use wasfun.lol, or add a justified allowlist entry:\n${offenders.join("\n")}`).toEqual([]);
  });

  test("allowlist counts are exact and paths exist", () => {
    const problems: string[] = [];
    for (const e of ALLOWLIST) {
      const text = texts.get(e.path);
      if (text === undefined) problems.push(`${e.path}: allowlisted but not a tracked text file`);
      else if (matchesIn(text).length !== e.count)
        problems.push(`${e.path}: allowlist says ${e.count}, found ${matchesIn(text).length} (${e.reason})`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("legacy MAYHEM_* env names are frozen (new config uses WASFUN_*)", () => {
    const found = new Set<string>();
    for (const [p, text] of texts) {
      if (p.startsWith("docs/")) continue;
      for (const m of text.matchAll(/\bMAYHEM_[A-Z0-9_]+\b/g)) found.add(m[0]);
    }
    const added = [...found].filter((n) => !(n in LEGACY_MAYHEM_NAMES));
    const gone = Object.keys(LEGACY_MAYHEM_NAMES).filter((n) => !found.has(n));
    expect(added, `new config uses WASFUN_*; unexpected: ${added.join(", ")}`).toEqual([]);
    expect(gone, `no longer present, remove from LEGACY_MAYHEM_NAMES: ${gone.join(", ")}`).toEqual([]);
  });
});
