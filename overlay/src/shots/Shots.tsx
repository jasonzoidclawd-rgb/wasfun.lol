import { useEffect, useState } from "react";
import { Badge, type BadgeCombo, type BadgeDirection, type BadgeSwap } from "../overlay/Badge";
import { badgeAnchors } from "../calibration";
import { BadgeRow } from "../overlay/BadgeRow";
import { RatesNote } from "../overlay/RatesNote";
import { badgeRow } from "../overlay/placement";
import { badgeVerdict, mechanicBadge, pickBadgeOdds } from "../overlay/offerPanel";
import { mechanicCombo } from "../model/mechanicTags";
import type { TierLetter } from "../model/presentation";
import type { AugmentRate, RerollOdds } from "../model/reroll";
import { PanelView } from "../champselect/ChampSelectPanel";
import { panelRows, parseChampionStrength, teamRows, teamStrength, type ChampionCatalog } from "../model/champSelect";
import "../fonts.css";
import "../overlay/overlay.css";
import "./shots.css";

/**
 * Pictures of the overlay for the website (scripts/render-shots.mjs), drawn by
 * the real Badge over stand-in cards: no game art, and the numbers are samples
 * (the website captions them so). Only `vite dev` serves this page; the
 * overlay build ships index.html alone.
 *
 * ?scene=cards   three cards, no overlay (the "before")
 * ?scene=badges  the same cards with their badges (the "after")
 * ?scene=reroll  the badges, then a reroll replaces the third card 2 s in
 * ?scene=panel   the champion select panel with the build path and best augment pairs
 * ?scene=combo   the badges on a second pick, two cards naming the earlier card they pair with
 * ?scene=directions  Gangplank's prismatic screen of 2026-12-07: two cards with a play direction, one naming items
 * ?scene=rerollline  Gangplank's earlier screen: the middle card with the reroll line, its neighbours without
 * ?scene=pending  the directions screen with the middle card still being read
 * ?scene=xerath   Xerath's prismatic screen of 2026-12-08: two cards leaning to a small route, one that leans
 *                 nowhere and shows what most of its games built
 * ?scene=odds     the owner's test: each badge with its combo odds and reroll share (sample numbers)
 * ?scene=strong   the owner's test with the first card completing a pair with a taken augment (sample numbers)
 * ?scene=verdict  the same with the keep-or-reroll verdict: reroll the two weaker cards (sample numbers)
 * ?scene=mechanic the owner's Caitlyn set (Short PTYOC2RqYb4): gauntlet and bracelet taken, Big Shot and RISE
 *                 offered light up as mechanic combos (model/mechanicTags.ts), the third card has no tag
 * &down=1       any scene above with the note that live rates could not be fetched
 * &cards=4      any scene above with a four-card offer (the first card repeated as the fourth)
 */

const rate = (wr: number, pr: number, wrChange: number | null, prChange: number | null): AugmentRate => ({
  wr,
  pr,
  rarity: "gold",
  picks: { "2": wr },
  prPicks: { "2": pr },
  wrChange,
  prChange,
});

type Card = { tier: TierLetter; rate: AugmentRate; reroll: RerollOdds | null; swap?: BadgeSwap | null };

const FIRST: Card[] = [
  { tier: "A", rate: rate(53.8, 9.2, 0.6, -0.3), reroll: null },
  { tier: "S", rate: rate(56.4, 14.1, 1.4, 0.8), reroll: { up: 0.18, poolSize: 34, best: 1 } },
  { tier: "C", rate: rate(47.9, 3.6, -1.1, -0.2), reroll: null },
];
const REROLLED: Card = {
  tier: "A",
  rate: rate(54.6, 8.7, 0.4, 0.1),
  reroll: null,
  swap: { fromTier: "C", change: { direction: "up", points: 6.7 } },
};

// Jax on 26.21: 轟鳴低音 and 祕術拳擊 were offered on the first screen.
const COMBO_PARTNERS: Record<string, string[]> = {
  "zh-TW": ["轟鳴低音", "祕術拳擊"],
  en: ["The Boom and the Bass", "Mystic Punch"],
};
const comboFor = (index: number): BadgeCombo | null => {
  const [boom, punch] = COMBO_PARTNERS[navigator.language] ?? COMBO_PARTNERS.en;
  if (index === 0) return { partner: boom, vs: 1.8 };
  if (index === 2) return { partner: punch, vs: -1.0 };
  return null;
};

