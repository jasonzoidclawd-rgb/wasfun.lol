import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { PLAYSTYLES, PLAYSTYLE_LABELS, type PointBasis } from "@/content/playstyles";
import {
  PLAYSTYLE_SNAPSHOT_PATCH,
  basisContext,
  basisHolds,
  loadPlaystyles,
  playstyleChampionSlugs,
  playstyleSnapshot,
} from "@/lib/champions/playstyles";
import type { AbilityProfile } from "@/lib/types";

const ROOT = process.cwd();
const readJson = <T>(file: string) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8")) as T;
const abilities = readJson<{ profiles: Record<string, AbilityProfile> }>("public/data/abilities.json").profiles;
const pipeline = readJson<{ structural: { patch: string } }>("public/data/pipeline-status.json");

describe("champion playstyles: the counted routes", () => {
  test("the snapshot is a plain copy of the routes query output", () => {
    // scripts/playstyles_snapshot.py copies fields; it computes nothing
    expect(() => execFileSync("python3", ["scripts/playstyles_snapshot.py", "--check", "--patch", PLAYSTYLE_SNAPSHOT_PATCH], { cwd: ROOT, stdio: "pipe" })).not.toThrow();
  });

  test("the counts add up: every match is in exactly one bucket, and every figure is a count with its denominator", () => {
    for (const slug of playstyleChampionSlugs()) {
      const c = playstyleSnapshot(slug)!;
      expect(c.routedRows + c.otherBuildsRows + c.fewItemsRows, `${slug} total`).toBe(c.totalRows);
      expect(c.routedRows + c.otherBuildsRows, `${slug} eligible`).toBe(c.eligibleRows);
      expect(c.routes.reduce((n, r) => n + r.rows, 0), `${slug} routed`).toBe(c.routedRows);
      expect(c.routes.length, `${slug} has several routes`).toBeGreaterThanOrEqual(2);
      for (const route of c.routes) {
        for (const item of route.coreItems) {
          // routes.sql keeps a core item only when at least half of the route's matches hold it
          expect(item.shareOnRoute, `${slug}/${route.id}/${item.id}`).toBeGreaterThanOrEqual(0.5);
          expect(item.rowsOnRoute / route.rows).toBeCloseTo(item.shareOnRoute, 3);
        }
        for (const a of route.augments) {
          // key augments need 30 matches on the route; the champion's matches with it can't be fewer
          expect(a.rowsOnRoute, `${slug}/${route.id}/${a.slug}`).toBeGreaterThanOrEqual(30);
          expect(a.championRows).toBeGreaterThanOrEqual(a.rowsOnRoute);
          expect(a.championRows).toBeLessThanOrEqual(c.eligibleRows);
        }
      }
    }
  });
});

