import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { guideStatus } from "@/lib/augments/augment-guides";
import { wikiContradictionEntries } from "@/lib/augments/wiki-contradictions";
import {
  buildInteractionContext,
  interactionRowFailures,
  verifiedInteractionEntries,
  verifiedInteractions,
} from "@/lib/augments/verified-interactions";

const LOCALES = routing.locales;
const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).sort();

describe("verified augment interactions", () => {
  const entries = Object.entries(verifiedInteractionEntries());
  const { augments } = JSON.parse(read("public/data/augments.json")) as {
    augments: { slug: string; augmentId?: string; wikiDescription?: string }[];
  };
  const slugs = new Set(augments.map((a) => a.slug));

  test("covers high-impression search augments, 26.22–26.23 bugfixes and their verified partner augments", () => {
    for (const slug of [
      "jeweled-gauntlet",
      "jeweled-bracelet",
      "vulnerability",
      "escapade",
      "adapt",
      "weapon-of-destiny",
      "bees",
      "one-hit-wonder",
      "bread-and-butter",
      "bread-and-jam",
      "bread-and-cheese",
      "dashing",
      "pursuit-of-haste",
      "spin-to-win",
      "crimson-cobalt",
      "tickle-monster",
      "quest-wooglets-witchcap",
      "ultra-hydra",
      "king-me",
      "circle-of-death",
    ]) {
      expect(verifiedInteractionEntries()[slug], slug).toBeDefined();
      expect(verifiedInteractionEntries()[slug].length, slug).toBeGreaterThan(0);
    }
    expect(verifiedInteractionEntries()["weapon-of-destiny"].length).toBeGreaterThanOrEqual(5);
  });

  test("every entry and target names a catalog augment, or carries a 13-locale topic label", () => {
    for (const [slug, rows] of entries) {
      expect(slugs.has(slug), slug).toBe(true);
      for (const [i, row] of rows.entries()) {
        for (const target of row.targets) expect(slugs.has(target), `${slug}[${i}] -> ${target}`).toBe(true);
        if (row.targets.length === 0) {
          expect(row.topic, `${slug}[${i}] needs topic when targets is empty`).toBeDefined();
          expect(Object.keys(row.topic!).sort(), `${slug}[${i}] topic locales`).toEqual([...LOCALES].sort());
        }
      }
    }
  });

  test("every interaction is translated into all 13 languages with matching numbers, Riot terms and no hedging", () => {
    const forbiddenByLocale: Record<string, RegExp[]> = {
      "zh-TW": [/大亂鬥/, /增強(?!版)/, /增幅符文/, /增幅(?!裝置)/],
      "zh-CN": [/ARAM ?大乱斗/, /增幅装置/, /增幅条目/],
      ja: [/ARAM ?メイヘム/, /Mayhem/],
      ko: [/메이헴/, /Mayhem/],
      es: [/Mayhem/],
      "pt-BR": [/Mayhem/, /\bAumentos?\b/],
      ru: [/Mayhem/, /[Уу]силени[еяйюим]/],
      tr: [/Mayhem/, /[Gg]üçlendirme/],
    };
    for (const [slug, rows] of entries) {
      for (const [i, row] of rows.entries()) {
        expect(Object.keys(row.text).sort(), `${slug}[${i}]`).toEqual([...LOCALES].sort());
        for (const locale of LOCALES) {
          const line = row.text[locale];
          expect(line.trim(), `${slug}[${i}] ${locale}`).not.toBe("");
          expect(line, `${slug}[${i}] ${locale}`).not.toMatch(/[{}@]|\bwin ?rate\b/i);
          expect(line, `${slug}[${i}] ${locale}`).not.toMatch(/(?<![\d.,])\d+[.,]\d{2}\s*%|%\s*\d+[.,]\d{2}(?!\d)/);
          expect(numbers(line), `${slug}[${i}] ${locale} numbers`).toEqual(numbers(row.text.en));
          for (const bad of forbiddenByLocale[locale] ?? []) {
            expect(line, `${slug}[${i}] ${locale} ${bad}`).not.toMatch(bad);
            if (row.topic?.[locale]) expect(row.topic[locale], `${slug}[${i}] topic ${locale} ${bad}`).not.toMatch(bad);
          }
        }
        expect(row.text.en, `${slug}[${i}] en hedging`).not.toMatch(/\b(may|might|probably|likely|should)\b/i);
        expect(row.text["zh-TW"], `${slug}[${i}] zh-TW hedging`).not.toMatch(/可能|或許|應該/);
      }
    }
  });

  test("every interaction carries a non-empty basis, and only rows whose basis holds are shown", () => {
    const ctx = buildInteractionContext(augments);
    for (const [slug, rows] of entries) {
      rows.forEach((row, i) => {
        const selfSize =
          Object.keys(row.basis.self?.riot ?? {}).length +
          (row.basis.self?.tooltip?.length ?? 0) +
          (row.basis.self?.wiki?.length ?? 0);
        const partnerSize = Object.values(row.basis.partners ?? {}).reduce(
          (n, b) => n + Object.keys(b.riot ?? {}).length + (b.tooltip?.length ?? 0) + (b.wiki?.length ?? 0),
          0,
        );
        const patchSize = row.basis.patchNote ? 1 : 0;
        expect(selfSize + partnerSize + patchSize, `${slug}[${i}] basis`).toBeGreaterThan(0);
      });
      // A row whose basis no longer holds on live data is hidden, never shown wrong. That is a
      // guide-drift report, not a test failure: asserting every live row holds blocked Update Data
      // from 2026-12-11 to 12-12 (#667, #668) and left the site a patch behind.
      const holding = rows.filter((row) => row.text.en && interactionRowFailures(slug, row, ctx).length === 0);
      const shown = verifiedInteractions(slug, ctx, "en") ?? [];
      expect(shown, `${slug} shown rows = rows whose basis holds`).toHaveLength(holding.length);
    }
  });

  // The wiki's 2026-12-12 One Hit Wonder edit (guide-drift #666) folded basic ability haste in;
  // the old sentence-long basis hid every row, and this test's live check then failed Update Data (#668).
  test("One Hit Wonder rows and key points survive the wiki's 'or basic ability haste' wording", () => {
    // Frozen copy of the wiki text after its 2026-12-12 edit, so a later wiki edit (or drift in a
    // partner's text) cannot fail this test: that is guide-drift's job, never a publish blocker.
    const wiki =
      "The cooldown of one of your champion's abilities is no longer affected by ability haste and basic ability haste. In return, that ability now deals 7.5% increased damage per 10 ability haste or basic ability haste you have. Augments that grant ability haste on the ability count. This counts augments that grant haste to the ability either on a exclusive or specific basis — which includes the following augments: Bread and Butter/Cheese/Jam, Dashing, Pursuit of Haste, Pentakill: DOOM/HEAVY/POWER/THRASH, and Spin To Win.";
    const edited = augments.map((a) => (a.slug === "one-hit-wonder" ? { ...a, wikiDescription: wiki } : a));
    const ctx = buildInteractionContext(edited);
    let checked = 0;
    for (const [slug, rows] of entries) {
      rows.forEach((row, i) => {
        const partners = Object.keys(row.basis.partners ?? {});
        const fromOhw = (reason: string) =>
          slug === "one-hit-wonder"
            ? !reason.startsWith("patchNote ") && !reason.startsWith("missing ") && !partners.some((p) => reason.startsWith(`${p} `))
            : reason.startsWith("one-hit-wonder ");
        if (slug !== "one-hit-wonder" && !partners.includes("one-hit-wonder")) return;
        checked += 1;
        expect(interactionRowFailures(slug, row, ctx).filter(fromOhw), `${slug}[${i}]`).toEqual([]);
      });
    }
    expect(checked).toBeGreaterThan(0);
    expect(guideStatus("one-hit-wonder", { wiki, riot: null })?.hidden).toEqual([]);
  });

  // Since the 2026-12-12 wiki edit basic ability haste neither shortens the cooldown nor is lost:
  // it counts toward the damage bonus, so key points 1 and 2 say so in every language.
  test("One Hit Wonder key points cover basic ability haste and stay shown on live data", () => {
    // Some languages inflect the term differently in points 1 and 2 (Russian: nominative vs genitive).
    const basicHaste: Record<string, [string, string]> = {
      en: ["basic ability haste", "basic ability haste"], "zh-TW": ["基礎技能加速", "基礎技能加速"], "zh-CN": ["基础技能急速", "基础技能急速"], ja: ["通常スキルヘイスト", "通常スキルヘイスト"],
      ko: ["기본 스킬 가속", "기본 스킬 가속"], de: ["Fähigkeitstempo für Grundfähigkeiten", "Fähigkeitstempo für Grundfähigkeiten"], es: ["aceleración de habilidades básicas", "aceleración de habilidades básicas"],
      fr: ["accélération des compétences de base", "accélération des compétences de base"], pl: ["przyspieszenia podstawowych umiejętności", "przyspieszenia podstawowych umiejętności"],
      "pt-BR": ["Aceleração de Habilidade básica", "Aceleração de Habilidade básica"], ru: ["ускорение обычных умений", "ускорения обычных умений"], tr: ["temel yetenek hızı", "temel yetenek hızı"],
      vi: ["Điểm Hồi Kỹ Năng cơ bản", "Điểm Hồi Kỹ Năng cơ bản"],
    };
    const guides = JSON.parse(read("src/lib/augments/augment-guides.json")) as {
      augments: Record<string, { points: Record<string, string[]> }>;
    };
    const points = guides.augments["one-hit-wonder"].points;
    for (const locale of LOCALES) {
      for (const i of [0, 1]) expect(points[locale][i], `${locale}[${i}]`).toContain(basicHaste[locale][i]);
    }
    const wiki = augments.find((a) => a.slug === "one-hit-wonder")?.wikiDescription ?? null;
    expect(guideStatus("one-hit-wonder", { wiki, riot: null })?.hidden).toEqual([]);
  });

  test("hides only the row whose Riot value, wiki sentence or patch note moved", () => {
    // Relative to whatever live data holds today, so drift elsewhere cannot fail it: removing one
    // patch-note line hides exactly the rows resting on it and leaves every other row as it was.
    const base = buildInteractionContext(augments);
    const broken = {
      ...base,
      riotLines: new Map(base.riotLines),
    };
    broken.riotLines.set("26.22:ARAM_JeweledGauntlet", []);
    const rows = verifiedInteractionEntries()["jeweled-gauntlet"];
    const onLine = (row: (typeof rows)[number]) =>
      row.basis.patchNote?.patch === "26.22" && row.basis.patchNote.augmentId === "ARAM_JeweledGauntlet";
    expect(rows.some(onLine)).toBe(true);
    expect(rows.some((row) => !onLine(row))).toBe(true);
    for (const row of rows) {
      const before = interactionRowFailures("jeweled-gauntlet", row, base);
      const after = interactionRowFailures("jeweled-gauntlet", row, broken);
      if (onLine(row)) expect(after.length, row.targets.join(",")).toBeGreaterThan(0);
      else expect(after, row.targets.join(",")).toEqual(before);
    }
    const shown = verifiedInteractions("jeweled-gauntlet", broken, "en") ?? [];
    expect(shown.some((r) => r.targets.includes("escapade"))).toBe(false);
  });

  test("never rests on a wiki sentence Riot's tooltip contradicts or fabricates unsourced combos", () => {
    const contradictions = wikiContradictionEntries();
    for (const [slug, rows] of entries) {
      const ownBad = contradictions[slug] ?? [];
      for (const row of rows) {
        for (const { wiki: bad } of ownBad) {
          expect((row.basis.self?.wiki ?? []).some((w) => w.includes(bad) || bad.includes(w)), slug).toBe(false);
        }
        for (const [partner, pb] of Object.entries(row.basis.partners ?? {})) {
          for (const { wiki: bad } of contradictions[partner] ?? []) {
            expect((pb.wiki ?? []).some((w) => w.includes(bad) || bad.includes(w)), `${slug}->${partner}`).toBe(false);
          }
        }
      }
    }
    const jgTargets = verifiedInteractionEntries()["jeweled-gauntlet"].flatMap((r) => r.targets);
    expect(jgTargets).not.toContain("forged-by-the-master");
  });

  test("is wired onto the augment detail page with localized labels and tracked in site-changes", () => {
    const page = read("src/app/[locale]/augments/[slug]/page.tsx");
    expect(page).toContain('data-track-section="interactions"');
    expect(page).toContain("<VerifiedInteractions");
    for (const locale of LOCALES) {
      const m = JSON.parse(read(`messages/${locale}.json`)).augments;
      expect(m.interactionsTitle, `${locale} interactionsTitle`).toBeTruthy();
      expect(m.interactionSourcePatch, `${locale} interactionSourcePatch`).toContain("{patch}");
      expect(m.interactionSourceWiki, `${locale} interactionSourceWiki`).toBeTruthy();
    }
    const { changes } = JSON.parse(read("src/lib/vitals/site-changes.json")) as {
      changes: { id: string; template: string; metrics: string[] }[];
    };
    const row = changes.find((c) => c.id === "augment verified interactions");
    expect(row?.template).toBe("augment");
    expect(row?.metrics).toEqual(expect.arrayContaining(["section:interactions", "next_page"]));
  });

  test("quoted Riot patch-note and hotfix lines carry data-game-text so game ratios like 0.15% are not linted as stats", () => {
    // 26.22 Take 'Em Down Down Down Riot line contains "0.15% total Ability Haste", which fails lint_rendered_html.py
    // unless ChangeCard (and EntityHotfixes) marks quoted Riot text with data-game-text like EntityFaq and ChampionModeBalance.
    expect(read("src/components/augments/ChangeCard.tsx")).toContain("data-game-text");
    expect(read("src/components/patch-notes/EntityHotfixes.tsx")).toContain("data-game-text");
  });
});