// Gangplank, 2026-12-07 (Jason's in-game screenshots): the figures those two screens showed.
const GP_TEXT: Record<
  string,
  {
    name: string;
    core: [string, string, string];
    partners: string[];
    items: string[];
  }
> = {
  "zh-TW": {
    name: "暴擊",
    core: ["蒐集者", "無盡之刃", "多明尼克的問候"],
    partners: ["寶石手鐲", "拔劍吧"],
    items: ["狂戰士護脛"],
  },
  en: {
    name: "Crit",
    core: ["The Collector", "Infinity Edge", "Lord Dominik's Regards"],
    partners: ["Gemstone Bracelet", "Draw Your Sword"],
    items: ["Berserker's Greaves"],
  },
};
const gpText = () => GP_TEXT[navigator.language] ?? GP_TEXT.en;
const gpDirection = (share: number): BadgeDirection => {
  const text = gpText();
  return {
    key: "crit",
    name: text.name,
    same: true,
    share,
    usual: 77.1,
    ordered: true,
    core: text.core.map((name, i) => ({
      id: String(6676 + i),
      name,
      icon: null,
    })),
    partners: text.partners,
  };
};
const plain = (wr: number, pr: number, wrChange: number, prChange: number): AugmentRate => ({
  wr,
  pr,
  rarity: "prismatic",
  picks: {},
  prPicks: {},
  wrChange,
  prChange,
});
type GpCard = {
  tier: TierLetter | null;
  rate: AugmentRate | null;
  reroll?: RerollOdds | null;
  direction?: BadgeDirection | null;
  items?: string[] | null;
};
// Xerath, 2026-12-08 (Jason's in-game screenshot; shares from data/internal/routes/26.23-all.jsonl): Infinite
// Recursion and Spell Split lean to the Blackfire route, Jeweled Gauntlet leans nowhere and showed nothing.
const XERATH_TEXT: Record<string, { route: string; blackfire: string[]; main: string[]; partners: string[] }> = {
  "zh-TW": {
    route: "法術・黑焰火炬",
    blackfire: ["黑焰火炬", "黎安卓的折磨"],
    main: ["盧登回音", "黯影之炎", "死亡之帽"],
    partners: ["蜜蜂來襲！！！", "魔法導彈"],
  },
  en: {
    route: "AP・Blackfire Torch",
    blackfire: ["Blackfire Torch", "Liandry's Torment"],
    main: ["Luden's Echo", "Shadowflame", "Rabadon's Deathcap"],
    partners: ["BEES!!!", "Magic Missile"],
  },
};
const xerathScene = (): GpCard[] => {
  const text = XERATH_TEXT[navigator.language] ?? XERATH_TEXT.en;
  const named = (names: string[], from: number) => names.map((name, i) => ({ id: String(from + i), name, icon: null }));
  const lean = (share: number): BadgeDirection => ({
    key: "route:2",
    name: text.route,
    same: null,
    share,
    usual: 7.2,
    ordered: false,
    core: named(text.blackfire, 2503),
    partners: text.partners,
  });
  return [
    { tier: "S", rate: plain(49.6, 4.8, 0, 0), reroll: { up: 0, poolSize: 30, best: 0 }, direction: lean(9.9) },
    { tier: "B", rate: plain(44.7, 0.6, 0, 0), direction: lean(9.1) },
    {
      tier: "A",
      rate: plain(48.1, 4.1, 0, 0),
      direction: { key: "most", name: "", same: null, share: 80.6, usual: 77.4, ordered: false, core: named(text.main, 6655), partners: [], most: true },
    },
  ];
};
const gpScene = (scene: string): GpCard[] =>
  scene === "xerath"
    ? xerathScene()
    : scene === "pending"
    ? [
        {
          tier: "A",
          rate: plain(50.5, 11.1, 0, 0),
          direction: gpDirection(92.5),
        },
        { tier: null, rate: null },
        { tier: "B", rate: plain(47.4, 0.3, 0.4, 0), items: gpText().items },
      ]
    : scene === "directions"
      ? [
          {
            tier: "A",
            rate: plain(50.5, 11.1, 0, 0),
            direction: gpDirection(92.5),
          },
          {
            tier: "S+",
            rate: plain(54.9, 3.8, -0.1, 0),
            direction: gpDirection(89.4),
          },
          { tier: "B", rate: plain(47.4, 0.3, 0.4, 0), items: gpText().items },
        ]
      : [
          { tier: "A", rate: plain(48.4, 2.8, 0, 0) },
          {
            tier: "S",
            rate: plain(53.1, 3.5, 0, 0),
            reroll: { up: 0.061, poolSize: 33, best: 1 },
          },
          { tier: "A", rate: plain(48.9, 1.2, 0.1, 0) },
        ];

