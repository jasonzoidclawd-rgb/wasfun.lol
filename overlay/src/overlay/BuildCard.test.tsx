import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildCard } from "../model/buildCard";
import { parseBuilds, type OverlayBuilds } from "../model/builds";
import { BuildCardView } from "./BuildCard";

const builds = parseBuilds({
  families: [
    {
      key: "crit",
      wr: 48.6,
      pr: 77,
      names: { en: "Crit", "zh-TW": "暴擊" },
      cores: [
        {
          wr: 48.1,
          pr: 40.2,
          order: ["3031", "3508", "3036"],
          mostPlayed: true,
          boots: [{ item: "3006", wr: 49.1, pr: 55.3 }],
          starters: [{ items: ["1038", "2003"], wr: 48.3, pr: 60 }],
          later: [{ item: "3072", wr: 49.2, pr: 22 }],
        },
        { wr: 47.0, pr: 12.5, order: ["3508", "3031", "3072"], mostPlayed: false, boots: [], starters: [], later: [] },
      ],
    },
  ],
  items: {
    "3031": { names: { en: "Infinity Edge", "zh-TW": "無盡之刃" }, cost: 3450, ids: [3031, 223031] },
    "3508": { names: { en: "Essence Reaver", "zh-TW": "精華掠奪者" }, cost: 2900, ids: [3508] },
    "3036": { names: { en: "Lord Dominik's Regards", "zh-TW": "多米尼克的問候" }, cost: 3000, ids: [3036] },
    "3006": { names: { en: "Berserker's Greaves", "zh-TW": "狂戰士脛甲" }, cost: 1100, ids: [3006] },
    "1038": { names: { en: "B. F. Sword", "zh-TW": "暴風大劍" }, cost: 1300, ids: [1038] },
    "2003": { names: { en: "Health Potion", "zh-TW": "生命藥水" }, cost: 50, ids: [2003] },
    "3072": { names: { en: "Bloodthirster", "zh-TW": "嗜血者" }, cost: 3400, ids: [3072] },
  },
}) as OverlayBuilds;

const icons = new Map([
  ["3031", "data:image/png;base64,IE"],
  ["3508", null],
]);
const held = (ids: number[]) => ids.map((id, slot) => ({ id, count: 1, slot }));
const html = (items: ReturnType<typeof held> | null, gold: number | null, locale = "zh-TW", compact = false) =>
  renderToStaticMarkup(
    <BuildCardView
      card={buildCard(builds, locale, items, gold)!}
      icons={icons}
      locale={locale}
      className="build-card-ingame"
      compact={compact}
    />,
  );

describe("BuildCardView", () => {
  it("draws the core in buy order as icons, with the starters, boots and later items under it", () => {
    const markup = html(null, null);
    expect(markup).toContain('class="bc build-card-ingame"');
    expect(markup).toContain("出裝 · 暴擊");
    expect(markup).toContain("48.1% WR");
    expect(markup).toContain("最多人出");
    const order = ["無盡之刃", "精華掠奪者", "多米尼克的問候"].map((name) => markup.indexOf(`title="${name}"`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(markup).toContain('<img src="data:image/png;base64,IE" alt="無盡之刃"');
    expect(markup).toContain('<span class="bc-initials">精華</span>');
    expect(markup).toContain("暴風大劍 · 生命藥水");
    expect(markup).toContain("狂戰士脛甲");
    expect(markup).toContain("嗜血者");
    expect(markup).toContain("48.3%");
    expect(markup).toContain("其他核心");
    expect(markup).toContain("精華掠奪者 › 無盡之刃 › 嗜血者");
    expect(markup).toContain("47.0%");
    expect(markup).not.toContain("bc-next");
  });

  it("ticks the items held, lights the next one and says the player can buy it", () => {
    const markup = html(held([223031, 2003]), 3000);
    expect(markup).toMatch(/bc-item big held" title="無盡之刃"/);
    expect(markup).toMatch(/bc-item big next" title="精華掠奪者"/);
    expect(markup).toMatch(/bc-item small held" title="生命藥水"/);
    expect(markup).toContain('class="bc-next can-buy"');
    expect(markup).toContain("下一件");
    expect(markup).toContain("2,900");
    expect(markup).toContain("現在買得起");
  });

  it("says how much gold is still missing for the next item", () => {
    const markup = html(held([3031]), 1250);
    expect(markup).toContain('class="bc-next"');
    expect(markup).toContain("還差 1,650 金");
    expect(markup).not.toContain("現在買得起");
  });

  it("speaks the player's language", () => {
    expect(html(held([3031]), 1250, "de")).toContain("Noch 1.650 Gold");
    expect(html(held([3031]), 1250, "en")).toContain("1,650 gold short");
  });

  it("once the build is in the shop, shows only the next item and where the rest is", () => {
    const markup = html(held([3031]), 1250, "zh-TW", true);
    expect(markup).toContain('class="bc compact build-card-ingame"');
    expect(markup).toContain("下一件");
    expect(markup).toContain("精華掠奪者");
    expect(markup).toContain("還差 1,650 金");
    expect(markup).toContain("完整出裝在商店裝備方案");
    expect(markup).not.toContain("其他核心");
    expect(markup).not.toContain("暴風大劍");
    expect(markup).not.toContain("bc-core");
    // Nothing known of the player's items yet: the core instead of the next item.
    const early = html(null, null, "zh-TW", true);
    expect(early).toContain("bc-core");
    expect(early).not.toContain("bc-next");
    expect(html(null, null, "en", true)).toContain("Full build in the shop");
  });
});
