/**
 * PlanView stat-block grid integrity: Delta returns null when there is no
 * measured 24H change, so placing it directly inside a 3-column CSS grid
 * shifted PR into row 1 col 3 and wrapped the PR value onto row 2 col 1.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, test, vi } from "vitest";
import messages from "../../../messages/en.json";
import { PlanView } from "@/components/champion-plans/PlanView";
import type { ChampionPlan, PlanRow } from "@/lib/champion-plans/build";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}));

function makeRow(overrides: Partial<PlanRow> = {}): PlanRow {
  return {
    n: 1,
    augmentId: "aug-1",
    slug: "draw-your-sword",
    name: "Draw Your Sword",
    icon: "/icons/aug.png",
    rarity: "prismatic",
    wr: 54.0,
    wrDay: null,
    pr: 2.0,
    prDay: null,
    games: 67000,
    stages: {},
    seen: null,
    why: { kind: "fits", tags: ["attack", "movement"] },
    ...overrides,
  };
}

function renderPlan(plan: ChampionPlan) {
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider as unknown as (props: { locale: string; messages: unknown; timeZone: string }) => null,
      { locale: "en", messages, timeZone: "UTC" },
      createElement(PlanView, {
        slug: "missfortune",
        champion: "Miss Fortune",
        plan,
        provider: { id: "aramgg", name: "ARAM.GG", perChampionAugmentWr: "champion-specific" },
      }),
    ),
  );
}

/**
 * Parse a minimal HTML fragment into nested element nodes (tag, className,
 * children) so we can verify desktop CSS grid track counts vs actual grid items.
 */
type Node = { tag: string; className: string; children: Node[] };

function parseElements(html: string): Node[] {
  const root: Node = { tag: "root", className: "", children: [] };
  const stack: Node[] = [root];
  const voidTags = new Set(["img", "br", "hr", "input", "meta", "link"]);
  const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  for (const m of html.matchAll(tagRe)) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (full.startsWith("</")) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const cls = attrs.match(/\bclass="([^"]*)"/)?.[1] ?? "";
    const node: Node = { tag, className: cls, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!full.endsWith("/>") && !voidTags.has(tag)) stack.push(node);
  }
  return root.children;
}

function findAll(nodes: Node[], pred: (n: Node) => boolean): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    if (pred(n)) out.push(n);
    out.push(...findAll(n.children, pred));
  }
  return out;
}

/** Direct desktop grid items, flattening wrappers that use `md:contents`. */
function desktopGridItems(container: Node): Node[] {
  return container.children.flatMap((child) =>
    child.className.split(/\s+/).includes("md:contents") ? child.children : [child],
  );
}

function mdTrackCount(className: string): number {
  const match = className.match(/\bmd:grid-cols-\[([^\]]+)\]/);
  expect(match, `expected md:grid-cols-[...] on "${className}"`).toBeTruthy();
  return match![1].split("_").length;
}

describe("PlanView stat-block grid alignment", () => {
  test("champion scope (no 24H deltas) uses a 2-column grid with exactly 4 grid items per row", () => {
    const html = renderPlan({
      patch: "26.23",
      scope: "champion",
      picks: ["1", "2", "3", "4"],
      minGames: 400,
      reasons: "kit",
      columns: [
        {
          rarity: "prismatic",
          rows: [
            makeRow({ n: 1, augmentId: "a1", wr: 54.0, pr: 2.0 }),
            makeRow({ n: 2, augmentId: "a2", wr: 52.7, pr: null }),
          ],
        },
      ],
    });

    const tree = parseElements(html);
    const statGrids = findAll(tree, (n) => n.className.includes("md:col-start-4"));
    expect(statGrids).toHaveLength(2);
    for (const grid of statGrids) {
      const tracks = mdTrackCount(grid.className);
      const items = desktopGridItems(grid);
      expect(tracks).toBe(2);
      expect(items).toHaveLength(4);
    }
    expect(html).toContain(messages.planMeter.colHeadOwn);
    expect(html).not.toContain(messages.planMeter.colHead);
  });

  test("global scope with deltas keeps a 3-column grid and preserves all 6 cells even when a row has null delta", () => {
    const html = renderPlan({
      patch: "26.23",
      scope: "global",
      picks: [],
      minGames: 400,
      reasons: "kit",
      columns: [
        {
          rarity: "prismatic",
          rows: [
            makeRow({ n: 1, augmentId: "a1", wr: 54.0, wrDay: 0.6, pr: 2.0, prDay: -0.2, games: null }),
            makeRow({ n: 2, augmentId: "a2", wr: 52.7, wrDay: null, pr: 6.3, prDay: 0.3, games: null }),
            makeRow({ n: 3, augmentId: "a3", wr: 52.0, wrDay: null, pr: 4.1, prDay: null, games: null }),
          ],
        },
      ],
    });

    const tree = parseElements(html);
    const statGrids = findAll(tree, (n) => n.className.includes("md:col-start-4"));
    expect(statGrids).toHaveLength(3);
    for (const grid of statGrids) {
      const tracks = mdTrackCount(grid.className);
      const items = desktopGridItems(grid);
      expect(tracks).toBe(3);
      expect(items).toHaveLength(6);
    }
    expect(html).toContain(messages.planMeter.colHead);
  });

  test("global scope with zero deltas collapses to the 2-column WR/PR grid", () => {
    const html = renderPlan({
      patch: "26.23",
      scope: "global",
      picks: [],
      minGames: 400,
      reasons: "kit",
      columns: [
        {
          rarity: "prismatic",
          rows: [makeRow({ n: 1, augmentId: "a1", wr: 54.0, wrDay: null, pr: 2.0, prDay: null, games: null })],
        },
      ],
    });

    const tree = parseElements(html);
    const statGrids = findAll(tree, (n) => n.className.includes("md:col-start-4"));
    expect(statGrids).toHaveLength(1);
    expect(mdTrackCount(statGrids[0].className)).toBe(2);
    expect(desktopGridItems(statGrids[0])).toHaveLength(4);
    expect(html).toContain(messages.planMeter.colHeadOwn);
    expect(html).not.toContain(messages.planMeter.colHead);
  });
});