function StandInCard({ x, tint }: { x: number; tint: number }) {
  return (
    <div className="shot-card" style={{ left: `${x * 100}%`, ["--tint" as string]: tint }}>
      <span className="shot-icon" />
      <span className="shot-line wide" />
      <span className="shot-line" />
      <span className="shot-text first" />
      <span className="shot-text" />
      <span className="shot-text" />
      <span className="shot-text short" />
      <span className="shot-gem" />
    </div>
  );
}

// Jax on 26.21, with his best augment pairs as the site served them.
const PANEL_CATALOG = parseChampionStrength({
  champions: [
    { id: 24, slug: "jax", tier: "S", rank: 20, wr: 53.8, pr: 8.1 },
    { id: 4, slug: "twistedfate", tier: "S+", rank: 2, wr: 57.2, pr: 10.8 },
    { id: 17, slug: "teemo", tier: "C", rank: 160, wr: 46.5, pr: 2 },
  ],
}) as ChampionCatalog;
const PANEL_VIEW = { own: 24, team: [24], bench: [4, 17] };
const PANEL_NAMES: Record<string, Record<number, string>> = {
  "zh-TW": { 24: "賈克斯", 4: "逆命", 17: "提摩" },
  en: { 24: "Jax", 4: "Twisted Fate", 17: "Teemo" },
};
const PANEL_KEYS: Record<string, { styles: [string, string]; keys: [string, string, string] }> = {
  "zh-TW": { styles: ["戰士", "暴擊"], keys: ["轟鳴低音", "全面擊潰", "小蜜蜂！"] },
  en: { styles: ["Bruiser", "Crit"], keys: ["The Boom and the Bass", "Take'em Down Down Down", "BEES!"] },
};

function Panel() {
  const lang = navigator.language in PANEL_KEYS ? navigator.language : "en";
  const { styles, keys } = PANEL_KEYS[lang];
  const core = [
    { id: "3078", name: "Trinity Force" },
    { id: "3053", name: "Sterak's Gage" },
    { id: "3065", name: "Spirit Visage" },
  ];
  return (
    <PanelView
      rows={panelRows(PANEL_VIEW, PANEL_CATALOG)}
      team={teamRows(PANEL_VIEW, PANEL_CATALOG)}
      teamSum={teamStrength(PANEL_VIEW, PANEL_CATALOG)}
      own={24}
      build={null}
      styles={[
        {
          key: "bruiser",
          name: styles[0],
          pr: 62.4,
          core,
          coreWr: 51.2,
          augments: [
            { slug: "a", name: keys[0], wr: 54.3, why: "played" },
            { slug: "b", name: keys[1], wr: 52.8, why: "played" },
          ],
        },
        { key: "crit", name: styles[1], pr: 30.1, core, coreWr: 50.3, augments: [{ slug: "c", name: keys[2], wr: 61.2, why: "best" }] },
      ]}
      icons={new Map()}
      nameOf={(id) => PANEL_NAMES[lang][id] ?? String(id)}
      locale={navigator.language}
      failure={null}
    />
  );
}

