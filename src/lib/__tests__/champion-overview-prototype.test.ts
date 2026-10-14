import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

describe("champion overview prototype convergence", () => {
  const page = read("src/app/[locale]/champions/[slug]/page.tsx");
  const overview = read("src/components/champions/ChampionOverview.tsx");
  const header = read("src/components/champions/ChampionHeader.tsx");

  test("the shared [slug] route applies the prototype to every generated champion", () => {
    const champions = JSON.parse(read("public/data/champions.json")) as { champions: { slug: string }[] };
    const combos = JSON.parse(read("public/data/combos.json")) as { combos: { champion: string }[] };
    const championSlugs = new Set(champions.champions.map((champion) => champion.slug));
    const comboCounts = new Map<string, number>();
    for (const combo of combos.combos) {
      expect(championSlugs.has(combo.champion), combo.champion).toBe(true);
      comboCounts.set(combo.champion, (comboCounts.get(combo.champion) ?? 0) + 1);
    }

    expect(champions.champions.length).toBeGreaterThan(150);
    expect(Math.max(...comboCounts.values())).toBeLessThanOrEqual(3);
    expect(page).toContain("champions.map((c) => ({ locale, slug: c.slug }))");
    expect(page).toContain("<ChampionOverview");
    expect(page).toContain("resolveChampionCombos(");
    expect(page).toContain(".slice(0, 3)");
    expect(page).not.toContain("<ChampionHub");
    expect(page).not.toContain("<details");
    expect(page).not.toContain("<summary");
    expect(page).not.toContain("MembershipGate");
    expect(page).toContain("gated={!isMember}");
    expect(page).toContain('signInNextPath={!isAuthenticated ? `/champions/${slug}` : undefined}');
    expect(page).not.toContain("twistedfate");
  });

  // Owner decision 2026-10-14: item builds sit on the champion page, from the
  // same score-pack payload the public Plan and Pick screens use.
  test("shows the champion's item builds on the Overview", () => {
    expect(page).toContain("<ChampionBuilds");
    expect(page).toContain("buildPickPayload(");
  });

  test("matches the canonical standalone Champion Overview structure", () => {
    expect(overview).toContain('flex-[1_1_520px]');
    expect(overview).toContain('flex-[0_1_380px]');
    expect(overview).toContain('t("overviewSynergyTitle")');
    expect(overview).toContain('t("overviewSynergyLead")');
    expect(overview).toContain('href={\`/augments/\${a.slug}\`}');
    expect(overview).toContain('href={\`/champions/\${championSlug}/plan\`}');
    expect(overview).toContain('tb("kit")');
    expect(overview).toContain('t("baseStatsTitle")');
    expect(overview).not.toContain("glass-card");

    // Kit belongs in the right Overview column in the prototype, not duplicated
    // under the hero header.
    expect(header).not.toContain("(champ.kit_tags ?? []).map((tag)");
  });

  test("keeps public statistics behind the existing kill switch surface", () => {
    expect(page).toContain("const augmentStats = loadAugmentStats()");
    expect(page).toContain("statsOn={!!augmentStats}");
    expect(overview).toContain("{statsOn && augments.length > 0 && (");
    expect(overview).toContain("{statsOn && (");
  });

  test("ships the Overview copy in all five supported locales", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko"]) {
      const messages = JSON.parse(read(`messages/${locale}.json`)) as {
        champion: Record<string, string>;
      };
      for (const key of [
        "overviewSynergyTitle",
        "overviewSynergyLead",
        "overviewNoSynergy",
        "overviewOpenPlan",
      ]) {
        expect(messages.champion[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });
});
