import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { comparePatch, parsePatch, sameRelease } from "@/lib/patch";
import { buildAugmentStats } from "@/lib/augments/broadcast-stats";

const ROOT = process.cwd();
const read = (p: string) => JSON.parse(readFileSync(path.join(ROOT, p), "utf-8"));
const LOCALES = ["en", "ja", "ko", "zh-CN", "zh-TW"];
/** how each provider id must appear in user-facing source copy */
const COPY_TOKEN: Record<string, RegExp> = {
  "arammayhem.com": /arammayhem\.com/i,
  aramgg: /aramgg/i,
  aramkit: /aramkit/i,
  aramhex: /aramhex/i,
  wasfun: /wasfun/i,
};
/** the host each provider id publishes from (the catalog's meta.json names a URL, the feeds an id) */
const PROVIDER_HOST: Record<string, string> = {
  "arammayhem.com": "arammayhem.com",
  aramgg: "aramgg.com",
  aramkit: "aramkit.com",
  aramhex: "github.com",
  wasfun: "wasfun.lol",
};
/** provider id → the message-key suffix the selector (providerMessageKey) picks */
const VARIANT: Record<string, string> = {
  "arammayhem.com": "arammayhem",
  aramgg: "aramgg",
  aramkit: "aramkit",
  aramhex: "aramhex",
  wasfun: "wasfun",
};
const host = (source: string) => source.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

describe("one statistics provider, named consistently", () => {
  const stats = read("data/internal/augment-stats-feed.json");
  const build = read("data/internal/champion-build-feed.json");
  const provider: string = stats.provenance.provider;

  it("both v3 feeds come from the same provider", () => {
    expect(build.provenance.provider).toBe(provider);
  });

  it("the champion catalog (Home/Champions win rates) comes from that provider too", () => {
    // public/data comes from the legacy acquisition; when the feeds switch provider,
    // the champion numbers must switch with them, never sit under the other label
    expect(PROVIDER_HOST[provider], `no host for provider ${provider}`).toBeDefined();
    expect(host(read("public/data/meta.json").source)).toBe(PROVIDER_HOST[provider]);
  });

  it("the source copy for each provider names that provider and never the other, in every locale", () => {
    // every key whose wording depends on the provider ships as _aramkit / _aramgg / _arammayhem variants; the
    // selector (src/lib/data/stats-provider-shared.ts) picks one, so no un-variant key may hardcode a provider
    const KEYS = [["common", "dataSource"], ["home", "lead"], ["tierList", "lead"], ["augList", "lead"]];
    for (const locale of LOCALES) {
      const m = read(`messages/${locale}.json`);
      for (const [ns, key] of KEYS) {
        expect(m[ns][key], `${locale} ${ns}.${key} must be variant-only`).toBeUndefined();
        for (const [id, variant] of Object.entries(VARIANT)) {
          const text = m[ns][`${key}_${variant}`];
          expect(text, `${locale} ${ns}.${key}_${variant}`).toMatch(COPY_TOKEN[id]);
          for (const [other, re] of Object.entries(COPY_TOKEN)) {
            if (other !== id) expect(text, `${locale} ${ns}.${key}_${variant} names ${other}`).not.toMatch(re);
          }
        }
      }
    }
  });
  it("the selected variant for the current feed provider names that provider", () => {
    const token = COPY_TOKEN[provider];
    const variant = VARIANT[provider] ?? "arammayhem";
    for (const locale of LOCALES) {
      const m = read(`messages/${locale}.json`);
      for (const [ns, key] of [["common", "dataSource"], ["home", "lead"], ["tierList", "lead"], ["augList", "lead"]]) {
        expect(m[ns][`${key}_${variant}`], `${locale} ${ns}.${key}`).toMatch(token);
      }
    }
  });
});

describe("patch grammar (twin of scripts/patch_version.py)", () => {
  it("parses releases and hotfixes and rejects anything else", () => {
    expect(parsePatch("26.19")).toEqual([26, 19, 0]);
    expect(parsePatch("26.19.1")).toEqual([26, 19, 1]);
    for (const bad of ["26.19.", "26.19.1.2", " 26.19", "26.x", "", "2026.1", null]) expect(parsePatch(bad)).toBeNull();
  });

  it("agrees with the Python twin on every shared case (scripts/fixtures/patch_grammar.json)", () => {
    const grammar = read("scripts/fixtures/patch_grammar.json");
    for (const [patch, parsed] of grammar.parse) expect(parsePatch(patch), JSON.stringify(patch)).toEqual(parsed);
    for (const [a, b, sign] of grammar.compare) expect(Math.sign(comparePatch(a, b)), `${a} vs ${b}`).toBe(sign);
    for (const [a, b, same] of grammar.sameRelease) expect(sameRelease(a, b), `${a} vs ${b}`).toBe(same);
  });

  it("orders hotfixes after their release and before the next", () => {
    expect(comparePatch("26.19", "26.19.1")).toBeLessThan(0);
    expect(comparePatch("26.19.9", "26.20")).toBeLessThan(0);
    expect(comparePatch("26.24", "27.1")).toBeLessThan(0);
    expect(sameRelease("26.19", "26.19.1")).toBe(true);
    expect(sameRelease("26.19", "26.20")).toBe(false);
  });

  it("draws 24H across a hotfix of the same release, not across releases", () => {
    const row = (wr: number) => [{ augmentId: "A", winRate: wr, pickRate: 10, availability: "live" }];
    const start = "2026-09-22T18:00:00Z";
    const today = { patch: "26.19.1", dataDate: "2026-09-26", rows: row(55) };
    expect(buildAugmentStats(today, { patch: "26.19", dataDate: "2026-09-25", rows: row(54) }, start).byId.get("A")?.wrDay).toBe(1);
    expect(buildAugmentStats(today, { patch: "26.18", dataDate: "2026-09-25", rows: row(54) }, start).byId.get("A")?.wrDay).toBeNull();
  });
});