export function Shots() {
  // The page is the game window: shoot it at the resolution to show (1920 x 1080 reads like a real screen).
  const W = window.innerWidth;
  const H = window.innerHeight;
  const scene = new URLSearchParams(location.search).get("scene") ?? "badges";
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    if (scene !== "reroll") return;
    const id = setTimeout(() => setRolled(true), 2000);
    return () => clearTimeout(id);
  }, [scene]);
  if (scene === "panel") return <Panel />;
  const count = new URLSearchParams(location.search).get("cards") === "4" ? 4 : 3;
  const anchors = badgeAnchors(count);
  const fill = <T,>(list: T[]): T[] => (count === 4 ? [...list, list[0]] : list);
  const row = badgeRow({ width: W, height: H, pixelRatio: 1 }, count);
  // Live rates that could not be fetched: the note, and grades without rates (as Overlay.tsx has them then).
  const down = new URLSearchParams(location.search).get("down") === "1";
  const note = down && <RatesNote error="Rates request failed: HTTP 429" />;
  if (scene === "directions" || scene === "rerollline" || scene === "pending" || scene === "xerath") {
    return (
      <div className="shot-stage" style={{ width: W, height: H }} data-ready="">
        {anchors.map((a, i) => (
          <StandInCard key={i} x={a.x} tint={30 + i * 60} />
        ))}
        <BadgeRow row={row} fitKey={scene}>
          {note}
          {/* Graded cards first and a card still being read last, in the order Overlay.tsx renders them. */}
          {fill(gpScene(scene))
            .map((c, i) => ({ ...c, i }))
            .sort((a, b) => Number(a.tier === null) - Number(b.tier === null))
            .map((c) => (
              <Badge
                key={c.i}
                tier={c.tier}
                rate={down ? null : c.rate}
                reroll={c.reroll ?? null}
                pick={null}
                direction={c.direction ?? null}
                items={c.items ?? null}
                column={c.i + 1}
              />
            ))}
        </BadgeRow>
      </div>
    );
  }
  const cards = fill(rolled ? [FIRST[0], FIRST[1], REROLLED] : FIRST);
  // The owner's test on a first pick: one card with listed partners, one completing nothing, one with none.
  const odds =
    scene === "odds" || scene === "verdict" || scene === "strong"
      ? pickBadgeOdds(
          {
            ok: true,
            round: 1,
            later: [2, 3, 4],
            cards: [
              scene === "strong"
                ? { slug: "0", completes: ["轟鳴低音"], partners: [], later: null }
                : { slug: "0", completes: [], partners: ["溫泉加速", "腿部訓練日", "轟鳴低音"], later: { three: 0.34, six: 0.52 } },
              { slug: "1", completes: [], partners: ["祕術拳擊"], later: { three: 0.12, six: 0.21 } },
              { slug: "2", completes: [], partners: [], later: null },
            ],
            reroll: { listed: 0.11, completes: 0 },
          },
          (slug) => slug,
          false,
        )
      : null;
  const verdictScene = scene === "verdict" || scene === "strong";
  // The owner's Caitlyn set: two cards taken, the first two on screen working with them.
  const CAITLYN: Record<string, string> = {
    "jeweled-gauntlet": "珠光護手",
    "jeweled-bracelet": "珠光手鐲",
    "big-shot": "大腕",
    rise: "登峰造極境",
  };
  const mechanicOf = (column: number) => {
    if (scene !== "mechanic") return null;
    const found = mechanicCombo(["big-shot", "rise", "bread-and-butter"][column % 3], ["jeweled-bracelet", "jeweled-gauntlet"]);
    return found ? mechanicBadge(found, (slug) => CAITLYN[slug] ?? slug) : null;
  };
  // The owner's note over the badges on the open screen (Overlay.tsx, offerPanel.ts offerPanelLines).
  const ownerNote = scene === "odds" || verdictScene ? ["出牌機率測試版 · 模型 26.24 · 本局已出現 15 張"] : null;
  return (
    <div className="shot-stage" style={{ width: W, height: H }} data-ready="">
      {anchors.map((a, i) => (
        <StandInCard key={`${i}-${rolled && i === 2}`} x={a.x} tint={i === 2 && rolled ? 200 : 30 + i * 60} />
      ))}
      {scene !== "cards" && (
        <BadgeRow row={row} fitKey={`${scene}-${rolled}`}>
          {(note || ownerNote) && (
            <div className="row-notes">
              {note}
              {ownerNote && (
                <div className="odds-note">
                  {ownerNote.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}
          {cards.map((c, i) => (
            <Badge
              key={`${i}-${c.tier}-${!!c.swap}`}
              tier={c.tier}
              rate={down ? null : c.rate}
              reroll={verdictScene ? null : c.reroll}
              pick={2}
              swap={c.swap ?? null}
              combo={scene === "combo" ? comboFor(i) : null}
              mechanic={mechanicOf(i)}
              odds={odds?.get(String(i % 3)) ?? null}
              verdict={
                scene === "verdict" || scene === "strong"
                  ? badgeVerdict(
                      { ok: true, round: 1, best: scene === "strong" ? 0 : 1, bestValue: 56.4, upside: 1.3, burn: 0.2,
                        delta: scene === "strong" ? -0.3 : 1.1, next: 0.18,
                        total: 0.33, slotsLeft: 2, unvalued: 0, fit: { base: 50, m: 300, mPair: 200 },
                        targets: [
                          { slug: "幻影武器", value: 63.2, chance: 0.04 },
                          { slug: "超強大腦", value: 58.5, chance: 0.03 },
                          { slug: "術士果汁盒", value: 58.4, chance: 0.03 },
                        ] },
                      i % 3,
                      false,
                      (slug) => slug,
                    )
                  : null
              }
              column={i + 1}
            />
          ))}
        </BadgeRow>
      )}
    </div>
  );
}