describe("champion playstyles: the written notes", () => {
  const written = Object.entries(PLAYSTYLES);

  test("every champion with a snapshot has text for each of its routes, and no text is for a route that is not counted", () => {
    expect(written.map(([slug]) => slug).sort()).toEqual(playstyleChampionSlugs().sort());
    for (const [slug, routes] of written) {
      const counted = playstyleSnapshot(slug)!.routes.map((r) => String(r.id)).sort();
      expect(Object.keys(routes).sort(), slug).toEqual(counted);
    }
  });

  test("every point states only what Riot's text in its language says (each citation holds today)", () => {
    for (const [slug, routes] of written) {
      for (const [routeId, byLocale] of Object.entries(routes)) {
        for (const [locale, route] of Object.entries(byLocale)) {
          const ctx = basisContext(locale, abilities[slug]);
          expect(route!.points.length, `${slug}/${routeId}/${locale}`).toBeGreaterThan(0);
          for (const point of route!.points) {
            expect(point.basis.length, point.text).toBeGreaterThan(0);
            for (const basis of point.basis) expect(basisHolds(basis, ctx), `${slug}/${routeId}: ${point.text} ← ${JSON.stringify(basis)}`).toBe(true);
          }
        }
      }
    }
  });

  test("a citation that no longer holds is not accepted", () => {
    const ctx = basisContext("zh-TW", abilities.missfortune);
    expect(basisHolds({ item: "3031", fragment: "99% 暴擊率" }, ctx)).toBe(false);
    expect(basisHolds({ ability: "R", fragment: "不存在的句子" }, ctx)).toBe(false);
    expect(basisHolds({ ability: "W", scales: "apRatio" }, ctx)).toBe(false);
    expect(basisHolds({ item: "999999", fragment: "x" }, ctx)).toBe(false);
  });

  test("every number in a point is a number its citation carries", () => {
    const digits = (text: string) => text.match(/\d+(?:\.\d+)?/g) ?? [];
    for (const [slug, routes] of written) {
      for (const byLocale of Object.values(routes)) {
        for (const route of Object.values(byLocale)) {
          for (const point of route!.points) {
            const cited = point.basis.flatMap((b: PointBasis) => ("fragment" in b ? digits(b.fragment) : []));
            for (const n of digits(point.text)) expect(cited, `${slug}: "${point.text}" has ${n} with no citation`).toContain(n);
          }
        }
      }
    }
  });

  test("no win rate, no talk of how we check, no best-build claim", () => {
    const BANNED = /勝率|胜率|win rate|owner|擁有者|管線|資料庫|未驗證|最強|最佳|必買|best/i;
    for (const [slug, routes] of written) {
      for (const byLocale of Object.values(routes)) {
        for (const route of Object.values(byLocale)) {
          expect(route!.name, slug).not.toMatch(BANNED);
          for (const point of route!.points) expect(point.text, slug).not.toMatch(BANNED);
        }
      }
    }
    for (const labels of Object.values(PLAYSTYLE_LABELS)) {
      const text = [
        labels!.title("X"),
        labels!.lead({ champion: "X", patch: "26.1", eligible: 1, routed: 1, other: 0 }),
        labels!.augmentsLead("1%"),
        labels!.augmentsNote,
      ].join(" ");
      expect(text).not.toMatch(/win rate|owner|擁有者|管線|未驗證|最強|最佳/i);
    }
  });

  test("the lead names what was counted and says it carries no win rate", () => {
    const lead = PLAYSTYLE_LABELS["zh-TW"]!.lead({ champion: "好運姐", patch: "26.23", eligible: 5578, routed: 5193, other: 385 });
    expect(lead).toContain("5578 筆");
    expect(lead).toContain("5193 筆");
    expect(lead).toContain("385 筆");
    expect(lead).toContain("26.23");
    expect(lead).toContain("不含勝率");
  });
});

describe("champion playstyles: when the section shows", () => {
  const patch = pipeline.structural.patch;

  test("it shows in the language it is written in, on the patch it was counted for", async () => {
    const view = await loadPlaystyles("missfortune", "zh-TW", PLAYSTYLE_SNAPSHOT_PATCH, abilities.missfortune);
    expect(view).not.toBeNull();
    expect(view!.routes.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(view!.routes[0].items.map((i) => i.name)).toEqual(["無盡之刃", "蒐集者", "多明尼克的問候", "嗜血者"]);
    for (const route of view!.routes) expect(route.points.length, route.name).toBeGreaterThan(0);
  });

  test("it is absent in a language with no text, on any other patch, and for a champion with none", async () => {
    expect(await loadPlaystyles("missfortune", "en", PLAYSTYLE_SNAPSHOT_PATCH, abilities.missfortune)).toBeNull();
    expect(await loadPlaystyles("missfortune", "ja", PLAYSTYLE_SNAPSHOT_PATCH, abilities.missfortune)).toBeNull();
    expect(await loadPlaystyles("missfortune", "zh-TW", "99.99", abilities.missfortune)).toBeNull();
    expect(await loadPlaystyles("ahri", "zh-TW", PLAYSTYLE_SNAPSHOT_PATCH, abilities.ahri)).toBeNull();
  });

  test("a point whose citation stopped holding is hidden, not shown unchecked", async () => {
    // no ability profile: every point resting on an ability goes, the item-only points stay
    const view = await loadPlaystyles("missfortune", "zh-TW", PLAYSTYLE_SNAPSHOT_PATCH, undefined);
    const route1 = view!.routes.find((r) => r.id === 1)!;
    expect(route1.points.some((p) => p.includes("大絕彈幕"))).toBe(false);
    expect(route1.points.some((p) => p.includes("25% 暴擊率"))).toBe(true);
  });

  test("while the game patch has not moved, the counted patch is the current one", () => {
    // a new game patch hides the section until the routes are counted again
    expect(PLAYSTYLE_SNAPSHOT_PATCH === patch || patch > PLAYSTYLE_SNAPSHOT_PATCH).toBe(true);
  });

  test("the page puts the augment lists behind the augment-statistics kill switch", () => {
    const page = readFileSync(path.join(ROOT, "src/app/[locale]/champions/[slug]/champion-detail.tsx"), "utf8");
    expect(page).toContain("const playstyleAugments");
    expect(page).toMatch(/const playstyleAugments[^=]*=\s*augmentStats\s*\?/);
  });
});
